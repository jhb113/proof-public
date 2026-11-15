import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import { parseReview } from "@/lib/ideas/reviews";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function GET(request: NextRequest, {params}: RouteContext) {
  const {id} = await params;
  const ideaId = databaseIdeaId(id);
  if (!ideaId) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status:404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {data, error} = await context.supabase.rpc("idea_review_summary", {target_idea: ideaId});
  if (error) return context.json({error: "평가를 불러오지 못했습니다. DB 연결과 마이그레이션을 확인해주세요."}, 503);
  return context.json({reviews: data.map(({helpful_count, ...review}) => ({...review, helpfulCount: helpful_count, ideaId:id}))});
}

async function mutate(request: NextRequest, {params}: RouteContext) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;
  const {id} = await params;
  const ideaId = databaseIdeaId(id);
  if (!ideaId) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status:404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {supabase, json} = context;
  const {data: {user}, error: authError} = await supabase.auth.getUser();
  if (authError || !user) return json({error: "로그인 후 참여할 수 있습니다."}, 401);
  const body = await readBody(request).catch(() => null);
  if (request.method === "POST") {
    const review = parseReview(body);
    if (!review) return json({error: "평가 항목과 의견의 길이를 확인해주세요."}, 400);
    const {data: idea, error: lookupError} = await supabase.from("ideas").select("author_id").eq("id", ideaId).eq("visibility", "published").maybeSingle();
    if (lookupError) return json({error: "아이디어를 조회하지 못했습니다."}, 503);
    if (!idea) return json({error: "공개 아이디어를 찾을 수 없습니다."}, 404);
    if (idea.author_id === user.id) return json({error: "자신의 아이디어는 평가할 수 없습니다."}, 403);
    const {error} = await supabase.from("idea_reviews").insert({idea_id: ideaId, ...review});
    if (error?.code === "23505") return json({error: "이미 평가한 아이디어입니다."}, 409);
    if (error) return json({error: "평가를 저장하지 못했습니다."}, error.code === "42501" ? 403 : 503);
    return json({saved: true}, 201);
  }
  if (!body || typeof body !== "object" || !("reviewId" in body) || !("marked" in body) ||
      Object.keys(body).length !== 2 || typeof body.reviewId !== "string" || !uuid.test(body.reviewId) || typeof body.marked !== "boolean") {
    return json({error: "Helpful 요청을 확인해주세요."}, 400);
  }
  const {data: review, error: lookupError} = await supabase.from("idea_reviews").select("author_id").eq("id", body.reviewId).eq("idea_id", ideaId).maybeSingle();
  if (lookupError) return json({error: "평가를 조회하지 못했습니다."}, 503);
  if (!review) return json({error: "평가를 찾을 수 없습니다."}, 404);
  if (review.author_id === user.id) return json({error: "자신의 평가에는 Helpful을 표시할 수 없습니다."}, 403);
  const {error} = body.marked
    ? await supabase.from("idea_review_helpful").insert({review_id: body.reviewId})
    : await supabase.from("idea_review_helpful").delete().eq("review_id", body.reviewId).eq("voter_id", user.id);
  if (error && !(body.marked && error.code === "23505")) return json({error: "Helpful을 저장하지 못했습니다."}, error.code === "42501" ? 403 : 503);
  return json({saved: true});
}

export const POST = mutate;
export const PATCH = mutate;
