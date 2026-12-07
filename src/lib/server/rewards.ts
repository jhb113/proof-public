import "server-only";
import type { RewardSummary, RewardTier } from "@/lib/rewards";
import type { RequestClient } from "@/lib/supabase/server";

export async function readOwnRewards(supabase: RequestClient["supabase"]): Promise<RewardSummary | null> {
  const [summary, usable] = await Promise.all([supabase.rpc("my_reward_summary"), supabase.rpc("my_usable_mp")]);
  if (summary.error || !summary.data) return null;
  // MP spent as a mock pledge discount is held until the pledge is cancelled.
  return {...summary.data, usable_mp: usable.error ? null : Number(usable.data ?? 0)};
}

export async function readPublicRewardTier(supabase: RequestClient["supabase"], profileId: string): Promise<RewardTier | null> {
  const { data, error } = await supabase.from("reward_rep_totals").select("tier").eq("recipient_id", profileId).maybeSingle();
  return error ? null : data?.tier ?? "Newcomer";
}
