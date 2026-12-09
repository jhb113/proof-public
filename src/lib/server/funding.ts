import "server-only";
import type { RequestClient } from "@/lib/supabase/server";
import type { FundingCampaignRow, FundingEventRow, FundingPledgeRow, FundingRewardRow } from "@/lib/supabase/database.types";
import type { FundingCampaign, FundingEvent, FundingPledge } from "@/lib/funding/types";
import { publicIdeaSelection, toIdea, withReviewMetrics } from "@/lib/ideas/adapter";

export const campaignSelection = "id,idea_id,creator_id,status,title,summary,plan,schedule,material_urls,has_working_prototype,prototype_evidence_url,goal_amount,duration_days,reward_delivery_date,revision,submitted_at,published_at,ends_at,created_at,updated_at" as const;
const rewardSelection = "id,campaign_id,position,title,description,price,quantity_limit,mp_price,mp_quantity" as const;

/** Missing FUNDING objects mean the additive migration is not applied yet. */
export const fundingMissing = (code?: string) => code === "PGRST205" || code === "PGRST202" || code === "42P01" || code === "42883";

export async function hydrateCampaigns(context: RequestClient, rows: FundingCampaignRow[]): Promise<FundingCampaign[]> {
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);
  const creatorIds = [...new Set(rows.map(row => row.creator_id))];
  const ideaIds = [...new Set(rows.map(row => row.idea_id))];
  const [rewards, totals, profiles, ideas, mpCounts] = await Promise.all([
    context.supabase.from("funding_rewards").select(rewardSelection).in("campaign_id", ids).order("position"),
    context.supabase.rpc("funding_campaign_totals", {target_campaigns: ids}),
    context.supabase.from("profiles").select("id,display_name").in("id", creatorIds),
    context.supabase.from("ideas").select(publicIdeaSelection).in("id", ideaIds),
    context.supabase.rpc("funding_mp_exchange_counts", {target_campaigns: ids}),
  ]);
  const exchangedByReward = new Map<string, number>((mpCounts.error ? [] : mpCounts.data ?? []).map((row): [string, number] => [row.reward_id, Number(row.exchanged)]));
  if (rewards.error || totals.error) throw new Error("FUNDING data unavailable");
  // An IDEA hidden later (draft, deleted or not visible to this viewer) leaves the campaign readable with a fallback image.
  const ideaCards = ideas.error ? [] : await withReviewMetrics(context, (ideas.data ?? []).map(toIdea)).catch(() => []);
  const ideaById = new Map(ideaCards.map(idea => [idea.id.slice(3), idea]));
  type Totals = {raised: number; backers: number; reward_counts: Record<string, number> | null};
  const names = new Map<string, string>((profiles.data ?? []).map(row => [row.id, row.display_name]));
  const totalById = new Map<string, Totals>((totals.data ?? []).map(row => [row.campaign_id, row]));
  const rewardsByCampaign = new Map<string, FundingRewardRow[]>();
  for (const reward of (rewards.data ?? []) as FundingRewardRow[]) rewardsByCampaign.set(reward.campaign_id, [...(rewardsByCampaign.get(reward.campaign_id) ?? []), reward]);
  return rows.map(row => {
    const total = totalById.get(row.id);
    const idea = ideaById.get(row.idea_id);
    return {
      id: row.id, ideaId: row.idea_id, creatorId: row.creator_id, creator: names.get(row.creator_id) || "Proof 사용자",
      status: row.status, title: row.title, summary: row.summary, plan: row.plan, schedule: row.schedule,
      materialUrls: row.material_urls, hasWorkingPrototype: row.has_working_prototype, prototypeEvidenceUrl: row.prototype_evidence_url,
      goalAmount: row.goal_amount, durationDays: row.duration_days, rewardDeliveryDate: row.reward_delivery_date,
      revision: row.revision, submittedAt: row.submitted_at, publishedAt: row.published_at, endsAt: row.ends_at, updatedAt: row.updated_at,
      raised: Number(total?.raised ?? 0), backers: Number(total?.backers ?? 0),
      rewards: (rewardsByCampaign.get(row.id) ?? []).map(reward => ({
        id: reward.id, position: reward.position, title: reward.title, description: reward.description, price: reward.price,
        quantityLimit: reward.quantity_limit, reserved: Number(total?.reward_counts?.[reward.id] ?? 0),
        mpPrice: reward.mp_price ?? null, mpQuantity: reward.mp_quantity ?? null, mpExchanged: exchangedByReward.get(reward.id) ?? 0,
      })),
      idea: idea ? {title: idea.title, image: idea.image, category: idea.category, validated: Boolean(idea.validated)} : null,
    };
  });
}

export const toEvent = (row: FundingEventRow): FundingEvent => ({
  id: row.id, actorRole: row.actor_role, action: row.action, fromStatus: row.from_status, toStatus: row.to_status, note: row.note, createdAt: row.created_at,
});

export const toPledge = (row: FundingPledgeRow): FundingPledge => ({
  id: row.id, campaignId: row.campaign_id, rewardId: row.reward_id, amount: row.amount, paymentMethod: row.payment_method,
  status: row.status, createdAt: row.created_at, cancelledAt: row.cancelled_at, mpUsed: row.mp_used ?? 0, mpRate: row.mp_rate ?? 100,
});

export async function viewerRole(context: RequestClient) {
  const {data: {user}} = await context.supabase.auth.getUser();
  if (!user) return {user: null, isOperator: false};
  const {data, error} = await context.supabase.rpc("is_proof_operator");
  return {user, isOperator: !error && data === true};
}

/** Maps database error codes from the FUNDING functions to user-facing responses. */
export function fundingWriteError(code: string | undefined, fallback: string): {error: string; status: number} {
  if (fundingMissing(code)) return {error: "FUNDING 서버 준비가 아직 완료되지 않았습니다.", status: 503};
  if (code === "PT409" || code === "40001") return {error: "다른 곳에서 먼저 변경했습니다. 새로고침 후 다시 시도해주세요.", status: 409};
  if (code === "23505") return {error: "이 IDEA에는 이미 진행 중인 펀딩 신청이 있습니다.", status: 409};
  if (code === "42501") return {error: "이 작업을 할 권한이 없거나 대상을 찾을 수 없습니다.", status: 403};
  if (code === "22023") return {error: fallback, status: 400};
  return {error: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.", status: 503};
}
