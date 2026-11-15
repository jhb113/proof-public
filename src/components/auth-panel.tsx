"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import { safeNextPath } from "@/lib/ideas/types";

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
    <div className="backend-shell auth-shell">
      <div className="backend-heading">
        <span className="eyebrow">PROOF 계정</span>
        <h1>{mode === "login" ? "다시 만나서 반가워요" : "Proof에 참여하세요"}</h1>
        <p>
          {mode === "login"
            ? "로그인하면 공용 저장소의 아이디어를 등록하고 관리할 수 있어요."
            : "계정을 만들면 작성자 ID가 서버에서 아이디어에 연결됩니다."}
        </p>
      </div>

      <div className="panel backend-panel">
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
          <form className="form auth-form" onSubmit={submit}>
            {mode === "signup" && (
              <label>
                사용자 이름
                <input
                  name="displayName"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="name"
                />
              </label>
            )}
            <label>
              이메일
              <input name="email" type="email" required autoComplete="email" />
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
