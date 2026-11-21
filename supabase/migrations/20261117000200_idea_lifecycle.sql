begin;

alter table public.ideas add column summary text check (char_length(btrim(summary)) between 5 and 160),
  add column target_audience text check (char_length(btrim(target_audience)) between 5 and 400),
  add column development_stage text check (development_stage in ('아이디어 구상','설계·디자인','프로토타입 제작','MVP·베타 테스트','제품·서비스 출시')),
  add column details text check (char_length(details) <= 8000),
  add column evidence_url text check (evidence_url ~ '^https://' and char_length(evidence_url) <= 500),
  add column media_paths text[] not null default '{}' check (cardinality(media_paths) <= 4),
  add column current_version integer not null default 1 check (current_version > 0),
  add column revision integer not null default 1 check (revision > 0),
  add column deleted_at timestamptz,
  add column client_request_id uuid,
  add constraint ideas_author_request_unique unique (author_id, client_request_id);

-- Keep sample metadata in its original home as a rollback-compatible source.
update public.ideas i set summary=s.summary, target_audience=s.target_audience, development_stage=s.development_stage
from public.idea_samples s where s.idea_id=i.id;

create table public.idea_versions (
  idea_id uuid not null references public.ideas(id) on delete cascade,
  revision integer not null,
  version integer not null,
  change_kind text not null check (change_kind in ('minor','major','fundamental')),
  decision text not null check (decision in ('applied','pending')),
  reason text not null check (length(btrim(reason)) between 3 and 400),
  before_content jsonb not null,
  after_content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (idea_id, revision)
);

alter table public.idea_versions enable row level security;
alter table public.idea_versions force row level security;
revoke all on public.idea_versions from public, anon, authenticated;
grant select on public.idea_versions to authenticated;
create policy own_idea_versions on public.idea_versions for select to authenticated
using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())));

drop policy "published ideas and own drafts are readable" on public.ideas;
create policy published_or_own_ideas on public.ideas for select to anon, authenticated
using ((visibility='published' and deleted_at is null) or author_id=(select auth.uid()));

grant select (summary,target_audience,development_stage,details,evidence_url,media_paths,current_version,revision,deleted_at)
on public.ideas to anon, authenticated;
revoke insert (title,problem,solution,category,image_path,visibility,legacy_source_id),
  update (title,problem,solution,category,image_path,visibility), delete
on public.ideas from authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('idea-media','idea-media',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy idea_media_write_own on storage.objects for insert to authenticated
with check (bucket_id='idea-media' and (storage.foldername(name))[1]=(select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
create policy idea_media_reader on storage.objects for select to anon, authenticated
using (bucket_id='idea-media' and (
  (storage.foldername(name))[1]=(select auth.uid())::text or exists (
    select 1 from public.ideas i where i.visibility='published' and i.deleted_at is null and name=any(i.media_paths)
  )
));

create function public.write_idea_v2(target uuid, expected_revision integer, input jsonb, change_kind text, reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  previous public.ideas%rowtype;
  next_content public.ideas%rowtype;
  uri text;
  path text;
  paths text[] := '{}';
  new_revision integer;
  action_time timestamptz := now();
  request_id uuid;
begin
  if me is null or not exists (select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
    raise exception 'verified identity required' using errcode='42501';
  end if;
  if input is null or jsonb_typeof(input)<>'object' or exists (
    select 1 from jsonb_object_keys(input) k
    where k not in ('title','problem','solution','category','visibility','summary','target_audience','development_stage','details','evidence_url','media_paths','client_request_id')
  ) then raise exception 'invalid input' using errcode='22023'; end if;

  if target is not null then
    if input ? 'client_request_id' then raise exception 'invalid input' using errcode='22023'; end if;
    select * into previous from public.ideas i where i.id=target and i.author_id=me for update;
    if not found or previous.deleted_at is not null then raise exception 'idea unavailable' using errcode='42501'; end if;
    if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode='40001'; end if;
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
  if next_content.title is null or length(btrim(next_content.title)) not between 5 and 80 or
     next_content.category is null or next_content.category not in ('생산성','테크·가전','홈리빙','라이프스타일','친환경','푸드') or
     next_content.problem is null or length(btrim(next_content.problem)) not between 15 and 8000 or
     next_content.solution is null or length(btrim(next_content.solution)) not between 15 and 8000 or
     next_content.visibility is null or next_content.visibility not in ('published','draft') or
     (target is null and (next_content.summary is null or next_content.target_audience is null or next_content.development_stage is null)) or
     (next_content.summary is not null and length(btrim(next_content.summary)) not between 5 and 160) or
     (next_content.target_audience is not null and length(btrim(next_content.target_audience)) not between 5 and 400) or
     (next_content.development_stage is not null and next_content.development_stage not in ('아이디어 구상','설계·디자인','프로토타입 제작','MVP·베타 테스트','제품·서비스 출시')) or
     length(next_content.details) > 8000 then raise exception 'invalid idea content' using errcode='22023'; end if;
  uri := next_content.evidence_url;
  if uri is not null and (uri !~ '^https://[^[:space:]]+$' or length(uri)>500) then
    raise exception 'invalid evidence URL' using errcode='22023';
  end if;
  paths := coalesce(next_content.media_paths,'{}');
  if cardinality(paths)>4 then raise exception 'too many media' using errcode='22023'; end if;
  foreach path in array paths loop
    if path is null or path !~ ('^'||me::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$') or
       not exists (select 1 from storage.objects s where s.bucket_id='idea-media' and s.name=path) then
      raise exception 'media ownership required' using errcode='42501';
    end if;
  end loop;

  if target is not null and change_kind='minor' and (
    previous.visibility='published' or exists (
      select 1 from public.idea_versions v where v.idea_id=target
        and (v.before_content->>'visibility'='published' or (v.decision='applied' and v.after_content->>'visibility'='published'))
    )
  ) and (
    next_content.problem is distinct from previous.problem or
    next_content.solution is distinct from previous.solution or
    next_content.category is distinct from previous.category or
    (previous.target_audience is not null and next_content.target_audience is distinct from previous.target_audience)
  ) then
    raise exception 'material change requires review' using errcode='22023';
  end if;

  if target is null then
    insert into public.ideas(title,problem,solution,category,visibility,summary,target_audience,development_stage,details,evidence_url,media_paths,client_request_id)
    values(next_content.title,next_content.problem,next_content.solution,next_content.category,next_content.visibility,next_content.summary,
      next_content.target_audience,next_content.development_stage,next_content.details,uri,paths,request_id) returning id into target;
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
      details=next_content.details, evidence_url=uri,media_paths=paths,revision=new_revision where i.id=target;
  else
    update public.ideas i set revision=new_revision,
      visibility=case when next_content.visibility='draft' then 'draft' else previous.visibility end
      where i.id=target;
  end if;
  return target;
end $$;
revoke all on function public.write_idea_v2(uuid,integer,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.write_idea_v2(uuid,integer,jsonb,text,text) to authenticated;

create function public.idea_deletion_v2(target uuid, restore boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  deleted timestamptz;
begin
  if me is null or not exists (select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
    raise exception 'verified identity required' using errcode='42501';
  end if;
  select i.deleted_at into deleted from public.ideas i where i.id=target and i.author_id=me for update;
  if not found then raise exception 'idea unavailable' using errcode='42501'; end if;
  if restore and deleted is not null and deleted<=now()-interval '7 days' then
    raise exception 'restore window expired' using errcode='22023';
  end if;
  update public.ideas i set deleted_at=case when restore then null else coalesce(deleted,now()) end
  where i.id=target;
end $$;
revoke all on function public.idea_deletion_v2(uuid,boolean) from public, anon, authenticated;
grant execute on function public.idea_deletion_v2(uuid,boolean) to authenticated;

commit;
