begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(31);

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
values
('00000000-0000-0000-0000-000000000000','61111111-1111-4111-8111-111111111111','authenticated','authenticated','quality-a@proof.test','',now(),'{}',now(),now()),
('00000000-0000-0000-0000-000000000000','62222222-2222-4222-8222-222222222222','authenticated','authenticated','quality-b@proof.test','',now(),'{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','61111111-1111-4111-8111-111111111111',true);
select set_config('test.idea', public.write_idea_v2(null,null,
  '{"title":"품질 분석 검증용 아이디어","problem":"연결과 수정본 처리를 검증할 충분히 구체적인 문제입니다.","solution":"DB의 분석 작업과 상태를 확인하는 테스트입니다.","category":"생산성","visibility":"published","summary":"품질 분석 SQL 전용 테스트","target_audience":"SQL 회귀 테스트 전용 사용자","development_stage":"아이디어 구상"}',
  'minor','최초 등록')::text,true);
select set_config('request.jwt.claim.sub','62222222-2222-4222-8222-222222222222',true);
insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
values (current_setting('test.idea')::uuid,'필요함','가격에 따라 고려',0,'사용 맥락과 제약이 명확하게 설명됐습니다.','검증 대상을 한 가지로 좁혀보면 좋겠습니다.',false);
select set_config('test.review',(select id::text from public.idea_reviews where idea_id=current_setting('test.idea')::uuid),true);
select is((select count(*) from public.idea_review_quality where review_id=current_setting('test.review')::uuid),0::bigint,'unauthorized pending job is hidden from members');
select ok(not has_function_privilege('authenticated','public.authorize_review_quality(uuid,uuid,uuid,smallint)','EXECUTE'),'member cannot authorize dispatch');
select ok(not has_function_privilege('authenticated','public.finish_review_quality(uuid,integer,smallint,uuid,jsonb,text,text,integer,integer)','EXECUTE'),'member cannot set result');
select ok(not has_column_privilege('authenticated','public.idea_review_quality','claim_token','SELECT'),'lease token is private');

insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
select s.idea_id,'필요함','가격에 따라 고려',0,'사용 맥락과 제약이 명확하게 설명됐습니다.','검증 대상을 한 가지로 좁혀보면 좋겠습니다.',false
from public.idea_samples s where s.allow_reviews order by s.idea_id limit 1;
select is((select count(*) from public.idea_review_quality where idea_id<>current_setting('test.idea')::uuid),0::bigint,'practice review excluded');

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select is((select count(*) from public.idea_review_quality where review_id=current_setting('test.review')::uuid),0::bigint,'pending status private');

set local role service_role;
select is((select status from public.idea_review_quality where review_id=current_setting('test.review')::uuid),'pending','review and unauthorized job committed together');
select is((select count(*) from public.claim_review_quality()),0::bigint,'activation and a scheduled tick cannot claim backlog');
select is((select count(*) from public.claim_review_quality(current_setting('test.idea')::uuid,
  current_setting('test.review')::uuid,'62222222-2222-4222-8222-222222222222',0::smallint)),0::bigint,'manual retry cannot authorize backlog');
select ok(public.authorize_review_quality(current_setting('test.idea')::uuid,current_setting('test.review')::uuid,
  '62222222-2222-4222-8222-222222222222',0::smallint),'server can authorize fresh revision');
select set_config('test.token',claim_token::text,true) from public.claim_review_quality(current_setting('test.idea')::uuid,
  current_setting('test.review')::uuid,'62222222-2222-4222-8222-222222222222',0::smallint);
select is((select count(*) from public.claim_review_quality(current_setting('test.idea')::uuid,
  current_setting('test.review')::uuid,'62222222-2222-4222-8222-222222222222',0::smallint)),0::bigint,'second worker cannot claim a live lease');
select ok(public.finish_review_quality(current_setting('test.review')::uuid,1,0::smallint,current_setting('test.token')::uuid,null,'fixture','capacity',503,120),'provider failure persists');
select is((select status from public.idea_review_quality where review_id=current_setting('test.review')::uuid),'failed','failed result retained for retry');
select is((select failure_code from public.idea_review_quality where review_id=current_setting('test.review')::uuid),'capacity','503 category retained');
select ok((select next_at >= now()+interval '119 seconds' from public.idea_review_quality_dispatch),'capacity cooldown shared by workers');
select is((select count(*) from public.claim_review_quality()),0::bigint,'scheduled worker respects global cooldown');
update public.idea_review_quality_dispatch set next_at=now();
select is((select count(*) from public.claim_review_quality()),0::bigint,'scheduled worker respects individual retry time');
update public.idea_review_quality set retry_at=now() where review_id=current_setting('test.review')::uuid;
select set_config('test.token',claim_token::text,true) from public.claim_review_quality();
select ok(public.finish_review_quality(current_setting('test.review')::uuid,1,0::smallint,current_setting('test.token')::uuid,
  '{"specificity":10,"reasoning":25,"usefulness":30,"relevance":10,"explanation":"테스트 채점 결과입니다."}','fixture'),'retry completes current version');

set local role anon;
select is((select total::integer from public.idea_review_quality where review_id=current_setting('test.review')::uuid),75,'database derives public total');
set local role authenticated;
select set_config('request.jwt.claim.sub','62222222-2222-4222-8222-222222222222',true);
update public.idea_reviews set good='수정된 평가의 구체적인 관찰 결과를 정리했습니다.' where id=current_setting('test.review')::uuid;
select is((select count(*) from public.idea_review_quality where review_id=current_setting('test.review')::uuid),0::bigint,'edit hides superseded score and requires fresh authorization');

set local role service_role;
select public.authorize_review_quality(current_setting('test.idea')::uuid,current_setting('test.review')::uuid,
  '62222222-2222-4222-8222-222222222222',1::smallint);
update public.idea_review_quality_dispatch set next_at=now();
select set_config('test.old_lease',claim_token::text,true) from public.claim_review_quality();
update public.idea_review_quality set retry_at=now()-interval '1 second' where review_id=current_setting('test.review')::uuid and edit_count=1;
update public.idea_review_quality_dispatch set next_at=now();
select set_config('test.token',claim_token::text,true) from public.claim_review_quality();
select isnt(current_setting('test.token'),current_setting('test.old_lease'),'expired lease automatically replaced');
select ok(not public.finish_review_quality(current_setting('test.review')::uuid,1,1::smallint,current_setting('test.old_lease')::uuid,null,'fixture'),'old lease cannot write');
select ok(public.finish_review_quality(current_setting('test.review')::uuid,1,1::smallint,current_setting('test.token')::uuid,null,'fixture','schema',null,60),'invalid JSON retained as terminal');
select is((select status from public.idea_review_quality where review_id=current_setting('test.review')::uuid and edit_count=1),'blocked','schema error blocks instead of scoring');
reset role;
select ok(not has_schema_privilege('service_role','proof_private','USAGE') and not has_function_privilege('service_role','proof_private.requeue_review_quality(uuid,integer,smallint)','EXECUTE'),'worker cannot reset exhausted attempts');
select ok(proof_private.requeue_review_quality(current_setting('test.review')::uuid,1,1::smallint),'operator can reopen blocked current revision');
set local role service_role;
update public.idea_review_quality_dispatch set next_at=now();
select set_config('test.token',claim_token::text,true) from public.claim_review_quality();
update public.idea_review_quality set retry_at=now()-interval '1 second',attempts=5 where review_id=current_setting('test.review')::uuid and edit_count=1;
update public.idea_review_quality_dispatch set next_at=now();
select count(*) from public.claim_review_quality();
select is((select failure_code from public.idea_review_quality where review_id=current_setting('test.review')::uuid and edit_count=1),'lease_expired','crashed fifth attempt becomes operator-visible');
reset role;
select proof_private.requeue_review_quality(current_setting('test.review')::uuid,1,1::smallint);
set local role service_role;
select set_config('test.token',claim_token::text,true) from public.claim_review_quality();
set local role authenticated;
update public.idea_reviews set deleted_at=now() where id=current_setting('test.review')::uuid;
select is((select count(*) from public.idea_review_quality where review_id=current_setting('test.review')::uuid),0::bigint,'deleted review scores inaccessible');
set local role service_role;
select ok(not public.finish_review_quality(current_setting('test.review')::uuid,1,1::smallint,current_setting('test.token')::uuid,
  '{"specificity":20,"reasoning":25,"usefulness":30,"relevance":10,"explanation":"삭제 뒤 완료된 결과입니다."}','fixture'),'stale worker cannot publish a score after deletion');
-- PostgREST loads pg_safeupdate, which rejects UPDATE without WHERE (it cannot be LOADed here).
select ok(not exists (select 1 from pg_proc p
  cross join lateral regexp_matches(p.prosrc,'update\s+public\.idea_review_quality_dispatch[^;]*;','gi') m
  where p.proname in ('claim_review_quality','finish_review_quality') and m[1] !~* '\mwhere\M'),
  'worker RPCs never update the pacing row without WHERE');
select is((select count(*) from public.idea_review_quality_dispatch),1::bigint,'pacing row exists');
reset role;
select * from finish();
rollback;
