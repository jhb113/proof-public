"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import "./stitch-account.css";

export function PasswordRecoveryPanel({ reset = false }: { reset?: boolean }) {
  const callbackError = useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get("error") || "", () => "");
  const [valid, setValid] = useState(!reset);
  const [checking, setChecking] = useState(reset);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [retryDeadline, setRetryDeadline] = useState(0);
  useEffect(() => {
    if (!retryDeadline) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((retryDeadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryDeadline]);
  useEffect(() => {
    let active = true;
    if (reset) fetch("/api/auth/reset-password", { cache: "no-store" }).then(async response => {
      if (active) { setValid(response.ok); if (!response.ok) setError("재설정 링크가 만료됐거나 유효하지 않습니다. 메일을 요청한 브라우저에서 링크를 열거나 새 메일을 요청해주세요."); }
    }).catch(() => { if (active) setError("연결을 확인한 뒤 페이지를 새로고침해주세요."); }).finally(() => { if (active) setChecking(false); });
    else fetch("/api/auth/forgot-password", { cache: "no-store" }).then(response => response.json()).then(result => {
      if (active) {
        const seconds = Math.min(3600, Math.max(0, Number(result.retryAfterSeconds) || 0));
        setRemaining(seconds); setRetryDeadline(Date.now() + seconds * 1000);
        if (result.paused) setError("현재 메일 서비스의 발송 제한이 확인돼 요청을 잠시 중단했습니다. 표시된 대기 시간 뒤 다시 시도해주세요.");
      }
    }).catch(() => { /* The POST still reports availability errors. */ });
    return () => { active = false; };
  }, [reset]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/auth/${reset ? "reset-password" : "forgot-password"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
      const result = await response.json();
      const seconds = Math.min(3600, Math.max(0, Number(result.retryAfterSeconds) || 0));
      setRemaining(seconds); setRetryDeadline(Date.now() + seconds * 1000);
      if (!response.ok) throw new Error(result.error || "잠시 후 다시 시도해주세요.");
      setMessage(reset ? "비밀번호가 변경됐습니다. 새 비밀번호로 로그인해주세요." : result.message); setDone(reset);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "요청을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <div className="backend-shell auth-shell stitch-auth-page">
    <aside className="auth-intro"><div className="backend-heading"><span className="eyebrow">PROOF ACCOUNT</span><h1>계정으로 다시 돌아오세요</h1><p>비밀번호를 변경해도 아이디어와 평가 기록은 그대로 유지됩니다.</p></div></aside>
    <div className="panel backend-panel auth-panel"><form className="form auth-form" onSubmit={submit} aria-busy={busy || checking}>
      <div className="auth-form-heading"><h2>{reset ? "새 비밀번호 설정" : "비밀번호 찾기"}</h2><p>{reset ? "8~72자의 새 비밀번호를 입력해주세요." : "가입할 때 사용한 이메일을 입력해주세요. 메일은 요청한 브라우저에서 열어주세요."}</p></div>
      {checking && <p role="status">재설정 링크를 확인하고 있습니다.</p>}
      {!done && valid && !checking && (reset ? <>
        <label>새 비밀번호<input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
        <label>새 비밀번호 확인<input name="confirmPassword" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
      </> : <label>이메일<input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="name@example.com" /></label>)}
      {(error || (!reset && callbackError && !done)) && <p className="backend-error" role="alert">{error || (callbackError === "browser" ? "이 브라우저에 사용할 링크 확인 정보가 없거나 이미 사용한 링크입니다. 요청한 브라우저와 사이트 주소가 같은지 확인하고, 대기 시간이 지난 뒤 새 메일을 한 번만 요청해주세요." : "기존 링크가 만료됐거나 이미 사용됐을 수 있습니다. 대기 시간이 지난 뒤 새 메일을 한 번만 요청하고 가장 최근 메일을 열어주세요.")}</p>}
      {message && <p className={reset ? "backend-success" : "info-note"} role="status">{message}</p>}
      {!done && valid && !checking && <Button type="submit" disabled={busy || remaining > 0}>{busy ? "처리 중..." : reset ? "비밀번호 변경" : remaining > 0 ? `다시 요청까지 ${Math.floor(remaining / 60)}분 ${remaining % 60}초` : "재설정 메일 요청"}</Button>}
      {!reset && remaining > 0 && <p role="status">연속 요청을 멈추고 기다려주세요. 발송 제한이 계속되면 운영자의 메일 설정 확인이 필요합니다. 대기 시간은 해제 보장이 아닙니다.</p>}
      {reset && !valid && !checking && <Link href="/auth/forgot-password">재설정 메일 다시 요청</Link>}
      <Link href="/auth/login">로그인으로 돌아가기</Link>
    </form></div>
  </div>;
}
function subscribe() { return () => {}; }
