begin;
select plan(9);

-- creator, reviewer, and a stranger
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'creator@proof.test', now(), '{"display_name":"창작자"}'),
  ('10000000-0000-4000-8000-000000000002', 'reviewer@proof.test', now(), '{"display_name":"평가자"}'),
  ('10000000-0000-4000-8000-000000000003', 'other@proof.test', now(), '{"display_name":"다른 사람"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","email":"creator@proof.test"}';
select lives_ok($$
  insert into public.ideas (id, author_id, title, summary, problem, solution, category, target_audience, development_stage, visibility)
  values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '화분 받침', '물 줄 때를 알려주는 받침',
    '출장 다녀오면 식물이 시들어 있어요. 알림은 무시하게 돼요.', '흙이 마르면 불빛으로 알려줘요.', '생활', '1인 가구', 'idea', 'published')
$$, 'creator publishes an idea');

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","email":"reviewer@proof.test"}';
select lives_ok($$ update public.profiles set work_label = '꽃집 운영 5년' where id = auth.uid() $$, 'a person sets their own work line');
select throws_ok($$ update public.profiles set work_label = 'x' where id = auth.uid() $$, '23514', null, 'a one-letter work line is refused');
select lives_ok($$
  insert into public.idea_reviews (idea_id, needed, purchase, price, good, improve, deep)
  values ('20000000-0000-4000-8000-000000000001', '필요함', '가격에 따라 고려', 25000, '지금 화분을 그대로 써서 좋아요.', '밤에 불빛이 거슬릴 것 같아요.', false)
$$, 'the reviewer reviews');
select throws_ok($$
  select public.respond_to_review((select id from public.idea_reviews limit 1), '제가 답할게요', false)
$$, '42501', null, 'a reviewer cannot reply on the creator''s behalf');
select is((select author_work from public.idea_review_summary('20000000-0000-4000-8000-000000000001')), '꽃집 운영 5년', 'the review shows the work line');

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","email":"creator@proof.test"}';
select lives_ok($$
  select public.respond_to_review((select id from public.idea_reviews limit 1), '밤에는 불빛을 줄여볼게요.', true)
$$, 'the creator replies and marks it applied');
select ok((select can_respond and creator_reply = '밤에는 불빛을 줄여볼게요.' and applied_at is not null
  from public.idea_review_summary('20000000-0000-4000-8000-000000000001')), 'the creator sees their reply and mark');

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","email":"creator@proof.test"}';
select public.respond_to_review((select id from public.idea_reviews limit 1), '', false);
select ok(not exists (select 1 from public.idea_review_summary('20000000-0000-4000-8000-000000000001') where creator_reply is not null or applied_at is not null),
  'an empty reply with no mark clears the response');

select * from finish();
rollback;
