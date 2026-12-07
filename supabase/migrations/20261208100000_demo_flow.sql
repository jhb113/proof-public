begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Mock MP discount on pledges.
-- Provisional MP earned from reviews can discount a mock pledge (1 MP = 100 KRW,
-- at most half of the pledge). The pledge amount and campaign totals stay at the
-- full price: the discount is a platform-funded mock incentive. No money moves.
-- MP used by a reserved pledge is held; cancelling the pledge releases it.
alter table public.funding_pledges add column mp_used integer not null default 0
  check (mp_used between 0 and 50000);
alter table public.funding_pledges add constraint funding_pledge_mp_half check (mp_used * 100 <= amount / 2);
grant select (mp_used) on public.funding_pledges to authenticated;

create function proof_private.usable_mp(member uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(e.pending_mp_delta) from public.reward_events e where e.recipient_id = member), 0)
    - coalesce((select sum(p.mp_used) from public.funding_pledges p where p.backer_id = member and p.status = 'reserved'), 0)
  )::integer
$$;
revoke all on function proof_private.usable_mp(uuid) from public, anon, authenticated, service_role;

create function public.my_usable_mp()
returns integer language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then 0 else proof_private.usable_mp(auth.uid()) end
$$;
revoke all on function public.my_usable_mp() from public, anon, authenticated, service_role;
grant execute on function public.my_usable_mp() to authenticated;

drop function public.funding_pledge(uuid, uuid, integer, text, uuid);
create function public.funding_pledge(target uuid, target_reward uuid, pledge_amount integer, method text, request_id uuid, use_mp integer default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := proof_private.require_verified_member();
  campaign public.funding_campaigns%rowtype;
  chosen public.funding_rewards%rowtype;
  existing public.funding_pledges%rowtype;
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
  if use_mp > 0 then
    -- One member's MP checks run one at a time so two pledges cannot spend the same MP.
    perform pg_advisory_xact_lock(hashtextextended('proof:mp:' || me::text, 0));
    if use_mp * 100 > pledge_amount / 2 then raise exception 'mp discount limit' using errcode = '22023'; end if;
    if use_mp > proof_private.usable_mp(me) then raise exception 'not enough mp' using errcode = '22023'; end if;
  end if;
  insert into public.funding_pledges (campaign_id, reward_id, backer_id, amount, payment_method, client_request_id, mp_used)
  values (target, target_reward, me, pledge_amount, method, request_id, use_mp)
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

-- 2. Operator decision on material IDEA changes.
-- major/fundamental edits wait as pending versions. Until now nothing could apply
-- them, so a real IDEA could never reach version 2.
alter table public.idea_versions drop constraint idea_versions_decision_check;
alter table public.idea_versions add constraint idea_versions_decision_check
  check (decision in ('applied', 'pending', 'rejected'));
alter table public.idea_versions add column decision_note text check (decision_note is null or length(btrim(decision_note)) between 2 and 500);
alter table public.idea_versions add column decided_at timestamptz;
grant select (decision_note, decided_at) on public.idea_versions to authenticated;

create function public.idea_version_queue()
returns table (idea_id uuid, revision integer, version integer, change_kind text, reason text, created_at timestamptz,
  author text, before_content jsonb, after_content jsonb)
language sql stable security definer set search_path = '' as $$
  select v.idea_id, v.revision, v.version, v.change_kind, v.reason, v.created_at, p.display_name,
    v.before_content - 'content' - 'media_paths', v.after_content - 'content' - 'media_paths'
  from public.idea_versions v
  join public.ideas i on i.id = v.idea_id and i.deleted_at is null
  join public.profiles p on p.id = i.author_id
  where v.decision = 'pending' and public.is_proof_operator()
  order by v.created_at
  limit 100
$$;
revoke all on function public.idea_version_queue() from public, anon, authenticated, service_role;
grant execute on function public.idea_version_queue() to authenticated;

create function public.idea_version_decide(target uuid, target_revision integer, approve boolean, note text)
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
  -- Each request is a full edit of the applied content, so only the newest pending
  -- request is decided; older ones are superseded when it is applied.
  if exists (select 1 from public.idea_versions v where v.idea_id = target and v.decision = 'pending' and v.revision > target_revision) then
    raise exception 'stale revision' using errcode = 'PT409';
  end if;
  if approve then
    next_content := jsonb_populate_record(idea, pending.after_content);
    update public.ideas i set title = next_content.title, problem = next_content.problem, solution = next_content.solution,
      category = next_content.category, summary = next_content.summary, target_audience = next_content.target_audience,
      development_stage = next_content.development_stage, details = next_content.details, evidence_url = next_content.evidence_url,
      media_paths = next_content.media_paths, content = next_content.content, cover_path = next_content.cover_path,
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
revoke all on function public.idea_version_decide(uuid, integer, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.idea_version_decide(uuid, integer, boolean, text) to authenticated;

commit;
