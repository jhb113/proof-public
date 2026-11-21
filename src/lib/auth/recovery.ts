import { createHmac, timingSafeEqual, createHash } from "node:crypto";

export const recoveryCookie = "proof-recovery";
export const recoveryLifetime = 15 * 60;
export const recoveryCookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: recoveryLifetime };
export function recoveryConfigured() { return (process.env.PROOF_RECOVERY_SECRET?.length ?? 0) >= 32; }
function signature(value: string) {
  if (!recoveryConfigured()) throw new Error("Recovery unavailable");
  return createHmac("sha256", process.env.PROOF_RECOVERY_SECRET!).update(value).digest("base64url");
}
function binding(token: string) { return createHash("sha256").update(token).digest("hex"); }
export function issueRecovery(userId: string, token: string, now = Date.now(), version = "") {
  const payload = Buffer.from(JSON.stringify({ userId, token: binding(token), version, expires: now + recoveryLifetime * 1000 })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}
export function validRecovery(value: string | undefined, userId: string, token: string, now = Date.now(), version = "") {
  try {
    if (!value || value.length > 2048) return false;
    const [payload, mac, extra] = value.split(".");
    if (!payload || !mac || extra) return false;
    const expected = Buffer.from(signature(payload)); const received = Buffer.from(mac);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return false;
    const grant = JSON.parse(Buffer.from(payload, "base64url").toString());
    return grant.userId === userId && grant.token === binding(token) && grant.version === version && grant.expires > now && grant.expires <= now + recoveryLifetime * 1000;
  } catch { return false; }
}
