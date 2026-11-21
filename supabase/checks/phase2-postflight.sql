-- Read-only checks after the approved release. Run in the Proof SQL Editor.
begin read only;
select
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.ideas) as ideas,
  (select count(*) from public.idea_samples) as samples,
  (select count(*) from public.idea_reviews) as reviews,
  (select count(*) from public.idea_review_helpful) as helpful;

select version, name from supabase_migrations.schema_migrations
where version in ('20261117000100','20261117000200','20261117000300') order by version;

select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in (
  'profiles','ideas','idea_samples','idea_reviews','idea_review_helpful',
  'profile_private','account_deletion_requests','idea_versions','idea_review_history'
) order by c.relname;

select has_column_privilege('authenticated','public.ideas','title','INSERT') as legacy_insert_allowed,
  has_column_privilege('authenticated','public.ideas','title','UPDATE') as legacy_update_allowed,
  has_table_privilege('authenticated','public.ideas','DELETE') as legacy_delete_allowed,
  has_function_privilege('anon','public.write_idea_v2(uuid,integer,jsonb,text,text)','EXECUTE') as anonymous_write_allowed,
  has_function_privilege('authenticated','public.write_idea_v2(uuid,integer,jsonb,text,text)','EXECUTE') as authenticated_write_allowed;

select count(*) as mismatched_sample_metadata
from public.idea_samples s join public.ideas i on i.id=s.idea_id
where i.summary is distinct from s.summary or i.target_audience is distinct from s.target_audience
  or i.development_stage is distinct from s.development_stage;

select id, public, file_size_limit, allowed_mime_types from storage.buckets
where id in ('proof-avatars','idea-media');

set local role anon;
select count(*) as public_ideas from public.ideas;
select * from public.idea_review_metrics(array(select id from public.ideas));
select i.id, (select count(*) from public.idea_review_summary(i.id)) as visible_reviews
from public.ideas i;
reset role;
rollback;
