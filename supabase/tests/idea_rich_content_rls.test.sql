begin;

create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(18);

select has_column('public','ideas','content','rich IDEA content column exists');
select has_column('public','ideas','cover_path','cover path column exists');
select has_table('public','idea_editor_drafts','isolated editor drafts table exists');

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
values
('00000000-0000-0000-0000-000000000000','71111111-1111-4111-8111-111111111111','authenticated','authenticated','rich-a@proof.test',crypt('not-a-real-secret',gen_salt('bf')),now(),'{}',now(),now()),
('00000000-0000-0000-0000-000000000000','72222222-2222-4222-8222-222222222222','authenticated','authenticated','rich-b@proof.test',crypt('not-a-real-secret',gen_salt('bf')),now(),'{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','71111111-1111-4111-8111-111111111111',true);

select lives_ok(
  $$select public.write_idea_v2(null,null,'{
    "title":"구형 클라이언트 호환 아이디어","problem":"구형 입력도 계속 저장되어야 하는 충분히 구체적인 문제입니다.",
    "solution":"새 필드 없이도 기존 방식 그대로 저장되는 충분히 구체적인 해결입니다.","category":"생산성","visibility":"draft",
    "summary":"새 리치 필드를 생략한 구형 요청","target_audience":"기존 Proof 아이디어 작성 사용자","development_stage":"아이디어 구상"
  }'::jsonb,'minor','최초 등록')$$,
  'old clients can omit rich fields'
);
select set_config('test.rich_idea_id',(select id::text from public.ideas where title='구형 클라이언트 호환 아이디어'),true);

select is((select content from public.ideas where id=current_setting('test.rich_idea_id')::uuid),null::jsonb,'omitted content remains null');

select lives_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,1,
    '{"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"안전한 본문"}]}]},"media_paths":[]}'::jsonb,
    'minor','리치 본문 추가')$$,
  'owner can add a valid rich document'
);
select is((select content->>'type' from public.ideas where id=current_setting('test.rich_idea_id')::uuid),'doc','rich document persists');

select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,
    '{"content":{"type":"doc","content":[{"type":"script","content":[]}]}}'::jsonb,'minor','잘못된 노드 차단')$$,
  '22023','invalid rich content','direct RPC rejects non-allowlisted rich nodes'
);

select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,
    '{"content":{"type":"paragraph","content":[{"type":"text","text":"문서 루트가 아님"}]}}'::jsonb,'minor','잘못된 루트 차단')$$,
  '22023','invalid rich content','direct RPC requires a doc root'
);

select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,
    '{"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"위험한 링크","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}]}}'::jsonb,'minor','위험한 링크 차단')$$,
  '22023','invalid rich content','direct RPC rejects unsafe link protocols'
);

select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,
    '{"content":{"type":"doc","content":[{"type":"image","attrs":{"path":"71111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg","src":"https://example.test/tracker"}}]}}'::jsonb,
    'minor','저장 URL 차단')$$,
  '22023','invalid rich content','direct RPC rejects persisted image URLs and unknown attributes'
);

select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,
    '{"content":{"type":"doc","content":[{"type":"image","attrs":{"path":"71111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg"}}]},"media_paths":[]}'::jsonb,
    'minor','첨부되지 않은 이미지 차단')$$,
  '22023','rich media must be attached','direct RPC rejects rich images missing from media_paths'
);

select lives_ok(
  $$insert into public.idea_editor_drafts(user_id,draft_key,payload,base_revision)
    values(auth.uid(),'new','{"title":"미완성"}'::jsonb,null)$$,
  'owner can create an incomplete editor draft'
);

select set_config('request.jwt.claim.sub','72222222-2222-4222-8222-222222222222',true);
select is((select count(*)::integer from public.idea_editor_drafts where user_id='71111111-1111-4111-8111-111111111111'),0,'another user cannot read editor drafts');
select throws_ok(
  $$insert into public.idea_editor_drafts(user_id,draft_key,payload)
    values('71111111-1111-4111-8111-111111111111','db-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}')$$,
  '42501','new row violates row-level security policy for table "idea_editor_drafts"','another user cannot write editor drafts for the owner'
);
select throws_ok(
  $$select public.write_idea_v2(current_setting('test.rich_idea_id')::uuid,2,'{}','minor','타인 수정 차단')$$,
  '42501','idea unavailable','direct RPC cannot edit another author idea'
);

set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claim.sub','',true);
select throws_ok(
  $$select public.write_idea_v2(null,null,'{}','minor','익명 차단')$$,
  '42501','permission denied for function write_idea_v2','anonymous callers cannot execute the write RPC'
);

select ok(not has_table_privilege('anon','public.idea_editor_drafts','SELECT'),'anonymous callers have no draft table privilege');

select * from finish();
rollback;
