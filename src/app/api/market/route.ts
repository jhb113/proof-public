import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { hydrateListings, listingSelection, marketWriteError } from "@/lib/server/market";
import type { Json } from "@/lib/supabase/database.types";

/** Listings on sale, in transfer and sold. Plus the viewer's own badged IDEAs that can be listed. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    const listings = await context.supabase.from("market_listings").select(listingSelection).neq("status", "withdrawn").order("created_at", {ascending: false}).limit(100);
    if (listings.error) return context.json({error: "Marketplace를 불러오지 못했습니다."}, 503);
    let eligible: {id: string; title: string}[] = [];
    if (user) {
      const own = await context.supabase.from("ideas").select("id,title").eq("author_id", user.id).eq("visibility", "published").is("deleted_at", null);
      const ownIds = (own.data ?? []).map(row => row.id);
      const badged = ownIds.length ? await context.supabase.from("idea_community_validation").select("idea_id").in("idea_id", ownIds).eq("badge_awarded", true) : {data: []};
      const listed = new Set((listings.data ?? []).map(row => row.idea_id));
      const badgedIds = new Set((badged.data ?? []).map(row => row.idea_id));
      eligible = (own.data ?? []).filter(row => badgedIds.has(row.id) && !listed.has(row.id));
    }
    return context.json({listings: await hydrateListings(context, listings.data ?? []), eligible, signedIn: Boolean(user), viewerId: user?.id ?? null});
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    const body = await readBody(request, 8 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "판매 정보를 확인해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("market_create_listing", {input: body as Json});
    if (error || !data) {
      const failure = marketWriteError(error?.code, "검증 우수 배지가 있는 공개 IDEA만 판매할 수 있고, 펀딩 모집 중에는 등록할 수 없습니다. 가격·단계·포함 자산을 확인해주세요.");
      return context.json({error: error?.code === "42501" ? "자신의 공개 IDEA만 판매할 수 있습니다." : failure.error}, failure.status);
    }
    return context.json({id: data}, 201);
  } catch {
    return context.json({error: "판매 등록을 처리할 수 없습니다."}, 400);
  }
}
