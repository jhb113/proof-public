begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- AI quality scoring is disabled, so a required quality share left every IDEA
-- permanently unjudged. Quality becomes an opt-in gate: while it is off, the
-- validation status rests on distinct reviewers and positive intent, and the
-- quality share is still reported whenever every current review is scored.
-- Badge issuance stays disabled (badge_awarded remains false).
create table proof_private.validation_settings (
  id boolean primary key default true check (id),
  require_quality boolean not null default false
);
alter table proof_private.validation_settings enable row level security;
alter table proof_private.validation_settings force row level security;
revoke all on table proof_private.validation_settings from public, anon, authenticated, service_role;
insert into proof_private.validation_settings (id, require_quality) values (true, false);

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
  false as badge_awarded,
  decision.reason in ('suspected_manipulation', 'conditions_changed', 'scheduled_recheck', 'aggregation_issue') as benefits_held,
  recheck.last_verified_at + interval '720 hours' as recheck_due_at
from public.ideas i
left join public.idea_samples sample on sample.idea_id = i.id
cross join (
  select coalesce((select s.require_quality from proof_private.validation_settings s where s.id), false) as require_quality
) settings
left join proof_private.idea_community_rechecks recheck on recheck.idea_id = i.id and recheck.idea_version = i.current_version
cross join lateral (
  select count(*)::integer as reviewers,
    count(q.total)::integer as scored_reviews,
    (count(*) filter (where q.total >= 75))::integer as high_quality_reviews,
    (count(*) filter (where review.purchase = '구매/사용할 생각 있음'))::integer as positive_intent_reviews
  from (
    -- The lifecycle already enforces unique (idea, version, author). Keep
    -- the one-account rule explicit here so changed inputs cannot add votes.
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
  'Published IDEA version aggregates. The AI quality gate applies only when proof_private.validation_settings.require_quality is on; badge issuance stays disabled and review and moderation evidence remains private.';

commit;
