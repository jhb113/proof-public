begin;

create table public.idea_reviews (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  needed text not null check (needed in ('필요함', '잘 모르겠음', '필요하지 않음')),
  purchase text not null check (purchase in ('구매/사용할 생각 있음', '가격에 따라 고려', '사용하지 않을 것 같음')),
  price integer not null check (price between 0 and 100000000),
  good text not null check (char_length(btrim(good)) between (case when deep then 50 else 10 end) and 4000),
  improve text not null check (char_length(btrim(improve)) between (case when deep then 50 else 10 end) and 4000),
  deep boolean not null default false,
  created_at timestamptz not null default now(),
  unique (idea_id, author_id)
);
create index idea_reviews_author_id_idx on public.idea_reviews(author_id);

create table public.idea_review_helpful (
  review_id uuid not null references public.idea_reviews(id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  primary key (review_id, voter_id)
);
create index idea_review_helpful_voter_id_idx on public.idea_review_helpful(voter_id);

alter table public.idea_reviews enable row level security;
alter table public.idea_reviews force row level security;
alter table public.idea_review_helpful enable row level security;
alter table public.idea_review_helpful force row level security;
revoke all on public.idea_reviews, public.idea_review_helpful from public, anon, authenticated;
grant select on public.idea_reviews to anon, authenticated;
grant insert (idea_id, needed, purchase, price, good, improve, deep) on public.idea_reviews to authenticated;
grant select, delete on public.idea_review_helpful to authenticated;
grant insert (review_id) on public.idea_review_helpful to authenticated;

create policy review_read_published on public.idea_reviews for select to anon, authenticated
using (exists (select 1 from public.ideas i where i.id = idea_id and i.visibility = 'published'));
create policy review_write_other_published on public.idea_reviews for insert to authenticated
with check (author_id = (select auth.uid()) and exists (
  select 1 from public.ideas i where i.id = idea_id and i.visibility = 'published' and i.author_id <> (select auth.uid())
));
create policy helpful_read_own on public.idea_review_helpful for select to authenticated
using (voter_id = (select auth.uid()));
create policy helpful_write_other_review on public.idea_review_helpful for insert to authenticated
with check (voter_id = (select auth.uid()) and exists (
  select 1 from public.idea_reviews r where r.id = review_id and r.author_id <> (select auth.uid())
));
create policy helpful_delete_own on public.idea_review_helpful for delete to authenticated
using (voter_id = (select auth.uid()));

-- Publish counts and the caller's own flag, without exposing voter identities.
create function public.idea_review_summary(target_idea uuid)
returns table (
  id uuid, author text, mine boolean, needed text, purchase text,
  price integer, good text, improve text, deep boolean, helpful_count integer, marked boolean
)
language sql stable security definer set search_path = ''
as $$
  select r.id, p.display_name, coalesce(r.author_id = auth.uid(), false),
    r.needed, r.purchase, r.price, r.good, r.improve, r.deep,
    count(h.review_id)::integer, coalesce(bool_or(h.voter_id = auth.uid()), false)
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id and i.visibility = 'published'
  join public.profiles p on p.id = r.author_id
  left join public.idea_review_helpful h on h.review_id = r.id
  where r.idea_id = target_idea
  group by r.id, p.display_name
  order by r.created_at desc, r.id;
$$;
revoke all on function public.idea_review_summary(uuid) from public, anon, authenticated;
grant execute on function public.idea_review_summary(uuid) to anon, authenticated;

-- Invoker RLS filters unpublished ideas and reviews before aggregation.
create function public.idea_review_metrics(target_ideas uuid[])
returns table (idea_id uuid, evaluations integer, positive_votes integer, purchase_votes integer, deep_reviews integer)
language sql stable security invoker set search_path = ''
as $$
  select r.idea_id, count(*)::integer,
    (count(*) filter (where r.needed = '필요함'))::integer,
    (count(*) filter (where r.purchase = '구매/사용할 생각 있음'))::integer,
    (count(*) filter (where r.deep))::integer
  from public.idea_reviews r
  where r.idea_id = any(target_ideas[1:200])
  group by r.idea_id;
$$;
revoke all on function public.idea_review_metrics(uuid[]) from public, anon, authenticated;
grant execute on function public.idea_review_metrics(uuid[]) to anon, authenticated;

create function public.my_review_activity()
returns table (idea_id uuid, good text, helpful_count integer)
language sql stable security definer set search_path = ''
as $$
  select r.idea_id, r.good, count(h.review_id)::integer
  from public.idea_reviews r
  join public.ideas i on i.id = r.idea_id and i.visibility = 'published'
  left join public.idea_review_helpful h on h.review_id = r.id
  where r.author_id = auth.uid()
  group by r.id
  order by r.created_at desc;
$$;
revoke all on function public.my_review_activity() from public, anon, authenticated;
grant execute on function public.my_review_activity() to authenticated;

commit;
