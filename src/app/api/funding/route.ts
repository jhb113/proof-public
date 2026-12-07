import { NextRequest, NextResponse } from "next/server";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { campaignSelection, fundingMissing, fundingWriteError, hydrateCampaigns } from "@/lib/server/funding";
import { validateFundingApplication } from "@/lib/funding/types";
import type { Json } from "@/lib/supabase/database.types";

/** Published Mock FUNDING campaigns. Applications under review are never listed here. */
export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return noStore(NextResponse.json({configured: false, campaigns: []}));
  try {
    const {data, error} = await context.supabase.from("funding_campaigns").select(campaignSelection)
      .eq("status", "published").order("published_at", {ascending: false}).limit(60);
    if (error) return fundingMissing(error.code)
      ? context.json({configured: true, ready: false, campaigns: []})
      : context.json({configured: true, campaigns: [], error: "FUNDING 목록을 불러오지 못했습니다."}, 503);
    return context.json({configured: true, ready: true, campaigns: await hydrateCampaigns(context, data ?? [])});
  } catch {
    return context.json({configured: true, campaigns: [], error: "FUNDING 서버에 연결할 수 없습니다."}, 503);
  }
}

/** A new FUNDING application. The validation badge is not required; an operator review is. */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인 후 펀딩을 신청할 수 있습니다."}, 401);
    if (!user.email_confirmed_at) return context.json({error: "이메일 인증을 완료해주세요."}, 403);
    const validated = validateFundingApplication(await readBody(request, 64 * 1024));
    if (validated.error) return context.json({error: validated.error}, 400);
    if (!validated.data!.idea_id) return context.json({error: "펀딩을 신청할 IDEA를 선택해주세요."}, 400);
    const {data: idea, error: ideaError} = await context.supabase.from("ideas").select("author_id,visibility,deleted_at")
      .eq("id", validated.data!.idea_id).maybeSingle();
    if (ideaError) return context.json({error: "IDEA를 확인할 수 없습니다."}, 503);
    if (!idea || idea.author_id !== user.id) return context.json({error: "자신이 작성한 IDEA로만 펀딩을 신청할 수 있습니다."}, 403);
    if (idea.visibility !== "published" || idea.deleted_at) return context.json({error: "공개 중인 IDEA만 펀딩을 신청할 수 있습니다."}, 400);
    const {data: id, error} = await context.supabase.rpc("funding_submit", {target: null, expected_revision: null, input: validated.data as unknown as Json});
    if (error || !id) {
      const failure = fundingWriteError(error?.code, "신청 내용을 확인해주세요. 리워드 제공 예정일은 모집 종료 7일 이후여야 합니다.");
      return context.json({error: failure.error}, failure.status);
    }
    return context.json({id}, 201);
  } catch {
    return context.json({error: "펀딩 신청 요청을 처리할 수 없습니다."}, 400);
  }
}
