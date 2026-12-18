begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

create function pg_temp.qa_user(n integer) returns uuid language sql immutable as $$
  select ('88000000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.qa_idea(n integer) returns uuid language sql immutable as $$
  select ('88400000-0000-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when n is null then '' else pg_temp.qa_user(n)::text end, true);
$$;

-- 1 creator, 2..5 readers. User 6 has not confirmed an email address.
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',pg_temp.qa_user(n),'authenticated','authenticated',
  'questions-'||n||'@proof.test','',case when n=6 then null else now() end,
  jsonb_build_object('display_name','Question fixture '||n),now(),now()
from generate_series(1,6) n;

select pg_temp.act_as(1);
insert into public.ideas(id,title,problem,solution,category,visibility,questions,solution_access)
select pg_temp.qa_idea(n),'질문 공개 범위 테스트 '||n,'출장 다녀오면 화분 잎이 처져 있는 장면입니다.',
  '흙이 마르면 불빛으로 알려주는 받침입니다.','홈리빙','published',
  '[{"text":"전용 화분을 새로 사야 해도 쓰겠어요?","options":["네","받침형이면","아니요"]},{"text":"어디에 두고 쓰겠어요?","options":[]}]'::jsonb,
  (array['public','members','contributors','approved'])[n]
from generate_series(1,4) n;

select plan(22);

-- Column access
set local role anon;
select pg_temp.act_as(null);
select throws_ok($$select solution from public.ideas limit 1$$,'42501',null,'anon cannot read the method column');
select is((select count(*)::integer from public.ideas where id=pg_temp.qa_idea(2)),1,'the idea itself stays readable');
select is((select count(*)::integer from public.idea_open_solutions(array[pg_temp.qa_idea(1),pg_temp.qa_idea(2)])),1,
  'lists only receive public methods');
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(2))),false,'anon cannot open a members method');
select is((select solution from public.open_idea_solution(pg_temp.qa_idea(2))),null,'a refused method is not sent');
reset role;

-- members
set local role authenticated;
select pg_temp.act_as(6);
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(2))),false,'an unconfirmed account is not a member');
select pg_temp.act_as(2);
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(2))),true,'a verified member opens a members method');
select pg_temp.act_as(1);
select is((select count(*)::integer from public.idea_solution_activity(pg_temp.qa_idea(2)) where kind='view'),1,
  'the creator sees who opened the method');
select pg_temp.act_as(3);
select is((select count(*)::integer from public.idea_solution_activity(pg_temp.qa_idea(2))),0,
  'nobody else sees the view log');

-- contributors
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(3))),false,'a reader without a review cannot open it');
insert into public.idea_reviews(idea_id,needed,purchase,price,good,improve,deep)
values (pg_temp.qa_idea(3),'필요함','가격에 따라 고려',20000,'출장 잦은 사람에게 필요해요.','기존 화분 호환이 궁금해요.',false);
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(3))),true,'a reviewer opens a contributors method');

-- approved
select is(public.request_idea_solution(pg_temp.qa_idea(4),'소품 가게를 하고 있어요'),'pending','a request starts pending');
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(4))),false,'a pending request does not open it');
select pg_temp.act_as(1);
select lives_ok(format($$select public.decide_idea_solution_request(%L,true)$$,
  (select id from public.idea_solution_requests where idea_id=pg_temp.qa_idea(4))),'the creator approves a request');
select pg_temp.act_as(3);
select is((select granted from public.open_idea_solution(pg_temp.qa_idea(4))),true,'an approved reader opens it');
select pg_temp.act_as(2);
select throws_ok(format($$select public.decide_idea_solution_request(%L,false)$$,
  (select id from public.idea_solution_requests where idea_id=pg_temp.qa_idea(4))),'42501',null,'only the creator decides');

-- Answers and results
select pg_temp.act_as(3);
select throws_ok(format($$select public.save_review_answers(%L,'often','[{"question":0,"choice":3}]')$$,pg_temp.qa_idea(3)),
  '22023',null,'a choice outside the options is refused');
select lives_ok(format($$select public.save_review_answers(%L,'often','[{"question":0,"choice":1,"note":"지금 화분을 쓰고 싶어요"},{"question":1,"note":"거실 창가"}]')$$,
  pg_temp.qa_idea(3)),'a reviewer answers the questions');
select is((public.idea_question_results(pg_temp.qa_idea(3))->'questions'->0->'counts'),'[0,1,0]'::jsonb,
  'the reviewer sees the distribution');
select pg_temp.act_as(4);
select is((public.idea_question_results(pg_temp.qa_idea(3))->>'locked'),'true','a reader who has not reviewed sees it locked');

-- Writing
select pg_temp.act_as(1);
select throws_ok($$select public.write_idea_v2(null,null,
  '{"title":"질문이 잘못된 아이디어","problem":"문제를 충분히 길게 적어 둡니다.","solution":"해결 방법도 충분히 길게 적어 둡니다.","category":"홈리빙","visibility":"published","summary":"한 줄 소개입니다","target_audience":"식물을 키우는 사람","development_stage":"아이디어 구상","questions":[{"text":"좋아요?","options":["네"]}]}'::jsonb,
  'minor','최초 등록')$$,'22023',null,'a question with one option is refused');
select throws_ok(format($$select public.write_idea_v2(%L,1,
  '{"title":"질문 공개 범위 테스트 1","problem":"출장 다녀오면 화분 잎이 처져 있는 장면입니다.","solution":"흙이 마르면 불빛으로 알려주는 받침입니다.","category":"홈리빙","visibility":"published","questions":[{"text":"완전히 다른 질문으로 바꿉니다","options":[]}]}'::jsonb,
  'minor','질문 수정')$$,pg_temp.qa_idea(1)),'22023',null,'changing published questions needs a reviewed version');
reset role;

select * from finish();
rollback;
