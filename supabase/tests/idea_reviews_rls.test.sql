begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

insert into auth.users (id,email,raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111','review-owner@proof.test','{"display_name":"Owner"}'),
 ('22222222-2222-4222-8222-222222222222','review-writer@proof.test','{"display_name":"Reviewer"}');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into ideas (title,problem,solution,category)
values ('Shared test idea','A long explanation of the problem','A long explanation of the solution','생산성');
select set_config('proof.test_idea',(select id::text from ideas where title = 'Shared test idea'),true);

select throws_ok($q$insert into idea_reviews (idea_id,needed,purchase,price,good,improve)
 values (current_setting('proof.test_idea')::uuid,'필요함','가격에 따라 고려',0,'A useful feature','A clearer explanation')$q$, '42501', null, 'cannot review own idea');

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select lives_ok($q$insert into idea_reviews (idea_id,needed,purchase,price,good,improve)
 values (current_setting('proof.test_idea')::uuid,'필요함','가격에 따라 고려',0,'A useful feature','A clearer explanation')$q$, 'second account can review');
select throws_ok($q$insert into idea_reviews (idea_id,needed,purchase,price,good,improve)
 values (current_setting('proof.test_idea')::uuid,'필요함','가격에 따라 고려',0,'A useful feature','A clearer explanation')$q$, '23505', null, 'one review per user and idea');
select set_config('proof.test_review',(select id::text from idea_reviews where idea_id = current_setting('proof.test_idea')::uuid),true);
select throws_ok($q$insert into idea_review_helpful (review_id)
 values (current_setting('proof.test_review')::uuid)$q$, '42501', null, 'cannot mark own review');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select lives_ok($q$insert into idea_review_helpful (review_id)
 values (current_setting('proof.test_review')::uuid)$q$, 'can mark a different review');
select is((select helpful_count from idea_review_summary(current_setting('proof.test_idea')::uuid)),1,'summary counts Helpful');
select is((select count(*) from my_review_activity()),0::bigint,'activity is scoped to caller');

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select is((select count(*) from idea_review_helpful),0::bigint,'cannot list other voters');
select is((select helpful_count from my_review_activity()),1,'reviewer sees received Helpful');

reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select is((select evaluations from idea_review_metrics(array[current_setting('proof.test_idea')::uuid])),1,'guest sees public evaluation total');
select throws_ok($q$select * from my_review_activity()$q$, '42501', null, 'guest cannot access account activity');
select * from finish();
rollback;
