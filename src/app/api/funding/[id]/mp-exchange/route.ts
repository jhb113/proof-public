import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError } from "@/lib/server/funding";
import { campaignUuid } from "@/lib/funding/types";

type RouteContext = {params: Promise<{id: string}>};

/** Take one MP-only unit of a reward. DEMO: the code is not redeemable and nothing ships. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!campaignUuid((await route.params).id)) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인 후 MP로 교환할 수 있습니다."}, 401);
    const body = await readBody(request, 1024);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const rewardId = campaignUuid(input.rewardId);
    const requestId = campaignUuid(input.requestId);
    if (!rewardId || !requestId) return context.json({error: "교환할 리워드를 다시 선택해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("mp_exchange_reward", {target_reward: rewardId, request_id: requestId});
    if (error || !data) {
      const failure = fundingWriteError(error?.code, "MP가 부족하거나, MP 교환 수량이 마감됐거나, 모집이 끝났습니다.");
      return context.json({error: error?.code === "42501" ? "자신의 펀딩 리워드는 교환할 수 없거나 모집 중이 아닙니다." : failure.error}, failure.status);
    }
    const {data: exchange} = await context.supabase.from("mp_exchanges").select("code").eq("id", data).maybeSingle();
    return context.json({id: data, code: exchange?.code ?? ""}, 201);
  } catch {
    return context.json({error: "MP 교환 요청을 처리할 수 없습니다."}, 400);
  }
}
