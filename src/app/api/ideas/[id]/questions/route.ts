import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";

// How reviewers answered the creator's questions for the current version. The database
// returns only {locked, respondents} until the reader has reviewed this version.
type RouteContext = {params: Promise<{id: string}>};

export async function GET(request: NextRequest, {params}: RouteContext) {
  const ideaId = databaseIdeaId((await params).id);
  if (!ideaId) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status: 404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {data, error} = await context.supabase.rpc("idea_question_results", {target_idea: ideaId});
  if (error) return context.json({error: "질문 응답을 불러오지 못했습니다."}, error.code === "PGRST202" ? 501 : 503);
  if (!data) return context.json({error: "아이디어를 찾을 수 없습니다."}, 404);
  return context.json({results: data});
}
