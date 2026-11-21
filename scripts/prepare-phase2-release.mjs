import {readFileSync, mkdirSync, writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const migrations = [
  "20261117000100_accounts", "20261117000200_idea_lifecycle", "20261117000300_reviews",
];

// This only constructs SQL. It never connects to or modifies a database.
export function buildReleaseSql() {
  const snapshot = `select jsonb_build_object(
    'profiles', (select md5(coalesce(jsonb_agg(jsonb_build_array(id,display_name,created_at,updated_at) order by id)::text,'[]')) from public.profiles),
    'ideas', (select md5(coalesce(jsonb_agg(jsonb_build_array(id,author_id,title,category,problem,solution,image_path,visibility,legacy_source_id,created_at) order by id)::text,'[]')) from public.ideas),
    'member_timestamps', (select md5(coalesce(jsonb_agg(jsonb_build_array(i.id,i.updated_at) order by i.id)::text,'[]')) from public.ideas i where not exists(select 1 from public.idea_samples s where s.idea_id=i.id)),
    'samples', (select md5(coalesce(jsonb_agg(to_jsonb(s) order by idea_id)::text,'[]')) from public.idea_samples s),
    'reviews', (select md5(coalesce(jsonb_agg(jsonb_build_array(id,idea_id,author_id,needed,purchase,price,good,improve,deep,created_at) order by id)::text,'[]')) from public.idea_reviews),
    'helpful', (select md5(coalesce(jsonb_agg(to_jsonb(h) order by review_id,voter_id)::text,'[]')) from public.idea_review_helpful h)
  ) as fingerprint`;
  const parts = migrations.map(name => {
    const original = readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
    if (!/^begin;\s/i.test(original) || !/commit;\s*$/i.test(original)) throw new Error(`Unexpected transaction boundaries in ${name}`);
    const sql = original.replace(/^begin;\s*/i, "").replace(/commit;\s*$/i, "");
    const delimiter = `$proof_${name}$`;
    if (original.includes(delimiter)) throw new Error("SQL delimiter collision");
    const [version, ...label] = name.split("_");
    return `${sql}\ninsert into supabase_migrations.schema_migrations(version,name,statements)
      values('${version}','${label.join("_")}',array[${delimiter}${original}${delimiter}]);`;
  });
  return `-- REVIEWED RELEASE SQL. Execution requires approval for the existing Proof DB.
-- The source files remain three migrations; this wrapper commits them atomically.
-- Take and verify a separate restorable backup before execution.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
lock table public.profiles,public.ideas,public.idea_samples,public.idea_reviews,public.idea_review_helpful in access exclusive mode;
do $preflight$
begin
  if exists(select 1 from supabase_migrations.schema_migrations where version in ('20261117000100','20261117000200','20261117000300'))
    or exists(select 1 from information_schema.columns where table_schema='public' and table_name='ideas' and column_name='current_version')
    or to_regclass('public.profile_private') is not null then
    raise exception 'Phase 2 objects already exist; inspect applied state before retrying';
  end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('profiles','ideas','idea_samples','idea_reviews','idea_review_helpful')
      and (not c.relrowsecurity or not c.relforcerowsecurity)) then
    raise exception 'Expected existing RLS and FORCE RLS protections';
  end if;
end $preflight$;
create temporary table phase2_before on commit drop as ${snapshot};
${parts.join("\n")}
create temporary table phase2_after on commit drop as ${snapshot};
do $preservation$
begin
  if (select fingerprint from phase2_before) is distinct from (select fingerprint from phase2_after) then
    raise exception 'Existing content changed unexpectedly; rollback required';
  end if;
  if exists(select 1 from public.idea_samples s join public.ideas i on i.id=s.idea_id
    where i.summary is distinct from s.summary or i.target_audience is distinct from s.target_audience
      or i.development_stage is distinct from s.development_stage) then
    raise exception 'Sample metadata copy failed';
  end if;
end $preservation$;
-- Exercise caller permissions too; an owner-only smoke test would miss grant errors.
set local role anon;
select * from public.idea_review_metrics(array(select id from public.ideas));
select i.id, (select count(*) from public.idea_review_summary(i.id)) as visible_reviews from public.ideas i;
reset role;
notify pgrst, 'reload schema';
commit;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = new URL("../coverage/phase2-release/", import.meta.url);
  mkdirSync(directory, {recursive:true});
  writeFileSync(new URL("release.sql", directory), buildReleaseSql());
  console.log("Prepared coverage/phase2-release/release.sql; no database connection or execution.");
}
