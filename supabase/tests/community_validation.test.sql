begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.validation_user(n integer) returns uuid language sql immutable as $$
  select ('86000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;

create function pg_temp.validation_idea(n integer) returns uuid language sql immutable as $$
  select ('86400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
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
  'validation-'||n||'@proof.test','',now(),jsonb_build_object('display_name','Validation fixture '||n),now(),now()
from generate_series(1,103) n;

select set_config('request.jwt.claim.sub',pg_temp.validation_user(1)::text,true);
insert into public.ideas(id,title,problem,solution,category,visibility)
select pg_temp.validation_idea(n),'커뮤니티 검증 테스트 IDEA '||n,'사용자가 겪는 구체적인 문제를 검증합니다.',
  '실제 평가 집계와 기준을 점검하기 위한 테스트입니다.','생산성',
  case when n=4 then 'draft' else 'published' end
from generate_series(1,5) n;
insert into public.idea_samples(idea_id,slug,summary,target_audience,development_stage,allow_reviews)
values(pg_temp.validation_idea(3),'validation-practice-fixture','공식 샘플 평가 제외 검증','샘플 체험 검증용 사용자','아이디어 구상',true);
update public.ideas set deleted_at=now() where id=pg_temp.validation_idea(5);
create function pg_temp.validation_metric(n integer, field text) returns text language sql stable as $$
  select to_jsonb(v)->>field from public.idea_community_validation v where v.idea_id=pg_temp.validation_idea(n)
$$;

select plan(48);

-- These cases cover the full rule with the AI quality gate switched on.
update proof_private.validation_settings set require_quality = true;
-- Badge issuance is covered by ai_quality_badges.test.sql; these cases keep it off.
update proof_private.validation_settings set issue_badges = false;

set local role authenticated;
select pg_temp.write_validation_review(1,actor,true) from generate_series(2,15) actor;
select is(pg_temp.validation_metric(1,'reviewers')::integer,14,'exactly fourteen distinct accounts are insufficient');
select is(pg_temp.validation_metric(1,'status'),'collecting_reviews','fourteen reviewers keep the IDEA in collection');
select is(pg_temp.validation_metric(1,'reason'),'insufficient_reviewers','collection explains the minimum count');
select is(pg_temp.validation_metric(1,'purchase_percent')::numeric,100::numeric,'positive intent uses all eligible reviewers');
select pg_temp.write_validation_review(1,16,true);
select is(pg_temp.validation_metric(1,'reviewers')::integer,15,'the fifteenth distinct account satisfies the count');
select is(pg_temp.validation_metric(1,'status'),'quality_pending','enough reviewers and intent still require quality evidence');
select is(pg_temp.validation_metric(1,'reason'),'quality_unscored','quality condition explains missing scores');
select is(pg_temp.validation_metric(1,'quality_percent'),null::text,'unscored aggregate does not report zero percent');
select is(pg_temp.validation_metric(1,'badge_awarded')::boolean,false,'no badge is issued with missing score data');
select throws_ok($$select pg_temp.write_validation_review(1,16,true)$$,'23505',null,'one account cannot post a duplicate review for this version');
select is(pg_temp.validation_metric(1,'reviewers')::integer,15,'duplicate attempt leaves the aggregate unchanged');
select pg_temp.write_validation_review(3,2,true);
select is((select count(*) from public.idea_review_summary(pg_temp.validation_idea(3))),1::bigint,'official sample still accepts and displays trial reviews');
select is(pg_temp.validation_metric(3,'status'),'sample_excluded','official samples are outside actual validation');
select is(pg_temp.validation_metric(3,'reason'),'sample_practice','sample state explains its practice role');
select is(pg_temp.validation_metric(3,'reviewers')::integer,0,'official sample practice contributes zero actual reviewers');
select is(pg_temp.validation_metric(3,'badge_awarded')::boolean,false,'official sample can never issue a badge');

select pg_temp.write_validation_review(2,actor,actor<=40) from generate_series(2,101) actor;
reset role;
select pg_temp.set_validation_quality(2,actor,0::smallint,actor<=60) from generate_series(2,101) actor;
select is(pg_temp.validation_metric(2,'reviewers')::integer,100,'boundary fixture has one hundred eligible voters');
select is(pg_temp.validation_metric(2,'scored_reviews')::integer,100,'all valid reviews have current completed results');
select is(pg_temp.validation_metric(2,'high_quality_reviews')::integer,59,'exactly seventy-five counts as high quality; seventy-four does not');
select is(pg_temp.validation_metric(2,'quality_percent')::numeric,59::numeric,'fifty-nine out of one hundred is exactly 59%');
select is(pg_temp.validation_metric(2,'purchase_percent')::numeric,39::numeric,'thirty-nine positive votes are exactly 39%');
select is(pg_temp.validation_metric(2,'status'),'criteria_not_met','39% positive and 59% high quality cannot satisfy criteria');

set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.validation_user(41)::text,true);
update public.idea_reviews set purchase='구매/사용할 생각 있음'
 where idea_id=pg_temp.validation_idea(2) and author_id=pg_temp.validation_user(41);
reset role;
select is(pg_temp.validation_metric(2,'purchase_percent')::numeric,40::numeric,'fortieth positive voter crosses the exact 40% boundary');
select is(pg_temp.validation_metric(2,'scored_reviews')::integer,99,'an edit immediately excludes its older completed score');
select is(pg_temp.validation_metric(2,'quality_percent'),null::text,'mixed completed and unscored reviews remain pending');
select is(pg_temp.validation_metric(2,'reviewers')::integer,100,'the unscored current review is retained in the voter denominator');
select pg_temp.set_validation_quality(2,41,0::smallint,true);
select is(pg_temp.validation_metric(2,'scored_reviews')::integer,99,'late completion on an older edit cannot become current');
select pg_temp.set_validation_quality(2,41,1::smallint,true);
select is(pg_temp.validation_metric(2,'quality_percent')::numeric,59::numeric,'completing the current edit restores the exact 59% result');
select is(pg_temp.validation_metric(2,'reason'),'high_quality_below_target','59% fails independently once positive intent reaches 40%');
select pg_temp.set_validation_quality(2,61,0::smallint,true);
select is(pg_temp.validation_metric(2,'quality_percent')::numeric,60::numeric,'the sixtieth high-quality review crosses the exact 60% boundary');
select is(pg_temp.validation_metric(2,'status'),'criteria_met','all three inclusive thresholds can be demonstrated with synthetic evidence');
select is(pg_temp.validation_metric(2,'badge_awarded')::boolean,false,'issuance remains disabled even when evidence meets the thresholds');
update public.reward_rep_totals set rep=2000 where recipient_id=pg_temp.validation_user(101);
select is(pg_temp.validation_metric(2,'purchase_percent')::numeric,40::numeric,'one Master-tier opponent still has exactly one unweighted vote');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.validation_user(40)::text,true);
update public.idea_reviews set purchase='가격에 따라 고려'
 where idea_id=pg_temp.validation_idea(2) and author_id=pg_temp.validation_user(40);
reset role;
select pg_temp.set_validation_quality(2,40,1::smallint,true);
select is(pg_temp.validation_metric(2,'purchase_percent')::numeric,39::numeric,'positive intent returns to exactly 39% after an edit');
select is(pg_temp.validation_metric(2,'quality_percent')::numeric,60::numeric,'quality still meets 60% with the newly completed edit');
select is(pg_temp.validation_metric(2,'reason'),'positive_intent_below_target','39% intent independently blocks meeting the criteria');

insert into proof_private.idea_community_review_invalidations(review_id,reason)
select id,'운영 검토에서 무효 판정한 테스트 평가' from public.idea_reviews
where idea_id=pg_temp.validation_idea(1) and author_id=pg_temp.validation_user(16);
select is(pg_temp.validation_metric(1,'reviewers')::integer,14,'an operator invalidation removes the current voter');
delete from proof_private.idea_community_review_invalidations x using public.idea_reviews r
where x.review_id=r.id and r.idea_id=pg_temp.validation_idea(1) and r.author_id=pg_temp.validation_user(16);
select is(pg_temp.validation_metric(1,'reviewers')::integer,15,'restoring validity immediately restores the voter');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.validation_user(16)::text,true);
update public.idea_reviews set deleted_at=now()
 where idea_id=pg_temp.validation_idea(1) and author_id=pg_temp.validation_user(16);
reset role;
select is(pg_temp.validation_metric(1,'reviewers')::integer,14,'a soft-deleted review no longer contributes');

insert into proof_private.idea_community_rechecks(idea_id,idea_version,hold_reason,last_verified_at)
values (pg_temp.validation_idea(2),1,'suspected_manipulation',now()-interval '3 days');
select is(pg_temp.validation_metric(2,'status'),'reverification','a scoped manipulation hold expresses reverification');
select is(pg_temp.validation_metric(2,'benefits_held')::boolean,true,'a scoped hold suppresses benefits without imposing a penalty');
select ok(pg_temp.validation_metric(2,'recheck_due_at')::timestamptz=now()+interval '648 hours',
  'review history prepares an exact 30-day due timestamp');
update proof_private.idea_community_rechecks set hold_reason=null,last_verified_at=now()-interval '721 hours'
where idea_id=pg_temp.validation_idea(2) and idea_version=1;
select is(pg_temp.validation_metric(2,'reason'),'scheduled_recheck','a due current review is shown without enabling a scheduler');
update public.ideas set current_version=2 where id=pg_temp.validation_idea(2);
select is(pg_temp.validation_metric(2,'idea_version')::integer,2,'the read projection switches to the new IDEA version');
select is(pg_temp.validation_metric(2,'reviewers')::integer,0,'reviews from the old IDEA version do not contribute');
select is(pg_temp.validation_metric(2,'benefits_held')::boolean,false,'the old scoped hold does not overwrite the current version');

set local role anon;
select ok(pg_temp.validation_metric(1,'reviewers') is not null and pg_temp.validation_metric(4,'reviewers') is null
  and pg_temp.validation_metric(5,'reviewers') is null,'anonymous aggregate reads include public IDEA only, excluding draft and deleted');
reset role;
select ok(not has_table_privilege('authenticated','proof_private.idea_community_review_invalidations','INSERT')
  and not has_table_privilege('authenticated','proof_private.idea_community_rechecks','INSERT')
  and not has_table_privilege('authenticated','public.idea_community_validation','UPDATE'),
  'members cannot mutate validity, holds or public aggregates');

select * from finish();
rollback;
