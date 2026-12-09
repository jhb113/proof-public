import "server-only";
import type { RequestClient } from "@/lib/supabase/server";
import { publicIdeaSelection, toIdea, withReviewMetrics } from "@/lib/ideas/adapter";
import type { IdeaSummary, InvestorProject, Listing } from "@/lib/market/types";
import type { InvestorProjectRow, MarketListingRow } from "@/lib/supabase/database.types";

/** Source IDEA cards with their current validation numbers, keyed by raw IDEA id. */
export async function ideaSummaries(context: RequestClient, ids: string[]): Promise<Map<string, IdeaSummary>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const [ideas, validation] = await Promise.all([
    context.supabase.from("ideas").select(publicIdeaSelection).in("id", unique),
    context.supabase.from("idea_community_validation").select("idea_id,idea_version,reviewers,purchase_percent").in("idea_id", unique),
  ]);
  const cards = ideas.error ? [] : await withReviewMetrics(context, (ideas.data ?? []).map(toIdea)).catch(() => []);
  type Metric = {idea_id: string; idea_version: number; reviewers: number; purchase_percent: number | null};
  const metrics = new Map<string, Metric>((validation.error ? [] : (validation.data ?? []) as Metric[]).map((row): [string, Metric] => [row.idea_id, row]));
  return new Map(cards.map(card => {
    const id = card.id.slice(3);
    const metric = metrics.get(id);
    return [id, {id, title: card.title, image: card.image, category: card.category, creator: card.creator,
      summary: card.summary || card.description, reviewers: metric?.reviewers ?? 0,
      purchasePercent: metric?.purchase_percent ?? null, version: metric?.idea_version ?? card.version ?? 1}];
  }));
}

/** Display names for the given profiles. */
export async function profileNames(context: RequestClient, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<string, string>();
  const {data} = await context.supabase.from("profiles").select("id,display_name").in("id", unique);
  return new Map<string, string>((data ?? []).map(row => [row.id, row.display_name]));
}

/** Maps database error codes from the marketplace and investor functions to responses. */
export function marketWriteError(code: string | undefined, fallback: string) {
  if (code === "PGRST202" || code === "PGRST205" || code === "42P01" || code === "42883") return {error: "서버 준비가 아직 완료되지 않았습니다.", status: 503};
  if (code === "23505") return {error: "이미 진행 중인 항목이 있습니다.", status: 409};
  if (code === "42501") return {error: "이 작업을 할 권한이 없습니다.", status: 403};
  if (code === "22023") return {error: fallback, status: 400};
  return {error: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.", status: 503};
}

export const listingSelection = "id,idea_id,seller_id,sale_type,asking_price,reserve_price,offer_deadline,stage,business_model,progress,included_assets,excluded_assets,status,created_at,updated_at" as const;

export async function hydrateListings(context: RequestClient, rows: MarketListingRow[]): Promise<Listing[]> {
  if (!rows.length) return [];
  const [stats, ideas] = await Promise.all([
    context.supabase.rpc("market_listing_stats", {target_listings: rows.map(row => row.id)}),
    ideaSummaries(context, rows.map(row => row.idea_id)),
  ]);
  type Stat = {listing_id: string; offers: number; top_offer: number | null};
  const byListing = new Map<string, Stat>((stats.error ? [] : (stats.data ?? []) as Stat[]).map((row): [string, Stat] => [row.listing_id, row]));
  return rows.map(row => ({
    id: row.id, ideaId: row.idea_id, sellerId: row.seller_id, saleType: row.sale_type, askingPrice: row.asking_price, reservePrice: row.reserve_price,
    offerDeadline: row.offer_deadline, stage: row.stage, businessModel: row.business_model, progress: row.progress,
    includedAssets: row.included_assets, excludedAssets: row.excluded_assets, status: row.status, createdAt: row.created_at,
    offers: Number(byListing.get(row.id)?.offers ?? 0), topOffer: byListing.get(row.id)?.top_offer ?? null, idea: ideas.get(row.idea_id) ?? null,
  }));
}


export const projectSelection = "id,idea_id,owner_id,investment_stage,desired_amount,team_size,market,business_model,progress,team,use_of_funds,status,created_at,updated_at" as const;

export async function hydrateProjects(context: RequestClient, rows: InvestorProjectRow[]): Promise<InvestorProject[]> {
  if (!rows.length) return [];
  const [stats, ideas] = await Promise.all([
    context.supabase.rpc("investor_project_stats", {target_projects: rows.map(row => row.id)}),
    ideaSummaries(context, rows.map(row => row.idea_id)),
  ]);
  const counts = new Map<string, number>((stats.error ? [] : stats.data ?? []).map((row): [string, number] => [row.project_id, Number(row.interests)]));
  return rows.map(row => ({
    id: row.id, ideaId: row.idea_id, ownerId: row.owner_id, investmentStage: row.investment_stage, desiredAmount: row.desired_amount,
    teamSize: row.team_size, market: row.market, businessModel: row.business_model, progress: row.progress, team: row.team,
    useOfFunds: row.use_of_funds, status: row.status, createdAt: row.created_at, interests: counts.get(row.id) ?? 0, idea: ideas.get(row.idea_id) ?? null,
  }));
}
