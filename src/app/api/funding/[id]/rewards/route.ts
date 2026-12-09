import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError } from "@/lib/server/funding";
import { campaignUuid } from "@/lib/funding/types";

type RouteContext = {params: Promise<{id: string}>};
const optionalCount = (value: unknown, max: number) =>
  value === null ? null : typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= max ? value : undefined;

/** Creator sets or clears the MP-only units of a reward. The database checks ownership and timing. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!campaignUuid((await route.params).id)) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인이 필요합니다."}, 401);
    const body = await readBody(request, 1024);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const rewardId = campaignUuid(input.rewardId);
    const price = optionalCount(input.mpPrice, 100000);
    const quantity = optionalCount(input.mpQuantity, 10000);
    if (!rewardId || price === undefined || quantity === undefined || (price === null) !== (quantity === null)) {
      return context.json({error: "필요 MP와 수량을 1 이상으로 입력해주세요."}, 400);
    }
    const {error} = await context.supabase.rpc("funding_reward_set_mp", {target_reward: rewardId, offer_price: price, offer_quantity: quantity});
    if (error) {
      const failure = fundingWriteError(error.code, "이미 교환된 리워드는 필요 MP를 바꾸거나 교환 수량을 줄일 수 없습니다. 리워드 전체 수량도 넘을 수 없습니다.");
      return context.json({error: error.code === "42501" ? "창작자만 MP 교환을 설정할 수 있습니다." : failure.error}, failure.status);
    }
    return context.json({ok: true});
  } catch {
    return context.json({error: "요청을 처리하지 못했습니다."}, 400);
  }
}
