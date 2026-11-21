import { createHmac, timingSafeEqual, createHash } from "node:crypto";

export const recoveryCookie = "proof-recovery";
export const recoveryLifetime = 15 * 60;
export const recoveryWaitCookie = "proof-recovery-wait";
export const pkceCookiePrefix = "proof-pkce-";
export const recoveryCookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: recoveryLifetime };
export function recoveryPause(now = Date.now()) {
  const configured = process.env.PROOF_RECOVERY_PAUSED_UNTIL?.trim();
  if (!configured) return 0;
  const until = Date.parse(configured);
  if (!Number.isFinite(until) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(configured)) {
    console.warn("[auth-recovery] invalid project pause configuration");
    return 3600;
  }
  return Math.min(3600, Math.max(0, Math.ceil((until - now) / 1000)));
}
export function recoveryConfigured() { return (process.env.PROOF_RECOVERY_SECRET?.length ?? 0) >= 32; }
function signature(value: string) {
  if (!recoveryConfigured()) throw new Error("Recovery unavailable");
  return createHmac("sha256", process.env.PROOF_RECOVERY_SECRET!).update(value).digest("base64url");
}
function binding(token: string) { return createHash("sha256").update(token).digest("hex"); }
type PkceCookie = { name: string; value: string };
export function issuePkce(flowId: string, cookies: PkceCookie[], now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ flowId, cookies, expires: now + 3600000 })).toString("base64url");
  if (payload.length > 3600) throw new Error("Recovery state too large");
  return `${payload}.${signature(`pkce:${payload}`)}`;
}
export function readPkce(value: string | undefined, flowId: string, now = Date.now()): PkceCookie[] {
  try {
    if (!value || value.length > 3800) return [];
    const [payload, mac, extra] = value.split(".");
    const expected = Buffer.from(signature(`pkce:${payload}`)); const received = Buffer.from(mac ?? "");
    if (extra || expected.length !== received.length || !timingSafeEqual(expected, received)) return [];
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (data.flowId !== flowId || data.expires <= now || data.expires > now + 3600000 || !Array.isArray(data.cookies) || data.cookies.length > 20) return [];
    return data.cookies.filter((cookie: PkceCookie) => typeof cookie.name === "string" && cookie.name.includes(`-flow-${flowId}-code-verifier`) && typeof cookie.value === "string" && cookie.value.length <= 3000);
  } catch { return []; }
}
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
