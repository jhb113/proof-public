import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { recoveryCookie, recoveryCookieOptions, validRecovery } from "@/lib/auth/recovery";

async function recoveryContext(request: NextRequest) {
  if (!request.cookies.get(recoveryCookie)?.value) return null;
  const context = requestClient(request); if (!context) return null;
  const { data: { user }, error } = await context.supabase.auth.getUser();
  const { data: { session } } = await context.supabase.auth.getSession();
  // getUser verifies the session with Auth; getSession is only used to bind the
  // signed, short-lived grant to the exact session established by the mail link.
  if (error || !user || !session || !validRecovery(request.cookies.get(recoveryCookie)?.value, user.id, session.access_token, Date.now(), user.updated_at ?? "")) return null;
  return context;
}
export async function GET(request: NextRequest) {
  const context = await recoveryContext(request);
  if (!context) return requestClient(request)?.json({ valid: false }, 401) ?? unavailable();
  return context.json({ valid: true });
}
export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = await recoveryContext(request);
  if (!context) return requestClient(request)?.json({ error: "링크가 만료됐거나 유효하지 않습니다. 재설정 메일을 다시 요청해주세요." }, 401) ?? unavailable();
  try {
    const body = await readBody(request) as Record<string, unknown>;
    const password = typeof body?.password === "string" ? body.password : "";
    if (password.length < 8 || password.length > 72 || password !== body.confirmPassword) return context.json({ error: "8~72자의 새 비밀번호와 확인 값이 일치해야 합니다." }, 400);
    const { error } = await context.supabase.auth.updateUser({ password });
    if (error) return context.json({ error: "비밀번호를 변경하지 못했습니다. 기존과 다른 안전한 비밀번호를 입력하거나 새 링크를 요청해주세요." }, 400);
    try {
      const { error: logoutError } = await context.supabase.auth.signOut({ scope: "local" });
      if (logoutError) console.warn("[auth-recovery] session revocation failed", { status: logoutError.status ?? 0 });
    } catch { console.warn("[auth-recovery] session revocation transport failed"); }
    const response = context.json({ ok: true });
    // A successful password update remains successful even if remote logout
    // fails. Always remove the browser's session and recovery cookies.
    for (const cookie of request.cookies.getAll()) {
      if (/^sb-.+-auth-token(?:\.\d+)?$/.test(cookie.name)) response.cookies.set(cookie.name, "", { ...recoveryCookieOptions, maxAge: 0 });
    }
    response.cookies.set(recoveryCookie, "", { ...recoveryCookieOptions, maxAge: 0 });
    return response;
  } catch { return context.json({ error: "변경 요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요." }, 400); }
}
