import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin } from "@/lib/server/http";
import { hydrateListings, listingSelection, marketWriteError, profileNames } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";

type RouteContext = {params: Promise<{id: string}>};

/** Listing detail. Offers, data room requests and the deal are returned only to the parties (RLS). */
export async function GET(request: NextRequest, route: RouteContext) {
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    const row = await context.supabase.from("market_listings").select(listingSelection).eq("id", id).maybeSingle();
    if (row.error) return context.json({error: "판매 프로젝트를 불러오지 못했습니다."}, 503);
    if (!row.data) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
    const [[listing], offers, access, deal] = await Promise.all([
      hydrateListings(context, [row.data]),
      user ? context.supabase.from("market_offers").select("id,listing_id,buyer_id,kind,price,organization,purpose,intended_use,requested_assets,conditions,message,status,created_at")
        .eq("listing_id", id).order("price", {ascending: false}) : Promise.resolve({data: [], error: null}),
      user ? context.supabase.from("market_access_requests").select("id,buyer_id,status,created_at").eq("listing_id", id).order("created_at") : Promise.resolve({data: [], error: null}),
      user ? context.supabase.from("market_transactions").select("id,seller_id,buyer_id,price,status,updated_at").eq("listing_id", id).maybeSingle() : Promise.resolve({data: null, error: null}),
    ]);
    const names = await profileNames(context, [...(offers.data ?? []).map(o => o.buyer_id), ...(access.data ?? []).map(a => a.buyer_id)]);
    const isSeller = user?.id === row.data.seller_id;
    const myAccess = (access.data ?? []).find(a => a.buyer_id === user?.id);
    return context.json({
      listing, viewer: {signedIn: Boolean(user), id: user?.id ?? null, isSeller, dataRoom: isSeller || myAccess?.status === "approved"},
      offers: (offers.data ?? []).map(o => ({id: o.id, listingId: o.listing_id, buyerId: o.buyer_id, buyerName: names.get(o.buyer_id) ?? "Proof 사용자",
        kind: o.kind, price: o.price, organization: o.organization, purpose: o.purpose, intendedUse: o.intended_use, requestedAssets: o.requested_assets,
        conditions: o.conditions, message: o.message, status: o.status, createdAt: o.created_at})),
      access: (access.data ?? []).map(a => ({id: a.id, buyerId: a.buyer_id, buyerName: names.get(a.buyer_id) ?? "Proof 사용자", status: a.status, createdAt: a.created_at})),
      deal: deal.data ? {id: deal.data.id, sellerId: deal.data.seller_id, buyerId: deal.data.buyer_id, price: deal.data.price, status: deal.data.status, updatedAt: deal.data.updated_at} : null,
    });
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

/** Seller withdraws an active listing; pending offers are closed. */
export async function DELETE(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "판매 프로젝트를 찾을 수 없습니다."}, 404);
  const {error} = await context.supabase.rpc("market_withdraw_listing", {target: id});
  if (error) { const failure = marketWriteError(error.code, "판매 중인 프로젝트만 철회할 수 있습니다."); return context.json({error: failure.error}, failure.status); }
  return context.json({ok: true});
}
