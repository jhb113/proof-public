begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Phase 1 of the community direction: an idea is written as scene -> current workaround ->
-- method -> questions for reviewers, and its creator chooses who may read the method.
--   * ideas.workaround      how people cope today (optional for existing ideas)
--   * ideas.questions       1-3 questions the creator wants reviewers to answer
--   * ideas.solution_access public | members | contributors | approved
-- The method (solution, details, rich content) is no longer readable column by column.
-- It is served by idea_open_solutions (public methods, for lists) and open_idea_solution
-- (one idea, checks access and records who opened a restricted method).
-- Deploy order: ship the application first (it falls back when these objects are
-- missing), then apply this migration. The previous application selects ideas.solution
-- directly and would be refused once the column grant is revoked.

create function proof_private.valid_idea_question(q jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(q) is distinct from 'object' then false
    when exists (select 1 from jsonb_object_keys(q) k where k not in ('text', 'options')) then false
    when jsonb_typeof(q->'text') is distinct from 'string' then false
    when char_length(btrim(q->>'text')) not between 5 and 140 then false
    when jsonb_typeof(q->'options') is distinct from 'array' then false
    when jsonb_array_length(q->'options') not in (0, 2, 3, 4, 5) then false
    when exists (
      select 1 from jsonb_array_elements(q->'options') o
      where jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 40
    ) then false
    else (select count(distinct btrim(o #>> '{}')) from jsonb_array_elements(q->'options') o)
      = jsonb_array_length(q->'options')
  end
$$;

create function proof_private.valid_idea_questions(questions jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(questions) is distinct from 'array' then false
    when jsonb_array_length(questions) > 3 then false
    else not exists (
      select 1 from jsonb_array_elements(questions) q where not proof_private.valid_idea_question(q)
    )
  end
$$;
revoke all on function proof_private.valid_idea_question(jsonb), proof_private.valid_idea_questions(jsonb)
  from public, anon, authenticated;

alter table public.ideas
  add column workaround text check (workaround is null or char_length(btrim(workaround)) between 10 and 2000),
  add column questions jsonb not null default '[]'::jsonb check (proof_private.valid_idea_questions(questions)),
  add column solution_access text not null default 'public'
    check (solution_access in ('public', 'members', 'contributors', 'approved'));

grant select (workaround, questions, solution_access) on public.ideas to anon, authenticated;
revoke select (solution, details, content) on public.ideas from anon, authenticated;

-- Readers who asked the creator for the method, and the creator's answer.
create table public.idea_solution_requests (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  note text check (note is null or char_length(btrim(note)) between 2 and 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (idea_id, requester_id)
);
create index idea_solution_requests_requester_idx on public.idea_solution_requests (requester_id);
alter table public.idea_solution_requests enable row level security;
alter table public.idea_solution_requests force row level security;
revoke all on public.idea_solution_requests from public, anon, authenticated;
grant select on public.idea_solution_requests to authenticated;
create policy solution_requests_party on public.idea_solution_requests for select to authenticated
using (requester_id = (select auth.uid()) or exists (
  select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())
));

-- Who opened a restricted method. Read only through idea_solution_activity.
create table public.idea_solution_views (
  idea_id uuid not null references public.ideas(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  view_count integer not null default 1 check (view_count > 0),
  primary key (idea_id, viewer_id)
);
create index idea_solution_views_viewer_idx on public.idea_solution_views (viewer_id);
alter table public.idea_solution_views enable row level security;
alter table public.idea_solution_views force row level security;
revoke all on public.idea_solution_views from public, anon, authenticated;

create function proof_private.solution_granted(target uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when viewer is not null and i.author_id = viewer then true
      when i.visibility <> 'published' or i.deleted_at is not null then false
      when i.solution_access = 'public' then true
      when viewer is null or not exists (
        select 1 from auth.users u where u.id = viewer and u.email_confirmed_at is not null
      ) then false
      when i.solution_access = 'members' then true
      when exists (
        select 1 from public.idea_solution_requests q
        where q.idea_id = i.id and q.requester_id = viewer and q.status = 'approved'
      ) then true
      when i.solution_access = 'contributors' then exists (
        select 1 from public.idea_reviews r
        where r.idea_id = i.id and r.author_id = viewer and r.deleted_at is null
      )
      else false
    end
    from public.ideas i where i.id = target
  ), false)
$$;
revoke all on function proof_private.solution_granted(uuid, uuid) from public, anon, authenticated;

-- Lists: public methods, plus the caller's own ideas. Never records a view.
create function public.idea_open_solutions(target_ideas uuid[])
returns table (idea_id uuid, solution text, details text, content jsonb)
language sql stable security definer set search_path = '' as $$
  select i.id, i.solution, i.details, i.content
  from public.ideas i
  where i.id = any(target_ideas[1:200])
    and (
      (auth.uid() is not null and i.author_id = auth.uid())
      or (i.solution_access = 'public' and i.visibility = 'published' and i.deleted_at is null)
    )
$$;
revoke all on function public.idea_open_solutions(uuid[]) from public, anon, authenticated;
grant execute on function public.idea_open_solutions(uuid[]) to anon, authenticated;

-- One idea: the method when the caller may read it, and a record when a restricted method is opened.
create function public.open_idea_solution(target uuid)
returns table (access text, granted boolean, request_status text, solution text, details text, content jsonb)
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  idea public.ideas%rowtype;
  allowed boolean;
begin
  select * into idea from public.ideas i
  where i.id = target and ((i.visibility = 'published' and i.deleted_at is null) or (me is not null and i.author_id = me));
  if not found then return; end if;
  allowed := proof_private.solution_granted(target, me);
  if allowed and me is not null and me <> idea.author_id and idea.solution_access <> 'public' then
    insert into public.idea_solution_views as v (idea_id, viewer_id) values (target, me)
    on conflict (idea_id, viewer_id) do update set last_viewed_at = now(), view_count = v.view_count + 1;
  end if;
  return query select idea.solution_access, allowed,
    (select q.status from public.idea_solution_requests q where q.idea_id = target and q.requester_id = me),
    case when allowed then idea.solution end,
    case when allowed then idea.details end,
    case when allowed then idea.content end;
end;
$$;
revoke all on function public.open_idea_solution(uuid) from public, anon, authenticated;
grant execute on function public.open_idea_solution(uuid) to anon, authenticated;

create function public.request_idea_solution(target uuid, note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  idea public.ideas%rowtype;
  clean_note text := nullif(btrim(coalesce(note, '')), '');
  current_status text;
begin
  select * into idea from public.ideas i
  where i.id = target and i.visibility = 'published' and i.deleted_at is null for share;
  if not found or idea.author_id = me then raise exception 'idea unavailable' using errcode = '42501'; end if;
  if idea.solution_access = 'public' then raise exception 'method is public' using errcode = '22023'; end if;
  if clean_note is not null and char_length(clean_note) not between 2 and 300 then
    raise exception 'invalid note' using errcode = '22023';
  end if;
  -- One request per reader. A declined reader is not able to ask again and again.
  insert into public.idea_solution_requests (idea_id, requester_id, note) values (target, me, clean_note)
  on conflict (idea_id, requester_id) do nothing;
  select q.status into current_status from public.idea_solution_requests q
  where q.idea_id = target and q.requester_id = me;
  return current_status;
end;
$$;
revoke all on function public.request_idea_solution(uuid, text) from public, anon, authenticated;
grant execute on function public.request_idea_solution(uuid, text) to authenticated;

create function public.decide_idea_solution_request(target uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
begin
  if approve is null then raise exception 'decision required' using errcode = '22023'; end if;
  update public.idea_solution_requests q set status = case when approve then 'approved' else 'declined' end, decided_at = now()
  where q.id = target and exists (select 1 from public.ideas i where i.id = q.idea_id and i.author_id = me);
  if not found then raise exception 'request unavailable' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.decide_idea_solution_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.decide_idea_solution_request(uuid, boolean) to authenticated;

-- The creator's view of who asked for and who opened the method.
create function public.idea_solution_activity(target uuid)
returns table (kind text, request_id uuid, person text, note text, status text, view_count integer, happened_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'request', q.id, p.display_name, q.note, q.status, null::integer, q.created_at
  from public.idea_solution_requests q
  join public.ideas i on i.id = q.idea_id and i.author_id = auth.uid()
  join public.profiles p on p.id = q.requester_id
  where q.idea_id = target
  union all
  select 'view', null, p.display_name, null, null, v.view_count, v.last_viewed_at
  from public.idea_solution_views v
  join public.ideas i on i.id = v.idea_id and i.author_id = auth.uid()
  join public.profiles p on p.id = v.viewer_id
  where v.idea_id = target
  order by 7 desc
  limit 200
$$;
revoke all on function public.idea_solution_activity(uuid) from public, anon, authenticated;
grant execute on function public.idea_solution_activity(uuid) to authenticated;

-- A reviewer's answers to the creator's questions, kept beside the review so the
-- distribution stays hidden until the reader has answered too.
create table public.idea_review_answers (
  review_id uuid primary key references public.idea_reviews(id) on delete cascade,
  experience text check (experience in ('often', 'sometimes', 'never')),
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  updated_at timestamptz not null default now()
);
alter table public.idea_review_answers enable row level security;
alter table public.idea_review_answers force row level security;
revoke all on public.idea_review_answers from public, anon, authenticated;
grant select on public.idea_review_answers to authenticated;
create policy own_review_answers on public.idea_review_answers for select to authenticated
using (exists (select 1 from public.idea_reviews r where r.id = review_id and r.author_id = (select auth.uid())));

create function public.save_review_answers(target_idea uuid, experience text, answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  idea public.ideas%rowtype;
  review uuid;
  answer jsonb;
  question jsonb;
  choice integer;
  answer_note text;
  seen integer[] := '{}';
  slot integer;
begin
  select * into idea from public.ideas i where i.id = target_idea and i.visibility = 'published' and i.deleted_at is null;
  if not found then raise exception 'idea unavailable' using errcode = '42501'; end if;
  select r.id into review from public.idea_reviews r
  where r.idea_id = target_idea and r.author_id = me and r.deleted_at is null and r.idea_version = idea.current_version;
  if not found then raise exception 'review required' using errcode = '42501'; end if;
  if experience is not null and experience not in ('often', 'sometimes', 'never') then
    raise exception 'invalid answers' using errcode = '22023';
  end if;
  answers := coalesce(answers, '[]'::jsonb);
  if jsonb_typeof(answers) <> 'array' or jsonb_array_length(answers) > jsonb_array_length(idea.questions) then
    raise exception 'invalid answers' using errcode = '22023';
  end if;
  for answer in select value from jsonb_array_elements(answers) loop
    if jsonb_typeof(answer) <> 'object' or exists (
      select 1 from jsonb_object_keys(answer) k where k not in ('question', 'choice', 'note')
    ) or jsonb_typeof(answer->'question') is distinct from 'number'
      or (answer ? 'choice' and jsonb_typeof(answer->'choice') not in ('number', 'null'))
      or (answer ? 'note' and jsonb_typeof(answer->'note') not in ('string', 'null')) then
      raise exception 'invalid answers' using errcode = '22023';
    end if;
    begin
      slot := (answer->>'question')::integer;
      choice := (answer->>'choice')::integer;
    exception when others then
      raise exception 'invalid answers' using errcode = '22023';
    end;
    answer_note := nullif(btrim(coalesce(answer->>'note', '')), '');
    if slot is null or slot < 0 or slot >= jsonb_array_length(idea.questions) or slot = any(seen) then
      raise exception 'invalid answers' using errcode = '22023';
    end if;
    seen := seen || slot;
    question := idea.questions->slot;
    if (choice is not null and (choice < 0 or choice >= jsonb_array_length(question->'options')))
      or (answer_note is not null and char_length(answer_note) > 200)
      or (choice is null and answer_note is null) then
      raise exception 'invalid answers' using errcode = '22023';
    end if;
  end loop;
  insert into public.idea_review_answers as a (review_id, experience, answers) values (review, experience, answers)
  on conflict (review_id) do update set experience = excluded.experience, answers = excluded.answers, updated_at = now();
end;
$$;
revoke all on function public.save_review_answers(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_review_answers(uuid, text, jsonb) to authenticated;

-- The distribution of answers for the current version. It opens to the creator and to
-- readers who reviewed this version; everyone else sees only how many have answered.
create function public.idea_question_results(target_idea uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  idea public.ideas%rowtype;
  creator boolean;
  respondents integer;
  question_results jsonb := '[]'::jsonb;
  slot integer;
begin
  select * into idea from public.ideas i
  where i.id = target_idea and ((i.visibility = 'published' and i.deleted_at is null) or (me is not null and i.author_id = me));
  if not found then return null; end if;
  creator := me is not null and idea.author_id = me;

  select count(*)::integer into respondents
  from public.idea_review_answers a join public.idea_reviews r on r.id = a.review_id
  where r.idea_id = target_idea and r.idea_version = idea.current_version and r.deleted_at is null;

  if not creator and not exists (
    select 1 from public.idea_reviews r
    where r.idea_id = target_idea and r.author_id = me and r.idea_version = idea.current_version and r.deleted_at is null
  ) then
    return jsonb_build_object('locked', true, 'respondents', respondents);
  end if;

  for slot in 0 .. jsonb_array_length(idea.questions) - 1 loop
    question_results := question_results || jsonb_build_array(jsonb_build_object(
      'question', slot,
      'text', idea.questions->slot->>'text',
      'options', idea.questions->slot->'options',
      'counts', (
        select coalesce(jsonb_agg((
          select count(*) from public.idea_review_answers a
          join public.idea_reviews r on r.id = a.review_id
          cross join lateral jsonb_array_elements(a.answers) x
          where r.idea_id = target_idea and r.idea_version = idea.current_version and r.deleted_at is null
            and (x->>'question')::integer = slot and (x->>'choice')::integer = o.n - 1
        ) order by o.n), '[]'::jsonb)
        from jsonb_array_elements(idea.questions->slot->'options') with ordinality as o(v, n)
      ),
      'answered', (
        select count(*) from public.idea_review_answers a
        join public.idea_reviews r on r.id = a.review_id
        cross join lateral jsonb_array_elements(a.answers) x
        where r.idea_id = target_idea and r.idea_version = idea.current_version and r.deleted_at is null
          and (x->>'question')::integer = slot
      ),
      'notes', case when creator then (
        select coalesce(jsonb_agg(n.note order by n.at desc), '[]'::jsonb) from (
          select x->>'note' as note, a.updated_at as at from public.idea_review_answers a
          join public.idea_reviews r on r.id = a.review_id
          cross join lateral jsonb_array_elements(a.answers) x
          where r.idea_id = target_idea and r.idea_version = idea.current_version and r.deleted_at is null
            and (x->>'question')::integer = slot and nullif(btrim(coalesce(x->>'note', '')), '') is not null
          order by a.updated_at desc limit 50
        ) n
      ) else '[]'::jsonb end
    ));
  end loop;

  return jsonb_build_object(
    'locked', false,
    'respondents', respondents,
    'experience', (
      select jsonb_build_object(
        'often', count(*) filter (where a.experience = 'often'),
        'sometimes', count(*) filter (where a.experience = 'sometimes'),
        'never', count(*) filter (where a.experience = 'never'))
      from public.idea_review_answers a join public.idea_reviews r on r.id = a.review_id
      where r.idea_id = target_idea and r.idea_version = idea.current_version and r.deleted_at is null
    ),
    'questions', question_results
  );
end;
$$;
revoke all on function public.idea_question_results(uuid) from public, anon, authenticated;
grant execute on function public.idea_question_results(uuid) to anon, authenticated;

-- write_idea_v2 now accepts workaround, questions and solution_access. A published idea's
-- existing workaround and questions are material content: changing them needs a reviewed
-- version, while adding them for the first time does not. The access choice applies at once,
-- even for a version that waits for review, because it is a privacy setting, not content.
create or replace function public.write_idea_v2(target uuid, expected_revision integer, input jsonb, change_kind text, reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  previous public.ideas%rowtype;
  next_content public.ideas%rowtype;
  uri text;
  path text;
  paths text[] := '{}';
  content_paths text[] := '{}';
  new_revision integer;
  action_time timestamptz := now();
  request_id uuid;
begin
  if me is null or not exists (select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
    raise exception 'verified identity required' using errcode='42501';
  end if;
  if input is null or jsonb_typeof(input)<>'object' or exists (
    select 1 from jsonb_object_keys(input) k
    where k not in ('title','problem','solution','category','visibility','summary','target_audience','development_stage','details','evidence_url','media_paths','content','cover_path','client_request_id','workaround','questions','solution_access')
  ) then raise exception 'invalid input' using errcode='22023'; end if;

  if target is not null then
    if input ? 'client_request_id' then raise exception 'invalid input' using errcode='22023'; end if;
    select * into previous from public.ideas i where i.id=target and i.author_id=me for update;
    if not found or previous.deleted_at is not null then raise exception 'idea unavailable' using errcode='42501'; end if;
    if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode='PT409'; end if;
    if change_kind is null or change_kind not in ('minor','major','fundamental') or reason is null or length(btrim(reason)) not between 3 and 400 then
      raise exception 'change reason required' using errcode='22023';
    end if;
  elsif input ? 'client_request_id' then
    request_id := (input->>'client_request_id')::uuid;
    if request_id is not null then
      perform pg_advisory_xact_lock(hashtextextended(me::text||request_id::text,0));
      select i.id into target from public.ideas i where i.author_id=me and i.client_request_id=request_id;
      if found then return target; end if;
    end if;
  end if;
  next_content := jsonb_populate_record(previous,input);
  next_content.questions := coalesce(next_content.questions,'[]'::jsonb);
  next_content.solution_access := coalesce(next_content.solution_access,'public');
  if next_content.title is null or length(btrim(next_content.title)) not between 5 and 80 or
     next_content.category is null or next_content.category not in ('생산성','테크·가전','홈리빙','라이프스타일','친환경','푸드') or
     next_content.problem is null or length(btrim(next_content.problem)) not between 15 and 8000 or
     next_content.solution is null or length(btrim(next_content.solution)) not between 15 and 8000 or
     next_content.visibility is null or next_content.visibility not in ('published','draft') or
     (target is null and (next_content.summary is null or next_content.target_audience is null or next_content.development_stage is null)) or
     (next_content.summary is not null and length(btrim(next_content.summary)) not between 5 and 160) or
     (next_content.target_audience is not null and length(btrim(next_content.target_audience)) not between 5 and 400) or
     (next_content.development_stage is not null and next_content.development_stage not in ('아이디어 구상','설계·디자인','프로토타입 제작','MVP·베타 테스트','제품·서비스 출시')) or
     (next_content.workaround is not null and length(btrim(next_content.workaround)) not between 10 and 2000) or
     not proof_private.valid_idea_questions(next_content.questions) or
     next_content.solution_access not in ('public','members','contributors','approved') or
     length(next_content.details) > 8000 then raise exception 'invalid idea content' using errcode='22023'; end if;
  uri := next_content.evidence_url;
  if uri is not null and (uri !~ '^https://[^[:space:]]+$' or length(uri)>500) then
    raise exception 'invalid evidence URL' using errcode='22023';
  end if;
  if next_content.content is not null and not proof_private.is_valid_rich_content(next_content.content) then
    raise exception 'invalid rich content' using errcode='22023';
  end if;

  paths := coalesce(next_content.media_paths,'{}');
  if cardinality(paths)>24 or cardinality(paths)<>(select count(distinct p) from unnest(paths) p) then
    raise exception 'too many or duplicate media' using errcode='22023';
  end if;
  foreach path in array paths loop
    if path is null or path !~ ('^'||me::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$') or
       not exists (select 1 from storage.objects s where s.bucket_id='idea-media' and s.name=path) then
      raise exception 'media ownership required' using errcode='42501';
    end if;
  end loop;

  if next_content.content is not null then
    with recursive nodes(node,depth) as (
      select next_content.content,0
      union all
      select child, nodes.depth+1 from nodes
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(nodes.node->'content')='array' then nodes.node->'content' else '[]'::jsonb end
      ) child where nodes.depth<13
    )
    select coalesce(array_agg(distinct node->'attrs'->>'path') filter (
      where node->>'type'='image' and jsonb_typeof(node->'attrs')='object' and node->'attrs' ? 'path'
    ),'{}') into content_paths from nodes;
    if exists (
      with recursive nodes(node,depth) as (
        select next_content.content,0
        union all
        select child, nodes.depth+1 from nodes
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(nodes.node->'content')='array' then nodes.node->'content' else '[]'::jsonb end
        ) child where nodes.depth<13
      )
      select 1 from nodes where node->>'type'='image' and (
        jsonb_typeof(node->'attrs')<>'object' or not (node->'attrs' ? 'path') or
        node->'attrs'->>'path' is null or not (node->'attrs'->>'path'=any(paths))
      )
    ) then raise exception 'rich media must be attached' using errcode='22023'; end if;
  end if;
  if not (content_paths <@ paths) or (next_content.cover_path is not null and not (next_content.cover_path=any(paths))) then
    raise exception 'rich media must be attached' using errcode='22023';
  end if;

  if target is not null and change_kind='minor' and (
    previous.visibility='published' or exists (
      select 1 from public.idea_versions v where v.idea_id=target
        and (v.before_content->>'visibility'='published' or (v.decision='applied' and v.after_content->>'visibility'='published'))
    )
  ) and (
    next_content.problem is distinct from previous.problem or
    next_content.solution is distinct from previous.solution or
    next_content.category is distinct from previous.category or
    (previous.target_audience is not null and next_content.target_audience is distinct from previous.target_audience) or
    (previous.workaround is not null and next_content.workaround is distinct from previous.workaround) or
    (previous.questions <> '[]'::jsonb and next_content.questions is distinct from previous.questions)
  ) then
    raise exception 'material change requires review' using errcode='22023';
  end if;

  if target is null then
    insert into public.ideas(title,problem,solution,category,visibility,summary,target_audience,development_stage,details,evidence_url,media_paths,content,cover_path,client_request_id,workaround,questions,solution_access)
    values(next_content.title,next_content.problem,next_content.solution,next_content.category,next_content.visibility,next_content.summary,
      next_content.target_audience,next_content.development_stage,next_content.details,uri,paths,next_content.content,next_content.cover_path,request_id,
      next_content.workaround,next_content.questions,next_content.solution_access)
    returning id into target;
    return target;
  end if;

  new_revision := previous.revision+1;
  insert into public.idea_versions(idea_id,revision,version,change_kind,decision,reason,before_content,after_content,created_at)
  values(target,new_revision,previous.current_version + case when change_kind='minor' then 0 else 1 end,change_kind,
    case when change_kind='minor' then 'applied' else 'pending' end,btrim(reason),
    to_jsonb(previous)-'author_id'-'legacy_source_id'-'client_request_id',
    to_jsonb(next_content)-'author_id'-'legacy_source_id'-'client_request_id',action_time);

  if change_kind='minor' then
    update public.ideas i set title=next_content.title, problem=next_content.problem, solution=next_content.solution,
      category=next_content.category, visibility=next_content.visibility, summary=next_content.summary,
      target_audience=next_content.target_audience, development_stage=next_content.development_stage,
      details=next_content.details, evidence_url=uri,media_paths=paths,content=next_content.content,
      cover_path=next_content.cover_path, workaround=next_content.workaround, questions=next_content.questions,
      solution_access=next_content.solution_access, revision=new_revision where i.id=target;
  else
    update public.ideas i set revision=new_revision, solution_access=next_content.solution_access,
      visibility=case when next_content.visibility='draft' then 'draft' else previous.visibility end
      where i.id=target;
  end if;
  return target;
end $$;

-- Approving a version now also applies its workaround and questions. Versions requested
-- before this migration carry neither key and keep the idea's current values.
create or replace function public.idea_version_decide(target uuid, target_revision integer, approve boolean, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  idea public.ideas%rowtype;
  pending public.idea_versions%rowtype;
  next_content public.ideas%rowtype;
begin
  if not public.is_proof_operator() then raise exception 'operator only' using errcode = '42501'; end if;
  if approve is null or (not approve and (note is null or length(btrim(note)) < 2)) then
    raise exception 'decision note required' using errcode = '22023';
  end if;
  select * into idea from public.ideas i where i.id = target and i.deleted_at is null for update;
  if not found then raise exception 'idea unavailable' using errcode = '42501'; end if;
  if idea.author_id = me then raise exception 'operators cannot decide their own ideas' using errcode = '42501'; end if;
  select * into pending from public.idea_versions v where v.idea_id = target and v.revision = target_revision for update;
  if not found or pending.decision <> 'pending' then raise exception 'version unavailable' using errcode = '22023'; end if;
  if exists (select 1 from public.idea_versions v where v.idea_id = target and v.decision = 'pending' and v.revision > target_revision) then
    raise exception 'stale revision' using errcode = 'PT409';
  end if;
  if approve then
    next_content := jsonb_populate_record(idea, pending.after_content);
    update public.ideas i set title = next_content.title, problem = next_content.problem, solution = next_content.solution,
      category = next_content.category, summary = next_content.summary, target_audience = next_content.target_audience,
      development_stage = next_content.development_stage, details = next_content.details, evidence_url = next_content.evidence_url,
      media_paths = next_content.media_paths, content = next_content.content, cover_path = next_content.cover_path,
      workaround = next_content.workaround, questions = coalesce(next_content.questions, '[]'::jsonb),
      current_version = greatest(i.current_version, pending.version)
    where i.id = target;
  end if;
  update public.idea_versions v set decision = case when approve then 'applied' else 'rejected' end,
    decision_note = nullif(btrim(coalesce(note, '')), ''), decided_at = now()
  where v.idea_id = target and v.revision = target_revision;
  if approve then
    update public.idea_versions v set decision = 'rejected', decision_note = '새 수정 요청으로 대체됨', decided_at = now()
    where v.idea_id = target and v.decision = 'pending' and v.revision < target_revision;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
