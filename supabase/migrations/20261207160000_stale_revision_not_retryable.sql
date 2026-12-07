begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Stale-revision conflicts used SQLSTATE 40001 (serialization_failure). PostgREST
-- treats 40001 as retryable and re-runs the request in a loop, so a stale write never
-- answered and kept database connections busy. PT409 is PostgREST's "respond with
-- HTTP 409" code and is never retried. Bodies are otherwise unchanged; CREATE OR
-- REPLACE keeps owners and grants.

create or replace function public.funding_submit(target uuid, expected_revision integer, input jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  previous public.funding_campaigns%rowtype;
  source_idea uuid;
  campaign uuid;
  urls text[];
  rewards jsonb;
  reward jsonb;
  reward_position smallint := 0;
  goal integer;
  duration smallint;
  delivery date;
  prototype boolean;
  evidence text;
  event_action text := 'submitted';
begin
  if input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k
    where k not in ('idea_id', 'title', 'summary', 'plan', 'schedule', 'material_urls', 'has_working_prototype',
      'prototype_evidence_url', 'goal_amount', 'duration_days', 'reward_delivery_date', 'rewards')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;

  begin
    source_idea := (input->>'idea_id')::uuid;
    goal := (input->>'goal_amount')::integer;
    duration := (input->>'duration_days')::smallint;
    delivery := (input->>'reward_delivery_date')::date;
    prototype := coalesce((input->>'has_working_prototype')::boolean, false);
  exception when others then
    raise exception 'invalid input' using errcode = '22023';
  end;
  evidence := nullif(btrim(coalesce(input->>'prototype_evidence_url', '')), '');

  if jsonb_typeof(input->'material_urls') <> 'array' or jsonb_typeof(input->'rewards') <> 'array' then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  select coalesce(array_agg(btrim(v) order by n), '{}') into urls
  from jsonb_array_elements_text(input->'material_urls') with ordinality as t(v, n);
  if cardinality(urls) not between 1 and 5 or exists (select 1 from unnest(urls) u where not proof_private.valid_https_url(u))
    or (select count(distinct u) from unnest(urls) u) <> cardinality(urls) then
    raise exception 'materials required' using errcode = '22023';
  end if;
  if prototype and not proof_private.valid_https_url(evidence) then
    raise exception 'prototype evidence required' using errcode = '22023';
  end if;
  if evidence is not null and not proof_private.valid_https_url(evidence) then
    raise exception 'invalid evidence' using errcode = '22023';
  end if;
  if goal is null or duration is null or delivery is null
    or delivery < (now() at time zone 'Asia/Seoul')::date + duration + 7
    or delivery > (now() at time zone 'Asia/Seoul')::date + 730 then
    raise exception 'invalid schedule' using errcode = '22023';
  end if;
  rewards := input->'rewards';
  if jsonb_array_length(rewards) not between 1 and 5 then raise exception 'rewards required' using errcode = '22023'; end if;

  if target is null then
    if source_idea is null or not exists (
      select 1 from public.ideas i
      where i.id = source_idea and i.author_id = me and i.visibility = 'published' and i.deleted_at is null
      for share of i
    ) or exists (select 1 from public.idea_samples s where s.idea_id = source_idea) then
      raise exception 'idea unavailable' using errcode = '42501';
    end if;
    begin
      insert into public.funding_campaigns (
        idea_id, creator_id, title, summary, plan, schedule, material_urls, has_working_prototype,
        prototype_evidence_url, goal_amount, duration_days, reward_delivery_date
      ) values (
        source_idea, me, btrim(input->>'title'), btrim(input->>'summary'), btrim(input->>'plan'), btrim(input->>'schedule'),
        urls, prototype, evidence, goal, duration, delivery
      ) returning id into campaign;
    exception when check_violation or not_null_violation then
      raise exception 'invalid campaign' using errcode = '22023';
    end;
  else
    select * into previous from public.funding_campaigns c where c.id = target and c.creator_id = me for update;
    if not found then raise exception 'campaign unavailable' using errcode = '42501'; end if;
    if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = 'PT409'; end if;
    if previous.status not in ('submitted', 'changes_requested', 'approved') then
      raise exception 'campaign is not editable' using errcode = '22023';
    end if;
    if source_idea is not null and source_idea <> previous.idea_id then
      raise exception 'idea cannot change' using errcode = '22023';
    end if;
    begin
      update public.funding_campaigns set
        status = 'submitted', title = btrim(input->>'title'), summary = btrim(input->>'summary'),
        plan = btrim(input->>'plan'), schedule = btrim(input->>'schedule'), material_urls = urls,
        has_working_prototype = prototype, prototype_evidence_url = evidence, goal_amount = goal,
        duration_days = duration, reward_delivery_date = delivery, revision = previous.revision + 1,
        submitted_at = now(), updated_at = now()
      where id = target;
    exception when check_violation or not_null_violation then
      raise exception 'invalid campaign' using errcode = '22023';
    end;
    delete from public.funding_rewards where campaign_id = target;
    campaign := target;
    event_action := 'resubmitted';
  end if;

  for reward in select value from jsonb_array_elements(rewards) loop
    reward_position := reward_position + 1;
    if jsonb_typeof(reward) <> 'object' or exists (
      select 1 from jsonb_object_keys(reward) k where k not in ('title', 'description', 'price', 'quantity_limit')
    ) then raise exception 'invalid reward' using errcode = '22023'; end if;
    begin
      insert into public.funding_rewards (campaign_id, position, title, description, price, quantity_limit)
      values (campaign, reward_position, btrim(reward->>'title'), btrim(reward->>'description'),
        (reward->>'price')::integer, nullif(reward->>'quantity_limit', '')::integer);
    exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then
      raise exception 'invalid reward' using errcode = '22023';
    end;
  end loop;

  insert into public.funding_campaign_events (campaign_id, actor_id, actor_role, action, from_status, to_status)
  values (campaign, me, 'creator', event_action, previous.status, 'submitted');
  return campaign;
end;
$$;

create or replace function public.funding_withdraw(target uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  previous public.funding_campaigns%rowtype;
begin
  select * into previous from public.funding_campaigns c where c.id = target and c.creator_id = me for update;
  if not found then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = 'PT409'; end if;
  -- A recruiting campaign needs the operator cancellation and Mock refund process (later phase).
  if previous.status not in ('submitted', 'changes_requested', 'approved') then
    raise exception 'campaign cannot be withdrawn' using errcode = '22023';
  end if;
  update public.funding_campaigns set status = 'withdrawn', revision = revision + 1, updated_at = now() where id = target;
  insert into public.funding_campaign_events (campaign_id, actor_id, actor_role, action, from_status, to_status)
  values (target, me, 'creator', 'withdrawn', previous.status, 'withdrawn');
end;
$$;

create or replace function public.funding_review(target uuid, expected_revision integer, decision text, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  previous public.funding_campaigns%rowtype;
  next_status text;
  clean_note text := nullif(btrim(coalesce(note, '')), '');
begin
  if not public.is_proof_operator() then raise exception 'operator required' using errcode = '42501'; end if;
  select * into previous from public.funding_campaigns c where c.id = target for update;
  if not found then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if previous.creator_id = me then raise exception 'operators cannot review their own campaign' using errcode = '42501'; end if;
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = 'PT409'; end if;
  if previous.status <> 'submitted' then raise exception 'campaign is not awaiting review' using errcode = '22023'; end if;
  next_status := case decision when 'approve' then 'approved' when 'request_changes' then 'changes_requested'
    when 'reject' then 'rejected' end;
  if next_status is null then raise exception 'invalid decision' using errcode = '22023'; end if;
  if (next_status <> 'approved' and (clean_note is null or char_length(clean_note) < 5))
    or char_length(coalesce(clean_note, '')) > 1000 then
    raise exception 'review note required' using errcode = '22023';
  end if;
  update public.funding_campaigns set status = next_status, revision = revision + 1, updated_at = now() where id = target;
  insert into public.funding_campaign_events (campaign_id, actor_id, actor_role, action, from_status, to_status, note)
  values (target, me, 'operator', case next_status when 'approved' then 'approved' when 'rejected' then 'rejected'
    else 'changes_requested' end, previous.status, next_status, clean_note);
end;
$$;

create or replace function public.funding_publish(target uuid, expected_revision integer)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  previous public.funding_campaigns%rowtype;
  operator boolean := public.is_proof_operator();
  closing timestamptz;
begin
  select * into previous from public.funding_campaigns c where c.id = target for update;
  if not found or (previous.creator_id <> me and not operator) then
    raise exception 'campaign unavailable' using errcode = '42501';
  end if;
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = 'PT409'; end if;
  if previous.status <> 'approved' then raise exception 'campaign is not approved' using errcode = '22023'; end if;
  if not exists (select 1 from public.ideas i where i.id = previous.idea_id and i.deleted_at is null and i.visibility = 'published') then
    raise exception 'idea unavailable' using errcode = '22023';
  end if;
  closing := now() + make_interval(days => previous.duration_days);
  if previous.reward_delivery_date <= (closing at time zone 'Asia/Seoul')::date then
    raise exception 'delivery date precedes the campaign end' using errcode = '22023';
  end if;
  update public.funding_campaigns set status = 'published', published_at = now(), ends_at = closing,
    revision = revision + 1, updated_at = now() where id = target;
  insert into public.funding_campaign_events (campaign_id, actor_id, actor_role, action, from_status, to_status)
  values (target, me, case when previous.creator_id = me then 'creator' else 'operator' end, 'published', 'approved', 'published');
  return closing;
end;
$$;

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
    where k not in ('title','problem','solution','category','visibility','summary','target_audience','development_stage','details','evidence_url','media_paths','content','cover_path','client_request_id')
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
    (previous.target_audience is not null and next_content.target_audience is distinct from previous.target_audience)
  ) then
    raise exception 'material change requires review' using errcode='22023';
  end if;

  if target is null then
    insert into public.ideas(title,problem,solution,category,visibility,summary,target_audience,development_stage,details,evidence_url,media_paths,content,cover_path,client_request_id)
    values(next_content.title,next_content.problem,next_content.solution,next_content.category,next_content.visibility,next_content.summary,
      next_content.target_audience,next_content.development_stage,next_content.details,uri,paths,next_content.content,next_content.cover_path,request_id)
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
      cover_path=next_content.cover_path,revision=new_revision where i.id=target;
  else
    update public.ideas i set revision=new_revision,
      visibility=case when next_content.visibility='draft' then 'draft' else previous.visibility end
      where i.id=target;
  end if;
  return target;
end $$;

notify pgrst, 'reload schema';
commit;
