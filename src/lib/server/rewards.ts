import "server-only";
import type { RewardSummary, RewardTier } from "@/lib/rewards";
import type { RequestClient } from "@/lib/supabase/server";

export async function readOwnRewards(supabase: RequestClient["supabase"]): Promise<RewardSummary | null> {
  const { data, error } = await supabase.rpc("my_reward_summary");
  return error ? null : data;
}

export async function readPublicRewardTier(supabase: RequestClient["supabase"], profileId: string): Promise<RewardTier | null> {
  const { data, error } = await supabase.from("reward_rep_totals").select("tier").eq("recipient_id", profileId).maybeSingle();
  return error ? null : data?.tier ?? "Newcomer";
}
