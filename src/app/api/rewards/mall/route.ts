import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError, viewerRole } from "@/lib/server/funding";
import { campaignUuid } from "@/lib/funding/types";

/** MP point mall: items, stock, the viewer's MP status and exchange history. All mock. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {user, isOperator} = await viewerRole(context);
    const [items, stock, status, exchanges] = await Promise.all([
      context.supabase.from("mp_shop_items").select("id,title,description,kind,mp_price,stock,min_tier,active,created_at,updated_at")
        .order("active", {ascending: false}).order("mp_price"),
      context.supabase.rpc("mp_shop_stock"),
      user ? context.supabase.rpc("my_mp_status") : Promise.resolve({data: null, error: null}),
      user ? context.supabase.from("mp_exchanges").select("id,kind,item_id,campaign_id,reward_id,mp_spent,code,status,created_at")
        .eq("member_id", user.id).order("created_at", {ascending: false}).limit(50) : Promise.resolve({data: [], error: null}),
    ]);
    if (items.error) return context.json({error: "MP 교환소를 불러오지 못했습니다."}, 503);
    const taken = new Map<string, number>((stock.error ? [] : stock.data ?? []).map((row): [string, number] => [row.item_id, Number(row.exchanged)]));
    const rewardIds = [...new Set((exchanges.data ?? []).flatMap(row => row.reward_id ? [row.reward_id] : []))];
    const rewards = rewardIds.length ? await context.supabase.from("funding_rewards").select("id,title,campaign_id").in("id", rewardIds) : {data: []};
    const rewardTitles = new Map((rewards.data ?? []).map(row => [row.id, row.title]));
    const itemTitles = new Map((items.data ?? []).map(row => [row.id, row.title]));
    return context.json({
      signedIn: Boolean(user), isOperator,
      status: status.error ? null : status.data,
      items: (items.data ?? []).map(item => ({...item, exchanged: taken.get(item.id) ?? 0})),
      exchanges: (exchanges.error ? [] : exchanges.data ?? []).map(row => ({...row,
        title: row.kind === "shop" ? itemTitles.get(row.item_id ?? "") ?? "교환 상품" : rewardTitles.get(row.reward_id ?? "") ?? "펀딩 리워드"})),
    });
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

/** Exchange MP for a mall item; returns the mock code. */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}, error: authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error: "로그인 후 교환할 수 있습니다."}, 401);
    const body = await readBody(request, 1024);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const itemId = campaignUuid(input.itemId);
    const requestId = campaignUuid(input.requestId);
    if (!itemId || !requestId) return context.json({error: "교환할 상품을 다시 선택해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("mp_exchange_item", {target_item: itemId, request_id: requestId});
    if (error || !data) {
      const failure = fundingWriteError(error?.code, "MP가 부족하거나 상품이 품절됐습니다.");
      return context.json({error: error?.code === "42501" ? "이 상품은 더 높은 REP 등급부터 교환할 수 있습니다." : failure.error}, failure.status);
    }
    const {data: exchange} = await context.supabase.from("mp_exchanges").select("code").eq("id", data).maybeSingle();
    return context.json({id: data, code: exchange?.code ?? ""}, 201);
  } catch {
    return context.json({error: "교환 요청을 처리할 수 없습니다."}, 400);
  }
}
