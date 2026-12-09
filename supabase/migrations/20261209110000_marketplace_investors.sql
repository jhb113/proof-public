begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Marketplace (project and asset transfer) and Investor Connect on real accounts.
-- Everything is mock: no contract is signed, no money moves, no equity or rights
-- transfer. Only IDEAs that currently hold the community validation badge can be
-- listed for sale or presented to investors.

create function proof_private.idea_badged(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select v.badge_awarded from public.idea_community_validation v where v.idea_id = target), false)
$$;
revoke all on function proof_private.idea_badged(uuid) from public, anon, authenticated, service_role;

create function proof_private.clean_list(items jsonb, max_items integer)
returns text[] language plpgsql immutable set search_path = '' as $$
declare result text[];
begin
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > max_items then
    raise exception 'invalid list' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct btrim(v)), '{}') into result
  from jsonb_array_elements_text(items) v where length(btrim(v)) between 1 and 60;
  return result;
end;
$$;
revoke all on function proof_private.clean_list(jsonb, integer) from public, anon, authenticated, service_role;

-- Marketplace -----------------------------------------------------------------
create table public.market_listings (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete restrict,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  sale_type text not null check (sale_type in ('best_offer', 'buy_now', 'timed')),
  asking_price bigint check (asking_price is null or asking_price between 1 and 10000000000),
  reserve_price bigint check (reserve_price is null or reserve_price between 1 and 10000000000),
  offer_deadline date,
  stage text not null check (char_length(btrim(stage)) between 2 and 40),
  business_model text not null check (char_length(btrim(business_model)) between 5 and 1000),
  progress text not null check (char_length(btrim(progress)) between 5 and 1000),
  included_assets text[] not null check (cardinality(included_assets) between 1 and 12),
  excluded_assets text[] not null default '{}' check (cardinality(excluded_assets) <= 12),
  status text not null default 'active' check (status in ('active', 'transfer_pending', 'sold', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((sale_type = 'timed') = (reserve_price is not null and offer_deadline is not null and asking_price is null)),
  check (sale_type = 'timed' or (asking_price is not null and reserve_price is null))
);
create unique index market_listings_one_open on public.market_listings (idea_id) where status in ('active', 'transfer_pending', 'sold');

create table public.market_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.market_listings(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('offer', 'buy_now')),
  price bigint not null check (price between 1 and 10000000000),
  organization text not null check (char_length(btrim(organization)) between 1 and 80),
  purpose text not null check (char_length(btrim(purpose)) between 2 and 200),
  intended_use text not null check (char_length(btrim(intended_use)) between 5 and 1000),
  requested_assets text[] not null check (cardinality(requested_assets) between 1 and 12),
  conditions text not null default '' check (char_length(conditions) <= 1000),
  message text not null check (char_length(btrim(message)) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'withdrawn')),
  client_request_id uuid not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (buyer_id, client_request_id)
);
create unique index market_offers_one_pending on public.market_offers (listing_id, buyer_id) where status = 'pending';

create table public.market_access_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.market_listings(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (listing_id, buyer_id)
);

create table public.market_transactions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null unique references public.market_listings(id) on delete restrict,
  offer_id uuid not null unique references public.market_offers(id) on delete restrict,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  price bigint not null,
  status text not null default 'offer_accepted' check (status in
    ('offer_accepted', 'contract_preparation', 'payment_pending', 'transfer_in_progress', 'buyer_confirmation', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Investor Connect --------------------------------------------------------------
create table public.investor_projects (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete restrict,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  investment_stage text not null check (investment_stage in ('Pre-Seed', 'Seed', 'Series A')),
  desired_amount bigint not null check (desired_amount between 1000000 and 100000000000),
  team_size integer not null check (team_size between 1 and 500),
  market text not null check (char_length(btrim(market)) between 5 and 1000),
  business_model text not null check (char_length(btrim(business_model)) between 5 and 1000),
  progress text not null check (char_length(btrim(progress)) between 5 and 1000),
  team text not null check (char_length(btrim(team)) between 5 and 1000),
  use_of_funds text not null check (char_length(btrim(use_of_funds)) between 5 and 1000),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index investor_projects_one_open on public.investor_projects (idea_id) where status = 'open';

create table public.investor_interests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.investor_projects(id) on delete restrict,
  investor_id uuid not null references public.profiles(id) on delete restrict,
  organization text not null check (char_length(btrim(organization)) between 1 and 80),
  amount bigint check (amount is null or amount between 1 and 100000000000),
  message text not null check (char_length(btrim(message)) between 10 and 1000),
  status text not null default 'sent' check (status in ('sent', 'meeting_requested', 'declined')),
  reply text check (reply is null or char_length(btrim(reply)) between 2 and 500),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (project_id, investor_id)
);

alter table public.market_listings enable row level security;
alter table public.market_listings force row level security;
alter table public.market_offers enable row level security;
alter table public.market_offers force row level security;
alter table public.market_access_requests enable row level security;
alter table public.market_access_requests force row level security;
alter table public.market_transactions enable row level security;
alter table public.market_transactions force row level security;
alter table public.investor_projects enable row level security;
alter table public.investor_projects force row level security;
alter table public.investor_interests enable row level security;
alter table public.investor_interests force row level security;
revoke all on table public.market_listings, public.market_offers, public.market_access_requests, public.market_transactions,
  public.investor_projects, public.investor_interests from public, anon, authenticated, service_role;

grant select on public.market_listings to anon, authenticated;
grant select (id, listing_id, buyer_id, kind, price, organization, purpose, intended_use, requested_assets, conditions, message, status, created_at, decided_at)
  on public.market_offers to authenticated;
grant select on public.market_access_requests to authenticated;
grant select on public.market_transactions to authenticated;
grant select on public.investor_projects to anon, authenticated;
grant select on public.investor_interests to authenticated;

create policy market_listings_visible on public.market_listings for select to anon, authenticated
  using (status <> 'withdrawn' or seller_id = (select auth.uid()));
create policy market_offers_parties on public.market_offers for select to authenticated
  using (buyer_id = (select auth.uid()) or exists (
    select 1 from public.market_listings l where l.id = listing_id and l.seller_id = (select auth.uid())));
create policy market_access_parties on public.market_access_requests for select to authenticated
  using (buyer_id = (select auth.uid()) or exists (
    select 1 from public.market_listings l where l.id = listing_id and l.seller_id = (select auth.uid())));
create policy market_transactions_parties on public.market_transactions for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));
create policy investor_projects_visible on public.investor_projects for select to anon, authenticated
  using (status = 'open' or owner_id = (select auth.uid()));
create policy investor_interests_parties on public.investor_interests for select to authenticated
  using (investor_id = (select auth.uid()) or exists (
    select 1 from public.investor_projects p where p.id = project_id and p.owner_id = (select auth.uid())));

-- Public aggregate: offer count and highest visible price only (no buyer identities).
create function public.market_listing_stats(target_listings uuid[])
returns table (listing_id uuid, offers bigint, top_offer bigint)
language sql stable security definer set search_path = '' as $$
  select l.id, count(o.id) filter (where o.status in ('pending', 'accepted')),
    max(o.price) filter (where o.status in ('pending', 'accepted'))
  from public.market_listings l left join public.market_offers o on o.listing_id = l.id
  where l.id = any(target_listings) and cardinality(target_listings) <= 100 and l.status <> 'withdrawn'
  group by l.id
$$;
revoke all on function public.market_listing_stats(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.market_listing_stats(uuid[]) to anon, authenticated;

create function public.investor_project_stats(target_projects uuid[])
returns table (project_id uuid, interests bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, count(i.id) from public.investor_projects p left join public.investor_interests i on i.project_id = p.id
  where p.id = any(target_projects) and cardinality(target_projects) <= 100 and p.status = 'open'
  group by p.id
$$;
revoke all on function public.investor_project_stats(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.investor_project_stats(uuid[]) to anon, authenticated;

-- Marketplace writes ----------------------------------------------------------
create function public.market_create_listing(input jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  target uuid;
  kind text;
  listing uuid;
begin
  if input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k where k not in
      ('idea_id', 'sale_type', 'asking_price', 'reserve_price', 'offer_deadline', 'stage', 'business_model', 'progress', 'included_assets', 'excluded_assets')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;
  begin target := (input->>'idea_id')::uuid; exception when others then raise exception 'invalid input' using errcode = '22023'; end;
  kind := input->>'sale_type';
  if not exists (
    select 1 from public.ideas i where i.id = target and i.author_id = me and i.visibility = 'published' and i.deleted_at is null for share
  ) or exists (select 1 from public.idea_samples s where s.idea_id = target) then
    raise exception 'idea unavailable' using errcode = '42501';
  end if;
  if not proof_private.idea_badged(target) then raise exception 'validation badge required' using errcode = '22023'; end if;
  if exists (select 1 from public.funding_campaigns c where c.idea_id = target and c.status = 'published' and c.ends_at > now()) then
    raise exception 'funding in progress' using errcode = '22023';
  end if;
  if kind = 'timed' and ((input->>'offer_deadline')::date <= (now() at time zone 'Asia/Seoul')::date
    or (input->>'offer_deadline')::date > (now() at time zone 'Asia/Seoul')::date + 90) then
    raise exception 'invalid deadline' using errcode = '22023';
  end if;
  begin
    insert into public.market_listings (idea_id, seller_id, sale_type, asking_price, reserve_price, offer_deadline, stage,
      business_model, progress, included_assets, excluded_assets)
    values (target, me, kind,
      case when kind = 'timed' then null else (input->>'asking_price')::bigint end,
      case when kind = 'timed' then (input->>'reserve_price')::bigint end,
      case when kind = 'timed' then (input->>'offer_deadline')::date end,
      btrim(input->>'stage'), btrim(input->>'business_model'), btrim(input->>'progress'),
      proof_private.clean_list(input->'included_assets', 12), proof_private.clean_list(coalesce(input->'excluded_assets', '[]'), 12))
    returning id into listing;
  exception
    when unique_violation then raise exception 'listing exists' using errcode = '23505';
    when check_violation or not_null_violation or invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
      raise exception 'invalid listing' using errcode = '22023';
  end;
  return listing;
end;
$$;

create function public.market_withdraw_listing(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := proof_private.require_verified_member();
begin
  update public.market_listings set status = 'withdrawn', updated_at = now()
  where id = target and seller_id = me and status = 'active';
  if not found then raise exception 'listing unavailable' using errcode = '42501'; end if;
  update public.market_offers set status = 'rejected', decided_at = now() where listing_id = target and status = 'pending';
end;
$$;

create function public.market_submit_offer(target uuid, input jsonb, request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  listing public.market_listings%rowtype;
  existing public.market_offers%rowtype;
  amount bigint;
  offer uuid;
begin
  if request_id is null or input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k where k not in
      ('price', 'organization', 'purpose', 'intended_use', 'requested_assets', 'conditions', 'message')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;
  select * into existing from public.market_offers o where o.buyer_id = me and o.client_request_id = request_id;
  if found then
    if existing.listing_id <> target then raise exception 'request id reused' using errcode = '22023'; end if;
    return existing.id;
  end if;
  select * into listing from public.market_listings l where l.id = target for update;
  if not found or listing.status <> 'active' then raise exception 'listing unavailable' using errcode = '22023'; end if;
  if listing.seller_id = me then raise exception 'sellers cannot offer on their own listing' using errcode = '42501'; end if;
  if listing.sale_type = 'timed' and listing.offer_deadline < (now() at time zone 'Asia/Seoul')::date then
    raise exception 'offer period closed' using errcode = '22023';
  end if;
  begin amount := (input->>'price')::bigint; exception when others then raise exception 'invalid input' using errcode = '22023'; end;
  if listing.sale_type = 'buy_now' and amount is distinct from listing.asking_price then
    raise exception 'buy now uses the fixed price' using errcode = '22023';
  end if;
  if listing.sale_type = 'timed' and amount < listing.reserve_price then raise exception 'below reserve price' using errcode = '22023'; end if;
  begin
    insert into public.market_offers (listing_id, buyer_id, kind, price, organization, purpose, intended_use, requested_assets,
      conditions, message, client_request_id)
    values (target, me, case when listing.sale_type = 'buy_now' then 'buy_now' else 'offer' end, amount,
      btrim(input->>'organization'), btrim(input->>'purpose'), btrim(input->>'intended_use'),
      (select coalesce(array_agg(a), '{}') from unnest(proof_private.clean_list(input->'requested_assets', 12)) a where a = any(listing.included_assets)),
      coalesce(btrim(input->>'conditions'), ''), btrim(input->>'message'), request_id)
    returning id into offer;
  exception
    when unique_violation then raise exception 'pending offer exists' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'invalid offer' using errcode = '22023';
  end;
  return offer;
end;
$$;

create function public.market_withdraw_offer(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := proof_private.require_verified_member();
begin
  update public.market_offers set status = 'withdrawn', decided_at = now() where id = target and buyer_id = me and status = 'pending';
  if not found then raise exception 'offer unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.market_decide_offer(target uuid, accept boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  offer public.market_offers%rowtype;
  listing public.market_listings%rowtype;
  transaction uuid;
begin
  select * into offer from public.market_offers o where o.id = target for update;
  if not found then raise exception 'offer unavailable' using errcode = '42501'; end if;
  select * into listing from public.market_listings l where l.id = offer.listing_id for update;
  if listing.seller_id <> me then raise exception 'seller only' using errcode = '42501'; end if;
  if offer.status <> 'pending' or listing.status <> 'active' then raise exception 'offer closed' using errcode = '22023'; end if;
  if not accept then
    update public.market_offers set status = 'rejected', decided_at = now() where id = target;
    return null;
  end if;
  update public.market_offers set status = 'accepted', decided_at = now() where id = target;
  update public.market_offers set status = 'rejected', decided_at = now() where listing_id = listing.id and status = 'pending';
  update public.market_listings set status = 'transfer_pending', updated_at = now() where id = listing.id;
  insert into public.market_transactions (listing_id, offer_id, seller_id, buyer_id, price)
  values (listing.id, offer.id, me, offer.buyer_id, offer.price) returning id into transaction;
  return transaction;
end;
$$;

create function public.market_request_access(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  listing public.market_listings%rowtype;
begin
  select * into listing from public.market_listings l where l.id = target;
  if not found or listing.status <> 'active' then raise exception 'listing unavailable' using errcode = '22023'; end if;
  if listing.seller_id = me then raise exception 'sellers already have access' using errcode = '42501'; end if;
  insert into public.market_access_requests (listing_id, buyer_id) values (target, me) on conflict (listing_id, buyer_id) do nothing;
end;
$$;

create function public.market_decide_access(target uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := proof_private.require_verified_member();
begin
  update public.market_access_requests r set status = case when approve then 'approved' else 'rejected' end, decided_at = now()
  where r.id = target and r.status = 'pending'
    and exists (select 1 from public.market_listings l where l.id = r.listing_id and l.seller_id = me);
  if not found then raise exception 'request unavailable' using errcode = '42501'; end if;
end;
$$;

-- Seller moves the transfer forward step by step; only the buyer can confirm the last step.
create function public.market_advance(target uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  deal public.market_transactions%rowtype;
  next_status text;
begin
  select * into deal from public.market_transactions t where t.id = target for update;
  if not found or (deal.seller_id <> me and deal.buyer_id <> me) then raise exception 'transaction unavailable' using errcode = '42501'; end if;
  next_status := case deal.status
    when 'offer_accepted' then 'contract_preparation'
    when 'contract_preparation' then 'payment_pending'
    when 'payment_pending' then 'transfer_in_progress'
    when 'transfer_in_progress' then 'buyer_confirmation'
    when 'buyer_confirmation' then 'completed'
  end;
  if next_status is null then raise exception 'transaction completed' using errcode = '22023'; end if;
  if (next_status = 'completed') <> (deal.buyer_id = me) then raise exception 'wrong party' using errcode = '42501'; end if;
  update public.market_transactions set status = next_status, updated_at = now() where id = target;
  if next_status = 'completed' then
    update public.market_listings set status = 'sold', updated_at = now() where id = deal.listing_id;
  end if;
  return next_status;
end;
$$;

-- Investor Connect writes -------------------------------------------------------
create function public.investor_save_project(target uuid, input jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  source uuid;
  saved uuid;
begin
  if input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k where k not in
      ('idea_id', 'investment_stage', 'desired_amount', 'team_size', 'market', 'business_model', 'progress', 'team', 'use_of_funds', 'status')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;
  begin
    if target is null then
      source := (input->>'idea_id')::uuid;
      if not exists (select 1 from public.ideas i where i.id = source and i.author_id = me and i.visibility = 'published' and i.deleted_at is null)
        or exists (select 1 from public.idea_samples s where s.idea_id = source) then
        raise exception 'idea unavailable' using errcode = '42501';
      end if;
      if not proof_private.idea_badged(source) then raise exception 'validation badge required' using errcode = '22023'; end if;
      insert into public.investor_projects (idea_id, owner_id, investment_stage, desired_amount, team_size, market, business_model, progress, team, use_of_funds)
      values (source, me, input->>'investment_stage', (input->>'desired_amount')::bigint, (input->>'team_size')::integer,
        btrim(input->>'market'), btrim(input->>'business_model'), btrim(input->>'progress'), btrim(input->>'team'), btrim(input->>'use_of_funds'))
      returning id into saved;
    else
      update public.investor_projects set investment_stage = input->>'investment_stage', desired_amount = (input->>'desired_amount')::bigint,
        team_size = (input->>'team_size')::integer, market = btrim(input->>'market'), business_model = btrim(input->>'business_model'),
        progress = btrim(input->>'progress'), team = btrim(input->>'team'), use_of_funds = btrim(input->>'use_of_funds'),
        status = coalesce(input->>'status', status), updated_at = now()
      where id = target and owner_id = me returning id into saved;
      if saved is null then raise exception 'project unavailable' using errcode = '42501'; end if;
    end if;
  exception
    when unique_violation then raise exception 'project exists' using errcode = '23505';
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid project' using errcode = '22023';
  end;
  return saved;
end;
$$;

create function public.investor_send_interest(target uuid, input jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  project public.investor_projects%rowtype;
  interest uuid;
begin
  if input is null or jsonb_typeof(input) <> 'object' or exists (
    select 1 from jsonb_object_keys(input) k where k not in ('organization', 'amount', 'message')
  ) then raise exception 'invalid input' using errcode = '22023'; end if;
  select * into project from public.investor_projects p where p.id = target;
  if not found or project.status <> 'open' then raise exception 'project unavailable' using errcode = '22023'; end if;
  if project.owner_id = me then raise exception 'owners cannot send interest to themselves' using errcode = '42501'; end if;
  begin
    insert into public.investor_interests (project_id, investor_id, organization, amount, message)
    values (target, me, btrim(input->>'organization'), nullif(input->>'amount', '')::bigint, btrim(input->>'message'))
    returning id into interest;
  exception
    when unique_violation then raise exception 'interest exists' using errcode = '23505';
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid interest' using errcode = '22023';
  end;
  return interest;
end;
$$;

create function public.investor_respond(target uuid, meeting boolean, reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := proof_private.require_verified_member();
begin
  if reply is null or length(btrim(reply)) < 2 then raise exception 'reply required' using errcode = '22023'; end if;
  update public.investor_interests i set status = case when meeting then 'meeting_requested' else 'declined' end,
    reply = btrim(investor_respond.reply), responded_at = now()
  where i.id = target and i.status = 'sent'
    and exists (select 1 from public.investor_projects p where p.id = i.project_id and p.owner_id = me);
  if not found then raise exception 'interest unavailable' using errcode = '42501'; end if;
end;
$$;

do $grants$
declare f text;
begin
  foreach f in array array[
    'public.market_create_listing(jsonb)', 'public.market_withdraw_listing(uuid)', 'public.market_submit_offer(uuid, jsonb, uuid)',
    'public.market_withdraw_offer(uuid)', 'public.market_decide_offer(uuid, boolean)', 'public.market_request_access(uuid)',
    'public.market_decide_access(uuid, boolean)', 'public.market_advance(uuid)', 'public.investor_save_project(uuid, jsonb)',
    'public.investor_send_interest(uuid, jsonb)', 'public.investor_respond(uuid, boolean, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

commit;
