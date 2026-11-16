import type { IdeaRow } from "@/lib/supabase/database.types";
import type { DatabaseIdea } from "@/lib/ideas/types";
import { fundingScore } from "@/lib/evaluation-metrics";
import { isFundingEligible } from "@/lib/idea-validation";
import type { RequestClient } from "@/lib/supabase/server";

export const publicIdeaSelection = "id,author_id,title,problem,solution,category,image_path,visibility,created_at,updated_at,profiles!ideas_author_id_fkey(display_name)" as const;

export function toIdea(row: Omit<IdeaRow,"legacy_source_id"> & {profiles?: {display_name: string} | null}): DatabaseIdea {
  return {id: `db-${row.id}`, source: "database", authorId: row.author_id,
    title: row.title, problem: row.problem, solution: row.solution, description: `${row.problem} ${row.solution}`,
    category: row.category, creator: row.profiles?.display_name || "Proof 사용자", image: row.image_path,
    visibility: row.visibility, registeredAt: row.created_at.slice(0,10), updatedAt: row.updated_at,
    evaluations: 0, purchase: 0, positive: 0, likes: 0, comments: 0, deepReviews: 0, score: 0, eligible: false};
}

export async function withReviewMetrics(context: RequestClient, ideas: DatabaseIdea[]) {
  if (!ideas.length) return ideas;
  const ids = ideas.map(idea => idea.id.slice(3));
  const [{data,error}, samples] = await Promise.all([
    context.supabase.rpc("idea_review_metrics", {target_ideas: ids}),
    context.supabase.from("idea_samples").select("idea_id,slug,summary,target_audience,development_stage,allow_reviews").in("idea_id", ids),
  ]);
  // Either migration can be absent during a staged rollout.
  if (error && error.code !== "PGRST202") throw new Error("Idea review metrics unavailable");
  if (samples.error && !["PGRST205", "42P01"].includes(samples.error.code)) throw new Error("Idea sample metadata unavailable");
  const byIdea = new Map((data ?? []).map(row => [`db-${row.idea_id}`, row]));
  const samplesByIdea = new Map((samples.data ?? []).map(row => [`db-${row.idea_id}`, row]));
  return ideas.map(idea => {
    const sample = samplesByIdea.get(idea.id);
    if (sample) idea = {...idea, sample:{
      slug: sample.slug, summary: sample.summary, targetAudience: sample.target_audience,
      developmentStage: sample.development_stage, allowReviews: sample.allow_reviews,
    }};
    const row = byIdea.get(idea.id);
    if (!row) return idea;
    const percentage = (votes: number) => Math.round(votes * 10000 / row.evaluations) / 100;
    const metrics = {evaluations:row.evaluations, positive:percentage(row.positive_votes), purchase:percentage(row.purchase_votes), deepReviews:row.deep_reviews};
    return {...idea, ...metrics, comments:metrics.evaluations,
      score:fundingScore(metrics.evaluations, metrics.purchase, metrics.positive),
      eligible:idea.visibility === "published" && isFundingEligible(metrics)};
  });
}
