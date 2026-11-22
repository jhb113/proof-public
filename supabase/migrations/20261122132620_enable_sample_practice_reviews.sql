-- Enable trial reviews for the ten seeded, published sample IDEAs.
-- Preserve author ownership, confirmed-email, duplicate, and visibility checks.
-- Sample evaluation remains on the sample detail page, but is excluded from
-- regular account activity (and its current derived reputation display).
do $sample_review_activation$
declare sample_count integer;
begin
  select count(*) into sample_count from public.idea_samples;
  if sample_count <> 10 then raise exception 'Expected exactly 10 official sample IDEAs, found %', sample_count; end if;
  if exists (select 1 from public.idea_samples where allow_reviews is distinct from false) then
    raise exception 'Sample review flags were modified; refuse unexpected overwrite';
  end if;
  if exists (
    select 1 from public.idea_reviews r
    join public.idea_samples s on s.idea_id = r.idea_id
    where r.deleted_at is null
  ) then raise exception 'Sample reviews already exist; examine reward isolation before activation'; end if;

  update public.idea_samples set allow_reviews = true where allow_reviews = false;
  if (select count(*) from public.idea_samples where allow_reviews) <> 10 then
    raise exception 'Sample review activation count mismatch';
  end if;
end;
$sample_review_activation$;

-- Trial sample reviews remain separate from non-sample activity and Helpful
-- totals used by account activity displays. They are still readable in
-- sample detail pages through idea_review_summary().
create or replace function public.my_review_activity()
returns table (
  review_id uuid, idea_id uuid, idea_version integer, good text,
  helpful_count integer, updated_at timestamptz, edit_count smallint,
  editable_until timestamptz
)
language sql stable security definer set search_path = ''
as $function$
  select r.id, r.idea_id, r.idea_version, r.good,
    count(h.review_id)::integer, r.updated_at, r.edit_count,
    r.created_at + interval '30 days'
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id
    and i.visibility = 'published'
    and i.deleted_at is null
    and i.current_version = r.idea_version
  left join public.idea_samples sample on sample.idea_id = r.idea_id
  left join public.idea_review_helpful h on h.review_id = r.id
  where r.author_id = auth.uid() and r.deleted_at is null
    and sample.idea_id is null
  group by r.id
  order by r.updated_at desc;
$function$;

do $sample_review_postcheck$
begin
  if (select count(*) from public.idea_samples where allow_reviews) <> 10 then
    raise exception 'Sample review activation postcheck failed';
  end if;
end;
$sample_review_postcheck$;
