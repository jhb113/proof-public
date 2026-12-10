import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import { replyMax } from "@/lib/ideas/reviews";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";

// The creator replies to a review on their idea and marks whether they acted on it.
// The database checks that the caller is the creator; an empty reply with no mark clears it.
type RouteContext = {params: Promise<{id: string}>};
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function POST(request: NextRequest, {params}: RouteContext) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;
  if (!databaseIdeaId((await params).id)) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status: 404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {supabase, json} = context;
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return json({error: "로그인이 필요합니다."}, 401);
  if (!user.email_confirmed_at) return json({error: "이메일 인증을 완료해주세요."}, 403);
  const body = await readBody(request).catch(() => null) as Record<string, unknown> | null;
  const reply = body?.reply;
  if (!body || Object.keys(body).sort().join(",") !== "applied,reply,reviewId" || typeof body.reviewId !== "string" || !uuid.test(body.reviewId)
    || typeof body.applied !== "boolean" || (reply !== null && (typeof reply !== "string" || reply.trim().length > replyMax))) {
    return json({error: `답글은 ${replyMax}자까지 쓸 수 있어요.`}, 400);
  }
  const {data, error} = await supabase.rpc("respond_to_review", {target_review: body.reviewId, reply_text: typeof reply === "string" ? reply : null, applied: body.applied});
  if (error) {
    if (error.code === "PGRST202") return json({error: "답글 기능을 준비 중이에요."}, 501);
    return json({error: error.code === "42501" ? "이 아이디어의 창작자만 답글을 달 수 있어요." : "답글을 저장하지 못했어요."}, error.code === "42501" ? 403 : 503);
  }
  return json({saved: true, response: data});
}
