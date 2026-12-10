import { NextRequest } from "next/server";
import { requestClient, noStore, unavailable } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { rejectCrossOrigin, readBody } from "@/lib/server/http";
import { validateIdeaInput } from "@/lib/ideas/types";
import { toIdea, publicIdeaSelection, withReviewMetrics } from "@/lib/ideas/adapter";
import type { Json } from "@/lib/supabase/database.types";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return noStore(NextResponse.json({configured:false,ideas:[]}));
  try {
    const {data:{user}} = await context.supabase.auth.getUser();
    let query = context.supabase.from("ideas").select(publicIdeaSelection).order("created_at",{ascending:false}).limit(200);
    if (!user) query = query.eq("visibility","published");
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [{data,error}, recent, mine] = await Promise.all([
      query,
      context.supabase.from("idea_reviews").select("idea_id").gte("created_at", since)
        .order("created_at", {ascending:false}).limit(100),
      // Lets cards stop advertising the first-review reward on ideas this user already reviewed.
      user ? context.supabase.from("idea_reviews").select("idea_id").eq("author_id", user.id).limit(1000) : null,
    ]);
    if (error) return context.json({configured:true,ideas:[],error:"IDEA 데이터를 조회하지 못했습니다. 서버 연결과 DB 마이그레이션을 확인해주세요."},503);
    const recentReviewIds = recent.error ? null : [...new Set(recent.data.map(row => `db-${row.idea_id}`))];
    const reviewedIdeaIds = !mine || mine.error ? null : [...new Set(mine.data.map(row => `db-${row.idea_id}`))];
    return context.json({configured:true,ideas:await withReviewMetrics(context, (data ?? []).map(toIdea)),recentReviewIds,reviewedIdeaIds});
  } catch {return context.json({configured:true,ideas:[],error:"IDEA 서버에 연결할 수 없습니다."},503);}
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data:{user},error:authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error:"로그인 후 아이디어를 등록할 수 있습니다."},401);
    if (!user.email_confirmed_at) return context.json({error:"이메일 인증을 완료해주세요."},403);
    const validated = validateIdeaInput(await readBody(request, 400 * 1024));
    if (validated.error) return context.json({error:validated.error},400);
    const input = validated.data!;
    if (!input.summary || !input.target_audience || !input.development_stage) return context.json({error:"한 줄 소개, 대상 사용자, 개발 단계를 입력해주세요."},400);
    const key = request.headers.get("idempotency-key");
    if (key && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return context.json({error:"등록 요청 식별자를 확인해주세요."},400);
    const {data:id,error:writeError} = await context.supabase.rpc("write_idea_v2",{target:null,expected_revision:null,
      input:{...input, ...(key ? {client_request_id:key} : {})} as unknown as Json,change_kind:"minor",reason:"최초 등록"});
    if (writeError || !id) return context.json({error:"아이디어를 저장하지 못했습니다. Phase 2 스키마와 입력을 확인해주세요."},writeError?.code==="42501" ? 403 : writeError?.code==="22023" ? 400 : 503);
    const {data,error} = await context.supabase.from("ideas").select(publicIdeaSelection).eq("id",id).single();
    if (error || !data) return context.json({error:"아이디어를 저장하지 못했습니다. DB 연결과 접근 권한을 확인해주세요."},error?.code==="42501" ? 403 : 503);
    if (data.author_id !== user.id) return context.json({error:"작성자 검증에 실패했습니다."},403);
    const [idea] = await withReviewMetrics(context,[toIdea(data)]);
    return context.json({idea},201);
  } catch {return context.json({error:"아이디어 등록 요청을 처리할 수 없습니다."},400);}
}
