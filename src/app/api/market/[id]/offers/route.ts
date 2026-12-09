import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { marketWriteError } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";
import type { Json } from "@/lib/supabase/database.types";

type RouteContext = {params: Promise<{id: string}>};
const body = async (request: NextRequest) => {
  const value = await readBody(request, 8 * 1024);
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
};

/** Buyer submits an offer (or a buy-now intent). Mock: no contract or payment. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const {requestId, ...input} = await body(request);
    const key = uuidOf(requestId);
    if (!key) return context.json({error: "요청 식별자를 확인해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("market_submit_offer", {target: id, input: input as Json, request_id: key});
    if (error || !data) {
      const failure = marketWriteError(error?.code, "판매 중인 프로젝트인지, 가격(즉시 구매는 고정 가격, 기간 경쟁은 최저가 이상)과 메시지(10자 이상)를 확인해주세요.");
      return context.json({error: error?.code === "42501" ? "자신의 판매 프로젝트에는 제안할 수 없습니다." : error?.code === "23505" ? "이미 대기 중인 제안이 있습니다." : failure.error}, failure.status);
    }
    return context.json({id: data}, 201);
  } catch {
    return context.json({error: "제안을 처리할 수 없습니다."}, 400);
  }
}

/** Seller accepts/rejects an offer, or the buyer withdraws their own. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!uuidOf((await route.params).id)) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const input = await body(request);
    const offerId = uuidOf(input.offerId);
    if (!offerId || !["accept", "reject", "withdraw"].includes(String(input.action))) return context.json({error: "처리할 제안을 다시 선택해주세요."}, 400);
    const {data, error} = input.action === "withdraw"
      ? await context.supabase.rpc("market_withdraw_offer", {target: offerId}).then(result => ({data: null, error: result.error}))
      : await context.supabase.rpc("market_decide_offer", {target: offerId, accept: input.action === "accept"});
    if (error) { const failure = marketWriteError(error.code, "이미 처리된 제안입니다."); return context.json({error: failure.error}, failure.status); }
    return context.json({dealId: data ?? null});
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}
