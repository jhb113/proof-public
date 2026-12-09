begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.validation_user(n integer) returns uuid language sql immutable as $$
  select ('87000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;

create function pg_temp.validation_idea(n integer) returns uuid language sql immutable as $$
  select ('87400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;

create function pg_temp.write_validation_review(n integer, actor integer, positive boolean)
returns uuid language plpgsql as $$
declare review_id uuid;
begin
  perform set_config('request.jwt.claim.sub',pg_temp.validation_user(actor)::text,true);
  insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
  values (pg_temp.validation_idea(n),'필요함',
    case when positive then '구매/사용할 생각 있음' else '가격에 따라 고려' end,0,
    '사용 흐름과 문제를 확인했습니다.','구체적인 조건을 추가해 주세요.',false)
  returning id into review_id;
  return review_id;
end
$$;

-- Locally complete already-enqueued rows using the same rubric boundaries as the worker.
-- These scores are fixture data. They never invoke an external model.
create function pg_temp.set_validation_quality(n integer, actor integer, revision smallint, high_score boolean)
returns void language sql as $$
  update public.idea_review_quality q set status='completed',dispatch_authorized_at=now(),
    specificity=20,reasoning=25,usefulness=case when high_score then 25 else 24 end,relevance=5,
    explanation='검증 전용 합성 점수입니다.',model='validation-fixture',completed_at=now()
  from public.idea_reviews r
  where q.review_id=r.id and r.idea_id=pg_temp.validation_idea(n)
    and r.author_id=pg_temp.validation_user(actor) and q.edit_count=revision and q.idea_version=1
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.validation_user(n),'authenticated','authenticated',
  'optional-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Validation fixture '||n),now(),now()
from generate_series(1,40) n;

select set_config('request.jwt.claim.sub',pg_temp.validation_user(1)::text,true);
insert into public.ideas(id,title,problem,solution,category,visibility)
select pg_temp.validation_idea(n),'커뮤니티 검증 테스트 IDEA '||n,'사용자가 겪는 구체적인 문제를 검증합니다.',
  '실제 평가 집계와 기준을 점검하기 위한 테스트입니다.','생산성',
  case when n=4 then 'draft' else 'published' end
from generate_series(1,2) n;
create function pg_temp.validation_metric(n integer, field text) returns text language sql stable as $$
  select to_jsonb(v)->>field from public.idea_community_validation v where v.idea_id=pg_temp.validation_idea(n)
$$;

select plan(12);

select is((select require_quality from proof_private.validation_settings),false,'the AI quality gate is off by default');

set local role authenticated;
select pg_temp.write_validation_review(1,actor,true) from generate_series(2,15) actor;
reset role;
select is(pg_temp.validation_metric(1,'status'),'collecting_reviews','fourteen reviewers still collect reviews without the quality gate');

set local role authenticated;
select pg_temp.write_validation_review(1,16,true);
reset role;
select is(pg_temp.validation_metric(1,'reviewers')::integer,15,'fifteen distinct accounts are counted');
select is(pg_temp.validation_metric(1,'status'),'criteria_met','reviewers and positive intent alone meet the criteria while scoring is off');
select is(pg_temp.validation_metric(1,'quality_percent'),null::text,'unscored reviews still never report a quality share');
select is(pg_temp.validation_metric(1,'badge_awarded')::boolean,true,'the badge is awarded once the criteria are met');

set local role authenticated;
select pg_temp.write_validation_review(2,actor,actor<=7) from generate_series(2,16) actor;
reset role;
select is(pg_temp.validation_metric(2,'purchase_percent')::numeric,trunc(6*100/15.0,2),'six of fifteen positive is 40%');
select is(pg_temp.validation_metric(2,'status'),'criteria_met','exactly 40% positive intent meets the criteria');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.validation_user(7)::text,true);
update public.idea_reviews set purchase='가격에 따라 고려' where idea_id=pg_temp.validation_idea(2) and author_id=pg_temp.validation_user(7);
reset role;
select is(pg_temp.validation_metric(2,'reason'),'positive_intent_below_target','below 40% positive intent still blocks the criteria');

update proof_private.validation_settings set require_quality = true;
select is(pg_temp.validation_metric(1,'status'),'quality_pending','switching the gate on restores the quality requirement');
select is(pg_temp.validation_metric(1,'reason'),'quality_unscored','the gate explains missing scores');

select ok(not has_table_privilege('authenticated','proof_private.validation_settings','UPDATE')
  and not has_table_privilege('anon','proof_private.validation_settings','SELECT'),
  'members cannot read or change the validation settings');

select * from finish();
rollback;
