begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- FUNDING application -> operator review -> publication -> Mock pledge.
-- Every amount is a university-project Mock. No card data, payment approval,
-- money movement, MP spending or settlement is stored or executed here.
-- The community validation badge is NOT an application requirement.

create schema if not exists proof_private;

-- Operators are granted only by a database owner through SQL. No client role
-- can read or write this table, and signing up never grants operator access.
create table proof_private.operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now(),
  note text not null check (char_length(btrim(note)) between 3 and 200)
);
alter table proof_private.operators enable row level security;
alter table proof_private.operators force row level security;
revoke all on table proof_private.operators from public, anon, authenticated, service_role;

create function public.is_proof_operator()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from proof_private.operators o
    join auth.users u on u.id = o.user_id
    where o.user_id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.is_proof_operator() from public, anon, authenticated, service_role;
grant execute on function public.is_proof_operator() to anon, authenticated;

create table public.funding_campaigns (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete restrict,
  creator_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'submitted'
    check (status in ('submitted', 'changes_requested', 'rejected', 'approved', 'published', 'withdrawn')),
  title text not null check (char_length(btrim(title)) between 5 and 80),
  summary text not null check (char_length(btrim(summary)) between 10 and 160),
  plan text not null check (char_length(btrim(plan)) between 100 and 8000),
  schedule text not null check (char_length(btrim(schedule)) between 20 and 2000),
  material_urls text[] not null check (cardinality(material_urls) between 1 and 5),
  has_working_prototype boolean not null default false,
  prototype_evidence_url text check (prototype_evidence_url ~ '^https://' and char_length(prototype_evidence_url) <= 500),
  goal_amount integer not null check (goal_amount between 100000 and 100000000),
  duration_days smallint not null check (duration_days between 7 and 60),
  reward_delivery_date date not null,
  revision integer not null default 1 check (revision > 0),
  submitted_at timestamptz not null default now(),
  published_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint funding_prototype_evidence check (not has_working_prototype or prototype_evidence_url is not null),
  constraint funding_publication_window check (
    (status = 'published') = (published_at is not null)
    and (published_at is null) = (ends_at is null)
    and (ends_at is null or ends_at > published_at)
  )
);
comment on table public.funding_campaigns is
  'Mock reward FUNDING campaigns. Applications need an operator review before publication. The community validation badge is not required.';
-- One open application or campaign per IDEA. Rejected and withdrawn rows remain as history.
create unique index funding_campaigns_open_idea on public.funding_campaigns (idea_id)
  where status in ('submitted', 'changes_requested', 'approved', 'published');
create index funding_campaigns_published on public.funding_campaigns (published_at desc) where status = 'published';
create index funding_campaigns_review_queue on public.funding_campaigns (submitted_at) where status = 'submitted';
create index funding_campaigns_creator on public.funding_campaigns (creator_id, created_at desc);

create table public.funding_rewards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.funding_campaigns(id) on delete cascade,
  position smallint not null check (position between 1 and 5),
  title text not null check (char_length(btrim(title)) between 2 and 60),
  description text not null check (char_length(btrim(description)) between 10 and 400),
  price integer not null check (price between 1000 and 5000000),
  quantity_limit integer check (quantity_limit between 1 and 10000),
  unique (campaign_id, position)
);
create index funding_rewards_campaign on public.funding_rewards (campaign_id, position);

create table public.funding_campaign_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.funding_campaigns(id) on delete cascade,
  actor_id uuid,
  actor_role text not null check (actor_role in ('creator', 'operator')),
  action text not null check (action in ('submitted', 'resubmitted', 'approved', 'changes_requested', 'rejected', 'published', 'withdrawn')),
  from_status text,
  to_status text not null,
  note text check (note is null or char_length(btrim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index funding_campaign_events_campaign on public.funding_campaign_events (campaign_id, created_at, id);

create table public.funding_pledges (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.funding_campaigns(id) on delete restrict,
  reward_id uuid references public.funding_rewards(id) on delete restrict,
  backer_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount between 1000 and 10000000),
  payment_method text not null check (payment_method in ('mock_card', 'mock_bank', 'mock_wallet')),
  status text not null default 'reserved' check (status in ('reserved', 'cancelled')),
  client_request_id uuid not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint funding_pledge_cancel_time check ((status = 'cancelled') = (cancelled_at is not null)),
  unique (backer_id, client_request_id)
);
comment on table public.funding_pledges is
  'Mock pledge reservations (All-or-Nothing). No payment details are collected and no money moves.';
create index funding_pledges_campaign on public.funding_pledges (campaign_id) where status = 'reserved';
create index funding_pledges_reward on public.funding_pledges (reward_id) where status = 'reserved';
create index funding_pledges_backer on public.funding_pledges (backer_id, created_at desc);

alter table public.funding_campaigns enable row level security;
alter table public.funding_campaigns force row level security;
alter table public.funding_rewards enable row level security;
alter table public.funding_rewards force row level security;
alter table public.funding_campaign_events enable row level security;
alter table public.funding_campaign_events force row level security;
alter table public.funding_pledges enable row level security;
alter table public.funding_pledges force row level security;
revoke all on table public.funding_campaigns, public.funding_rewards, public.funding_campaign_events, public.funding_pledges
  from public, anon, authenticated, service_role;
revoke all on sequence public.funding_campaign_events_id_seq from public, anon, authenticated, service_role;

-- Reads only. All writes go through the checked functions below.
grant select (id, idea_id, creator_id, status, title, summary, plan, schedule, material_urls, has_working_prototype,
  prototype_evidence_url, goal_amount, duration_days, reward_delivery_date, revision, submitted_at, published_at, ends_at,
  created_at, updated_at) on public.funding_campaigns to anon, authenticated;
grant select (id, campaign_id, position, title, description, price, quantity_limit) on public.funding_rewards to anon, authenticated;
-- The operator identity is not exposed to creators; actor_role tells who acted.
grant select (id, campaign_id, actor_role, action, from_status, to_status, note, created_at) on public.funding_campaign_events to authenticated;
grant select (id, campaign_id, reward_id, backer_id, amount, payment_method, status, created_at, cancelled_at)
  on public.funding_pledges to authenticated;

create policy funding_campaigns_visible on public.funding_campaigns for select to anon, authenticated
  using (status = 'published' or creator_id = (select auth.uid()) or (select public.is_proof_operator()));
create policy funding_rewards_visible on public.funding_rewards for select to anon, authenticated
  using (exists (select 1 from public.funding_campaigns c where c.id = campaign_id));
create policy funding_events_creator_or_operator on public.funding_campaign_events for select to authenticated
  using (exists (
    select 1 from public.funding_campaigns c
    where c.id = campaign_id and (c.creator_id = (select auth.uid()) or (select public.is_proof_operator()))
  ));
create policy funding_pledges_own on public.funding_pledges for select to authenticated
  using (backer_id = (select auth.uid()));

create function proof_private.require_verified_member()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from auth.users u where u.id = me and u.email_confirmed_at is not null) then
    raise exception 'verified identity required' using errcode = '42501';
  end if;
  return me;
end;
$$;
revoke all on function proof_private.require_verified_member() from public, anon, authenticated, service_role;

create function proof_private.valid_https_url(value text)
returns boolean language sql immutable set search_path = '' as $$
  select value is not null and char_length(value) between 9 and 500
    and value ~ '^https://[^/@[:space:]]+(/[^[:space:]]*)?$';
$$;
revoke all on function proof_private.valid_https_url(text) from public, anon, authenticated, service_role;

create function public.funding_submit(target uuid, expected_revision integer, input jsonb)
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
    if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = '40001'; end if;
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
revoke all on function public.funding_submit(uuid, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.funding_submit(uuid, integer, jsonb) to authenticated;

create function public.funding_withdraw(target uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  previous public.funding_campaigns%rowtype;
begin
  select * into previous from public.funding_campaigns c where c.id = target and c.creator_id = me for update;
  if not found then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = '40001'; end if;
  -- A recruiting campaign needs the operator cancellation and Mock refund process (later phase).
  if previous.status not in ('submitted', 'changes_requested', 'approved') then
    raise exception 'campaign cannot be withdrawn' using errcode = '22023';
  end if;
  update public.funding_campaigns set status = 'withdrawn', revision = revision + 1, updated_at = now() where id = target;
  insert into public.funding_campaign_events (campaign_id, actor_id, actor_role, action, from_status, to_status)
  values (target, me, 'creator', 'withdrawn', previous.status, 'withdrawn');
end;
$$;
revoke all on function public.funding_withdraw(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.funding_withdraw(uuid, integer) to authenticated;

create function public.funding_review(target uuid, expected_revision integer, decision text, note text)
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
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = '40001'; end if;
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
revoke all on function public.funding_review(uuid, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.funding_review(uuid, integer, text, text) to authenticated;

create function public.funding_publish(target uuid, expected_revision integer)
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
  if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode = '40001'; end if;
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
revoke all on function public.funding_publish(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.funding_publish(uuid, integer) to authenticated;

create function public.funding_pledge(target uuid, target_reward uuid, pledge_amount integer, method text, request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  campaign public.funding_campaigns%rowtype;
  chosen public.funding_rewards%rowtype;
  existing public.funding_pledges%rowtype;
  pledge uuid;
begin
  if request_id is null or method is null or method not in ('mock_card', 'mock_bank', 'mock_wallet') then
    raise exception 'invalid pledge' using errcode = '22023';
  end if;
  select * into existing from public.funding_pledges p where p.backer_id = me and p.client_request_id = request_id;
  if found then
    if existing.campaign_id <> target or existing.reward_id is distinct from target_reward then
      raise exception 'request id reused' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  select * into campaign from public.funding_campaigns c where c.id = target for share;
  if not found or campaign.status <> 'published' then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if campaign.ends_at <= now() then raise exception 'campaign closed' using errcode = '22023'; end if;
  if campaign.creator_id = me then raise exception 'creators cannot back their own campaign' using errcode = '42501'; end if;
  if target_reward is not null then
    -- The reward row lock serializes the quantity check.
    select * into chosen from public.funding_rewards r where r.id = target_reward and r.campaign_id = target for update;
    if not found then raise exception 'reward unavailable' using errcode = '22023'; end if;
    if pledge_amount is distinct from chosen.price then raise exception 'amount must equal reward price' using errcode = '22023'; end if;
    if chosen.quantity_limit is not null and (
      select count(*) from public.funding_pledges p where p.reward_id = chosen.id and p.status = 'reserved'
    ) >= chosen.quantity_limit then
      raise exception 'reward sold out' using errcode = '22023';
    end if;
  elsif pledge_amount is null or pledge_amount not between 1000 and 10000000 then
    raise exception 'invalid amount' using errcode = '22023';
  end if;
  insert into public.funding_pledges (campaign_id, reward_id, backer_id, amount, payment_method, client_request_id)
  values (target, target_reward, me, pledge_amount, method, request_id)
  on conflict (backer_id, client_request_id) do nothing
  returning id into pledge;
  if pledge is null then
    select p.id into pledge from public.funding_pledges p where p.backer_id = me and p.client_request_id = request_id;
  end if;
  return pledge;
end;
$$;
revoke all on function public.funding_pledge(uuid, uuid, integer, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.funding_pledge(uuid, uuid, integer, text, uuid) to authenticated;

create function public.funding_cancel_pledge(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  existing public.funding_pledges%rowtype;
begin
  select * into existing from public.funding_pledges p where p.id = target and p.backer_id = me for update;
  if not found then raise exception 'pledge unavailable' using errcode = '42501'; end if;
  if existing.status = 'cancelled' then return; end if;
  -- Free cancellation applies only while the campaign is recruiting. Refunds are a later phase.
  if not exists (
    select 1 from public.funding_campaigns c where c.id = existing.campaign_id and c.status = 'published' and c.ends_at > now()
  ) then raise exception 'campaign closed' using errcode = '22023'; end if;
  update public.funding_pledges set status = 'cancelled', cancelled_at = now() where id = target;
end;
$$;
revoke all on function public.funding_cancel_pledge(uuid) from public, anon, authenticated, service_role;
grant execute on function public.funding_cancel_pledge(uuid) to authenticated;

-- Aggregates without exposing backer identities. Only campaigns the caller can see.
create function public.funding_campaign_totals(target_campaigns uuid[])
returns table (campaign_id uuid, raised bigint, backers bigint, reward_counts jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id,
    coalesce((select sum(p.amount) from public.funding_pledges p where p.campaign_id = c.id and p.status = 'reserved'), 0)::bigint,
    (select count(distinct p.backer_id) from public.funding_pledges p where p.campaign_id = c.id and p.status = 'reserved')::bigint,
    coalesce((select jsonb_object_agg(r.id, (
        select count(*) from public.funding_pledges p where p.reward_id = r.id and p.status = 'reserved'))
      from public.funding_rewards r where r.campaign_id = c.id), '{}'::jsonb)
  from public.funding_campaigns c
  where c.id = any(target_campaigns)
    and cardinality(target_campaigns) <= 100
    and (c.status = 'published' or c.creator_id = (select auth.uid()) or public.is_proof_operator());
$$;
revoke all on function public.funding_campaign_totals(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.funding_campaign_totals(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
