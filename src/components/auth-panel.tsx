"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import { safeNextPath } from "@/lib/ideas/types";
import "./stitch-account.css";

type AuthResult = {
  ok?: boolean;
  error?: string;
  confirmationRequired?: boolean;
  message?: string;
};

function subscribeToLocation() {
  return () => {};
}

function browserNextPath() {
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

export function AuthPanel({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { configured, loading, user, reload } = useIdeaBackend();
  const nextPath = useSyncExternalStore(
    subscribeToLocation,
    browserNextPath,
    () => "/dashboard",
  );
  const confirmationError = useSyncExternalStore(subscribeToLocation, () => new URLSearchParams(window.location.search).get("error") === "confirmation", () => false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
      ...(mode === "signup"
        ? {
            displayName: String(form.get("displayName") ?? "").trim(),
            next: nextPath,
          }
        : {}),
    };

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => null)) as
        | AuthResult
        | null;
      if (!response.ok || !result?.ok) {
        throw new Error(
          mode === "login" && response.status === 401
            ? "이메일 확인을 완료했는지와 로그인 정보를 확인해주세요."
            : "지금은 인증 요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요.",
        );
      }
      if (mode === "signup" && result.confirmationRequired) {
        setNotice(
          result.message ||
            "가입 확인 메일을 보냈습니다. 메일의 링크를 연 뒤 로그인해주세요.",
        );
        formElement.reset();
        return;
      }
      await reload();
      router.push(nextPath);
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "인증 요청을 처리할 수 없습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const visibleError = error || (confirmationError ? "이메일 확인 링크가 만료됐거나 사용할 수 없습니다. 다시 가입 확인 메일을 요청하거나 로그인해주세요." : "");
  const alternate = mode === "login" ? "signup" : "login";
  const alternateHref = `/auth/${alternate}?next=${encodeURIComponent(nextPath)}`;

  return (
    <div className="backend-shell auth-shell stitch-auth-page">
      <aside className="auth-intro">
        <div className="backend-heading">
          <span className="eyebrow">PROOF ACCOUNT</span>
          <h1>{mode === "login" ? "아이디어의 다음 장면을 이어가세요" : "발견한 문제를 세상과 나눠보세요"}</h1>
          <p>
            {mode === "login"
              ? "작성 중인 아이디어와 평가 활동을 한곳에서 이어갈 수 있습니다."
              : "계정을 만들면 아이디어의 작성자 정보가 안전하게 연결되고, 커뮤니티 평가를 받을 수 있습니다."}
          </p>
        </div>
        <ul className="auth-benefits" aria-label="계정으로 할 수 있는 일">
          <li><b>발견</b><span>검증 중인 아이디어를 탐색하고 비교해요.</span></li>
          <li><b>평가</b><span>구체적인 의견으로 더 나은 결정을 도와요.</span></li>
          <li><b>기록</b><span>내 아이디어와 활동을 계정에 안전하게 보관해요.</span></li>
        </ul>
      </aside>

      <div className="panel backend-panel auth-panel">
        {!loading && !configured ? (
          <div className="backend-state" role="status">
            <ShieldCheck />
            <h2>계정 연결 준비 중</h2>
            <p>
              서비스의 계정 및 데이터베이스 설정이 끝나면 이메일 계정을 사용할
              수 있습니다. 기존 체험용 데이터는 그대로 유지됩니다.
            </p>
          </div>
        ) : user ? (
          <div className="backend-state">
            <ShieldCheck />
            <h2>이미 로그인되어 있어요</h2>
            <p>{user.displayName} 계정으로 아이디어를 관리할 수 있습니다.</p>
            <Button asChild>
              <Link href={nextPath}>
                계속하기 <ArrowRight />
              </Link>
            </Button>
          </div>
        ) : (
          <form className="form auth-form" onSubmit={submit} aria-busy={submitting}>
            <div className="auth-form-heading">
              <span>{mode === "login" ? "로그인" : "회원가입"}</span>
              <h2>{mode === "login" ? "Proof 계정으로 계속하기" : "Proof 계정 만들기"}</h2>
              <p>{mode === "login" ? "가입한 이메일과 비밀번호를 입력해주세요." : "프로필에 표시할 이름과 로그인 정보를 입력해주세요."}</p>
            </div>
            {mode === "signup" && (
              <label>
                사용자 이름
                <input
                  name="displayName"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="name"
                  placeholder="예: 김프루프"
                />
              </label>
            )}
            <label>
              이메일
              <input name="email" type="email" required autoComplete="email" placeholder="name@example.com" />
            </label>
            <label>
              비밀번호
              <input
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                placeholder="8자 이상 입력"
              />
            </label>
            {visibleError && (
              <p className="backend-error" role="alert">
                {visibleError}
              </p>
            )}
            {notice && (
              <p className="backend-success" role="status">
                {notice}
              </p>
            )}
            <Button type="submit" disabled={submitting || loading}>
              {submitting
                ? "처리 중..."
                : mode === "login"
                  ? "이메일로 로그인"
                  : "이메일로 회원가입"}
            </Button>
            {mode === "login" && <Link href="/auth/forgot-password">비밀번호 찾기</Link>}
            <p className="auth-privacy">계정 정보는 아이디어 작성자 확인과 활동 기록에만 사용됩니다.</p>
            <p className="auth-alternate">
              {mode === "login" ? "처음 오셨나요?" : "이미 계정이 있나요?"}{" "}
              <Link href={alternateHref}>
                {mode === "login" ? "회원가입" : "로그인"}
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
