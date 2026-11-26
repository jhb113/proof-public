begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- A single rollout boundary: activity committed before this point is historical.
lock table public.idea_reviews, public.idea_review_helpful in share row exclusive mode;

create table proof_private.reward_legacy_helpful (
  review_id uuid not null,
  voter_id uuid not null,
  primary key (review_id, voter_id)
);
alter table proof_private.reward_legacy_helpful enable row level security;
alter table proof_private.reward_legacy_helpful force row level security;
revoke all on table proof_private.reward_legacy_helpful from public, anon, authenticated, service_role;
insert into proof_private.reward_legacy_helpful (review_id, voter_id)
  select h.review_id, h.voter_id from public.idea_review_helpful h;

-- The ledger retains source identities after the source is hidden or removed.
create table public.reward_events (
  id bigint generated always as identity primary key,
  recipient_id uuid not null,
  kind text not null check (kind in ('first_review', 'helpful', 'ai_quality', 'adjustment')),
  state text not null check (state in ('recorded', 'cap_pending')),
  idea_id uuid not null,
  review_id uuid not null,
  actor_id uuid,
  idea_version integer,
  review_edit_count smallint,
  requested_rep smallint not null check (requested_rep between 0 and 10),
  requested_mp smallint not null check (requested_mp between 0 and 10),
  rep_delta smallint not null,
  pending_mp_delta smallint not null,
  available_mp_delta smallint not null default 0 check (available_mp_delta = 0),
  reward_day date not null,
  created_at timestamptz not null,
  adjusts_event_id bigint references public.reward_events(id) on delete restrict,
  correction_key uuid unique,
  reason text,
  -- A later activation migration must replace this lock with score validation.
  constraint reward_events_ai_quality_disabled check (kind <> 'ai_quality'),
  check (case kind
    when 'first_review' then actor_id is null and requested_rep = 5 and requested_mp = 5
    when 'helpful' then actor_id is not null and actor_id <> recipient_id and requested_rep = 2 and requested_mp = 3
    when 'ai_quality' then actor_id is null and requested_rep = 10 and requested_mp = 10
    when 'adjustment' then actor_id is null and requested_rep = 0 and requested_mp = 0
    end),
  check (
    (kind = 'ai_quality' and idea_version is not null and idea_version > 0
       and review_edit_count is not null and review_edit_count between 0 and 3)
    or (kind <> 'ai_quality' and idea_version is null and review_edit_count is null)
  ),
  check (
    (kind = 'adjustment' and state = 'recorded' and adjusts_event_id is not null and correction_key is not null
       and reason is not null and length(btrim(reason)) between 1 and 500
       and rep_delta <= 0 and pending_mp_delta <= 0 and (rep_delta < 0 or pending_mp_delta < 0))
    or (kind <> 'adjustment' and adjusts_event_id is null and correction_key is null and reason is null
       and ((state = 'recorded' and rep_delta = requested_rep and pending_mp_delta = requested_mp)
         or (state = 'cap_pending' and rep_delta = 0 and pending_mp_delta = 0)))
  )
);
create unique index reward_events_first_review on public.reward_events (recipient_id, idea_id) where kind = 'first_review';
create unique index reward_events_helpful on public.reward_events (review_id, actor_id) where kind = 'helpful';
create unique index reward_events_ai_quality on public.reward_events (review_id, idea_version, review_edit_count) where kind = 'ai_quality';
create index reward_events_recipient_day on public.reward_events (recipient_id, reward_day) where kind <> 'adjustment' and state = 'recorded';
create index reward_events_recipient_recent on public.reward_events (recipient_id, created_at desc, id desc);
create index reward_events_adjustments on public.reward_events (adjusts_event_id) where adjusts_event_id is not null;
create index idea_reviews_author_idea_rewards on public.idea_reviews (author_id, idea_id);

alter table public.reward_events enable row level security;
alter table public.reward_events force row level security;
revoke all on table public.reward_events from public, anon, authenticated, service_role;
revoke all on sequence public.reward_events_id_seq from public, anon, authenticated, service_role;
grant select (id, recipient_id, kind, state, idea_id, review_id, requested_rep, requested_mp,
  rep_delta, pending_mp_delta, available_mp_delta, created_at, adjusts_event_id, reason)
  on public.reward_events to authenticated;
create policy reward_events_read_own on public.reward_events for select to authenticated
  using (recipient_id = (select auth.uid()));

-- This also serves as the per-recipient mutex. The numeric REP projection is internal.
create table public.reward_rep_totals (
  recipient_id uuid primary key,
  rep bigint not null default 0 check (rep >= 0),
  tier text generated always as (case
    when rep >= 2000 then 'Master'
    when rep >= 800 then 'Advanced'
    when rep >= 300 then 'Skilled'
    when rep >= 100 then 'Contributor'
    else 'Newcomer'
  end) stored
);
alter table public.reward_rep_totals enable row level security;
alter table public.reward_rep_totals force row level security;
revoke all on table public.reward_rep_totals from public, anon, authenticated, service_role;
grant select (recipient_id, tier) on public.reward_rep_totals to anon, authenticated;
create policy reward_tier_read_visible_profile on public.reward_rep_totals for select to anon, authenticated
  using (exists (select 1 from public.profiles p where p.id = recipient_id));

create function public.my_reward_summary()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'rep', coalesce(sum(rep_delta), 0),
    'pending_mp', coalesce(sum(pending_mp_delta), 0),
    'available_mp', coalesce(sum(available_mp_delta), 0),
    'entries', (
      select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc, e.id desc), '[]'::jsonb)
      from (
        select id, kind, state, idea_id, review_id, requested_rep, requested_mp, rep_delta,
          pending_mp_delta, available_mp_delta, created_at, adjusts_event_id, reason
        from public.reward_events
        where recipient_id = (select auth.uid())
        order by created_at desc, id desc
        limit 50
      ) e
    )
  )
  from public.reward_events
  where recipient_id = (select auth.uid());
$$;
revoke all on function public.my_reward_summary() from public, anon, authenticated, service_role;
grant execute on function public.my_reward_summary() to authenticated;

create function proof_private.record_activity_reward(
  recipient uuid, event_kind text, source_idea uuid, source_review uuid, source_voter uuid
)
returns void language plpgsql set search_path = '' as $$
declare
  event_time timestamptz;
  event_day date;
  earned_rep bigint;
  earned_mp bigint;
  nominal_rep smallint;
  nominal_mp smallint;
  grantable boolean;
  inserted_id bigint;
begin
  case event_kind
    when 'first_review' then nominal_rep := 5; nominal_mp := 5;
    when 'helpful' then nominal_rep := 2; nominal_mp := 3;
    else raise exception 'Unsupported activity reward';
  end case;

  -- A write serializes all events for this recipient, even on a cap-pending event.
  -- Higher isolation levels fail closed on an incompatible concurrent snapshot.
  insert into public.reward_rep_totals as totals (recipient_id) values (recipient)
    on conflict (recipient_id) do update set rep = totals.rep;

  if event_kind = 'helpful' and (
    exists (select 1 from proof_private.reward_legacy_helpful h
      where h.review_id = source_review and h.voter_id = source_voter)
    or (select count(*) from public.reward_events e where e.review_id = source_review and e.kind = 'helpful') >= 5
  ) then
    return;
  end if;

  event_time := clock_timestamp();
  event_day := (event_time at time zone 'Asia/Seoul')::date;
  select coalesce(sum(e.rep_delta), 0), coalesce(sum(e.pending_mp_delta), 0) into earned_rep, earned_mp
  from public.reward_events e
  where e.recipient_id = recipient and e.reward_day = event_day and e.kind <> 'adjustment' and e.state = 'recorded';
  grantable := earned_rep + nominal_rep <= 40 and earned_mp + nominal_mp <= 60;

  insert into public.reward_events (
    recipient_id, kind, state, idea_id, review_id, actor_id, requested_rep, requested_mp,
    rep_delta, pending_mp_delta, reward_day, created_at
  ) values (
    recipient, event_kind, case when grantable then 'recorded' else 'cap_pending' end,
    source_idea, source_review, source_voter, nominal_rep, nominal_mp,
    case when grantable then nominal_rep else 0 end, case when grantable then nominal_mp else 0 end,
    event_day, event_time
  ) on conflict do nothing returning id into inserted_id;

  if inserted_id is not null and grantable then
    update public.reward_rep_totals set rep = rep + nominal_rep where recipient_id = recipient;
  end if;
end;
$$;
revoke all on function proof_private.record_activity_reward(uuid,text,uuid,uuid,uuid) from public, anon, authenticated, service_role;

create function proof_private.award_first_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.author_id = (select auth.uid()) and new.deleted_at is null
    and exists (
      select 1 from public.ideas i
      where i.id = new.idea_id and i.author_id <> new.author_id and i.visibility = 'published'
        and i.deleted_at is null and i.current_version = new.idea_version
      for share of i
    )
    and not exists (select 1 from public.idea_samples s where s.idea_id = new.idea_id)
    and not exists (
      select 1 from public.idea_reviews r where r.author_id = new.author_id and r.idea_id = new.idea_id and r.id <> new.id
    )
  then
    perform proof_private.record_activity_reward(new.author_id, 'first_review', new.idea_id, new.id, null);
  end if;
  return new;
end;
$$;
revoke all on function proof_private.award_first_review() from public, anon, authenticated, service_role;
create trigger reward_first_review after insert on public.idea_reviews
  for each row execute function proof_private.award_first_review();

create function proof_private.award_review_helpful()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  reviewed public.idea_reviews%rowtype;
begin
  if new.voter_id is distinct from (select auth.uid()) then
    return new;
  end if;
  select r.* into reviewed
  from public.idea_reviews r join public.ideas i on i.id = r.idea_id
  where r.id = new.review_id and r.author_id <> new.voter_id and r.author_id <> i.author_id
    and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published'
    and i.current_version = r.idea_version
    and not exists (select 1 from public.idea_samples s where s.idea_id = i.id)
  for share of r, i;
  if found then
    perform proof_private.record_activity_reward(reviewed.author_id, 'helpful', reviewed.idea_id, reviewed.id, new.voter_id);
  end if;
  return new;
end;
$$;
revoke all on function proof_private.award_review_helpful() from public, anon, authenticated, service_role;
create trigger reward_review_helpful after insert on public.idea_review_helpful
  for each row execute function proof_private.award_review_helpful();

-- An explicit operator correction appends a record. Cancellation, deletion and edits
-- never call this function, and the original award continues to consume that day's cap.
create function proof_private.correct_reward_event(
  target_event bigint, request_key uuid, remove_rep smallint, remove_mp smallint, correction_reason text
)
returns bigint language plpgsql set search_path = '' as $$
declare
  original public.reward_events%rowtype;
  prior public.reward_events%rowtype;
  corrected_rep bigint;
  corrected_mp bigint;
  event_time timestamptz;
  correction_id bigint;
begin
  if request_key is null or remove_rep is null or remove_mp is null or remove_rep < 0 or remove_mp < 0
    or (remove_rep = 0 and remove_mp = 0) or correction_reason is null
    or length(btrim(correction_reason)) not between 1 and 500 then
    raise exception 'Invalid reward correction';
  end if;
  select * into strict original from public.reward_events where id = target_event and kind <> 'adjustment' and state = 'recorded';
  update public.reward_rep_totals set rep = rep where recipient_id = original.recipient_id;

  select * into prior from public.reward_events where correction_key = request_key;
  if found then
    if prior.adjusts_event_id <> target_event or prior.rep_delta <> -remove_rep
      or prior.pending_mp_delta <> -remove_mp or prior.reason <> btrim(correction_reason) then
      raise exception 'Reward correction key already used';
    end if;
    return prior.id;
  end if;

  select coalesce(-sum(rep_delta), 0), coalesce(-sum(pending_mp_delta), 0)
  into corrected_rep, corrected_mp from public.reward_events where adjusts_event_id = target_event;
  if corrected_rep + remove_rep > original.rep_delta or corrected_mp + remove_mp > original.pending_mp_delta then
    raise exception 'Correction exceeds the remaining award';
  end if;
  event_time := clock_timestamp();
  insert into public.reward_events (
    recipient_id, kind, state, idea_id, review_id, requested_rep, requested_mp, rep_delta,
    pending_mp_delta, reward_day, created_at, adjusts_event_id, correction_key, reason
  ) values (
    original.recipient_id, 'adjustment', 'recorded', original.idea_id, original.review_id, 0, 0, -remove_rep,
    -remove_mp, (event_time at time zone 'Asia/Seoul')::date, event_time, target_event, request_key, btrim(correction_reason)
  ) returning id into correction_id;
  update public.reward_rep_totals set rep = rep - remove_rep where recipient_id = original.recipient_id;
  return correction_id;
end;
$$;
revoke all on function proof_private.correct_reward_event(bigint,uuid,smallint,smallint,text) from public, anon, authenticated, service_role;

commit;
