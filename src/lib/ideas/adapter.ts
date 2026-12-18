import type { IdeaRow } from "@/lib/supabase/database.types";
import type { DatabaseIdea } from "@/lib/ideas/types";
import type { RequestClient } from "@/lib/supabase/server";
import type { RichDocument } from "@/lib/ideas/rich-content";
import { validateRichContent } from "@/lib/ideas/rich-content";
import { isSolutionAccess, validateQuestions } from "@/lib/ideas/questions";

// The method (solution, details, rich content) is not selected with the idea: its creator
// chooses who may read it, so it comes from idea_open_solutions / open_idea_solution.
export const publicIdeaSelection = "id,author_id,title,problem,category,image_path,visibility,created_at,updated_at,profiles!ideas_author_id_fkey(display_name)" as const;
const lifecycleSelection = "id,summary,target_audience,development_stage,evidence_url,media_paths,cover_path,current_version,revision,deleted_at,workaround,questions,solution_access" as const;
const legacyLifecycleSelection = "id,summary,target_audience,development_stage,evidence_url,media_paths,cover_path,current_version,revision,deleted_at" as const;
type LifecycleMeta = Pick<IdeaRow,"id"|"summary"|"target_audience"|"development_stage"|"evidence_url"|"media_paths"|"cover_path"|"current_version"|"revision"|"deleted_at"|"workaround"|"questions"|"solution_access">;
type Method = {idea_id: string; solution: string; details: string | null; content: RichDocument | null};
type MethodRequest = "pending" | "approved" | "declined";
const missingColumn = ["PGRST204", "42703"];

async function lifecycleMetadata(context: RequestClient, ids: string[]):Promise<{data:LifecycleMeta[]|null;error:{code:string}|null}> {
  const current = await context.supabase.from("ideas").select(lifecycleSelection).in("id", ids);
  if (!current.error || !missingColumn.includes(current.error.code)) return current as unknown as {data:LifecycleMeta[]|null;error:{code:string}|null};
  // During a staged deploy, the application runs before the questions migration. Fall back to the previous projection.
  return context.supabase.from("ideas").select(legacyLifecycleSelection).in("id", ids) as unknown as Promise<{data:LifecycleMeta[]|null;error:{code:string}|null}>;
}

async function openMethods(context: RequestClient, ids: string[]): Promise<Method[]> {
  const opened = await context.supabase.rpc("idea_open_solutions", {target_ideas: ids});
  if (!opened.error) return opened.data ?? [];
  if (opened.error.code !== "PGRST202") throw new Error("Idea methods unavailable");
  // Before the access migration every method is public and its columns are still readable.
  const direct = await context.supabase.from("ideas").select("id,solution,details,content").in("id", ids);
  if (direct.error) throw new Error("Idea methods unavailable");
  return (direct.data ?? []).map(row => ({idea_id: row.id, solution: row.solution, details: row.details ?? null, content: row.content ?? null}));
}

/** Opens a restricted method for one reader. The database records the view. */
async function openRestrictedMethod(context: RequestClient, id: string): Promise<{method: Method | null; request: MethodRequest | null}> {
  const {data, error} = await context.supabase.rpc("open_idea_solution", {target: id});
  if (error) {
    if (error.code === "PGRST202") return {method: null, request: null};
    throw new Error("Idea method unavailable");
  }
  const row = data?.[0];
  if (!row) return {method: null, request: null};
  const method = row.granted && row.solution !== null ? {idea_id: id, solution: row.solution, details: row.details, content: row.content} : null;
  return {method, request: row.request_status};
}

export function toIdea(row: Omit<IdeaRow,"legacy_source_id"|"solution"> & {solution?: string; profiles?: {display_name: string} | null}): DatabaseIdea {
  const solution = row.solution ?? "";
  return {id: `db-${row.id}`, source: "database", authorId: row.author_id,
    title: row.title, problem: row.problem, solution, description: solution ? `${row.problem} ${solution}` : row.problem,
    category: row.category, creator: row.profiles?.display_name || "Proof 사용자", image: row.image_path,
    visibility: row.visibility, registeredAt: row.created_at.slice(0,10), updatedAt: row.updated_at,
    evaluations: 0, purchase: 0, positive: 0, likes: 0, comments: 0, deepReviews: 0, score: 0, eligible: false};
}

/**
 * Adds metrics, lifecycle fields and the method to ideas.
 * With `open`, a restricted method this reader may see is opened too, which records the view:
 * use it only where one idea is shown in full.
 */
export async function withReviewMetrics(context: RequestClient, ideas: DatabaseIdea[], options: {open?: boolean} = {}) {
  if (!ideas.length) return ideas;
  const ids = ideas.map(idea => idea.id.slice(3));
  const [{data,error}, samples, lifecycle, badges, methods] = await Promise.all([
    context.supabase.rpc("idea_review_metrics", {target_ideas: ids}),
    context.supabase.from("idea_samples").select("idea_id,slug,summary,target_audience,development_stage,allow_reviews").in("idea_id", ids),
    lifecycleMetadata(context, ids),
    context.supabase.from("idea_community_validation").select("idea_id,badge_awarded,reviewers").in("idea_id", ids),
    openMethods(context, ids),
  ]);
  // Either migration can be absent during a staged rollout.
  if (error && error.code !== "PGRST202") throw new Error("Idea review metrics unavailable");
  if (samples.error && !["PGRST205", "42P01"].includes(samples.error.code)) throw new Error("Idea sample metadata unavailable");
  if (lifecycle.error && !missingColumn.includes(lifecycle.error.code)) throw new Error("Idea lifecycle unavailable");
  const byIdea = new Map((data ?? []).map(row => [`db-${row.idea_id}`, row]));
  const samplesByIdea = new Map((samples.data ?? []).map(row => [`db-${row.idea_id}`, row]));
  // Validation is optional decoration: a failed lookup shows no badge or progress rather than failing the list.
  const validation = new Map((badges.error ? [] : badges.data ?? []).map(row => [`db-${row.idea_id}`, row]));
  const lifecycleByIdea = new Map((lifecycle.data ?? []).map(row => [`db-${row.id}`, row]));
  const methodByIdea = new Map(methods.map(row => [`db-${row.idea_id}`, row]));
  const requests = new Map<string, MethodRequest | null>();
  if (options.open) {
    const restricted = ideas.filter(idea => !methodByIdea.has(idea.id) && lifecycleByIdea.get(idea.id)?.solution_access !== "public");
    for (const idea of restricted) {
      const opened = await openRestrictedMethod(context, idea.id.slice(3));
      if (opened.method) methodByIdea.set(idea.id, opened.method);
      requests.set(idea.id, opened.request);
    }
  }
  // A withheld method keeps its images too: only the cover is signed for it.
  const paths = [...new Set((lifecycle.data ?? []).filter(row => !row.deleted_at)
    .flatMap(row => [...(methodByIdea.has(`db-${row.id}`) ? row.media_paths ?? [] : []), ...(row.cover_path ? [row.cover_path] : [])]))];
  const signed = paths.length ? await context.supabase.storage.from("idea-media").createSignedUrls(paths, 120) : null;
  const urls = new Map((signed?.data ?? []).map(item => [item.path, item.signedUrl]));
  return ideas.map(idea => {
    const check = validation.get(idea.id);
    if (check) idea = {...idea, validated: Boolean(check.badge_awarded), validationReviewers: check.reviewers};
    else if (!badges.error) idea = {...idea, validationReviewers: 0};
    const method = methodByIdea.get(idea.id);
    idea = method
      ? {...idea, solution: method.solution, description: `${idea.problem} ${method.solution}`, solutionLocked: false}
      : {...idea, solution: "", solutionLocked: true};
    if (requests.get(idea.id)) idea = {...idea, solutionRequest: requests.get(idea.id)!};
    const meta = lifecycleByIdea.get(idea.id);
    if (meta) {
      const mediaPaths = method ? meta.media_paths ?? [] : [];
      const mediaUrlsByPath = Object.fromEntries(mediaPaths.flatMap(path => {
        const url=urls.get(path); return url ? [[path,url]] : [];
      }));
      const rich = method?.content ? validateRichContent(method.content).data : undefined;
      const coverPath = meta.cover_path ?? undefined;
      const representative = coverPath ? urls.get(coverPath) : rich ? undefined : mediaUrlsByPath[mediaPaths[0]];
      const questions = "questions" in meta ? validateQuestions(meta.questions ?? []).data : undefined;
      idea = {...idea, summary:meta.summary ?? undefined, targetAudience:meta.target_audience ?? undefined,
        developmentStage:meta.development_stage ?? undefined, details:method?.details ?? undefined, evidenceUrl:meta.evidence_url ?? undefined,
        mediaPaths, mediaUrls:mediaPaths.flatMap(path => mediaUrlsByPath[path] || []), mediaUrlsByPath,
        richContent:rich, coverPath, image:representative ?? idea.image,
        workaround:meta.workaround ?? undefined, questions,
        solutionAccess:isSolutionAccess(meta.solution_access) ? meta.solution_access : "public",
        revision:meta.revision, version:meta.current_version, deletedAt:meta.deleted_at ?? undefined,
        canRestore:meta.deleted_at ? Date.parse(meta.deleted_at) + 7*24*60*60*1000 > Date.now() : undefined};
    }
    const sample = samplesByIdea.get(idea.id);
    if (sample) idea = {...idea, sample:{
      slug: sample.slug, summary: sample.summary, targetAudience: sample.target_audience,
      developmentStage: sample.development_stage, allowReviews: sample.allow_reviews,
    }};
    const row = byIdea.get(idea.id);
    if (!row) return idea;
    const percentage = (votes: number) => Math.round(votes * 10000 / row.evaluations) / 100;
    const metrics = {evaluations:row.evaluations, positive:percentage(row.positive_votes), purchase:percentage(row.purchase_votes), deepReviews:row.deep_reviews};
    return {...idea, ...metrics, comments:metrics.evaluations};
  });
}
