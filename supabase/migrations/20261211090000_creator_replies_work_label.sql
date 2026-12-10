-- Creators answer reviews and mark the ones they acted on; reviewers can say what they do for work.
begin;

-- What a person does for work, in their own words ("카페 운영 6년"). It is self-declared,
-- shown beside their reviews as such, and only when their profile is public.
alter table public.profiles
  add column if not exists work_label text,
  drop constraint if exists profiles_work_label_length,
  add constraint profiles_work_label_length check (
    work_label is null or char_length(btrim(work_label)) between 2 and 30
  );
comment on column public.profiles.work_label is
  'Self-declared line about the person''s current work, shown beside their reviews. Not verified.';
grant select (work_label) on public.profiles to anon, authenticated;
grant update (work_label) on public.profiles to authenticated;

-- The creator's reply to a review and whether they acted on it. One row per review,
-- written only through respond_to_review and read through idea_review_summary.
create table public.idea_review_responses (
  review_id uuid primary key references public.idea_reviews(id) on delete cascade,
  reply text check (reply is null or char_length(reply) between 1 and 500),
  replied_at timestamptz,
  applied_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now())
);
alter table public.idea_review_responses enable row level security;
alter table public.idea_review_responses force row level security;
revoke all on public.idea_review_responses from public, anon, authenticated;

create function public.respond_to_review(target_review uuid, reply_text text, applied boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  cleaned text := nullif(btrim(coalesce(reply_text, '')), '');
begin
  if caller is null or not public.is_email_confirmed() then
    raise exception 'email confirmation required' using errcode = '42501';
  end if;
  if cleaned is not null and char_length(cleaned) > 500 then
    raise exception 'reply too long' using errcode = '22023';
  end if;
  -- Only the creator, on a live review of the current version of their published idea.
  if not exists (
    select 1 from public.idea_reviews r
    join public.ideas i on i.id = r.idea_id
    where r.id = target_review and r.deleted_at is null
      and i.author_id = caller and i.visibility = 'published' and i.deleted_at is null
      and i.current_version = r.idea_version
  ) then
    raise exception 'only the creator can respond to this review' using errcode = '42501';
  end if;

  if cleaned is null and not coalesce(applied, false) then
    delete from public.idea_review_responses where review_id = target_review;
    return jsonb_build_object('reply', null, 'applied', false);
  end if;
  insert into public.idea_review_responses as x (review_id, reply, replied_at, applied_at)
  values (
    target_review, cleaned,
    case when cleaned is null then null else timezone('utc', now()) end,
    case when applied then timezone('utc', now()) end
  )
  on conflict (review_id) do update set
    reply = excluded.reply,
    -- Keep the first time a reply or an "applied" mark was given unless it changes.
    replied_at = case when excluded.reply is null then null
      when x.reply is not distinct from excluded.reply then x.replied_at else excluded.replied_at end,
    applied_at = case when not applied then null else coalesce(x.applied_at, excluded.applied_at) end,
    updated_at = timezone('utc', now());
  return jsonb_build_object('reply', cleaned, 'applied', coalesce(applied, false));
end;
$$;
revoke all on function public.respond_to_review(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.respond_to_review(uuid, text, boolean) to authenticated;

-- The review list gains the reviewer's work line, the creator's reply, the applied mark,
-- and whether the caller may respond (they are the creator).
drop function public.idea_review_summary(uuid);
create function public.idea_review_summary(target_idea uuid)
returns table (
  id uuid, author text, mine boolean, needed text, purchase text,
  price integer, good text, improve text, deep boolean,
  helpful_count integer, marked boolean, created_at timestamptz,
  updated_at timestamptz, edit_count smallint, editable_until timestamptz,
  can_edit boolean, can_delete boolean,
  author_work text, creator_reply text, replied_at timestamptz, applied_at timestamptz, can_respond boolean
)
language sql stable security definer set search_path = ''
as $$
  select r.id, case when p.is_public or r.author_id=auth.uid() then p.display_name else '비공개 평가자' end,
    coalesce(r.author_id = auth.uid(), false),
    r.needed, r.purchase, r.price, r.good, r.improve, r.deep,
    count(h.review_id)::integer,
    coalesce(bool_or(h.voter_id = auth.uid()), false),
    r.created_at, r.updated_at, r.edit_count,
    r.created_at + interval '30 days',
    coalesce(
      r.author_id = auth.uid()
      and public.is_email_confirmed()
      and r.edit_count < 3
      and timezone('utc', now()) <= r.created_at + interval '30 days',
      false
    ),
    coalesce(r.author_id = auth.uid(), false),
    case when p.is_public or r.author_id = auth.uid() then p.work_label end,
    x.reply, x.replied_at, x.applied_at,
    coalesce(i.author_id = auth.uid(), false)
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id
    and i.visibility = 'published'
    and i.deleted_at is null
    and i.current_version = r.idea_version
  join public.profiles p on p.id = r.author_id
  left join public.idea_review_helpful h on h.review_id = r.id
  left join public.idea_review_responses x on x.review_id = r.id
  where r.idea_id = target_idea and r.deleted_at is null
  group by r.id, p.display_name, p.is_public, p.work_label, x.reply, x.replied_at, x.applied_at, i.author_id
  order by r.created_at desc, r.id;
$$;
revoke all on function public.idea_review_summary(uuid) from public, anon, authenticated;
grant execute on function public.idea_review_summary(uuid) to anon, authenticated;

commit;
