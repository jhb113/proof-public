begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.u(n integer) returns uuid language sql immutable as $$
  select ('89000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.i(n integer) returns uuid language sql immutable as $$
  select ('89400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.review(idea integer, actor integer, positive boolean) returns uuid language plpgsql as $$
declare id uuid;
begin
  perform set_config('request.jwt.claim.sub', pg_temp.u(actor)::text, true);
  insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
  values (pg_temp.i(idea),'필요함',case when positive then '구매/사용할 생각 있음' else '가격에 따라 고려' end,10000,
    '문제 정의가 분명하고 이해하기 쉽습니다.','가격 정보를 조금 더 알려주세요.',false) returning idea_reviews.id into id;
  return id;
end $$;
-- Simulates the worker finishing a job with the given component scores.
create function pg_temp.score(review uuid, usefulness smallint) returns void language sql as $$
  update public.idea_review_quality q set status='completed', dispatch_authorized_at=now(),
    specificity=20, reasoning=25, usefulness=score.usefulness, relevance=5,
    explanation='검증 전용 합성 점수입니다.', model='fixture', completed_at=now()
  where q.review_id=score.review and q.status <> 'completed'
$$;
create function pg_temp.rewards(actor integer, k text) returns integer language sql stable as $$
  select coalesce(sum(rep_delta),0)::integer from public.reward_events where recipient_id=pg_temp.u(actor) and kind=k
$$;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.u(n),'authenticated','authenticated',
  'ai-badge-'||n||'@proof.test','',now(),jsonb_build_object('display_name','AI badge '||n),now(),now()
from generate_series(1,20) n;
select set_config('request.jwt.claim.sub', pg_temp.u(1)::text, true);
insert into public.ideas(id,title,problem,solution,category) values
  (pg_temp.i(1),'AI 품질 보상 검증 아이디어','품질 점수에 따른 보상을 검증해야 합니다.','완료된 점수로 보상을 확인합니다.','생산성'),
  (pg_temp.i(2),'배지 발급 검증 아이디어','검증 기준을 충족하면 배지가 붙어야 합니다.','평가자 수와 구매 의향을 채웁니다.','생산성'),
  (pg_temp.i(3),'공식 샘플 품질 검증','샘플 평가는 보상이 없어야 합니다.','샘플을 제외하는지 확인합니다.','생산성');
insert into public.idea_samples(idea_id,slug,summary,target_audience,development_stage,allow_reviews)
values(pg_temp.i(3),'ai-badge-sample','샘플 품질 보상 제외 검증','샘플 체험 검증용 사용자','아이디어 구상',true);

select plan(10);

select set_config('t.r1', pg_temp.review(1,2,true)::text, true);
select set_config('t.r2', pg_temp.review(1,3,true)::text, true);
select set_config('t.r3', pg_temp.review(3,4,true)::text, true);
select set_config('request.jwt.claim.sub', '', true);
select is(pg_temp.rewards(2,'ai_quality'), 0, 'no quality reward before a score exists');
select pg_temp.score(current_setting('t.r1')::uuid, 25::smallint);
select is(pg_temp.rewards(2,'ai_quality'), 10, 'a score of 75 earns +10 REP');
select is((select pending_mp_delta::integer from public.reward_events where recipient_id=pg_temp.u(2) and kind='ai_quality'), 10,
  'and +10 provisional MP');
select pg_temp.score(current_setting('t.r2')::uuid, 24::smallint);
select is(pg_temp.rewards(3,'ai_quality'), 0, 'a score of 74 earns nothing');
select pg_temp.score(current_setting('t.r3')::uuid, 25::smallint);
select is(pg_temp.rewards(4,'ai_quality'), 0, 'official sample reviews never earn the quality reward');

select set_config('request.jwt.claim.sub', pg_temp.u(2)::text, true);
update public.idea_reviews set good='수정한 평가입니다. 근거를 더 자세히 적었습니다.' where id=current_setting('t.r1')::uuid;
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.score(current_setting('t.r1')::uuid, 30::smallint);
select is(pg_temp.rewards(2,'ai_quality'), 10, 'a rescored edit of the same review and version is not rewarded twice');

select pg_temp.review(2, n, n <= 8) from generate_series(2,15) n;
select set_config('request.jwt.claim.sub', '', true);
select is((select badge_awarded from public.idea_community_validation where idea_id=pg_temp.i(2)), false,
  'fourteen reviewers do not earn the badge');
select pg_temp.review(2, 16, false);
select set_config('request.jwt.claim.sub', '', true);
select is((select badge_awarded from public.idea_community_validation where idea_id=pg_temp.i(2)), true,
  'fifteen reviewers with 40% positive intent earn the badge');
update proof_private.validation_settings set issue_badges = false;
select is((select badge_awarded from public.idea_community_validation where idea_id=pg_temp.i(2)), false,
  'operators can switch badge issuance off');
update proof_private.validation_settings set issue_badges = true;
insert into proof_private.idea_community_rechecks(idea_id,idea_version,hold_reason) values (pg_temp.i(2),1,'suspected_manipulation');
select is((select badge_awarded from public.idea_community_validation where idea_id=pg_temp.i(2)), false,
  'a manipulation hold suppresses the badge');

select * from finish();
rollback;
