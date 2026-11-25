import "server-only";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { requestGeminiQuality } from "@/lib/ideas/gemini-quality";
import { supabaseConfig } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

function qualityConfig() {
  if (process.env.VERCEL_ENV === "preview" || process.env.PROOF_QUALITY_ALLOW_LIVE_TEXT !== "1") return null;
  const database = supabaseConfig();
  const secret = process.env.PROOF_QUALITY_SUPABASE_SECRET?.trim();
  const apiKey = process.env.PROOF_QUALITY_GEMINI_KEY?.trim();
  const model = process.env.PROOF_QUALITY_GEMINI_MODEL?.trim();
  if (!database || !secret?.startsWith("sb_secret_") || !apiKey || !model || !/^gemini-[a-z0-9.-]+$/.test(model)) return null;
  return { url: database.url, secret, apiKey, model };
}

export function qualityConfigured() {
  return Boolean(qualityConfig());
}

export function scheduleReviewQuality(ideaId: string, reviewId: string, userId: string, editCount: number) {
  const config = qualityConfig();
  if (!config) return false;

  after(async () => {
    try {
      const supabase = createClient<Database>(config.url, config.secret, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(6500) }) },
      });
      const claim = await supabase.rpc("claim_review_quality", {
        target_idea: ideaId, target_review: reviewId, reviewer: userId, target_edit: editCount,
      });
      if (claim.error) throw new Error("claim failed");
      const job = claim.data?.[0];
      if (!job) return;

      const analysis = await requestGeminiQuality(job, config);
      const result = analysis.ok ? analysis.result : null;
      const finished = await supabase.rpc("finish_review_quality", {
        target_review: reviewId, target_version: job.idea_version, target_edit: job.edit_count,
        lease: job.claim_token, result, model_name: config.model,
      });
      if (finished.error) throw new Error("finish failed");
    } catch {
      console.warn("[review-quality] analysis job could not be persisted");
    }
  });
  return true;
}
