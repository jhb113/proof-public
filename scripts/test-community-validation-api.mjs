import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const ideaId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const reviewId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const providerDetail = "fixture database diagnostics must stay private";
const metrics = {idea_id:ideaId, idea_version:1, reviewers:1, quality_percent:null};
const requests = new Set();
let viewMode = "available";
let reviewsFailed = false;

const supabase = createServer((request, response) => {
  const {pathname} = new URL(request.url, "http://127.0.0.1");
  requests.add(pathname);
  response.setHeader("content-type", "application/json");
  if (pathname === "/rest/v1/rpc/idea_review_summary" && !reviewsFailed) {
    response.end(JSON.stringify([{id:reviewId, good:"평가 내용", helpful_count:2, mine:false, edit_count:0}]));
    return;
  }
  if (pathname === "/rest/v1/idea_community_validation") {
    if (viewMode === "available" || viewMode === "not_found") {
      response.end(JSON.stringify(viewMode === "available" ? [metrics] : []));
      return;
    }
    if (viewMode === "network") {
      request.socket.destroy();
      return;
    }
  }
  response.writeHead(503).end(JSON.stringify({code:"PGRST205", message:providerDetail, details:providerDetail}));
});

supabase.listen(0, "127.0.0.1");
await once(supabase, "listening");
const origin = "http://127.0.0.1:3056";
const route = origin + "/api/ideas/db-" + ideaId + "/reviews";
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3056"], {
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + supabase.address().port,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_validation_fixture",
    PROOF_QUALITY_ALLOW_LIVE_TEXT: "0",
  },
  stdio: ["ignore", "ignore", "pipe"],
});
let diagnostics = "";
next.stderr.on("data", chunk => { diagnostics += chunk.toString(); });

try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (next.exitCode !== null) throw new Error("Next.js fixture server exited");
    try {
      await fetch(origin + "/api/ideas/invalid/reviews");
      break;
    } catch {
      await delay(200);
    }
  }

  for (const [mode, expected] of [
    ["available", "available"], ["not_found", "not_found"], ["database", "unavailable"], ["network", "unavailable"],
  ]) {
    viewMode = mode;
    const response = await fetch(route);
    assert.equal(response.status, 200, mode);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const body = await response.json();
    assert.equal(body.validationStatus, expected, mode);
    assert.deepEqual(body.validation, mode === "available" ? metrics : null, mode);
    assert.equal(body.reviews[0].id, reviewId);
    assert.equal(body.reviews[0].helpfulCount, 2);
    assert.ok(!JSON.stringify(body).includes(providerDetail));
  }

  reviewsFailed = true;
  const unavailable = await fetch(route);
  assert.equal(unavailable.status, 503, "review summary errors retain the existing API status");
  assert.ok(!JSON.stringify(await unavailable.json()).includes(providerDetail));
  assert.deepEqual([...requests].sort(), ["/rest/v1/idea_community_validation", "/rest/v1/rpc/idea_review_summary"]);
  assert.ok(!diagnostics.includes(providerDetail), "provider details are also absent from the server logs");
  console.log("Community validation API passed 5 scenarios: data, no row, database error, network failure, review failure.");
} finally {
  next.kill();
  supabase.closeAllConnections();
  supabase.close();
}
