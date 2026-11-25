import "server-only";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { classifyQualityFailure, qualityRetryDelay } from "@/lib/ideas/quality-retry";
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

type ClaimTarget = {target_idea:string;target_review:string;reviewer:string;target_edit:number};

function workerClient(config: NonNullable<ReturnType<typeof qualityConfig>>) {
  return createClient<Database>(config.url, config.secret, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(6500) }) },
  });
}

export async function runReviewQuality(target?: ClaimTarget) {
  const config = qualityConfig();
  if (!config) return "disabled";
  const supabase = workerClient(config);
  const claim = await supabase.rpc("claim_review_quality", target ?? {});
  if (claim.error) throw new Error("claim failed");
  const job = claim.data?.[0];
  if (!job) return "idle";

  const analysis = await requestGeminiQuality(job, config);
  const failure = analysis.ok ? null : classifyQualityFailure(analysis.reason, analysis.status);
  const finished = await supabase.rpc("finish_review_quality", {
    target_review: job.review_id, target_version: job.idea_version, target_edit: job.edit_count,
    lease: job.claim_token, result: analysis.ok ? analysis.result : null, model_name: config.model,
    ...(failure && !analysis.ok ? {
      failure,
      http_status: analysis.status ?? null,
      delay_seconds: qualityRetryDelay(failure, job.attempts, analysis.retryAfter ?? null),
    } : {}),
  });
  if (finished.error) throw new Error("finish failed");
  return finished.data ? "processed" : "lease_discarded";
}

function scheduleQuality(target: ClaimTarget, authorizeFreshRevision: boolean) {
  const config = qualityConfig();
  if (!config) return false;
  after(async () => {
    try {
      if (authorizeFreshRevision) {
        const authorized = await workerClient(config).rpc("authorize_review_quality", target);
        if (authorized.error) throw new Error("authorization failed");
        if (!authorized.data) return;
      }
      await runReviewQuality(target);
    } catch {
      console.warn("[review-quality] analysis job could not be persisted");
    }
  });
  return true;
}

export function scheduleReviewQuality(ideaId: string, reviewId: string, userId: string, editCount: number) {
  return scheduleQuality({target_idea:ideaId,target_review:reviewId,reviewer:userId,target_edit:editCount}, false);
}

export function scheduleSubmittedReviewQuality(ideaId: string, reviewId: string, userId: string, editCount: number) {
  return scheduleQuality({target_idea:ideaId,target_review:reviewId,reviewer:userId,target_edit:editCount}, true);
}
