begin;

create table public.idea_samples (
  idea_id uuid primary key references public.ideas(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z][a-z0-9-]{2,63}$'),
  summary text not null check (char_length(btrim(summary)) between 5 and 160),
  target_audience text not null check (char_length(btrim(target_audience)) between 5 and 400),
  development_stage text not null check (development_stage in ('아이디어 구상','설계·디자인','프로토타입 제작','MVP·베타 테스트','제품·서비스 출시')),
  allow_reviews boolean not null default false
);

alter table public.idea_samples enable row level security;
alter table public.idea_samples force row level security;
revoke all on public.idea_samples from public, anon, authenticated;
grant select on public.idea_samples to anon, authenticated;
create policy sample_visible_with_idea on public.idea_samples for select to anon, authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id));

create policy sample_review_policy on public.idea_reviews as restrictive for insert to authenticated
  with check (not exists (
    select 1 from public.idea_samples s where s.idea_id = idea_reviews.idea_id and not s.allow_reviews
  ));

commit;
