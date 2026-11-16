import { NextRequest } from "next/server";
import { requestClient, noStore, unavailable } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { rejectCrossOrigin, readBody } from "@/lib/server/http";
import { validateIdeaInput } from "@/lib/ideas/types";
import { toIdea, publicIdeaSelection, withReviewMetrics } from "@/lib/ideas/adapter";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return noStore(NextResponse.json({configured:false,ideas:[]}));
  try {
    const {data:{user}} = await context.supabase.auth.getUser();
    let query = context.supabase.from("ideas").select(publicIdeaSelection).order("created_at",{ascending:false}).limit(200);
    if (!user) query = query.eq("visibility","published");
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [{data,error}, recent] = await Promise.all([
      query,
      context.supabase.from("idea_reviews").select("idea_id").gte("created_at", since)
        .order("created_at", {ascending:false}).limit(100),
    ]);
    if (error) return context.json({configured:true,ideas:[],error:"IDEA 데이터를 조회하지 못했습니다. 서버 연결과 DB 마이그레이션을 확인해주세요."},503);
    const recentReviewIds = recent.error ? null : [...new Set(recent.data.map(row => `db-${row.idea_id}`))];
    return context.json({configured:true,ideas:await withReviewMetrics(context, (data ?? []).map(toIdea)),recentReviewIds});
  } catch {return context.json({configured:true,ideas:[],error:"IDEA 서버에 연결할 수 없습니다."},503);}
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data:{user},error:authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error:"로그인 후 아이디어를 등록할 수 있습니다."},401);
    const validated = validateIdeaInput(await readBody(request));
    if (validated.error) return context.json({error:validated.error},400);
    // No author_id in request payload or INSERT: DB default+trigger bind auth.uid().
    const {data,error} = await context.supabase.from("ideas").insert(validated.data!).select(publicIdeaSelection).single();
    if (error || !data) return context.json({error:"아이디어를 저장하지 못했습니다. DB 연결과 접근 권한을 확인해주세요."},error?.code==="42501" ? 403 : 503);
    if (data.author_id !== user.id) return context.json({error:"작성자 검증에 실패했습니다."},403);
    return context.json({idea:toIdea(data)},201);
  } catch {return context.json({error:"아이디어 등록 요청을 처리할 수 없습니다."},400);}
}
