begin;

-- Reviews remain attached to the IDEA version that was current when they were
-- written. Existing production reviews are preserved as version 1.
alter table public.idea_reviews
  add column idea_version integer not null default 1,
  add column updated_at timestamptz not null default timezone('utc', now()),
  add column edit_count smallint not null default 0,
  add column deleted_at timestamptz;

alter table public.idea_reviews
  add constraint idea_reviews_version_positive check (idea_version > 0),
  add constraint idea_reviews_edit_count_range check (edit_count between 0 and 3);

alter table public.idea_reviews
  drop constraint idea_reviews_idea_id_author_id_key;
alter table public.idea_reviews
  add constraint idea_reviews_one_per_version unique (idea_id, idea_version, author_id);

-- Production can use column-scoped SELECT grants. Invoker metrics and owner
-- lookups must also be able to read the new lifecycle columns.
grant select (idea_version, updated_at, edit_count, deleted_at)
  on public.idea_reviews to anon, authenticated;

create index idea_reviews_current_active_idx
  on public.idea_reviews (idea_id, idea_version, created_at desc)
  where deleted_at is null;

create table public.idea_review_history (
  id bigint generated always as identity primary key,
  review_id uuid not null references public.idea_reviews(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null check (action in ('updated', 'deleted')),
  previous_values jsonb not null,
  created_at timestamptz not null default timezone('utc', now())
);
create index idea_review_history_review_created_idx
  on public.idea_review_history (review_id, created_at desc);

alter table public.idea_review_history enable row level security;
alter table public.idea_review_history force row level security;
revoke all on public.idea_review_history from public, anon, authenticated;
grant select on public.idea_review_history to authenticated;
create policy review_history_read_own on public.idea_review_history
  for select to authenticated
  using (exists (
    select 1 from public.idea_reviews r
    where r.id = review_id and r.author_id = (select auth.uid())
  ));

create function public.is_email_confirmed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.is_email_confirmed() from public, anon, authenticated;
grant execute on function public.is_email_confirmed() to authenticated;

create function public.enforce_review_lifecycle()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  active_user uuid := auth.uid();
  active_version integer;
  idea_author uuid;
  idea_visibility text;
  idea_deleted_at timestamptz;
  sample_allows_reviews boolean;
begin
  if active_user is null or not public.is_email_confirmed() then
    raise exception 'email confirmation required' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    select i.current_version, i.author_id, i.visibility, i.deleted_at,
      coalesce(s.allow_reviews, true)
    into active_version, idea_author, idea_visibility, idea_deleted_at,
      sample_allows_reviews
    from public.ideas i
    left join public.idea_samples s on s.idea_id = i.id
    where i.id = new.idea_id;

    if active_version is null or idea_visibility <> 'published'
      or idea_deleted_at is not null then
      raise exception 'only active public ideas can be reviewed' using errcode = '42501';
    end if;
    if idea_author = active_user then
      raise exception 'authors cannot review their own ideas' using errcode = '42501';
    end if;
    if not sample_allows_reviews then
      raise exception 'reviews are disabled for this sample' using errcode = '42501';
    end if;

    new.author_id := active_user;
    new.idea_version := active_version;
    new.updated_at := new.created_at;
    new.edit_count := 0;
    new.deleted_at := null;
    return new;
  end if;

  if old.author_id <> active_user then
    raise exception 'only the review author can change a review' using errcode = '42501';
  end if;
  if new.id is distinct from old.id
    or new.idea_id is distinct from old.idea_id
    or new.idea_version is distinct from old.idea_version
    or new.author_id is distinct from old.author_id
    or new.created_at is distinct from old.created_at then
    raise exception 'review ownership and version are immutable' using errcode = '42501';
  end if;
  if old.deleted_at is not null then
    raise exception 'deleted reviews cannot be changed' using errcode = '42501';
  end if;

  if new.deleted_at is distinct from old.deleted_at then
    if new.deleted_at is null
      or new.needed is distinct from old.needed
      or new.purchase is distinct from old.purchase
      or new.price is distinct from old.price
      or new.good is distinct from old.good
      or new.improve is distinct from old.improve
      or new.deep is distinct from old.deep then
      raise exception 'review deletion cannot change evaluation content' using errcode = '42501';
    end if;
    insert into public.idea_review_history (review_id, actor_id, action, previous_values)
    values (old.id, active_user, 'deleted', to_jsonb(old));
    new.deleted_at := timezone('utc', now());
    new.updated_at := timezone('utc', now());
    new.edit_count := old.edit_count;
    return new;
  end if;

  if timezone('utc', now()) > old.created_at + interval '30 days' then
    raise exception 'the 30-day review editing period has ended' using errcode = 'P0001';
  end if;
  if old.edit_count >= 3 then
    raise exception 'the review edit limit has been reached' using errcode = 'P0001';
  end if;

  select i.current_version, i.author_id, i.visibility, i.deleted_at,
    coalesce(s.allow_reviews, true)
  into active_version, idea_author, idea_visibility, idea_deleted_at,
    sample_allows_reviews
  from public.ideas i
  left join public.idea_samples s on s.idea_id = i.id
  where i.id = old.idea_id;

  if active_version is distinct from old.idea_version
    or idea_visibility <> 'published' or idea_deleted_at is not null
    or not sample_allows_reviews then
    raise exception 'this review is no longer editable' using errcode = '42501';
  end if;

  insert into public.idea_review_history (review_id, actor_id, action, previous_values)
  values (old.id, active_user, 'updated', to_jsonb(old));
  new.updated_at := timezone('utc', now());
  new.edit_count := old.edit_count + 1;
  return new;
end;
$$;
revoke all on function public.enforce_review_lifecycle() from public, anon, authenticated;

create trigger idea_reviews_enforce_lifecycle
  before insert or update on public.idea_reviews
  for each row execute function public.enforce_review_lifecycle();

revoke insert on public.idea_reviews from authenticated;
grant insert (idea_id, needed, purchase, price, good, improve, deep)
  on public.idea_reviews to authenticated;
grant update (needed, purchase, price, good, improve, deep, deleted_at)
  on public.idea_reviews to authenticated;

drop policy review_read_published on public.idea_reviews;
create policy review_read_published_or_own on public.idea_reviews
  for select to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (
      deleted_at is null
      and exists (
        select 1 from public.ideas i
        where i.id = idea_id
          and i.visibility = 'published'
          and i.deleted_at is null
          and i.current_version = idea_version
      )
    )
  );

drop policy review_write_other_published on public.idea_reviews;
create policy review_write_other_published on public.idea_reviews
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.is_email_confirmed()
    and exists (
      select 1 from public.ideas i
      where i.id = idea_id
        and i.visibility = 'published'
        and i.deleted_at is null
        and i.current_version = idea_version
        and i.author_id <> (select auth.uid())
    )
    and not exists (
      select 1 from public.idea_samples s
      where s.idea_id = idea_reviews.idea_id and not s.allow_reviews
    )
  );

create policy review_update_own on public.idea_reviews
  for update to authenticated
  using (author_id = (select auth.uid()) and deleted_at is null)
  with check (author_id = (select auth.uid()));

drop policy helpful_write_other_review on public.idea_review_helpful;
create policy helpful_write_other_review on public.idea_review_helpful
  for insert to authenticated
  with check (
    voter_id = (select auth.uid())
    and public.is_email_confirmed()
    and exists (
      select 1
      from public.idea_reviews r
      join public.ideas i on i.id = r.idea_id
      where r.id = review_id
        and r.author_id <> (select auth.uid())
        and r.deleted_at is null
        and r.idea_version = i.current_version
        and i.visibility = 'published'
        and i.deleted_at is null
    )
  );

drop function public.idea_review_summary(uuid);
create function public.idea_review_summary(target_idea uuid)
returns table (
  id uuid, author text, mine boolean, needed text, purchase text,
  price integer, good text, improve text, deep boolean,
  helpful_count integer, marked boolean, created_at timestamptz,
  updated_at timestamptz, edit_count smallint, editable_until timestamptz,
  can_edit boolean, can_delete boolean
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
    coalesce(r.author_id = auth.uid(), false)
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id
    and i.visibility = 'published'
    and i.deleted_at is null
    and i.current_version = r.idea_version
  join public.profiles p on p.id = r.author_id
  left join public.idea_review_helpful h on h.review_id = r.id
  where r.idea_id = target_idea and r.deleted_at is null
  group by r.id, p.display_name, p.is_public
  order by r.created_at desc, r.id;
$$;
revoke all on function public.idea_review_summary(uuid) from public, anon, authenticated;
grant execute on function public.idea_review_summary(uuid) to anon, authenticated;

drop function public.idea_review_metrics(uuid[]);
create function public.idea_review_metrics(target_ideas uuid[])
returns table (idea_id uuid, evaluations integer, positive_votes integer, purchase_votes integer, deep_reviews integer)
language sql stable security invoker set search_path = ''
as $$
  select r.idea_id, count(*)::integer,
    (count(*) filter (where r.needed = '필요함'))::integer,
    (count(*) filter (where r.purchase = '구매/사용할 생각 있음'))::integer,
    (count(*) filter (where r.deep))::integer
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id
    and i.visibility = 'published'
    and i.deleted_at is null
    and i.current_version = r.idea_version
  where r.idea_id = any(target_ideas[1:200]) and r.deleted_at is null
  group by r.idea_id;
$$;
revoke all on function public.idea_review_metrics(uuid[]) from public, anon, authenticated;
grant execute on function public.idea_review_metrics(uuid[]) to anon, authenticated;

drop function public.my_review_activity();
create function public.my_review_activity()
returns table (
  review_id uuid, idea_id uuid, idea_version integer, good text,
  helpful_count integer, updated_at timestamptz, edit_count smallint,
  editable_until timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.idea_id, r.idea_version, r.good,
    count(h.review_id)::integer, r.updated_at, r.edit_count,
    r.created_at + interval '30 days'
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id
    and i.visibility = 'published'
    and i.deleted_at is null
    and i.current_version = r.idea_version
  left join public.idea_review_helpful h on h.review_id = r.id
  where r.author_id = auth.uid() and r.deleted_at is null
  group by r.id
  order by r.updated_at desc;
$$;
revoke all on function public.my_review_activity() from public, anon, authenticated;
grant execute on function public.my_review_activity() to authenticated;

commit;
