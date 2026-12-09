import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin } from "@/lib/server/http";
import { marketWriteError } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";

type RouteContext = {params: Promise<{id: string}>};

/** Move a mock transfer one step forward. The seller runs the steps; only the buyer confirms the last one. */
export async function POST(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "거래를 찾을 수 없습니다."}, 404);
  const {data, error} = await context.supabase.rpc("market_advance", {target: id});
  if (error) {
    const failure = marketWriteError(error.code, "이미 완료된 거래입니다.");
    return context.json({error: error.code === "42501" ? "지금 단계는 상대방이 진행합니다." : failure.error}, failure.status);
  }
  return context.json({status: data});
}
