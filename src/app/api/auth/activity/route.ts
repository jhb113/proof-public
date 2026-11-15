import type { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return unavailable();
  const {data: {user}, error: authError} = await context.supabase.auth.getUser();
  if (authError || !user) return context.json({error: "로그인이 필요합니다."}, 401);
  const {data, error} = await context.supabase.rpc("my_review_activity");
  if (error) return context.json({error: "계정 평가 활동을 불러오지 못했습니다."}, 503);
  const helpful = data.reduce((total, row) => total + row.helpful_count, 0);
  return context.json({
    reviews: data.map(row => ({ideaId: "db-" + row.idea_id, good: row.good})),
    helpful,
    reputation: data.length * 10 + helpful * 5,
  });
}
