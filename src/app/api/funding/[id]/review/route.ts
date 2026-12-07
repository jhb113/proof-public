import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError, viewerRole } from "@/lib/server/funding";
import { campaignUuid, reviewDecisions, type ReviewDecision } from "@/lib/funding/types";

type RouteContext = {params: Promise<{id: string}>};

/** Operator decision. Checked here and again inside funding_review (operator grant + RLS). */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = campaignUuid((await route.params).id);
  if (!id) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {user, isOperator} = await viewerRole(context);
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    if (!isOperator) return context.json({error: "운영자만 펀딩 신청을 심사할 수 있습니다."}, 403);
    const body = await readBody(request, 16 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "심사 내용을 확인해주세요."}, 400);
    const {decision, note, revision} = body as Record<string, unknown>;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) return context.json({error: "최신 신청서를 다시 불러와 주세요."}, 400);
    if (typeof decision !== "string" || !reviewDecisions.includes(decision as ReviewDecision)) return context.json({error: "심사 결정을 선택해주세요."}, 400);
    const cleanNote = typeof note === "string" ? note.trim() : "";
    if (cleanNote.length > 1000) return context.json({error: "심사 의견은 1,000자 이내로 작성해주세요."}, 400);
    if (decision !== "approve" && cleanNote.length < 5) return context.json({error: "보완 요청과 반려에는 5자 이상의 사유가 필요합니다."}, 400);
    const {error} = await context.supabase.rpc("funding_review", {target: id, expected_revision: revision, decision, note: cleanNote || null});
    if (error) {
      const failure = fundingWriteError(error.code, "심사 대기 중인 신청만 결정할 수 있습니다.");
      return context.json({error: error.code === "42501" ? "자신의 신청은 심사할 수 없거나 권한이 없습니다." : failure.error}, failure.status);
    }
    return context.json({ok: true});
  } catch {
    return context.json({error: "심사 요청을 처리할 수 없습니다."}, 400);
  }
}
