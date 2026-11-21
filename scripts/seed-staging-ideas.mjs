import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

function projectRef(value) {
  const uri = new URL(value);
  if (uri.protocol !== "https:" || uri.username || uri.password || uri.port ||
      uri.pathname !== "/" || uri.search || uri.hash) throw new Error();
  return /^([a-z0-9]{20})\.supabase\.co$/.exec(uri.hostname)?.[1];
}

try {
  const env = process.env;
  const production = projectRef(env.PROOF_PRODUCTION_SUPABASE_URL);
  const staging = projectRef(env.PROOF_STAGING_SUPABASE_URL);
  const conn = new URL(env.PROOF_STAGING_DATABASE_URL);
  if (!production || !staging || staging === production ||
      !["postgres:", "postgresql:"].includes(conn.protocol) ||
      conn.hostname !== "db." + staging + ".supabase.co" ||
      !["", "5432"].includes(conn.port) || conn.username !== "postgres" || !conn.password ||
      conn.pathname !== "/postgres" || conn.search || conn.hash ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(env.PROOF_SAMPLE_AUTHOR_ID ?? "") ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.PROOF_SAMPLE_AUTHOR_EMAIL ?? "")) {
    throw new Error();
  }
  const script = readFileSync(new URL("../supabase/seeds/staging-ideas.sql", import.meta.url), "utf8");
  const input = [
    String.raw`\getenv sample_owner PROOF_SAMPLE_AUTHOR_ID`,
    String.raw`\getenv sample_email PROOF_SAMPLE_AUTHOR_EMAIL`,
    "select set_config('proof.seed_owner', :'sample_owner', false) is not null as owner_configured, set_config('proof.seed_email', :'sample_email', false) is not null as email_configured;",
    script,
  ].join("\n");
  const childEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^PG/i.test(key)));
  const result = spawnSync("psql", ["-X", "--no-password", "-q", "-v", "ON_ERROR_STOP=1"], {
    env: {...childEnv, PGHOST: conn.hostname, PGPORT: "5432", PGDATABASE: "postgres",
      PGUSER: "postgres", PGPASSWORD: decodeURIComponent(conn.password), PGSSLMODE: "verify-full", PGCLIENTENCODING: "UTF8"},
    input,
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.error?.code === "ENOENT") {
    console.error("psql is required for the staged seed.");
    process.exitCode = 1;
  } else if (result.status !== 0) {
    const expected = ["Existing confirmed dedicated sample owner required", "Dedicated account owns non-sample ideas", "Sample owner mismatch"];
    console.error(expected.find(message => result.stderr?.includes(message)) ??
      "Seed failed. Check the staging connection, SSL certificates, and migration status.");
    process.exitCode = 1;
  } else {
    const count = result.stderr.match(/Sample rows inserted: (\d+)/)?.[1];
    if (count === undefined) throw new Error();
    console.log("Sample rows inserted:", count);
  }
} catch {
  console.error("Refused to seed. Confirm distinct Supabase project URLs, the direct staging DB connection, and the dedicated account.");
  process.exitCode = 1;
}
