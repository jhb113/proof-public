import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { marketWriteError } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";
import type { Json } from "@/lib/supabase/database.types";

type RouteContext = {params: Promise<{id: string}>};

/** An investor sends interest. Mock: no investment terms are binding. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const body = await readBody(request, 4 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "관심 메시지를 확인해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("investor_send_interest", {target: id, input: body as Json});
    if (error || !data) {
      const failure = marketWriteError(error?.code, "소속(1자 이상)과 메시지(10자 이상)를 확인해주세요.");
      return context.json({error: error?.code === "42501" ? "자신의 프로젝트에는 관심을 보낼 수 없습니다." : error?.code === "23505" ? "이미 관심을 보낸 프로젝트입니다." : failure.error}, failure.status);
    }
    return context.json({id: data}, 201);
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}

/** The project owner replies: request a meeting or decline. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!uuidOf((await route.params).id)) return context.json({error: "프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const input = await readBody(request, 2 * 1024) as Record<string, unknown>;
    const interestId = uuidOf(input?.interestId);
    const reply = typeof input?.reply === "string" ? input.reply.trim().slice(0, 500) : "";
    if (!interestId || typeof input.meeting !== "boolean" || reply.length < 2) return context.json({error: "답장(2자 이상)을 적어주세요."}, 400);
    const {error} = await context.supabase.rpc("investor_respond", {target: interestId, meeting: input.meeting, reply});
    if (error) { const failure = marketWriteError(error.code, "이미 답장한 관심입니다."); return context.json({error: failure.error}, failure.status); }
    return context.json({ok: true});
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}
