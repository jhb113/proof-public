begin;

create table public.idea_review_quality (
  review_id uuid not null references public.idea_reviews(id) on delete restrict,
  idea_id uuid not null references public.ideas(id) on delete restrict,
  idea_version integer not null check (idea_version > 0),
  edit_count smallint not null check (edit_count between 0 and 3),
  status text not null default 'pending' check (status in ('pending','running','failed','blocked','completed')),
  claim_token uuid,
  retry_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 5),
  dispatch_authorized_at timestamptz,
  failure_code text check (failure_code in ('capacity','rate_limit','auth','schema','timeout','transport','upstream','request','lease_expired')),
  failure_http_status integer check (failure_http_status between 400 and 599),
  failed_at timestamptz,
  operator_requeues integer not null default 0,
  last_requeued_at timestamptz,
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
      and idea_review_quality.dispatch_authorized_at is not null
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

-- The server calls this only for the revision returned by a fresh, enabled
-- submission. A later worker tick or manual retry never grants authorization.
create function public.authorize_review_quality(target_idea uuid, target_review uuid, reviewer uuid, target_edit smallint)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.idea_review_quality q set dispatch_authorized_at=clock_timestamp()
  from public.idea_reviews r join public.ideas i on i.id=r.idea_id
  where q.review_id=target_review and q.idea_id=target_idea and q.edit_count=target_edit
    and q.dispatch_authorized_at is null and q.status='pending' and q.attempts=0
    and r.id=q.review_id and r.author_id=reviewer and r.edit_count=q.edit_count and r.idea_version=q.idea_version
    and i.id=q.idea_id and i.current_version=r.idea_version and i.visibility='published'
    and r.deleted_at is null and i.deleted_at is null
    and not exists (select 1 from public.idea_samples s where s.idea_id=i.id);
  return found;
end;
$$;
revoke all on function public.authorize_review_quality(uuid,uuid,uuid,smallint) from public,anon,authenticated;
grant execute on function public.authorize_review_quality(uuid,uuid,uuid,smallint) to service_role;

-- All entry points share one pacing row across serverless invocations.
create table public.idea_review_quality_dispatch (
  singleton boolean primary key default true check (singleton),
  next_at timestamptz not null default now()
);
insert into public.idea_review_quality_dispatch default values;
alter table public.idea_review_quality_dispatch enable row level security;
alter table public.idea_review_quality_dispatch force row level security;
revoke all on public.idea_review_quality_dispatch from public, anon, authenticated, service_role;
grant select,update on public.idea_review_quality_dispatch to service_role;
create index idea_review_quality_due_idx on public.idea_review_quality (retry_at, review_id)
  where dispatch_authorized_at is not null and status in ('pending','running','failed');

create function public.claim_review_quality(target_idea uuid default null, target_review uuid default null,
  reviewer uuid default null, target_edit smallint default null)
returns table (review_id uuid, idea_version integer, edit_count smallint, claim_token uuid, attempts integer,
  title text, problem text, solution text, good text, improve text)
language plpgsql volatile security invoker set search_path = '' as $$
declare
  allowed_at timestamptz;
  job public.idea_review_quality%rowtype;
begin
  select d.next_at into allowed_at from public.idea_review_quality_dispatch d for update;
  if allowed_at > clock_timestamp() then return; end if;

  update public.idea_review_quality q
  set status='blocked', claim_token=null, failure_code='lease_expired', failure_http_status=null, failed_at=now()
  where q.status='running' and q.retry_at<=now() and q.attempts>=5;

  select q.* into job from public.idea_review_quality q
  join public.idea_reviews r on r.id=q.review_id and r.idea_version=q.idea_version and r.edit_count=q.edit_count
  join public.ideas i on i.id=r.idea_id and i.current_version=r.idea_version
  where q.dispatch_authorized_at is not null and q.status in ('pending','failed','running') and q.retry_at<=now() and q.attempts<5
    and r.deleted_at is null and i.deleted_at is null and i.visibility='published'
    and not exists (select 1 from public.idea_samples s where s.idea_id=i.id)
    and (target_review is null or (r.id=target_review and i.id=target_idea and r.author_id=reviewer and r.edit_count=target_edit))
  order by q.retry_at,q.review_id limit 1 for update of q skip locked;
  if not found then return; end if;

  update public.idea_review_quality_dispatch set next_at=clock_timestamp()+interval '30 seconds';
  return query
    update public.idea_review_quality q
    set status='running', claim_token=gen_random_uuid(), attempts=q.attempts+1, retry_at=now()+interval '2 minutes'
    from public.idea_reviews r join public.ideas i on i.id=r.idea_id
    where q.review_id=job.review_id and q.idea_version=job.idea_version and q.edit_count=job.edit_count
      and r.id=q.review_id and r.idea_version=q.idea_version and r.edit_count=q.edit_count
      and r.deleted_at is null and i.deleted_at is null and i.visibility='published' and i.current_version=r.idea_version
    returning q.review_id,q.idea_version,q.edit_count,q.claim_token,q.attempts,i.title,i.problem,i.solution,r.good,r.improve;
end;
$$;
revoke all on function public.claim_review_quality(uuid,uuid,uuid,smallint) from public, anon, authenticated;
grant execute on function public.claim_review_quality(uuid,uuid,uuid,smallint) to service_role;

create function public.finish_review_quality(target_review uuid, target_version integer,
  target_edit smallint, lease uuid, result jsonb, model_name text,
  failure text default 'transport', http_status integer default null, delay_seconds integer default 60)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  transient boolean := failure in ('capacity','rate_limit','timeout','transport','upstream');
  delay integer := greatest(30,least(coalesce(delay_seconds,60),3600));
begin
  perform 1 from public.idea_review_quality_dispatch for update;
  if not exists (
    select 1 from public.idea_reviews r join public.ideas i on i.id = r.idea_id
    where r.id = target_review and r.idea_version = target_version and r.edit_count = target_edit
      and r.deleted_at is null and i.deleted_at is null and i.visibility = 'published'
      and i.current_version = r.idea_version
      and not exists (select 1 from public.idea_samples s where s.idea_id = i.id)
    for share of r,i
  ) then return false; end if;

  update public.idea_review_quality q
  set status=case when result is not null then 'completed' when transient and q.attempts<5 then 'failed' else 'blocked' end,
      claim_token=null, retry_at=now()+make_interval(secs=>delay),
      failure_code=case when result is null then failure end,
      failure_http_status=case when result is null then http_status end,
      failed_at=case when result is null then now() end,
      specificity=(result->>'specificity')::smallint, reasoning=(result->>'reasoning')::smallint,
      usefulness=(result->>'usefulness')::smallint, relevance=(result->>'relevance')::smallint,
      explanation=result->>'explanation',
      model=case when result is not null then model_name end,
      completed_at=case when result is not null then now() end
  where q.review_id=target_review and q.idea_version=target_version and q.edit_count=target_edit
    and q.dispatch_authorized_at is not null and q.status='running' and q.claim_token=lease and q.retry_at>now();
  if not found then return false; end if;
  if result is null and failure in ('capacity','rate_limit','auth') then
    update public.idea_review_quality_dispatch
    set next_at=greatest(next_at,clock_timestamp()+make_interval(secs=>case when failure='auth' then 900 else delay end));
  end if;
  return true;
end;
$$;
revoke all on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text,text,integer,integer) to service_role;

-- Operator only. Re-check current publication and revision before reopening a blocked job.
create function proof_private.requeue_review_quality(target_review uuid, target_version integer, target_edit smallint)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.idea_review_quality q set status='pending', attempts=0, retry_at=now(),
    operator_requeues=q.operator_requeues+1, last_requeued_at=now()
  from public.idea_reviews r join public.ideas i on i.id=r.idea_id
  where q.review_id=target_review and q.idea_version=target_version and q.edit_count=target_edit
    and q.dispatch_authorized_at is not null and q.status='blocked' and r.id=q.review_id and r.idea_version=q.idea_version and r.edit_count=q.edit_count
    and i.current_version=r.idea_version and i.visibility='published' and r.deleted_at is null and i.deleted_at is null
    and not exists (select 1 from public.idea_samples s where s.idea_id=i.id);
  return found;
end;
$$;
revoke all on function proof_private.requeue_review_quality(uuid,integer,smallint) from public, anon, authenticated, service_role;

commit;
