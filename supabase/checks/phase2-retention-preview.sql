-- Operator-only report. This does not delete, anonymise or approve any record.
begin read only;
select i.id, i.deleted_at,
  i.deleted_at + interval '7 days' as restore_deadline,
  cardinality(i.media_paths) as media_count,
  (select count(*) from public.idea_versions v where v.idea_id=i.id) as versions,
  (select count(*) from public.idea_reviews r where r.idea_id=i.id) as linked_reviews,
  (select count(*) from public.idea_review_helpful h join public.idea_reviews r on r.id=h.review_id where r.idea_id=i.id) as linked_helpful,
  (select count(*) from public.idea_review_history h join public.idea_reviews r on r.id=h.review_id where r.idea_id=i.id) as linked_review_history,
  exists(select 1 from public.idea_samples s where s.idea_id=i.id) as sample,
  true as operator_review_required
from public.ideas i where i.deleted_at <= now()-interval '7 days'
order by i.deleted_at;

select d.user_id, d.status, d.requested_at,
  (select count(*) from public.ideas i where i.author_id=d.user_id) as linked_ideas,
  (select count(*) from public.idea_reviews r where r.author_id=d.user_id) as linked_reviews,
  (select count(*) from public.idea_review_helpful h where h.voter_id=d.user_id) as linked_helpful,
  (select count(*) from public.idea_review_history h where h.actor_id=d.user_id) as linked_history,
  true as retention_decision_required
from public.account_deletion_requests d where d.status in ('pending','blocked')
order by d.requested_at;
rollback;
