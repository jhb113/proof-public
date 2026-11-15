import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requestClient } from "@/lib/supabase/server";

export async function proxy(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return NextResponse.next();
  try { await context.supabase.auth.getClaims(); } catch { /* APIs verify current Auth identity separately with getUser(). */ }
  return context.apply(NextResponse.next({request}));
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|avatars/|project-fallback.svg).*)"] };
