begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- MP exchange (all mock: no money, no shipping, coupon codes are not redeemable anywhere).
-- 1. REP tier benefits: a higher tier makes each MP worth more as a pledge discount.
-- 2. MP point mall: operators list mock goods; members exchange MP for a mock coupon code.
-- 3. Funding rewards for MP: creators set aside some units of a reward for MP only.

create function proof_private.member_tier(member uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select t.tier from public.reward_rep_totals t where t.recipient_id = member), 'Newcomer')
$$;
create function proof_private.tier_rank(tier text)
returns integer language sql immutable set search_path = '' as $$
  select case tier when 'Master' then 4 when 'Advanced' then 3 when 'Skilled' then 2 when 'Contributor' then 1 else 0 end
$$;
-- Won value of 1 MP when used as a pledge discount.
create function proof_private.tier_mp_rate(tier text)
returns integer language sql immutable set search_path = '' as $$
  select case tier when 'Master' then 150 when 'Advanced' then 130 when 'Skilled' then 120 when 'Contributor' then 110 else 100 end
$$;
revoke all on function proof_private.member_tier(uuid), proof_private.tier_rank(text), proof_private.tier_mp_rate(text)
  from public, anon, authenticated, service_role;

-- A campaign that ended below its goal failed: its reservations and MP holds lapse.
create function proof_private.campaign_failed(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.funding_campaigns c
    where c.id = target and c.status = 'published' and c.ends_at <= now()
      and coalesce((select sum(p.amount) from public.funding_pledges p where p.campaign_id = c.id and p.status = 'reserved'), 0) < c.goal_amount
  )
$$;
revoke all on function proof_private.campaign_failed(uuid) from public, anon, authenticated, service_role;

-- Pledges remember the MP rate in force when they were made.
alter table public.funding_pledges add column mp_rate integer not null default 100 check (mp_rate between 100 and 150);
alter table public.funding_pledges drop constraint funding_pledge_mp_half;
alter table public.funding_pledges add constraint funding_pledge_mp_half check (mp_used * mp_rate <= amount / 2);
grant select (mp_rate) on public.funding_pledges to authenticated;

-- MP point mall
create table public.mp_shop_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 60),
  description text not null check (char_length(btrim(description)) between 5 and 300),
  kind text not null check (kind in ('coupon', 'gift_card', 'goods')),
  mp_price integer not null check (mp_price between 1 and 100000),
  stock integer check (stock is null or stock between 1 and 100000),
  min_tier text not null default 'Newcomer' check (min_tier in ('Newcomer', 'Contributor', 'Skilled', 'Advanced', 'Master')),
  active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- MP for funding rewards
alter table public.funding_rewards add column mp_price integer check (mp_price is null or mp_price between 1 and 100000);
alter table public.funding_rewards add column mp_quantity integer check (mp_quantity is null or mp_quantity between 1 and 10000);
alter table public.funding_rewards add constraint funding_reward_mp_pair check ((mp_price is null) = (mp_quantity is null));
grant select (mp_price, mp_quantity) on public.funding_rewards to anon, authenticated;

create table public.mp_exchanges (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('shop', 'reward')),
  item_id uuid references public.mp_shop_items(id) on delete restrict,
  campaign_id uuid references public.funding_campaigns(id) on delete restrict,
  reward_id uuid references public.funding_rewards(id) on delete restrict,
  mp_spent integer not null check (mp_spent between 1 and 100000),
  code text not null unique,
  status text not null default 'issued' check (status in ('issued', 'cancelled')),
  client_request_id uuid not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  unique (member_id, client_request_id),
  check ((kind = 'shop') = (item_id is not null and campaign_id is null and reward_id is null)),
  check ((kind = 'reward') = (item_id is null and campaign_id is not null and reward_id is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
comment on table public.mp_exchanges is 'Mock MP exchanges. Codes are demo strings, not redeemable anywhere; nothing ships.';
create index mp_exchanges_member on public.mp_exchanges (member_id, created_at desc);
create index mp_exchanges_item on public.mp_exchanges (item_id) where status = 'issued';
create index mp_exchanges_reward on public.mp_exchanges (reward_id) where status = 'issued';

alter table public.mp_shop_items enable row level security;
alter table public.mp_shop_items force row level security;
alter table public.mp_exchanges enable row level security;
alter table public.mp_exchanges force row level security;
revoke all on table public.mp_shop_items, public.mp_exchanges from public, anon, authenticated, service_role;
grant select (id, title, description, kind, mp_price, stock, min_tier, active, created_at, updated_at)
  on public.mp_shop_items to anon, authenticated;
grant select (id, member_id, kind, item_id, campaign_id, reward_id, mp_spent, code, status, created_at, cancelled_at)
  on public.mp_exchanges to authenticated;
create policy mp_shop_items_visible on public.mp_shop_items for select to anon, authenticated
  using (active or (select public.is_proof_operator()));
create policy mp_exchanges_own on public.mp_exchanges for select to authenticated
  using (member_id = (select auth.uid()));

-- Usable MP: earned provisional MP minus MP held by live pledges and exchanges.
-- Holds on a failed campaign lapse, so that MP returns automatically.
create or replace function proof_private.usable_mp(member uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(e.pending_mp_delta) from public.reward_events e where e.recipient_id = member), 0)
    - coalesce((select sum(p.mp_used) from public.funding_pledges p
        where p.backer_id = member and p.status = 'reserved' and not proof_private.campaign_failed(p.campaign_id)), 0)
    - coalesce((select sum(x.mp_spent) from public.mp_exchanges x
        where x.member_id = member and x.status = 'issued'
          and (x.kind = 'shop' or not proof_private.campaign_failed(x.campaign_id))), 0)
  )::integer
$$;

create function public.my_mp_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'usable_mp', proof_private.usable_mp(auth.uid()),
    'tier', proof_private.member_tier(auth.uid()),
    'mp_rate', proof_private.tier_mp_rate(proof_private.member_tier(auth.uid()))
  ) end
$$;
revoke all on function public.my_mp_status() from public, anon, authenticated, service_role;
grant execute on function public.my_mp_status() to authenticated;

-- Units of a reward taken by reserved pledges and issued MP exchanges together.
create function proof_private.reward_taken(target_reward uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select ((select count(*) from public.funding_pledges p where p.reward_id = target_reward and p.status = 'reserved')
    + (select count(*) from public.mp_exchanges x where x.reward_id = target_reward and x.status = 'issued'))::integer
$$;
revoke all on function proof_private.reward_taken(uuid) from public, anon, authenticated, service_role;

create function proof_private.mock_code(prefix text)
returns text language sql volatile set search_path = '' as $$
  select prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
$$;
revoke all on function proof_private.mock_code(text) from public, anon, authenticated, service_role;

-- Pledge: tier MP rate and shared reward quantity.
drop function public.funding_pledge(uuid, uuid, integer, text, uuid, integer);
create function public.funding_pledge(target uuid, target_reward uuid, pledge_amount integer, method text, request_id uuid, use_mp integer default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  campaign public.funding_campaigns%rowtype;
  chosen public.funding_rewards%rowtype;
  existing public.funding_pledges%rowtype;
  rate integer;
  pledge uuid;
begin
  if request_id is null or method is null or method not in ('mock_card', 'mock_bank', 'mock_wallet')
    or use_mp is null or use_mp < 0 then
    raise exception 'invalid pledge' using errcode = '22023';
  end if;
  select * into existing from public.funding_pledges p where p.backer_id = me and p.client_request_id = request_id;
  if found then
    if existing.campaign_id <> target or existing.reward_id is distinct from target_reward or existing.mp_used <> use_mp then
      raise exception 'request id reused' using errcode = '22023';
    end if;
    return existing.id;
  end if;
  select * into campaign from public.funding_campaigns c where c.id = target for share;
  if not found or campaign.status <> 'published' then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if campaign.ends_at <= now() then raise exception 'campaign closed' using errcode = '22023'; end if;
  if campaign.creator_id = me then raise exception 'creators cannot back their own campaign' using errcode = '42501'; end if;
  if target_reward is not null then
    -- The reward row lock serializes the quantity check with MP exchanges.
    select * into chosen from public.funding_rewards r where r.id = target_reward and r.campaign_id = target for update;
    if not found then raise exception 'reward unavailable' using errcode = '22023'; end if;
    if pledge_amount is distinct from chosen.price then raise exception 'amount must equal reward price' using errcode = '22023'; end if;
    if chosen.quantity_limit is not null and proof_private.reward_taken(chosen.id) >= chosen.quantity_limit then
      raise exception 'reward sold out' using errcode = '22023';
    end if;
  elsif pledge_amount is null or pledge_amount not between 1000 and 10000000 then
    raise exception 'invalid amount' using errcode = '22023';
  end if;
  rate := proof_private.tier_mp_rate(proof_private.member_tier(me));
  if use_mp > 0 then
    -- One member's MP checks run one at a time so two requests cannot spend the same MP.
    perform pg_advisory_xact_lock(hashtextextended('proof:mp:' || me::text, 0));
    if use_mp * rate > pledge_amount / 2 then raise exception 'mp discount limit' using errcode = '22023'; end if;
    if use_mp > proof_private.usable_mp(me) then raise exception 'not enough mp' using errcode = '22023'; end if;
  end if;
  insert into public.funding_pledges (campaign_id, reward_id, backer_id, amount, payment_method, client_request_id, mp_used, mp_rate)
  values (target, target_reward, me, pledge_amount, method, request_id, use_mp, rate)
  on conflict (backer_id, client_request_id) do nothing
  returning id into pledge;
  if pledge is null then
    select p.id into pledge from public.funding_pledges p where p.backer_id = me and p.client_request_id = request_id;
  end if;
  return pledge;
end;
$$;
revoke all on function public.funding_pledge(uuid, uuid, integer, text, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.funding_pledge(uuid, uuid, integer, text, uuid, integer) to authenticated;

-- Reward counts include MP exchanges so remaining quantity is shared.
create or replace function public.funding_campaign_totals(target_campaigns uuid[])
returns table (campaign_id uuid, raised bigint, backers bigint, reward_counts jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id,
    coalesce((select sum(p.amount) from public.funding_pledges p where p.campaign_id = c.id and p.status = 'reserved'), 0)::bigint,
    (select count(distinct p.backer_id) from public.funding_pledges p where p.campaign_id = c.id and p.status = 'reserved')::bigint,
    coalesce((select jsonb_object_agg(r.id, proof_private.reward_taken(r.id))
      from public.funding_rewards r where r.campaign_id = c.id), '{}'::jsonb)
  from public.funding_campaigns c
  where c.id = any(target_campaigns)
    and cardinality(target_campaigns) <= 100
    and (c.status = 'published' or c.creator_id = (select auth.uid()) or public.is_proof_operator());
$$;

create function public.funding_mp_exchange_counts(target_campaigns uuid[])
returns table (reward_id uuid, exchanged bigint)
language sql stable security definer set search_path = '' as $$
  select r.id, (select count(*) from public.mp_exchanges x where x.reward_id = r.id and x.status = 'issued')
  from public.funding_rewards r join public.funding_campaigns c on c.id = r.campaign_id
  where c.id = any(target_campaigns) and cardinality(target_campaigns) <= 100 and r.mp_price is not null
    and (c.status = 'published' or c.creator_id = (select auth.uid()) or public.is_proof_operator());
$$;
revoke all on function public.funding_mp_exchange_counts(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.funding_mp_exchange_counts(uuid[]) to anon, authenticated;

-- Creator sets aside units of a reward for MP. Allowed until recruiting ends.
create function public.funding_reward_set_mp(target_reward uuid, offer_price integer, offer_quantity integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  reward public.funding_rewards%rowtype;
  campaign public.funding_campaigns%rowtype;
  exchanged integer;
begin
  select * into reward from public.funding_rewards r where r.id = target_reward for update;
  if not found then raise exception 'reward unavailable' using errcode = '42501'; end if;
  select * into campaign from public.funding_campaigns c where c.id = reward.campaign_id;
  if campaign.creator_id <> me then raise exception 'creator only' using errcode = '42501'; end if;
  if campaign.status not in ('submitted', 'changes_requested', 'approved', 'published')
    or (campaign.status = 'published' and campaign.ends_at <= now()) then
    raise exception 'campaign closed' using errcode = '22023';
  end if;
  if (offer_price is null) <> (offer_quantity is null) or offer_price < 1 or offer_price > 100000 or offer_quantity < 1 or offer_quantity > 10000 then
    raise exception 'invalid mp offer' using errcode = '22023';
  end if;
  select count(*) into exchanged from public.mp_exchanges x where x.reward_id = target_reward and x.status = 'issued';
  if exchanged > 0 and (offer_quantity is null or offer_quantity < exchanged or offer_price is distinct from reward.mp_price) then
    raise exception 'mp offer already in use' using errcode = '22023';
  end if;
  if offer_quantity is not null and reward.quantity_limit is not null and offer_quantity > reward.quantity_limit then
    raise exception 'mp quantity exceeds reward quantity' using errcode = '22023';
  end if;
  update public.funding_rewards set mp_price = offer_price, mp_quantity = offer_quantity where id = target_reward;
end;
$$;
revoke all on function public.funding_reward_set_mp(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.funding_reward_set_mp(uuid, integer, integer) to authenticated;

create function public.mp_exchange_reward(target_reward uuid, request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  reward public.funding_rewards%rowtype;
  campaign public.funding_campaigns%rowtype;
  existing public.mp_exchanges%rowtype;
  exchange uuid;
begin
  if request_id is null then raise exception 'invalid exchange' using errcode = '22023'; end if;
  select * into existing from public.mp_exchanges x where x.member_id = me and x.client_request_id = request_id;
  if found then
    if existing.reward_id is distinct from target_reward then raise exception 'request id reused' using errcode = '22023'; end if;
    return existing.id;
  end if;
  select * into reward from public.funding_rewards r where r.id = target_reward for update;
  if not found or reward.mp_price is null then raise exception 'reward unavailable' using errcode = '22023'; end if;
  select * into campaign from public.funding_campaigns c where c.id = reward.campaign_id;
  if campaign.status <> 'published' then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  if campaign.ends_at <= now() then raise exception 'campaign closed' using errcode = '22023'; end if;
  if campaign.creator_id = me then raise exception 'creators cannot exchange their own reward' using errcode = '42501'; end if;
  if (select count(*) from public.mp_exchanges x where x.reward_id = reward.id and x.status = 'issued') >= reward.mp_quantity
    or (reward.quantity_limit is not null and proof_private.reward_taken(reward.id) >= reward.quantity_limit) then
    raise exception 'reward sold out' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('proof:mp:' || me::text, 0));
  if reward.mp_price > proof_private.usable_mp(me) then raise exception 'not enough mp' using errcode = '22023'; end if;
  insert into public.mp_exchanges (member_id, kind, campaign_id, reward_id, mp_spent, code, client_request_id)
  values (me, 'reward', campaign.id, reward.id, reward.mp_price, proof_private.mock_code('PROOF-RW'), request_id)
  returning id into exchange;
  return exchange;
end;
$$;
revoke all on function public.mp_exchange_reward(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.mp_exchange_reward(uuid, uuid) to authenticated;

create function public.mp_exchange_item(target_item uuid, request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  item public.mp_shop_items%rowtype;
  existing public.mp_exchanges%rowtype;
  exchange uuid;
begin
  if request_id is null then raise exception 'invalid exchange' using errcode = '22023'; end if;
  select * into existing from public.mp_exchanges x where x.member_id = me and x.client_request_id = request_id;
  if found then
    if existing.item_id is distinct from target_item then raise exception 'request id reused' using errcode = '22023'; end if;
    return existing.id;
  end if;
  select * into item from public.mp_shop_items i where i.id = target_item for update;
  if not found or not item.active then raise exception 'item unavailable' using errcode = '22023'; end if;
  if proof_private.tier_rank(proof_private.member_tier(me)) < proof_private.tier_rank(item.min_tier) then
    raise exception 'tier required' using errcode = '42501';
  end if;
  if item.stock is not null and (select count(*) from public.mp_exchanges x where x.item_id = item.id and x.status = 'issued') >= item.stock then
    raise exception 'item sold out' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('proof:mp:' || me::text, 0));
  if item.mp_price > proof_private.usable_mp(me) then raise exception 'not enough mp' using errcode = '22023'; end if;
  insert into public.mp_exchanges (member_id, kind, item_id, mp_spent, code, client_request_id)
  values (me, 'shop', item.id, item.mp_price, proof_private.mock_code('PROOF'), request_id)
  returning id into exchange;
  return exchange;
end;
$$;
revoke all on function public.mp_exchange_item(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.mp_exchange_item(uuid, uuid) to authenticated;

-- Remaining stock for the shop listing.
create function public.mp_shop_stock()
returns table (item_id uuid, exchanged bigint)
language sql stable security definer set search_path = '' as $$
  select i.id, (select count(*) from public.mp_exchanges x where x.item_id = i.id and x.status = 'issued')
  from public.mp_shop_items i where i.active or public.is_proof_operator()
$$;
revoke all on function public.mp_shop_stock() from public, anon, authenticated, service_role;
grant execute on function public.mp_shop_stock() to anon, authenticated;

create function public.mp_shop_save(target uuid, input jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  saved uuid;
begin
  if not public.is_proof_operator() then raise exception 'operator only' using errcode = '42501'; end if;
  if input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k where k not in ('title', 'description', 'kind', 'mp_price', 'stock', 'min_tier', 'active')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;
  begin
    if target is null then
      insert into public.mp_shop_items (title, description, kind, mp_price, stock, min_tier, active, created_by)
      values (btrim(input->>'title'), btrim(input->>'description'), input->>'kind', (input->>'mp_price')::integer,
        nullif(input->>'stock', '')::integer, coalesce(input->>'min_tier', 'Newcomer'), coalesce((input->>'active')::boolean, true), me)
      returning id into saved;
    else
      update public.mp_shop_items set title = btrim(input->>'title'), description = btrim(input->>'description'),
        kind = input->>'kind', mp_price = (input->>'mp_price')::integer, stock = nullif(input->>'stock', '')::integer,
        min_tier = coalesce(input->>'min_tier', 'Newcomer'), active = coalesce((input->>'active')::boolean, true), updated_at = now()
      where id = target returning id into saved;
      if saved is null then raise exception 'item unavailable' using errcode = '22023'; end if;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation then
    raise exception 'invalid item' using errcode = '22023';
  end;
  return saved;
end;
$$;
revoke all on function public.mp_shop_save(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.mp_shop_save(uuid, jsonb) to authenticated;

commit;
