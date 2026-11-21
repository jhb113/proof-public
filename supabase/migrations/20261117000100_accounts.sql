begin;

alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists avatar_path text,
  add column if not exists is_public boolean not null default true;

alter table public.profiles
  drop constraint if exists profiles_bio_length,
  add constraint profiles_bio_length check (char_length(bio) <= 500),
  drop constraint if exists profiles_avatar_path_format,
  add constraint profiles_avatar_path_format check (
    avatar_path is null
    or avatar_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/avatar-[0-9]{10,16}\.(jpg|jpeg|png|webp)$'
  );

comment on column public.profiles.bio is
  'Public biography. Authentication and account-private fields never belong in this table.';
comment on column public.profiles.avatar_path is
  'Object path in the private proof-avatars bucket. The first folder must equal the owner user id.';
comment on column public.profiles.is_public is
  'Whether this profile may be discovered publicly. The owner can always read their own profile.';

create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  display_name_changed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.profile_private is
  'Account-private profile metadata. Only the owning authenticated user may read it.';

create table if not exists public.account_deletion_requests (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  status text not null default 'pending',
  requested_at timestamptz not null default timezone('utc', now()),
  reviewed_at timestamptz,
  completed_at timestamptz,
  constraint account_deletion_request_status check (
    status in ('pending', 'blocked', 'cancelled', 'completed')
  )
);

comment on table public.account_deletion_requests is
  'Reauthenticated account-deletion requests. Auth deletion and final anonymisation require an operator retention review.';

insert into public.profile_private (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

create or replace function public.enforce_profile_ownership_and_name_cooldown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  authenticated_user_id uuid := auth.uid();
  last_name_change timestamptz;
begin
  if new.id is distinct from old.id
    or new.created_at is distinct from old.created_at then
    raise exception 'profile ownership metadata is immutable' using errcode = '42501';
  end if;

  if new.avatar_path is distinct from old.avatar_path
    and authenticated_user_id is not null
    and new.avatar_path is not null
    and split_part(new.avatar_path, '/', 1) <> authenticated_user_id::text then
    raise exception 'avatar path must belong to the authenticated user' using errcode = '42501';
  end if;

  if btrim(new.display_name) is distinct from btrim(old.display_name) then
    select display_name_changed_at
      into last_name_change
      from public.profile_private
      where user_id = old.id;

    if last_name_change is not null
      and last_name_change > timezone('utc', now()) - interval '30 days' then
      raise exception 'display name can only be changed once every 30 days'
        using errcode = '22023';
    end if;

    new.display_name := btrim(new.display_name);
    update public.profile_private
      set display_name_changed_at = timezone('utc', now()),
          updated_at = timezone('utc', now())
      where user_id = old.id;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_enforce_account_rules on public.profiles;
create trigger profiles_enforce_account_rules
  before update on public.profiles
  for each row execute function public.enforce_profile_ownership_and_name_cooldown();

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

  insert into public.profile_private (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create or replace function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested timestamptz := timezone('utc', now());
begin
  if auth.uid() is null or not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) method
    where method->>'method'='password'
      and (method->>'timestamp')::numeric >= extract(epoch from now()-interval '5 minutes')
  ) then
    raise exception 'recent password authentication required' using errcode = '42501';
  end if;

  insert into public.account_deletion_requests (user_id, status, requested_at)
  values (auth.uid(), 'pending', requested)
  on conflict (user_id) do nothing;

  select r.requested_at into requested from public.account_deletion_requests r where r.user_id=auth.uid();

  return requested;
end;
$$;

alter table public.profile_private enable row level security;
alter table public.profile_private force row level security;
alter table public.account_deletion_requests enable row level security;
alter table public.account_deletion_requests force row level security;

drop policy if exists "profiles are publicly readable" on public.profiles;
create policy "public profiles and own profile are readable"
  on public.profiles
  for select
  to anon, authenticated
  using (is_public or (select auth.uid()) = id);

create policy "users read their private profile metadata"
  on public.profile_private
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "users read their own deletion request"
  on public.account_deletion_requests
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.profile_private from public, anon, authenticated;
revoke all on table public.account_deletion_requests from public, anon, authenticated;

grant select (user_id, display_name_changed_at, created_at, updated_at)
  on table public.profile_private to authenticated;
grant select (user_id, status, requested_at, reviewed_at, completed_at)
  on table public.account_deletion_requests to authenticated;
grant select (bio, avatar_path, is_public)
  on table public.profiles to anon, authenticated;
grant update (display_name, bio, avatar_path, is_public)
  on table public.profiles to authenticated;

revoke execute on function public.enforce_profile_ownership_and_name_cooldown()
  from public, anon, authenticated;
revoke execute on function public.request_account_deletion()
  from public, anon;
grant execute on function public.request_account_deletion()
  to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'proof-avatars',
  'proof-avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "avatars readable with profile" on storage.objects for select to anon, authenticated
using (bucket_id='proof-avatars' and (
 (storage.foldername(name))[1]=(select auth.uid())::text or exists (
   select 1 from public.profiles p where p.is_public and p.avatar_path=storage.objects.name
 )
));

create policy "avatar owners upload their files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'proof-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatar owners update their files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'proof-avatars'
    and owner_id = (select auth.uid())::text
  )
  with check (
    bucket_id = 'proof-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatar owners delete their files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'proof-avatars'
    and owner_id = (select auth.uid())::text
  );

commit;
