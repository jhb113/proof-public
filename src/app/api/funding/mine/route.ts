import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { campaignSelection, fundingMissing, hydrateCampaigns, toPledge, viewerRole } from "@/lib/server/funding";

/** The signed-in member's applications and Mock pledges for the dashboard. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {user, isOperator} = await viewerRole(context);
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    const [campaigns, pledges] = await Promise.all([
      context.supabase.from("funding_campaigns").select(campaignSelection).eq("creator_id", user.id).order("created_at", {ascending: false}).limit(50),
      context.supabase.from("funding_pledges").select("id,campaign_id,reward_id,backer_id,amount,payment_method,status,created_at,cancelled_at,mp_used,mp_rate")
        .eq("backer_id", user.id).order("created_at", {ascending: false}).limit(100),
    ]);
    if (campaigns.error || pledges.error) {
      const missing = fundingMissing(campaigns.error?.code) || fundingMissing(pledges.error?.code);
      return missing ? context.json({ready: false, isOperator: false, applications: [], pledges: []})
        : context.json({error: "펀딩 활동을 불러오지 못했습니다."}, 503);
    }
    const pledgeRows = pledges.data ?? [];
    const backedIds = [...new Set(pledgeRows.map(row => row.campaign_id))];
    const [applications, backed] = await Promise.all([
      hydrateCampaigns(context, campaigns.data ?? []),
      backedIds.length ? context.supabase.from("funding_campaigns").select("id,title").in("id", backedIds) : Promise.resolve({data: [], error: null}),
    ]);
    const rewardIds = [...new Set(pledgeRows.flatMap(row => row.reward_id ? [row.reward_id] : []))];
    const rewards = rewardIds.length ? await context.supabase.from("funding_rewards").select("id,title").in("id", rewardIds) : {data: [], error: null};
    const titles = new Map<string, string>((backed.data ?? []).map(row => [row.id, row.title]));
    const rewardTitles = new Map<string, string>((rewards.data ?? []).map(row => [row.id, row.title]));
    return context.json({
      ready: true, isOperator, applications,
      pledges: pledgeRows.map(row => ({...toPledge(row), campaignTitle: titles.get(row.campaign_id) ?? "모의 펀딩", rewardTitle: row.reward_id ? rewardTitles.get(row.reward_id) ?? null : null})),
    });
  } catch {
    return context.json({error: "FUNDING 서버에 연결할 수 없습니다."}, 503);
  }
}
