begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- PostgREST requests run with pg_safeupdate, which rejects UPDATE without WHERE.
-- claim/finish updated the singleton pacing row without one, so every worker call
-- failed with HTTP 400 once scoring was switched on. The pacing row itself was also
-- missing in production, which silently disabled the 30-second spacing.

insert into public.idea_review_quality_dispatch (singleton, next_at)
values (true, now())
on conflict (singleton) do nothing;

create or replace function public.claim_review_quality(target_idea uuid default null, target_review uuid default null,
  reviewer uuid default null, target_edit smallint default null)
returns table (review_id uuid, idea_version integer, edit_count smallint, claim_token uuid, attempts integer,
  title text, problem text, solution text, good text, improve text)
language plpgsql volatile security invoker set search_path = '' as $$
declare
  allowed_at timestamptz;
  job public.idea_review_quality%rowtype;
begin
  select d.next_at into allowed_at from public.idea_review_quality_dispatch d where d.singleton for update;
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

  update public.idea_review_quality_dispatch d set next_at=clock_timestamp()+interval '30 seconds' where d.singleton;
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

create or replace function public.finish_review_quality(target_review uuid, target_version integer,
  target_edit smallint, lease uuid, result jsonb, model_name text,
  failure text default 'transport', http_status integer default null, delay_seconds integer default 60)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  transient boolean := failure in ('capacity','rate_limit','timeout','transport','upstream');
  delay integer := greatest(30,least(coalesce(delay_seconds,60),3600));
begin
  perform 1 from public.idea_review_quality_dispatch d where d.singleton for update;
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
    update public.idea_review_quality_dispatch d
    set next_at=greatest(d.next_at,clock_timestamp()+make_interval(secs=>case when failure='auth' then 900 else delay end))
    where d.singleton;
  end if;
  return true;
end;
$$;

-- create or replace keeps existing grants; restate them so the intent is explicit.
revoke all on function public.claim_review_quality(uuid,uuid,uuid,smallint) from public, anon, authenticated;
grant execute on function public.claim_review_quality(uuid,uuid,uuid,smallint) to service_role;
revoke all on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text,text,integer,integer) to service_role;

commit;
