import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";

// Who may read an idea's method: readers ask (POST), the creator decides (PATCH) and sees
// who asked and who opened it (GET). The method itself is served with the idea.
type RouteContext = {params: Promise<{id: string}>};
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const missing = "아이디어를 찾을 수 없습니다.";

export async function GET(request: NextRequest, {params}: RouteContext) {
  const ideaId = databaseIdeaId((await params).id);
  if (!ideaId) return noStore(NextResponse.json({error: missing}, {status: 404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {data: {user}} = await context.supabase.auth.getUser();
  if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
  const {data, error} = await context.supabase.rpc("idea_solution_activity", {target: ideaId});
  if (error) return context.json({error: "열람 기록을 불러오지 못했습니다."}, error.code === "PGRST202" ? 501 : 503);
  return context.json({
    requests: (data ?? []).filter(row => row.kind === "request").map(row => ({
      id: row.request_id, person: row.person, note: row.note, status: row.status, at: row.happened_at})),
    views: (data ?? []).filter(row => row.kind === "view").map(row => ({person: row.person, count: row.view_count, at: row.happened_at})),
  });
}

async function mutate(request: NextRequest, {params}: RouteContext) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;
  const ideaId = databaseIdeaId((await params).id);
  if (!ideaId) return noStore(NextResponse.json({error: missing}, {status: 404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {data: {user}, error: authError} = await context.supabase.auth.getUser();
  if (authError || !user) return context.json({error: "로그인이 필요합니다."}, 401);
  if (!user.email_confirmed_at) return context.json({error: "이메일 인증을 완료해주세요."}, 403);
  const body = await readBody(request).catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "요청을 확인해주세요."}, 400);
  const input = body as Record<string, unknown>;

  if (request.method === "POST") {
    const {note = null, ...extra} = input;
    if (Object.keys(extra).length || (note !== null && typeof note !== "string")) return context.json({error: "요청을 확인해주세요."}, 400);
    const clean = typeof note === "string" ? note.trim() : "";
    if (clean && (clean.length < 2 || clean.length > 300)) return context.json({error: "남길 말은 2~300자로 적어주세요."}, 400);
    const {data, error} = await context.supabase.rpc("request_idea_solution", {target: ideaId, note: clean || null});
    if (error) {
      if (error.code === "22023") return context.json({error: "이 아이디어의 해결 방법은 이미 전체 공개예요."}, 409);
      return context.json({error: "열람을 요청하지 못했습니다."}, error.code === "42501" ? 403 : 503);
    }
    return context.json({status: data}, 201);
  }

  const {requestId, approve, ...extra} = input;
  if (Object.keys(extra).length || typeof requestId !== "string" || !uuid.test(requestId) || typeof approve !== "boolean")
    return context.json({error: "요청을 확인해주세요."}, 400);
  const {error} = await context.supabase.rpc("decide_idea_solution_request", {target: requestId, approve});
  if (error) return context.json({error: "열람 요청에 답하지 못했습니다."}, error.code === "42501" ? 403 : 503);
  return context.json({saved: true});
}

export const POST = mutate;
export const PATCH = mutate;
