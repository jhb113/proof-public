begin;

create schema if not exists proof_private;
revoke all on schema proof_private from public, anon, authenticated;

create function proof_private.is_valid_rich_content(document jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  item record;
  node jsonb;
  node_type text;
  attrs jsonb;
  marks jsonb;
  mark jsonb;
  mark_type text;
  href text;
  node_count integer := 0;
  text_count integer := 0;
  image_count integer := 0;
  start_value numeric;
  width_value numeric;
  span_value numeric;
  col_width jsonb;
begin
  if document is null or jsonb_typeof(document)<>'object' or octet_length(document::text)>262144 or
     document->>'type'<>'doc' or jsonb_typeof(document->'content')<>'array'
  then return false; end if;

  for item in
    with recursive nodes(value,depth) as (
      select document,0
      union all
      select child,nodes.depth+1 from nodes
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(nodes.value->'content')='array' then nodes.value->'content' else '[]'::jsonb end
      ) child where nodes.depth<=12
    ) select value,depth from nodes
  loop
    node:=item.value;
    node_count:=node_count+1;
    if node_count>5000 or item.depth>12 or jsonb_typeof(node)<>'object' then return false; end if;
    node_type:=node->>'type';
    if node_type is null or node_type not in (
      'doc','paragraph','heading','text','bulletList','orderedList','listItem','blockquote','codeBlock',
      'hardBreak','horizontalRule','image','table','tableRow','tableCell','tableHeader'
    ) or (item.depth>0 and node_type='doc') then return false; end if;
    if exists (select 1 from jsonb_object_keys(node) k where k not in ('type','text','attrs','marks','content')) then return false; end if;

    attrs:=case when not (node ? 'attrs') or node->'attrs'='null'::jsonb then '{}'::jsonb else node->'attrs' end;
    if jsonb_typeof(attrs)<>'object' then return false; end if;
    if exists (
      select 1 from jsonb_object_keys(attrs) k where k not in (
        select allowed from unnest(case node_type
          when 'heading' then array['level']
          when 'orderedList' then array['start','type']
          when 'codeBlock' then array['language']
          when 'image' then array['path','id','alt','caption','width','align']
          when 'tableCell' then array['colspan','rowspan','colwidth','align']
          when 'tableHeader' then array['colspan','rowspan','colwidth','align']
          else array[]::text[] end) allowed
      )
    ) then return false; end if;

    if node_type='text' then
      if jsonb_typeof(node->'text')<>'string' or char_length(node->>'text')=0 then return false; end if;
      text_count:=text_count+char_length(node->>'text');
      if text_count>80000 then return false; end if;
    elsif node ? 'text' then return false;
    end if;

    if node_type='heading' and coalesce(attrs->>'level','') not in ('1','2','3') then return false; end if;
    if node_type='orderedList' and attrs ? 'start' and attrs->'start'<>'null'::jsonb then
      if jsonb_typeof(attrs->'start')<>'number' then return false; end if;
      start_value:=(attrs->>'start')::numeric;
      if start_value<>trunc(start_value) or start_value<1 or start_value>10000 then return false; end if;
    end if;
    if node_type='codeBlock' and attrs ? 'language' and attrs->'language'<>'null'::jsonb and coalesce(attrs->>'language','')<>'' and (
      jsonb_typeof(attrs->'language')<>'string' or attrs->>'language' !~ '^[A-Za-z0-9_+#-]{1,40}$'
    ) then return false; end if;

    if node_type='image' then
      image_count:=image_count+1;
      if image_count>24 or jsonb_typeof(attrs->'path')<>'string' or attrs->>'path' !~
        '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$'
      then return false; end if;
      if attrs ? 'alt' and attrs->'alt'<>'null'::jsonb and (jsonb_typeof(attrs->'alt')<>'string' or char_length(attrs->>'alt')>300) then return false; end if;
      if attrs ? 'caption' and attrs->'caption'<>'null'::jsonb and (jsonb_typeof(attrs->'caption')<>'string' or char_length(attrs->>'caption')>500) then return false; end if;
      if attrs ? 'width' and attrs->'width'<>'null'::jsonb then
        if jsonb_typeof(attrs->'width')<>'number' then return false; end if;
        width_value:=(attrs->>'width')::numeric;
        if width_value<25 or width_value>100 then return false; end if;
      end if;
      if attrs ? 'align' and attrs->'align'<>'null'::jsonb and (jsonb_typeof(attrs->'align')<>'string' or attrs->>'align' not in ('left','center','right')) then return false; end if;
      if attrs ? 'id' and attrs->'id'<>'null'::jsonb and (jsonb_typeof(attrs->'id')<>'string' or attrs->>'id' !~ '^[A-Za-z0-9_-]{1,64}$') then return false; end if;
    end if;

    if node_type in ('tableCell','tableHeader') then
      foreach mark_type in array array['colspan','rowspan'] loop
        if attrs ? mark_type and attrs->mark_type<>'null'::jsonb then
          if jsonb_typeof(attrs->mark_type)<>'number' then return false; end if;
          span_value:=(attrs->>mark_type)::numeric;
          if span_value<>trunc(span_value) or span_value<1 or span_value>20 then return false; end if;
        end if;
      end loop;
      if attrs ? 'colwidth' and attrs->'colwidth'<>'null'::jsonb then
        if jsonb_typeof(attrs->'colwidth')<>'array' or jsonb_array_length(attrs->'colwidth')>20 then return false; end if;
        for col_width in select value from jsonb_array_elements(attrs->'colwidth') loop
          if jsonb_typeof(col_width)<>'number' or (col_width#>>'{}')::numeric<>trunc((col_width#>>'{}')::numeric) or
             (col_width#>>'{}')::numeric<25 or (col_width#>>'{}')::numeric>1200 then return false; end if;
        end loop;
      end if;
      if attrs ? 'align' and attrs->'align'<>'null'::jsonb and (jsonb_typeof(attrs->'align')<>'string' or attrs->>'align' not in ('left','center','right','justify')) then return false; end if;
    end if;

    if node ? 'marks' then
      marks:=node->'marks';
      if node_type<>'text' or jsonb_typeof(marks)<>'array' or jsonb_array_length(marks)>6 then return false; end if;
      for mark in select value from jsonb_array_elements(marks) loop
        if jsonb_typeof(mark)<>'object' or exists (select 1 from jsonb_object_keys(mark) k where k not in ('type','attrs')) then return false; end if;
        mark_type:=mark->>'type';
        if mark_type is null or mark_type not in ('bold','italic','underline','strike','code','link') then return false; end if;
        if mark_type='link' then
          if jsonb_typeof(mark->'attrs')<>'object' or exists (select 1 from jsonb_object_keys(mark->'attrs') k where k<>'href') or
             jsonb_typeof(mark->'attrs'->'href')<>'string' then return false; end if;
          href:=mark->'attrs'->>'href';
          if char_length(href)>1000 or href ~ '[[:cntrl:][:space:]]' or href !~* '^https?://[^/@[:space:]?#]+(?:[/?#][^[:space:]]*)?$' then return false; end if;
        elsif mark ? 'attrs' and mark->'attrs'<>'null'::jsonb and mark->'attrs'<>'{}'::jsonb then return false;
        end if;
      end loop;
    end if;

    if node_type in ('text','image','hardBreak','horizontalRule') then
      if node ? 'content' then return false; end if;
    elsif node ? 'content' and jsonb_typeof(node->'content')<>'array' then return false;
    end if;
    if node_type='doc' and (not (node ? 'content') or jsonb_typeof(node->'content')<>'array') then return false; end if;
    if node_type in ('paragraph','heading') and exists (select 1 from jsonb_array_elements(coalesce(node->'content','[]')) child where child->>'type' not in ('text','hardBreak')) then return false; end if;
    if node_type in ('bulletList','orderedList') and exists (select 1 from jsonb_array_elements(coalesce(node->'content','[]')) child where child->>'type'<>'listItem') then return false; end if;
    if node_type='table' and (jsonb_array_length(coalesce(node->'content','[]'))>50 or exists (select 1 from jsonb_array_elements(coalesce(node->'content','[]')) child where child->>'type'<>'tableRow')) then return false; end if;
    if node_type='tableRow' and (jsonb_array_length(coalesce(node->'content','[]'))>12 or exists (select 1 from jsonb_array_elements(coalesce(node->'content','[]')) child where child->>'type' not in ('tableCell','tableHeader'))) then return false; end if;
  end loop;
  return true;
exception when others then
  return false;
end $$;
revoke all on function proof_private.is_valid_rich_content(jsonb) from public, anon, authenticated;

alter table public.ideas
  add column content jsonb,
  add column cover_path text;

alter table public.ideas drop constraint if exists ideas_media_paths_check;
alter table public.ideas add constraint ideas_media_paths_check
  check (cardinality(media_paths) <= 24);
alter table public.ideas add constraint ideas_content_document_check check (
  content is null or proof_private.is_valid_rich_content(content)
);
alter table public.ideas add constraint ideas_cover_path_check check (
  cover_path is null or cover_path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$'
);

grant select (content,cover_path) on public.ideas to anon, authenticated;

create table public.idea_editor_drafts (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  draft_key text not null check (draft_key='new' or draft_key ~ '^db-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=358400),
  base_revision integer check (base_revision is null or base_revision>0),
  updated_at timestamptz not null default now(),
  primary key (user_id,draft_key)
);
alter table public.idea_editor_drafts enable row level security;
alter table public.idea_editor_drafts force row level security;
revoke all on public.idea_editor_drafts from public, anon, authenticated;
grant select,insert,update,delete on public.idea_editor_drafts to authenticated;
create policy own_idea_editor_drafts on public.idea_editor_drafts for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create or replace function public.write_idea_v2(target uuid, expected_revision integer, input jsonb, change_kind text, reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  previous public.ideas%rowtype;
  next_content public.ideas%rowtype;
  uri text;
  path text;
  paths text[] := '{}';
  content_paths text[] := '{}';
  new_revision integer;
  action_time timestamptz := now();
  request_id uuid;
begin
  if me is null or not exists (select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
    raise exception 'verified identity required' using errcode='42501';
  end if;
  if input is null or jsonb_typeof(input)<>'object' or exists (
    select 1 from jsonb_object_keys(input) k
    where k not in ('title','problem','solution','category','visibility','summary','target_audience','development_stage','details','evidence_url','media_paths','content','cover_path','client_request_id')
  ) then raise exception 'invalid input' using errcode='22023'; end if;

  if target is not null then
    if input ? 'client_request_id' then raise exception 'invalid input' using errcode='22023'; end if;
    select * into previous from public.ideas i where i.id=target and i.author_id=me for update;
    if not found or previous.deleted_at is not null then raise exception 'idea unavailable' using errcode='42501'; end if;
    if previous.revision is distinct from expected_revision then raise exception 'stale revision' using errcode='40001'; end if;
    if change_kind is null or change_kind not in ('minor','major','fundamental') or reason is null or length(btrim(reason)) not between 3 and 400 then
      raise exception 'change reason required' using errcode='22023';
    end if;
  elsif input ? 'client_request_id' then
    request_id := (input->>'client_request_id')::uuid;
    if request_id is not null then
      perform pg_advisory_xact_lock(hashtextextended(me::text||request_id::text,0));
      select i.id into target from public.ideas i where i.author_id=me and i.client_request_id=request_id;
      if found then return target; end if;
    end if;
  end if;
  next_content := jsonb_populate_record(previous,input);
  if next_content.title is null or length(btrim(next_content.title)) not between 5 and 80 or
     next_content.category is null or next_content.category not in ('생산성','테크·가전','홈리빙','라이프스타일','친환경','푸드') or
     next_content.problem is null or length(btrim(next_content.problem)) not between 15 and 8000 or
     next_content.solution is null or length(btrim(next_content.solution)) not between 15 and 8000 or
     next_content.visibility is null or next_content.visibility not in ('published','draft') or
     (target is null and (next_content.summary is null or next_content.target_audience is null or next_content.development_stage is null)) or
     (next_content.summary is not null and length(btrim(next_content.summary)) not between 5 and 160) or
     (next_content.target_audience is not null and length(btrim(next_content.target_audience)) not between 5 and 400) or
     (next_content.development_stage is not null and next_content.development_stage not in ('아이디어 구상','설계·디자인','프로토타입 제작','MVP·베타 테스트','제품·서비스 출시')) or
     length(next_content.details) > 8000 then raise exception 'invalid idea content' using errcode='22023'; end if;
  uri := next_content.evidence_url;
  if uri is not null and (uri !~ '^https://[^[:space:]]+$' or length(uri)>500) then
    raise exception 'invalid evidence URL' using errcode='22023';
  end if;
  if next_content.content is not null and not proof_private.is_valid_rich_content(next_content.content) then
    raise exception 'invalid rich content' using errcode='22023';
  end if;

  paths := coalesce(next_content.media_paths,'{}');
  if cardinality(paths)>24 or cardinality(paths)<>(select count(distinct p) from unnest(paths) p) then
    raise exception 'too many or duplicate media' using errcode='22023';
  end if;
  foreach path in array paths loop
    if path is null or path !~ ('^'||me::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$') or
       not exists (select 1 from storage.objects s where s.bucket_id='idea-media' and s.name=path) then
      raise exception 'media ownership required' using errcode='42501';
    end if;
  end loop;

  if next_content.content is not null then
    with recursive nodes(node,depth) as (
      select next_content.content,0
      union all
      select child, nodes.depth+1 from nodes
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(nodes.node->'content')='array' then nodes.node->'content' else '[]'::jsonb end
      ) child where nodes.depth<13
    )
    select coalesce(array_agg(distinct node->'attrs'->>'path') filter (
      where node->>'type'='image' and jsonb_typeof(node->'attrs')='object' and node->'attrs' ? 'path'
    ),'{}') into content_paths from nodes;
    if exists (
      with recursive nodes(node,depth) as (
        select next_content.content,0
        union all
        select child, nodes.depth+1 from nodes
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(nodes.node->'content')='array' then nodes.node->'content' else '[]'::jsonb end
        ) child where nodes.depth<13
      )
      select 1 from nodes where node->>'type'='image' and (
        jsonb_typeof(node->'attrs')<>'object' or not (node->'attrs' ? 'path') or
        node->'attrs'->>'path' is null or not (node->'attrs'->>'path'=any(paths))
      )
    ) then raise exception 'rich media must be attached' using errcode='22023'; end if;
  end if;
  if not (content_paths <@ paths) or (next_content.cover_path is not null and not (next_content.cover_path=any(paths))) then
    raise exception 'rich media must be attached' using errcode='22023';
  end if;

  if target is not null and change_kind='minor' and (
    previous.visibility='published' or exists (
      select 1 from public.idea_versions v where v.idea_id=target
        and (v.before_content->>'visibility'='published' or (v.decision='applied' and v.after_content->>'visibility'='published'))
    )
  ) and (
    next_content.problem is distinct from previous.problem or
    next_content.solution is distinct from previous.solution or
    next_content.category is distinct from previous.category or
    (previous.target_audience is not null and next_content.target_audience is distinct from previous.target_audience)
  ) then
    raise exception 'material change requires review' using errcode='22023';
  end if;

  if target is null then
    insert into public.ideas(title,problem,solution,category,visibility,summary,target_audience,development_stage,details,evidence_url,media_paths,content,cover_path,client_request_id)
    values(next_content.title,next_content.problem,next_content.solution,next_content.category,next_content.visibility,next_content.summary,
      next_content.target_audience,next_content.development_stage,next_content.details,uri,paths,next_content.content,next_content.cover_path,request_id)
    returning id into target;
    return target;
  end if;

  new_revision := previous.revision+1;
  insert into public.idea_versions(idea_id,revision,version,change_kind,decision,reason,before_content,after_content,created_at)
  values(target,new_revision,previous.current_version + case when change_kind='minor' then 0 else 1 end,change_kind,
    case when change_kind='minor' then 'applied' else 'pending' end,btrim(reason),
    to_jsonb(previous)-'author_id'-'legacy_source_id'-'client_request_id',
    to_jsonb(next_content)-'author_id'-'legacy_source_id'-'client_request_id',action_time);

  if change_kind='minor' then
    update public.ideas i set title=next_content.title, problem=next_content.problem, solution=next_content.solution,
      category=next_content.category, visibility=next_content.visibility, summary=next_content.summary,
      target_audience=next_content.target_audience, development_stage=next_content.development_stage,
      details=next_content.details, evidence_url=uri,media_paths=paths,content=next_content.content,
      cover_path=next_content.cover_path,revision=new_revision where i.id=target;
  else
    update public.ideas i set revision=new_revision,
      visibility=case when next_content.visibility='draft' then 'draft' else previous.visibility end
      where i.id=target;
  end if;
  return target;
end $$;
revoke all on function public.write_idea_v2(uuid,integer,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.write_idea_v2(uuid,integer,jsonb,text,text) to authenticated;

commit;
