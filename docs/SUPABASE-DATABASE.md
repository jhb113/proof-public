# Supabase database setup

This phase stores only authenticated profiles and IDEA records in Supabase. Existing evaluation, Reputation, Funding, Investors and Marketplace state stays in the browser `proof-v1` localStorage record.

## Schema contract

`public.profiles`

- `id uuid`: primary key and foreign key to `auth.users.id`.
- `display_name text`: the only user-editable public profile field.
- `created_at`, `updated_at`: database-managed timestamps.
- New `auth.users` rows create profiles through a fixed-search-path `security definer` trigger. Existing users are backfilled by the migration. Email and authentication metadata never enter the public table.

`public.ideas`

- `id uuid`: database-generated primary key.
- `author_id uuid`: defaults to `auth.uid()`, is overwritten from the current JWT by the insert trigger, and joins to `public.profiles.id`.
- `title`, `problem`, `solution`, `category`, `image_path`, `visibility`: IDEA content.
- `legacy_source_id`: optional stable `proof-v1` source identifier for a later explicit import. `(author_id, legacy_source_id)` is unique, so retrying an import cannot create duplicates.
- `created_at`, `updated_at`: database-managed timestamps.

Internal `legacy_source_id` has no SELECT grant for anon/authenticated and is excluded from application queries. A future importer can conflict-ignore its known source ID without reading this column directly. Any future lookup helper must verify auth.uid() and return only the owner's mapped IDEA ID.

The browser has no INSERT or UPDATE grant for `author_id`, IDs or timestamps. It can set `legacy_source_id` only during INSERT and cannot later rewrite the import identity. Only the predefined local image paths are accepted.

## RLS behavior

- Anonymous and authenticated users can read `published` ideas.
- An authenticated user can additionally read their own `draft` ideas.
- Only authenticated users can create ideas, and the current JWT becomes the author.
- Only the author can update or delete an idea.
- Profiles expose only id/display_name for public author joins; profile timestamps are not granted to anon/authenticated. Only the owner can update their own `display_name`.
- Anonymous users receive no write grants.

RLS is enabled and forced on both public tables. These policies are still only one layer: application mutations must also validate the current user on the server and use the user's Supabase session rather than a service-role key.

## Apply and test locally

Install the Supabase CLI and a Docker-compatible runtime, then run from the repository root:

```powershell
supabase init # first time only: create CLI config; retain existing migration files
supabase start
supabase db reset
supabase test db
```

`supabase db reset` recreates the local database and applies `supabase/migrations`. `supabase test db` runs the pgTAP tests in `supabase/tests` inside a transaction. The tests cover published/draft reads, owner writes, cross-user denials, anonymous denial, immutable ownership metadata, profile ownership and idempotent legacy source IDs.

To apply to a linked remote project after reviewing the generated diff:

```powershell
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db diff --linked
supabase db push --linked
```

Do not place database passwords or service-role keys in this repository. The application needs only the project URL and publishable/anon key; server-side operations in this phase continue to use the signed-in user's session so RLS remains active.

## Existing `proof-v1` data

The migration does not read, overwrite or delete localStorage. A later, user-initiated importer should:

1. Require login and explicit consent.
2. Read only the signed-in browser's `proof-v1.ideas` array.
3. Send each original local ID as `legacy_source_id` while the database assigns `author_id` from `auth.uid()`.
4. Insert with conflict-ignore/skip on `(author_id, legacy_source_id)`; never rewrite the existing row or ownership. Do not use a generic conflict-update upsert, because source metadata is immutable.
5. Leave localStorage untouched until the user separately chooses to remove it.

This plan avoids automatic ownership claims and prevents duplicate creation when a browser retries an import.
