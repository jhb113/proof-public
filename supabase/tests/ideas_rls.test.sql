begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(32);

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'rls-a@proof.test',
    crypt('not-a-real-secret', gen_salt('bf')),
    timezone('utc', now()),
    '{"display_name":"Author A"}'::jsonb,
    timezone('utc', now()),
    timezone('utc', now())
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'rls-b@proof.test',
    crypt('not-a-real-secret', gen_salt('bf')),
    timezone('utc', now()),
    '{"display_name":"Author B"}'::jsonb,
    timezone('utc', now()),
    timezone('utc', now())
  );

select is(
  (select count(*)::integer from public.profiles where id in (
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222'
  )),
  2,
  'new auth users receive profiles'
);

select is(
  (select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'Author A',
  'signup metadata seeds only the public display name'
);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

select lives_ok(
  $$
    insert into public.ideas (
      title, problem, solution, category, visibility, legacy_source_id
    ) values (
      '공개 아이디어 테스트',
      '실제 사용자가 겪는 충분히 구체적인 문제 설명입니다.',
      '문제를 해결하는 충분히 구체적인 솔루션 설명입니다.',
      '생산성',
      'published',
      'proof-v1-published-a'
    )
  $$,
  'author A can create a published idea'
);

select set_config('test.idea_published_id', (select id::text from public.ideas where title = '공개 아이디어 테스트'), true);

select lives_ok(
  $$
    insert into public.ideas (
      title, problem, solution, category, visibility, legacy_source_id
    ) values (
      '비공개 초안 테스트',
      '작성자만 확인해야 하는 충분히 구체적인 문제 설명입니다.',
      '작성자만 확인해야 하는 충분히 구체적인 해결 설명입니다.',
      '홈리빙',
      'draft',
      'proof-v1-draft-a'
    )
  $$,
  'author A can create a draft idea'
);

select set_config('test.idea_draft_id', (select id::text from public.ideas where title = '비공개 초안 테스트'), true);

select is(
  (
    select author_id
    from public.ideas
    where id = current_setting('test.idea_published_id')::uuid
  ),
  '11111111-1111-4111-8111-111111111111'::uuid,
  'the JWT user is stored as author'
);

select is(
  (
    select count(*)::integer
    from public.ideas
    where id in (current_setting('test.idea_published_id')::uuid, current_setting('test.idea_draft_id')::uuid)
  ),
  2,
  'an author reads their published idea and draft'
);

select lives_ok(
  $$
    update public.ideas
    set title = '수정된 공개 아이디어'
    where id = current_setting('test.idea_published_id')::uuid
  $$,
  'an author can update their own idea'
);

select is(
  (
    select title
    from public.ideas
    where id = current_setting('test.idea_published_id')::uuid
  ),
  '수정된 공개 아이디어',
  'the author update is visible'
);

select lives_ok(
  $$
    insert into public.ideas (
      title, problem, solution, category, visibility, legacy_source_id
    ) values (
      '삭제할 아이디어 테스트',
      '작성자가 삭제할 수 있는 충분히 구체적인 문제 설명입니다.',
      '작성자가 삭제할 수 있는 충분히 구체적인 해결 설명입니다.',
      '푸드',
      'published',
      'proof-v1-delete-a'
    )
  $$,
  'author A can create an idea for the delete test'
);

select set_config('test.idea_delete_id', (select id::text from public.ideas where title = '삭제할 아이디어 테스트'), true);

select lives_ok(
  $$
    delete from public.ideas where id = current_setting('test.idea_delete_id')::uuid
  $$,
  'an author can delete their own idea'
);

select is(
  (select count(*)::integer from public.ideas where id = current_setting('test.idea_delete_id')::uuid),
  0,
  'the author deletion removes the idea'
);

select throws_ok(
  $$
    insert into public.ideas (
      title, problem, solution, category, visibility, legacy_source_id
    ) values (
      '중복 이전 아이디어',
      '중복 이전을 확인하는 충분히 구체적인 문제 설명입니다.',
      '중복 이전을 방지하는 충분히 구체적인 해결 설명입니다.',
      '생산성',
      'published',
      'proof-v1-published-a'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "ideas_author_legacy_source_unique"',
  'the same user cannot import one proof-v1 idea twice'
);

select ok(
  not has_column_privilege('authenticated', 'public.ideas', 'author_id', 'INSERT'),
  'authenticated clients cannot supply author_id'
);

select ok(
  not has_column_privilege('authenticated', 'public.ideas', 'author_id', 'UPDATE'),
  'authenticated clients cannot update author_id'
);

select ok(
  not has_column_privilege('authenticated', 'public.ideas', 'id', 'UPDATE'),
  'authenticated clients cannot update an idea id'
);

select ok(
  not has_column_privilege('authenticated', 'public.ideas', 'legacy_source_id', 'UPDATE'),
  'legacy source metadata is immutable to authenticated clients'
);

reset role;

select throws_ok(
  $$
    update public.ideas
    set author_id = '22222222-2222-4222-8222-222222222222'
    where id = current_setting('test.idea_published_id')::uuid
  $$,
  '42501',
  'idea ownership and source metadata are immutable',
  'the ownership trigger rejects an author change even for an elevated writer'
);

select throws_ok(
  $$
    update public.ideas
    set id = '33333333-3333-4333-8333-333333333333'
    where id = current_setting('test.idea_published_id')::uuid
  $$,
  '42501',
  'idea ownership and source metadata are immutable',
  'the ownership trigger rejects an idea id change even for an elevated writer'
);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

select lives_ok(
  $$ update public.profiles set display_name = 'Author A Updated' where id = auth.uid() $$,
  'a user can update their own display name'
);

select is(
  (select display_name from public.profiles where id = auth.uid()),
  'Author A Updated',
  'the owner profile update is visible'
);

select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'id', 'UPDATE'),
  'authenticated clients cannot change profile ownership'
);

set local role anon;
select set_config('request.jwt.claim.role', 'anon', true);
select set_config('request.jwt.claim.sub', '', true);

select is(
  (select count(*)::integer from public.ideas where id = current_setting('test.idea_published_id')::uuid),
  1,
  'anonymous users can read published ideas'
);

select is(
  (select count(*)::integer from public.ideas where id = current_setting('test.idea_draft_id')::uuid),
  0,
  'anonymous users cannot read drafts'
);

select throws_ok(
  $$
    insert into public.ideas (
      title, problem, solution, category, visibility, legacy_source_id
    ) values (
      '익명 작성 차단 테스트',
      '익명 사용자의 작성이 차단되는 충분한 문제 설명입니다.',
      '인증을 요구하는 충분히 구체적인 해결 설명입니다.',
      '생산성',
      'published',
      'proof-v1-anon-denied'
    )
  $$,
  '42501',
  'permission denied for table ideas',
  'anonymous users cannot insert ideas'
);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

select is(
  (select count(*)::integer from public.ideas where id = current_setting('test.idea_published_id')::uuid),
  1,
  'another authenticated user can read a published idea'
);

select is(
  (select count(*)::integer from public.ideas where id = current_setting('test.idea_draft_id')::uuid),
  0,
  'another authenticated user cannot read the author draft'
);

select is(
  (
    with updated as (
      update public.ideas
      set title = '다른 사용자가 수정한 제목'
      where id = current_setting('test.idea_published_id')::uuid
      returning 1
    )
    select count(*)::integer from updated
  ),
  0,
  'another user cannot update the author idea'
);

select is(
  (
    with deleted as (
      delete from public.ideas
      where id = current_setting('test.idea_published_id')::uuid
      returning 1
    )
    select count(*)::integer from deleted
  ),
  0,
  'another user cannot delete the author idea'
);

select is(
  (
    with updated as (
      update public.profiles
      set display_name = 'Spoofed by B'
      where id = '11111111-1111-4111-8111-111111111111'
      returning 1
    )
    select count(*)::integer from updated
  ),
  0,
  'another user cannot update the author profile'
);

select is(
  (select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'Author A Updated',
  'the other user did not alter the owner profile'
);

select ok(
  not has_column_privilege('anon', 'public.ideas', 'legacy_source_id', 'SELECT'),
  'anonymous users cannot read internal import metadata'
);
select ok(
  not has_column_privilege('authenticated', 'public.ideas', 'legacy_source_id', 'SELECT'),
  'authenticated users cannot read internal import metadata directly'
);

select * from finish();
rollback;
