begin;

create table public.idea_review_quality (
  review_id uuid not null references public.idea_reviews(id) on delete restrict,
  idea_id uuid not null references public.ideas(id) on delete restrict,
  idea_version integer not null check (idea_version > 0),
  edit_count smallint not null check (edit_count between 0 and 3),
  status text not null default 'pending' check (status in ('pending','running','failed','completed')),
  claim_token uuid,
  retry_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 5),
  specificity smallint check (specificity between 0 and 25),
  reasoning smallint check (reasoning between 0 and 30),
  usefulness smallint check (usefulness between 0 and 35),
  relevance smallint check (relevance between 0 and 10),
  total smallint generated always as (specificity + reasoning + usefulness + relevance) stored,
  explanation text check (length(btrim(explanation)) between 1 and 800),
  model text,
  rubric_version integer not null default 1,
  completed_at timestamptz,
  primary key (review_id, idea_version, edit_count),
  check ((status = 'running') = (claim_token is not null)),
  check (
    (status = 'completed' and num_nonnulls(specificity,reasoning,usefulness,relevance,explanation,model,completed_at) = 7)
    or (status <> 'completed' and num_nonnulls(specificity,reasoning,usefulness,relevance,explanation,model,completed_at) = 0)
  )
);
create index idea_review_quality_idea_idx on public.idea_review_quality (idea_id);

alter table public.idea_review_quality enable row level security;
alter table public.idea_review_quality force row level security;
revoke all on public.idea_review_quality from public, anon, authenticated, service_role;
grant select (review_id, idea_id, idea_version, edit_count, status,
  specificity, reasoning, usefulness, relevance, total, explanation, attempts)
  on public.idea_review_quality to anon, authenticated;
grant select, update on public.idea_review_quality to service_role;
create policy read_current_review_quality on public.idea_review_quality
  for select to anon, authenticated using (exists (
    select 1 from public.idea_reviews r join public.ideas i on i.id = r.idea_id
    where r.id = review_id and r.idea_id = idea_review_quality.idea_id
      and r.idea_version = idea_review_quality.idea_version
      and r.edit_count = idea_review_quality.edit_count
      and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published'
      and i.current_version = r.idea_version
      and (idea_review_quality.status = 'completed' or r.author_id = (select auth.uid()))
  ));

create function proof_private.enqueue_review_quality()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is null
    and not exists (select 1 from public.idea_samples s where s.idea_id = new.idea_id)
  then
    insert into public.idea_review_quality (review_id,idea_id,idea_version,edit_count)
    values (new.id,new.idea_id,new.idea_version,new.edit_count)
    on conflict (review_id,idea_version,edit_count) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function proof_private.enqueue_review_quality() from public, anon, authenticated;
create trigger enqueue_review_quality after insert or update on public.idea_reviews
  for each row execute function proof_private.enqueue_review_quality();

-- The service uses only these RPCs. A lease expires after an interrupted invocation.
create function public.claim_review_quality(target_idea uuid, target_review uuid, reviewer uuid, target_edit smallint)
returns table (idea_version integer, edit_count smallint, claim_token uuid,
  title text, problem text, solution text, good text, improve text)
language sql volatile security invoker set search_path = '' as $$
  update public.idea_review_quality q
    set status = 'running', claim_token = gen_random_uuid(),
        attempts = q.attempts + 1, retry_at = now() + interval '2 minutes'
  from public.idea_reviews r join public.ideas i on i.id = r.idea_id
  where r.id = target_review and r.author_id = reviewer and i.id = target_idea
    and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published'
    and i.current_version = r.idea_version and r.edit_count = target_edit
    and q.review_id = r.id and q.idea_version = r.idea_version and q.edit_count = r.edit_count
    and q.status <> 'completed' and q.retry_at <= now() and q.attempts < 5
    and not exists (select 1 from public.idea_samples s where s.idea_id = i.id)
  returning q.idea_version,q.edit_count,q.claim_token,i.title,i.problem,i.solution,r.good,r.improve;
$$;
revoke all on function public.claim_review_quality(uuid,uuid,uuid,smallint) from public, anon, authenticated;
grant execute on function public.claim_review_quality(uuid,uuid,uuid,smallint) to service_role;

create function public.finish_review_quality(target_review uuid, target_version integer,
  target_edit smallint, lease uuid, result jsonb, model_name text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.idea_reviews r join public.ideas i on i.id = r.idea_id
    where r.id = target_review and r.idea_version = target_version and r.edit_count = target_edit
      and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published'
      and i.current_version = r.idea_version
      and not exists (select 1 from public.idea_samples s where s.idea_id = i.id)
    for share of r,i
  ) then return false; end if;

  update public.idea_review_quality
    set status = case when result is null then 'failed' else 'completed' end,
        claim_token = null, retry_at = now() + interval '1 minute',
        specificity = (result->>'specificity')::smallint,
        reasoning = (result->>'reasoning')::smallint,
        usefulness = (result->>'usefulness')::smallint,
        relevance = (result->>'relevance')::smallint,
        explanation = result->>'explanation',
        model = case when result is not null then model_name end,
        completed_at = case when result is not null then now() end
  where review_id = target_review and idea_version = target_version and edit_count = target_edit
    and status = 'running' and claim_token = lease;
  return found;
end;
$$;
revoke all on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text) to service_role;

commit;
