import { NextRequest, NextResponse } from "next/server";
import { requestClient, noStore } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/server/http";
import { safeNextPath } from "@/lib/ideas/types";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  const failure = new URL("/auth/login?error=confirmation",requestOrigin(request));
  if (!context) return noStore(NextResponse.redirect(failure));
  const token_hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  try {
    if (token_hash && token_hash.length <= 1024 && (type === "email" || type === "signup")) {
      const {error} = await context.supabase.auth.verifyOtp({token_hash,type});
      if (!error) return context.apply(NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get("next")),requestOrigin(request))));
    }
  } catch { /* Tokens are not reflected in redirects or logs. */ }
  return context.apply(NextResponse.redirect(failure));
}
