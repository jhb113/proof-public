import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { campaignSelection, fundingMissing, hydrateCampaigns, viewerRole } from "@/lib/server/funding";

/** Operator review queue. RLS only returns unpublished applications to operators and their creators. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {user, isOperator} = await viewerRole(context);
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    if (!isOperator) return context.json({error: "운영자만 펀딩 심사 화면을 이용할 수 있습니다."}, 403);
    const [pending, recent] = await Promise.all([
      context.supabase.from("funding_campaigns").select(campaignSelection).eq("status", "submitted").order("submitted_at").limit(100),
      context.supabase.from("funding_campaigns").select(campaignSelection).in("status", ["changes_requested", "approved", "rejected"])
        .order("updated_at", {ascending: false}).limit(30),
    ]);
    if (pending.error || recent.error) {
      return context.json({error: fundingMissing(pending.error?.code ?? recent.error?.code) ? "FUNDING 서버 준비가 아직 완료되지 않았습니다." : "심사 목록을 불러오지 못했습니다."}, 503);
    }
    const [queue, decided] = await Promise.all([hydrateCampaigns(context, pending.data ?? []), hydrateCampaigns(context, recent.data ?? [])]);
    return context.json({queue, decided, operatorId: user.id});
  } catch {
    return context.json({error: "FUNDING 서버에 연결할 수 없습니다."}, 503);
  }
}
