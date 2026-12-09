import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { campaignSelection, fundingMissing, fundingWriteError, hydrateCampaigns, toEvent, toPledge, viewerRole } from "@/lib/server/funding";
import { campaignUuid, validateFundingApplication } from "@/lib/funding/types";
import type { Json } from "@/lib/supabase/database.types";

type RouteContext = {params: Promise<{id: string}>};

/** Campaign detail. RLS shows unpublished applications only to the creator and operators. */
export async function GET(request: NextRequest, route: RouteContext) {
  const context = requestClient(request); if (!context) return unavailable();
  const id = campaignUuid((await route.params).id);
  if (!id) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const [{user, isOperator}, campaign] = await Promise.all([
      viewerRole(context),
      context.supabase.from("funding_campaigns").select(campaignSelection).eq("id", id).maybeSingle(),
    ]);
    if (campaign.error) return context.json({error: fundingMissing(campaign.error.code) ? "FUNDING 서버 준비가 아직 완료되지 않았습니다." : "펀딩을 불러오지 못했습니다."}, 503);
    if (!campaign.data) return context.json({error: "펀딩을 찾을 수 없거나 열람 권한이 없습니다."}, 404);
    const isCreator = user?.id === campaign.data.creator_id;
    const [[hydrated], history, pledges, validation, feedback, mpStatus] = await Promise.all([
      hydrateCampaigns(context, [campaign.data]),
      isCreator || isOperator
        ? context.supabase.from("funding_campaign_events").select("id,campaign_id,actor_role,action,from_status,to_status,note,created_at").eq("campaign_id", id).order("created_at").order("id")
        : Promise.resolve({data: null, error: null}),
      user
        ? context.supabase.from("funding_pledges").select("id,campaign_id,reward_id,backer_id,amount,payment_method,status,created_at,cancelled_at,mp_used,mp_rate").eq("campaign_id", id).eq("backer_id", user.id).order("created_at", {ascending: false})
        : Promise.resolve({data: null, error: null}),
      // The campaign carries the community evidence of its source IDEA. Both reads are optional.
      context.supabase.from("idea_community_validation")
        .select("idea_id,idea_version,reviewers,scored_reviews,high_quality_reviews,positive_intent_reviews,purchase_percent,quality_percent,status,reason,badge_awarded,benefits_held,recheck_due_at")
        .eq("idea_id", campaign.data.idea_id).maybeSingle(),
      context.supabase.rpc("idea_review_summary", {target_idea: campaign.data.idea_id}),
      user ? context.supabase.rpc("my_mp_status") : Promise.resolve({data: null, error: null}),
    ]);
    const highlights = feedback.error ? [] : [...(feedback.data ?? [])]
      .sort((a, b) => b.helpful_count - a.helpful_count)
      .slice(0, 3)
      .map(review => ({id: review.id, author: review.author, purchase: review.purchase, good: review.good, improve: review.improve, helpfulCount: review.helpful_count}));
    return context.json({
      validation: validation.error ? null : validation.data ?? null,
      highlights,
      usableMp: mpStatus.error || !mpStatus.data ? 0 : Number(mpStatus.data.usable_mp),
      mpRate: mpStatus.error || !mpStatus.data ? 100 : Number(mpStatus.data.mp_rate),
      tier: mpStatus.error || !mpStatus.data ? null : mpStatus.data.tier,
      campaign: hydrated,
      viewer: {signedIn: Boolean(user), isCreator, isOperator, emailConfirmed: Boolean(user?.email_confirmed_at)},
      history: history.error ? null : (history.data ?? []).map(toEvent),
      myPledges: pledges.error ? [] : (pledges.data ?? []).map(toPledge),
    });
  } catch {
    return context.json({error: "FUNDING 서버에 연결할 수 없습니다."}, 503);
  }
}

/** Creator actions: resubmit (also edits an approved, unpublished campaign and returns it to review), withdraw, publish. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = campaignUuid((await route.params).id);
  if (!id) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인이 필요합니다."}, 401);
    if (!user.email_confirmed_at) return context.json({error: "이메일 인증을 완료해주세요."}, 403);
    const body = await readBody(request, 64 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "요청 내용을 확인해주세요."}, 400);
    const {action, revision, input} = body as Record<string, unknown>;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) return context.json({error: "최신 상태를 다시 불러와 주세요."}, 400);
    if (action === "resubmit") {
      const validated = validateFundingApplication(input);
      if (validated.error) return context.json({error: validated.error}, 400);
      const {error} = await context.supabase.rpc("funding_submit", {target: id, expected_revision: revision, input: validated.data as unknown as Json});
      if (error) {
        const failure = fundingWriteError(error.code, "심사 대기·보완 요청·발행 대기 상태에서만 신청서를 수정할 수 있습니다.");
        return context.json({error: failure.error}, failure.status);
      }
      return context.json({ok: true, status: "submitted"});
    }
    if (action === "withdraw") {
      const {error} = await context.supabase.rpc("funding_withdraw", {target: id, expected_revision: revision});
      if (error) {
        const failure = fundingWriteError(error.code, "모집이 시작된 펀딩은 신청자가 철회할 수 없습니다. 운영자에게 취소를 요청해주세요.");
        return context.json({error: failure.error}, failure.status);
      }
      return context.json({ok: true, status: "withdrawn"});
    }
    if (action === "publish") {
      const {data, error} = await context.supabase.rpc("funding_publish", {target: id, expected_revision: revision});
      if (error) {
        const failure = fundingWriteError(error.code, "승인된 펀딩만 발행할 수 있습니다. 리워드 제공 예정일이 모집 종료일 이후인지 확인해주세요.");
        return context.json({error: failure.error}, failure.status);
      }
      return context.json({ok: true, status: "published", endsAt: data});
    }
    return context.json({error: "지원하지 않는 작업입니다."}, 400);
  } catch {
    return context.json({error: "펀딩 요청을 처리할 수 없습니다."}, 400);
  }
}
