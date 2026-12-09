import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { fundingWriteError } from "@/lib/server/funding";
import { campaignUuid } from "@/lib/funding/types";
import type { Json } from "@/lib/supabase/database.types";

const kinds = ["coupon", "gift_card", "goods"];
const tiers = ["Newcomer", "Contributor", "Skilled", "Advanced", "Master"];

/** Operator creates or updates a mock mall item. The database re-checks operator rights. */
export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const body = await readBody(request, 4 * 1024);
    const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    const id = input.id === undefined || input.id === null ? null : campaignUuid(input.id);
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const description = typeof input.description === "string" ? input.description.trim() : "";
    const price = typeof input.mpPrice === "number" && Number.isSafeInteger(input.mpPrice) ? input.mpPrice : 0;
    const stock = input.stock === null || input.stock === "" || input.stock === undefined ? null
      : typeof input.stock === "number" && Number.isSafeInteger(input.stock) ? input.stock : -1;
    if ((input.id && !id) || title.length < 2 || title.length > 60 || description.length < 5 || description.length > 300
      || !kinds.includes(String(input.kind)) || !tiers.includes(String(input.minTier ?? "Newcomer"))
      || price < 1 || price > 100000 || (stock !== null && (stock < 1 || stock > 100000))) {
      return context.json({error: "상품명(2~60자), 설명(5~300자), 종류, 필요 MP(1 이상)를 확인해주세요."}, 400);
    }
    const payload = {title, description, kind: input.kind, mp_price: price, stock: stock === null ? "" : String(stock),
      min_tier: input.minTier ?? "Newcomer", active: input.active !== false} as unknown as Json;
    const {data, error} = await context.supabase.rpc("mp_shop_save", {target: id, input: payload});
    if (error) {
      const failure = fundingWriteError(error.code, "상품 정보를 확인해주세요.");
      return context.json({error: error.code === "42501" ? "운영자만 교환 상품을 등록할 수 있습니다." : failure.error}, failure.status);
    }
    return context.json({id: data});
  } catch {
    return context.json({error: "요청을 처리하지 못했습니다."}, 400);
  }
}
