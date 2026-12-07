import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError } from "@/lib/server/funding";
import { campaignUuid, validatePledgeInput } from "@/lib/funding/types";

type RouteContext = {params: Promise<{id: string}>};

/** Mock pledge reservation. DEMO / 실제 결제 없음: no card data, approval or money movement. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = campaignUuid((await route.params).id);
  if (!id) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인 후 모의 후원에 참여할 수 있습니다."}, 401);
    if (!user.email_confirmed_at) return context.json({error: "이메일 인증을 완료해주세요."}, 403);
    const validated = validatePledgeInput(await readBody(request, 4 * 1024));
    if (validated.error) return context.json({error: validated.error}, 400);
    const input = validated.data!;
    const {data, error} = await context.supabase.rpc("funding_pledge", {
      target: id, target_reward: input.rewardId, pledge_amount: input.amount, method: input.paymentMethod, request_id: input.requestId, use_mp: input.useMp,
    });
    if (error || !data) {
      const failure = fundingWriteError(error?.code, input.useMp > 0
        ? "사용할 수 있는 MP가 부족하거나, 모집이 끝났거나 리워드 수량이 마감됐습니다. 다시 확인해주세요."
        : "모집이 끝났거나 리워드 수량이 마감됐습니다. 금액과 리워드를 다시 확인해주세요.");
      return context.json({error: error?.code === "42501" ? "모집 중인 펀딩이 아니거나, 자신의 펀딩에는 후원할 수 없습니다." : failure.error}, failure.status);
    }
    return context.json({id: data, status: "reserved"}, 201);
  } catch {
    return context.json({error: "모의 후원 요청을 처리할 수 없습니다."}, 400);
  }
}

/** Free cancellation while the campaign is recruiting. Refunds after success are a later phase. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  if (!campaignUuid((await route.params).id)) return context.json({error: "펀딩 주소가 올바르지 않습니다."}, 404);
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인이 필요합니다."}, 401);
    const body = await readBody(request, 1024);
    const pledgeId = body && typeof body === "object" && !Array.isArray(body) ? campaignUuid((body as Record<string, unknown>).pledgeId) : null;
    if (!pledgeId) return context.json({error: "취소할 후원을 선택해주세요."}, 400);
    const {error} = await context.supabase.rpc("funding_cancel_pledge", {target: pledgeId});
    if (error) {
      const failure = fundingWriteError(error.code, "모집이 끝난 펀딩은 예약을 바로 취소할 수 없습니다. 모의 환불 절차는 다음 단계에서 제공합니다.");
      return context.json({error: failure.error}, failure.status);
    }
    return context.json({ok: true, status: "cancelled"});
  } catch {
    return context.json({error: "후원 취소 요청을 처리할 수 없습니다."}, 400);
  }
}
