begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. AI quality reward.
-- A completed score of 75 or more for the current edit of a valid review earns
-- +10 REP and +10 provisional MP once per review and IDEA version, under the same
-- daily caps (40 REP / 60 MP) as other activity. Samples never earn.
alter table public.reward_events drop constraint reward_events_ai_quality_disabled;
create unique index reward_events_ai_quality_once on public.reward_events (review_id, idea_version) where kind = 'ai_quality';

create function proof_private.record_quality_reward(target_review uuid, target_version integer, target_edit smallint)
returns void language plpgsql set search_path = '' as $$
declare
  review public.idea_reviews%rowtype;
  event_time timestamptz := clock_timestamp();
  event_day date := (clock_timestamp() at time zone 'Asia/Seoul')::date;
  earned_rep bigint;
  earned_mp bigint;
  grantable boolean;
  inserted_id bigint;
begin
  select r.* into review from public.idea_reviews r join public.ideas i on i.id = r.idea_id
  where r.id = target_review and r.idea_version = target_version and r.edit_count = target_edit
    and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published' and i.current_version = r.idea_version
    and i.author_id <> r.author_id
    and not exists (select 1 from public.idea_samples s where s.idea_id = i.id);
  if not found then return; end if;

  insert into public.reward_rep_totals as totals (recipient_id) values (review.author_id)
    on conflict (recipient_id) do update set rep = totals.rep;
  select coalesce(sum(e.rep_delta), 0), coalesce(sum(e.pending_mp_delta), 0) into earned_rep, earned_mp
  from public.reward_events e
  where e.recipient_id = review.author_id and e.reward_day = event_day and e.kind <> 'adjustment' and e.state = 'recorded';
  grantable := earned_rep + 10 <= 40 and earned_mp + 10 <= 60;

  insert into public.reward_events (
    recipient_id, kind, state, idea_id, review_id, actor_id, idea_version, review_edit_count,
    requested_rep, requested_mp, rep_delta, pending_mp_delta, reward_day, created_at
  ) values (
    review.author_id, 'ai_quality', case when grantable then 'recorded' else 'cap_pending' end,
    review.idea_id, review.id, null, target_version, target_edit,
    10, 10, case when grantable then 10 else 0 end, case when grantable then 10 else 0 end, event_day, event_time
  ) on conflict do nothing returning id into inserted_id;

  if inserted_id is not null and grantable then
    update public.reward_rep_totals set rep = rep + 10 where recipient_id = review.author_id;
  end if;
end;
$$;
revoke all on function proof_private.record_quality_reward(uuid, integer, smallint) from public, anon, authenticated, service_role;

create function proof_private.award_quality()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and new.total >= 75 and old.status is distinct from 'completed' then
    perform proof_private.record_quality_reward(new.review_id, new.idea_version, new.edit_count);
  end if;
  return new;
end;
$$;
revoke all on function proof_private.award_quality() from public, anon, authenticated, service_role;
create trigger reward_ai_quality after update of status on public.idea_review_quality
  for each row execute function proof_private.award_quality();

-- 2. Validation badge issuance.
-- The badge belongs to the current IDEA version and stays only while the criteria
-- hold; holds and rechecks suppress it. Operators can switch issuance off.
alter table proof_private.validation_settings add column issue_badges boolean not null default true;

create or replace view public.idea_community_validation with (security_barrier = true) as
select
  i.id as idea_id,
  i.current_version as idea_version,
  metrics.reviewers,
  metrics.scored_reviews,
  metrics.high_quality_reviews,
  metrics.positive_intent_reviews,
  trunc(metrics.positive_intent_reviews::numeric * 100 / nullif(metrics.reviewers, 0), 2) as purchase_percent,
  case when metrics.scored_reviews = metrics.reviewers then
    trunc(metrics.high_quality_reviews::numeric * 100 / nullif(metrics.reviewers, 0), 2)
  end as quality_percent,
  case decision.reason
    when 'sample_practice' then 'sample_excluded'
    when 'suspected_manipulation' then 'reverification'
    when 'conditions_changed' then 'reverification'
    when 'scheduled_recheck' then 'reverification'
    when 'aggregation_issue' then 'reverification'
    when 'insufficient_reviewers' then 'collecting_reviews'
    when 'quality_unscored' then 'quality_pending'
    when 'issuance_disabled' then 'criteria_met'
    else 'criteria_not_met'
  end as status,
  decision.reason,
  (decision.reason = 'issuance_disabled' and settings.issue_badges) as badge_awarded,
  decision.reason in ('suspected_manipulation', 'conditions_changed', 'scheduled_recheck', 'aggregation_issue') as benefits_held,
  recheck.last_verified_at + interval '720 hours' as recheck_due_at
from public.ideas i
left join public.idea_samples sample on sample.idea_id = i.id
cross join (
  select coalesce((select s.require_quality from proof_private.validation_settings s where s.id), false) as require_quality,
    coalesce((select s.issue_badges from proof_private.validation_settings s where s.id), false) as issue_badges
) settings
left join proof_private.idea_community_rechecks recheck on recheck.idea_id = i.id and recheck.idea_version = i.current_version
cross join lateral (
  select count(*)::integer as reviewers,
    count(q.total)::integer as scored_reviews,
    (count(*) filter (where q.total >= 75))::integer as high_quality_reviews,
    (count(*) filter (where review.purchase = '구매/사용할 생각 있음'))::integer as positive_intent_reviews
  from (
    select distinct on (r.author_id) r.id, r.idea_version, r.edit_count, r.purchase
    from public.idea_reviews r
    where sample.idea_id is null and r.idea_id = i.id and r.idea_version = i.current_version
      and r.deleted_at is null and r.author_id <> i.author_id
      and not exists (
        select 1 from proof_private.idea_community_review_invalidations invalidated where invalidated.review_id = r.id
      )
    order by r.author_id, r.updated_at desc, r.id
  ) review
  left join public.idea_review_quality q on q.review_id = review.id and q.idea_id = i.id
    and q.idea_version = review.idea_version and q.edit_count = review.edit_count
    and q.status = 'completed' and q.dispatch_authorized_at is not null
) metrics
cross join lateral (
  select case
    when sample.idea_id is not null then 'sample_practice'
    when recheck.hold_reason is not null then recheck.hold_reason
    when recheck.last_verified_at + interval '720 hours' <= statement_timestamp() then 'scheduled_recheck'
    when recheck.last_verified_at is not null and (
      metrics.reviewers < 15 or metrics.positive_intent_reviews::bigint * 100 < metrics.reviewers::bigint * 40
      or (settings.require_quality and (metrics.scored_reviews < metrics.reviewers
        or metrics.high_quality_reviews::bigint * 100 < metrics.reviewers::bigint * 60))
    ) then 'conditions_changed'
    when metrics.reviewers < 15 then 'insufficient_reviewers'
    when metrics.positive_intent_reviews::bigint * 100 < metrics.reviewers::bigint * 40 then 'positive_intent_below_target'
    when settings.require_quality and metrics.scored_reviews < metrics.reviewers then 'quality_unscored'
    when settings.require_quality and metrics.high_quality_reviews::bigint * 100 < metrics.reviewers::bigint * 60 then 'high_quality_below_target'
    else 'issuance_disabled'
  end as reason
) decision
where i.visibility = 'published' and i.deleted_at is null;

revoke all on public.idea_community_validation from public, anon, authenticated, service_role;
grant select on public.idea_community_validation to anon, authenticated;
comment on view public.idea_community_validation is
  'Published IDEA version aggregates. The badge is awarded while the current version meets the criteria and issuance is on; the AI quality gate applies only when require_quality is on.';

commit;
