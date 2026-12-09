import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { marketWriteError } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";

type RouteContext = {params: Promise<{id: string}>};

/** Buyer requests data room access. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  const {error} = await context.supabase.rpc("market_request_access", {target: id});
  if (error) { const failure = marketWriteError(error.code, "판매 중인 프로젝트만 열람을 요청할 수 있습니다."); return context.json({error: failure.error}, failure.status); }
  return context.json({ok: true}, 201);
}

/** Seller approves or rejects a data room request. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!uuidOf((await route.params).id)) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const input = await readBody(request, 1024) as Record<string, unknown>;
    const requestId = uuidOf(input?.requestId);
    if (!requestId || typeof input.approve !== "boolean") return context.json({error: "처리할 요청을 다시 선택해주세요."}, 400);
    const {error} = await context.supabase.rpc("market_decide_access", {target: requestId, approve: input.approve});
    if (error) { const failure = marketWriteError(error.code, "이미 처리된 요청입니다."); return context.json({error: failure.error}, failure.status); }
    return context.json({ok: true});
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}
