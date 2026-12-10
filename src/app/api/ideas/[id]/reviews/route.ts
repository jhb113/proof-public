import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import type { CommunityValidationLookup } from "@/lib/ideas/community-validation";
import { parseReview } from "@/lib/ideas/reviews";
import { parseReviewAnswers } from "@/lib/ideas/questions";
import type { Json } from "@/lib/supabase/database.types";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { noStore, requestClient, unavailable } from "@/lib/supabase/server";
import { qualityConfigured, scheduleReviewQuality, scheduleSubmittedReviewQuality } from "@/lib/server/review-quality";

type RouteContext = { params: Promise<{ id: string }> };
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const maxDuration = 45;

export async function GET(request: NextRequest, {params}: RouteContext) {
  const {id} = await params;
  const ideaId = databaseIdeaId(id);
  if (!ideaId) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status:404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const [summary, validation] = await Promise.allSettled([
    context.supabase.rpc("idea_review_summary", {target_idea: ideaId}),
    context.supabase.from("idea_community_validation")
      .select("idea_id,idea_version,reviewers,scored_reviews,high_quality_reviews,positive_intent_reviews,purchase_percent,quality_percent,status,reason,badge_awarded,benefits_held,recheck_due_at")
      .eq("idea_id", ideaId).maybeSingle(),
  ]);
  if (summary.status === "rejected" || summary.value.error) {
    return context.json({error: "평가를 불러오지 못했습니다. DB 연결과 마이그레이션을 확인해주세요."}, 503);
  }
  const {data} = summary.value;
  const validationFailed = validation.status === "rejected" || Boolean(validation.value.error);
  const metrics = validation.status === "fulfilled" && !validationFailed ? validation.value.data : null;
  const validationStatus: CommunityValidationLookup = validationFailed ? "unavailable" : metrics ? "available" : "not_found";
  if (validationFailed) {
    const code = validation.status === "fulfilled" ? validation.value.error?.code : undefined;
    console.warn("[community-validation] metrics lookup failed", code && /^[A-Z0-9]{1,16}$/.test(code) ? code : "unknown");
  }
  const showQuality = qualityConfigured();
  const quality = showQuality && data.length ? await context.supabase.from("idea_review_quality")
    .select("review_id,edit_count,status,total,specificity,reasoning,usefulness,relevance,explanation,attempts")
    .eq("idea_id", ideaId) : null;
  const byReview = new Map((quality?.data ?? []).map(row => [row.review_id, row]));
  // The reader's own answers prefill the form when they edit. Row security returns only their own.
  const mine = data.find(review => review.mine);
  const own = mine ? await context.supabase.from("idea_review_answers").select("experience,answers").eq("review_id", mine.id).maybeSingle() : null;
  const myAnswers = own?.data ? {experience: own.data.experience, answers: own.data.answers} : null;
  return context.json({validation: metrics, validationStatus, reviews: data.map(({helpful_count,updated_at,edit_count,editable_until,can_edit,can_delete,author_work,creator_reply,replied_at,applied_at,can_respond,...review}) => {
    const analysis = byReview.get(review.id);
    return {
      ...review, helpfulCount:helpful_count,ideaId:id,updatedAt:updated_at,editCount:edit_count,editableUntil:editable_until,canEdit:can_edit,canDelete:can_delete,
      authorWork:author_work ?? null,creatorReply:creator_reply ?? null,repliedAt:replied_at ?? null,appliedAt:applied_at ?? null,canRespond:can_respond ?? false,
      ...(analysis && analysis.edit_count === edit_count ? { quality: analysis, qualityAvailable: review.mine } : {}),
      ...(review.mine && myAnswers ? {answers: myAnswers} : {}),
    };
  })});
}

async function mutate(request: NextRequest, {params}: RouteContext) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;
  const {id} = await params;
  const ideaId = databaseIdeaId(id);
  if (!ideaId) return noStore(NextResponse.json({error: "아이디어를 찾을 수 없습니다."}, {status:404}));
  const context = requestClient(request);
  if (!context) return unavailable();
  const {supabase, json} = context;
  const {data: {user}, error: authError} = await supabase.auth.getUser();
  if (authError || !user) return json({error: "로그인 후 참여할 수 있습니다."}, 401);
  if (!user.email_confirmed_at) return json({error:"이메일 인증을 완료해주세요."},403);
  const body = request.method === "DELETE" ? null : await readBody(request).catch(() => null);
  if (request.method === "POST" && body && typeof body === "object" && "retryQuality" in body) {
    if (Object.keys(body).length !== 1 || typeof body.retryQuality !== "string" || !uuid.test(body.retryQuality)) {
      return json({error:"분석 요청을 확인해주세요."},400);
    }
    const {data: own, error} = await supabase.from("idea_reviews").select("id,edit_count")
      .eq("id", body.retryQuality).eq("idea_id", ideaId).eq("author_id", user.id).is("deleted_at", null).maybeSingle();
    if (error) return json({error:"평가를 확인하지 못했어요."},503);
    if (!own) return json({error:"내 평가를 찾을 수 없어요."},404);
    if (!scheduleReviewQuality(ideaId, own.id, user.id, own.edit_count)) {
      return json({error:"AI 품질 분석을 아직 이용할 수 없어요."},503);
    }
    return json({saved:true},202);
  }
  if (request.method === "POST" || request.method === "PUT") {
    // Answers to the creator's questions travel with the review but are stored beside it.
    const {answers: rawAnswers, ...fields} = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const review = parseReview(fields);
    if (!review) return json({error: "평가 항목과 의견의 길이를 확인해주세요."}, 400);
    const answers = rawAnswers === undefined ? null : parseReviewAnswers(rawAnswers);
    if (rawAnswers !== undefined && !answers) return json({error: "질문에 대한 답을 확인해주세요."}, 400);
    const saveAnswers = async () => {
      if (!answers) return null;
      const {error} = await supabase.rpc("save_review_answers", {target_idea: ideaId, experience: answers.experience, answers: answers.answers as unknown as Json});
      // The review is saved either way; a refused answer is reported, not rolled back.
      return error ? (error.code === "22023" ? "질문에 대한 답이 아이디어의 질문과 맞지 않아 저장하지 못했어요." : "질문에 대한 답을 저장하지 못했어요.") : null;
    };
    const {data: idea, error: lookupError} = await supabase.from("ideas").select("author_id").eq("id", ideaId).eq("visibility", "published").maybeSingle();
    if (lookupError) return json({error: "아이디어를 조회하지 못했습니다."}, 503);
    if (!idea) return json({error: "공개 아이디어를 찾을 수 없습니다."}, 404);
    if (idea.author_id === user.id) return json({error: "자신의 아이디어는 평가할 수 없습니다."}, 403);
    const sample = await supabase.from("idea_samples").select("allow_reviews").eq("idea_id",ideaId).maybeSingle();
    if (sample.error) return json({error:"샘플 평가 정책을 확인하지 못했습니다."},503);
    if (sample.data?.allow_reviews === false) return json({error:"샘플 프로젝트는 평가가 보류되어 있습니다."},403);
    if (request.method === "PUT") {
      const {data:active,error:activeError} = await supabase.from("ideas").select("current_version").eq("id",ideaId).maybeSingle();
      if (activeError || !active?.current_version) return json({error:"현재 버전을 확인할 수 없습니다."},503);
      const {data,error}=await supabase.from("idea_reviews").update(review).eq("idea_id",ideaId).eq("idea_version",active.current_version)
        .eq("author_id",user.id).is("deleted_at",null).select("id,edit_count").maybeSingle();
      if (error) return json({error:error.code==="P0001"?"작성 후 30일 이내 최대 3회까지 수정할 수 있습니다.":"평가를 수정하지 못했습니다."},error.code==="P0001"?409:error.code==="42501"?403:503);
      if (!data) return json({error:"수정할 내 평가를 찾을 수 없습니다."},404);
      if (!sample.data) scheduleSubmittedReviewQuality(ideaId, data.id, user.id, data.edit_count);
      const answerError = await saveAnswers();
      return json({saved:true, ...(answerError ? {answerError} : {})});
    }
    const {data, error} = await supabase.from("idea_reviews").insert({idea_id: ideaId, ...review}).select("id,edit_count").single();
    if (error?.code === "23505") return json({error: "이미 평가한 아이디어입니다."}, 409);
    if (error) return json({error: "평가를 저장하지 못했습니다."}, error.code === "42501" ? 403 : 503);
    if (data && !sample.data) scheduleSubmittedReviewQuality(ideaId, data.id, user.id, data.edit_count);
    // The first-review reward is written by a trigger in the same insert, so the ledger already says what was earned.
    // A failed lookup just means no animation; the review itself is saved.
    const earned = data ? await supabase.from("reward_events").select("state,rep_delta,pending_mp_delta")
      .eq("review_id", data.id).eq("kind", "first_review").maybeSingle() : null;
    const reward = earned?.data ? {rep: earned.data.rep_delta, mp: earned.data.pending_mp_delta, capped: earned.data.state === "cap_pending"} : null;
    const answerError = await saveAnswers();
    return json({saved: true, reward, ...(answerError ? {answerError} : {})}, 201);
  }
  if (request.method === "DELETE") {
    const {data:own,error:lookupError}=await supabase.from("idea_reviews").select("id").eq("idea_id",ideaId)
      .eq("author_id",user.id).is("deleted_at",null).order("idea_version",{ascending:false}).limit(1).maybeSingle();
    if (lookupError) return json({error:"내 평가를 조회하지 못했습니다."},503);
    if (!own) return json({error:"삭제할 내 평가를 찾을 수 없습니다."},404);
    const {data,error}=await supabase.from("idea_reviews").update({deleted_at:new Date().toISOString()})
      .eq("id",own.id).eq("author_id",user.id).is("deleted_at",null).select("id").maybeSingle();
    if (error) return json({error:"평가를 삭제하지 못했습니다."},error.code==="42501"?403:503);
    if (!data) return json({error:"삭제할 내 평가를 찾을 수 없습니다."},404);
    return json({saved:true});
  }
  if (!body || typeof body !== "object" || !("reviewId" in body) || !("marked" in body) ||
      Object.keys(body).length !== 2 || typeof body.reviewId !== "string" || !uuid.test(body.reviewId) || typeof body.marked !== "boolean") {
    return json({error: "Helpful 요청을 확인해주세요."}, 400);
  }
  const {data: review, error: lookupError} = await supabase.from("idea_reviews").select("author_id").eq("id", body.reviewId).eq("idea_id", ideaId).maybeSingle();
  if (lookupError) return json({error: "평가를 조회하지 못했습니다."}, 503);
  if (!review) return json({error: "평가를 찾을 수 없습니다."}, 404);
  if (review.author_id === user.id) return json({error: "자신의 평가에는 Helpful을 표시할 수 없습니다."}, 403);
  const {error} = body.marked
    ? await supabase.from("idea_review_helpful").insert({review_id: body.reviewId})
    : await supabase.from("idea_review_helpful").delete().eq("review_id", body.reviewId).eq("voter_id", user.id);
  if (error && !(body.marked && error.code === "23505")) return json({error: "Helpful을 저장하지 못했습니다."}, error.code === "42501" ? 403 : 503);
  return json({saved: true});
}

export const POST = mutate;
export const PATCH = mutate;
export const PUT = mutate;
export const DELETE = mutate;
