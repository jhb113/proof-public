import { NextRequest, NextResponse } from "next/server";
import { requestClient, noStore } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/server/http";
import { safeNextPath } from "@/lib/ideas/types";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  const failure = new URL("/auth/login?error=confirmation",requestOrigin(request));
  if (!context) return noStore(NextResponse.redirect(failure));
  const code = request.nextUrl.searchParams.get("code");
  try {
    if (code && code.length <= 4096) {
      const {error} = await context.supabase.auth.exchangeCodeForSession(code);
      if (!error) return context.apply(NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get("next")),requestOrigin(request))));
    }
  } catch { /* Never expose codes in user-facing errors. */ }
  return context.apply(NextResponse.redirect(failure));
}
