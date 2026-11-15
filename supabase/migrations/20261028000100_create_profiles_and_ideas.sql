begin;

create extension if not exists pgcrypto with schema extensions;

revoke create on schema public from public, anon, authenticated;
grant usage on schema public to anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint profiles_display_name_length check (
    char_length(btrim(display_name)) between 2 and 50
  )
);

comment on table public.profiles is
  'Public-safe user profile data. Authentication credentials remain in auth.users.';

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid()
    references public.profiles (id) on delete restrict,
  title text not null,
  problem text not null,
  solution text not null,
  category text not null,
  image_path text not null default '/images/photo-1497215728101-856f4ea42174.jpg',
  visibility text not null default 'published',
  legacy_source_id text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ideas_title_length check (
    char_length(btrim(title)) between 5 and 80
  ),
  constraint ideas_problem_length check (
    char_length(btrim(problem)) between 15 and 8000
  ),
  constraint ideas_solution_length check (
    char_length(btrim(solution)) between 15 and 8000
  ),
  constraint ideas_category_allowed check (
    category in ('생산성', '테크·가전', '홈리빙', '라이프스타일', '친환경', '푸드')
  ),
  constraint ideas_image_path_allowed check (
    image_path in (
      '/images/photo-1495474472287-4d71bcdd2085.jpg',
      '/images/photo-1497215728101-856f4ea42174.jpg',
      '/images/photo-1507473885765-e6ed057f782c.jpg',
      '/images/photo-1518005020951-eccb494ad742.jpg',
      '/images/photo-1547592180-85f173990554.jpg',
      '/images/photo-1558788353-f76d92427f16.jpg',
      '/images/photo-1587829741301-dc798b83add3.jpg',
      '/images/photo-1593062096033-9a26b09da705.jpg',
      '/images/photo-1600857544200-b2f666a9a2ec.jpg',
      '/images/photo-1602143407151-7111542de6e8.jpg',
      '/project-fallback.svg'
    )
  ),
  constraint ideas_visibility_allowed check (
    visibility in ('published', 'draft')
  ),
  constraint ideas_legacy_source_id_format check (
    legacy_source_id is null
    or legacy_source_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'
  ),
  constraint ideas_author_legacy_source_unique unique (author_id, legacy_source_id)
);

comment on table public.ideas is
  'Authenticated ideas. Evaluation, funding and marketplace data remain outside this table in phase 1.';
comment on column public.ideas.legacy_source_id is
  'Optional, user-owned proof-v1 identifier for a future explicit and idempotent import. It is never imported automatically.';

create index ideas_published_created_at_idx
  on public.ideas (created_at desc)
  where visibility = 'published';
create index ideas_author_created_at_idx
  on public.ideas (author_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

create or replace function public.enforce_idea_ownership()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  authenticated_user_id uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if authenticated_user_id is null then
      raise exception 'authentication required' using errcode = '42501';
    end if;

    -- Never trust an author supplied by a browser. The active JWT owns the row.
    new.author_id := authenticated_user_id;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.author_id is distinct from old.author_id
    or new.created_at is distinct from old.created_at
    or new.legacy_source_id is distinct from old.legacy_source_id then
    raise exception 'idea ownership and source metadata are immutable'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    case
      when char_length(btrim(new.raw_user_meta_data ->> 'display_name')) between 2 and 50
        then btrim(new.raw_user_meta_data ->> 'display_name')
      else 'Proof 사용자'
    end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Make the migration safe for projects that already contain Auth users.
insert into public.profiles (id, display_name)
select
  users.id,
  case
    when char_length(btrim(users.raw_user_meta_data ->> 'display_name')) between 2 and 50
      then btrim(users.raw_user_meta_data ->> 'display_name')
    else 'Proof 사용자'
  end
from auth.users as users
on conflict (id) do nothing;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger ideas_enforce_ownership
  before insert or update on public.ideas
  for each row execute function public.enforce_idea_ownership();

create trigger ideas_set_updated_at
  before update on public.ideas
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.ideas enable row level security;
alter table public.ideas force row level security;

create policy "profiles are publicly readable"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

create policy "users update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "published ideas and own drafts are readable"
  on public.ideas
  for select
  to anon, authenticated
  using (
    visibility = 'published'
    or (select auth.uid()) = author_id
  );

create policy "authenticated users create their own ideas"
  on public.ideas
  for insert
  to authenticated
  with check ((select auth.uid()) = author_id);

create policy "authors update their own ideas"
  on public.ideas
  for update
  to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id);

create policy "authors delete their own ideas"
  on public.ideas
  for delete
  to authenticated
  using ((select auth.uid()) = author_id);

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.ideas from public, anon, authenticated;

grant select (id, display_name)
  on table public.profiles to anon, authenticated;
grant update (display_name)
  on table public.profiles to authenticated;

grant select (id, author_id, title, problem, solution, category, image_path, visibility, created_at, updated_at)
  on table public.ideas to anon, authenticated;
grant insert (title, problem, solution, category, image_path, visibility, legacy_source_id)
  on table public.ideas to authenticated;
grant update (title, problem, solution, category, image_path, visibility)
  on table public.ideas to authenticated;
grant delete
  on table public.ideas to authenticated;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.enforce_idea_ownership() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

commit;
