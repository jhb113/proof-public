import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError, viewerRole } from "@/lib/server/funding";
import { campaignUuid } from "@/lib/funding/types";

const contentFields = ["title", "category", "summary", "problem", "solution", "target_audience", "development_stage", "details", "evidence_url"] as const;

/** Pending material IDEA changes. Only operators get rows; the function returns nothing for others. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {user, isOperator} = await viewerRole(context);
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    if (!isOperator) return context.json({error: "운영자만 IDEA 수정 심사를 이용할 수 있습니다."}, 403);
    const {data, error} = await context.supabase.rpc("idea_version_queue");
    if (error) return context.json({error: "IDEA 수정 심사 목록을 불러오지 못했습니다."}, 503);
    return context.json({queue: (data ?? []).map(row => ({
      ideaId: row.idea_id, revision: row.revision, version: row.version, changeKind: row.change_kind, reason: row.reason,
      createdAt: row.created_at, author: row.author,
      changes: contentFields
        .filter(field => (row.before_content?.[field] ?? null) !== (row.after_content?.[field] ?? null))
        .map(field => ({field, before: String(row.before_content?.[field] ?? ""), after: String(row.after_content?.[field] ?? "")})),
    }))});
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

/** Apply or reject the newest pending change of an IDEA. The database re-checks operator rights. */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const body = await readBody(request, 4 * 1024);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const ideaId = campaignUuid(input.ideaId);
    const revision = typeof input.revision === "number" && Number.isSafeInteger(input.revision) ? input.revision : null;
    const approve = typeof input.approve === "boolean" ? input.approve : null;
    const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : "";
    if (!ideaId || revision === null || approve === null) return context.json({error: "심사할 수정 요청을 다시 선택해주세요."}, 400);
    if (!approve && note.length < 2) return context.json({error: "반려 사유를 적어주세요."}, 400);
    const {error} = await context.supabase.rpc("idea_version_decide", {target: ideaId, target_revision: revision, approve, note: note || null});
    if (error) {
      const failure = fundingWriteError(error.code, "이미 처리됐거나 더 새로운 수정 요청이 있습니다.");
      return context.json({error: error.code === "42501" ? "운영자 권한이 없거나 자신의 IDEA는 심사할 수 없습니다." : failure.error}, failure.status);
    }
    return context.json({ok: true});
  } catch {
    return context.json({error: "요청을 처리하지 못했습니다."}, 400);
  }
}
