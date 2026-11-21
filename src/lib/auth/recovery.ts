import { createHmac, timingSafeEqual, createHash } from "node:crypto";

export const recoveryCookie = "proof-recovery";
export const recoveryLifetime = 15 * 60;
export const recoveryWaitCookie = "proof-recovery-wait";
export const recoveryCookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: recoveryLifetime };
export function recoveryConfigured() { return (process.env.PROOF_RECOVERY_SECRET?.length ?? 0) >= 32; }
function signature(value: string) {
  if (!recoveryConfigured()) throw new Error("Recovery unavailable");
  return createHmac("sha256", process.env.PROOF_RECOVERY_SECRET!).update(value).digest("base64url");
}
function binding(token: string) { return createHash("sha256").update(token).digest("hex"); }
export function issueRecoveryWait(seconds: number, now = Date.now()) {
  const until = String(now + Math.min(3600, Math.max(1, seconds)) * 1000);
  return `${until}.${signature(`wait:${until}`)}`;
}
export function recoveryWait(value: string | undefined, now = Date.now()) {
  try {
    if (!value || value.length > 128) return 0;
    const [until, mac, extra] = value.split(".");
    const expected = Buffer.from(signature(`wait:${until}`)); const received = Buffer.from(mac ?? "");
    if (extra || received.length !== expected.length || !timingSafeEqual(expected, received)) return 0;
    const seconds = Math.ceil((Number(until) - now) / 1000);
    return Number.isFinite(seconds) && seconds > 0 && seconds <= 3600 ? seconds : 0;
  } catch { return 0; }
}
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
