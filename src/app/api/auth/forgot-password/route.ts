import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { appOrigin, readBody, rejectCrossOrigin } from "@/lib/server/http";
import { recoveryConfigured } from "@/lib/auth/recovery";

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context || !recoveryConfigured()) return unavailable();
  let email: string;
  try {
    const body = await readBody(request) as Record<string, unknown>;
    email = typeof body?.email === "string" ? body.email.trim() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return context.json({ error: "올바른 이메일을 입력해주세요." }, 400);
  } catch { return context.json({ error: "올바른 이메일을 입력해주세요." }, 400); }
  const redirectTo = new URL("/auth/callback", appOrigin(request));
  redirectTo.searchParams.set("next", "/auth/reset-password");
  // Auth handles delivery limits. Do not reveal whether an address exists, is
  // rate limited, or is rejected by the mail provider.
  try { await context.supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.toString() }); } catch { /* Same response for every address. */ }
  return context.json({ ok: true, message: "가입된 이메일이라면 재설정 안내가 발송됩니다. 잠시 후 스팸함도 확인해주세요." });
}
