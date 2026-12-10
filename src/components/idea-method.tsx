"use client";

import Link from "next/link";
import { Eye, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import { solutionAccessLabels, type IdeaQuestion, type SolutionAccess } from "@/lib/ideas/questions";

type RequestStatus = "pending" | "approved" | "declined";

/** Shown where the method would be when this reader may not read it yet. */
export function MethodLocked({ideaId, access, request}: {ideaId: string; access: SolutionAccess; request?: RequestStatus}) {
  const {user} = useIdeaBackend();
  const [status, setStatus] = useState<RequestStatus | undefined>(request);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = encodeURIComponent(`/ideas/${ideaId}`);

  async function ask() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/ideas/${ideaId}/solution`, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({note: note.trim() || null})});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "열람을 요청하지 못했습니다.");
      setStatus(result.status);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "열람을 요청하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  let action;
  if (!user) action = <Button asChild variant="outline"><Link href={`/auth/login?next=${next}`}>로그인하고 보기</Link></Button>;
  else if (access === "members") action = <p>이메일 인증을 마치면 볼 수 있어요.</p>;
  else if (access === "contributors") action = <Button asChild variant="outline"><Link href="#idea-validation">평가를 남기고 보기</Link></Button>;
  else if (status === "pending") action = <p role="status">열람을 요청했어요. 창작자가 승인하면 볼 수 있어요.</p>;
  else if (status === "declined") action = <p>창작자가 이번에는 열람을 승인하지 않았어요.</p>;
  else action = <div className="method-request">
    <label>창작자에게 남길 말 <small>선택 · 왜 보고 싶은지 적으면 승인받기 쉬워요</small>
      <input value={note} maxLength={300} onChange={event => setNote(event.target.value)} placeholder="소품 가게를 하고 있어서 입점을 생각하고 있어요." />
    </label>
    <Button type="button" variant="outline" disabled={busy} onClick={() => void ask()}>{busy ? "요청 중..." : "열람 요청하기"}</Button>
  </div>;

  return (
    <div className="method-locked" role="group" aria-label="공개 범위가 정해진 해결 방법">
      <Lock size={18} aria-hidden="true" />
      <div>
        <b>해결 방법은 {solutionAccessLabels[access]}에게 공개돼요</b>
        <p>창작자가 아이디어를 지키려고 공개 범위를 정했어요. 열어본 사람은 창작자에게 기록으로 보여요.</p>
        {action}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}

export function IdeaQuestions({questions}: {questions: IdeaQuestion[]}) {
  if (!questions.length) return null;
  return (
    <ol className="idea-question-list">
      {questions.map((question, index) => (
        <li key={index}>
          <b>{question.text}</b>
          {question.options.length > 0
            ? <ul aria-label="선택지">{question.options.map(option => <li key={option}>{option}</li>)}</ul>
            : <small>자유 답변</small>}
        </li>
      ))}
    </ol>
  );
}

type Activity = {
  requests: {id: string; person: string; note: string | null; status: RequestStatus; at: string}[];
  views: {person: string; count: number; at: string}[];
};

/** The creator's view of who asked for the method and who opened it. */
export function MethodActivity({ideaId, access}: {ideaId: string; access: SolutionAccess}) {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    fetch(`/api/ideas/${ideaId}/solution`, {cache: "no-store"}).then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "열람 기록을 불러오지 못했습니다.");
      if (active) { setActivity(result); setError(""); }
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "열람 기록을 불러오지 못했습니다.");
    });
    return () => { active = false; };
  }, [ideaId, revision]);

  async function decide(requestId: string, approve: boolean) {
    setBusy(requestId);
    try {
      const response = await fetch(`/api/ideas/${ideaId}/solution`, {method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({requestId, approve})});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "열람 요청에 답하지 못했습니다.");
      setRevision(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "열람 요청에 답하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  }

  const date = (value: string) => value.slice(0, 10).replaceAll("-", ".");
  const pending = activity?.requests.filter(request => request.status === "pending") ?? [];
  const decided = activity?.requests.filter(request => request.status !== "pending") ?? [];
  return (
    <section className="method-activity" aria-labelledby="method-activity-title">
      <h3 id="method-activity-title"><Eye size={17} aria-hidden="true" /> 해결 방법 열람 기록</h3>
      <p>공개 범위 · <b>{solutionAccessLabels[access]}</b>{access === "public" ? " · 전체 공개라 열람 기록은 남지 않아요. 수정 화면에서 범위를 좁힐 수 있어요." : ""}</p>
      {error && <p role="alert">{error}</p>}
      {!activity && !error && <p role="status">불러오는 중…</p>}
      {pending.length > 0 && <>
        <h4>열람 요청 {pending.length}</h4>
        <ul>{pending.map(request => (
          <li key={request.id}>
            <span><b>{request.person}</b>{request.note && ` · ${request.note}`} <time>{date(request.at)}</time></span>
            <span className="method-activity-actions">
              <Button type="button" size="sm" disabled={busy === request.id} onClick={() => void decide(request.id, true)}>승인</Button>
              <Button type="button" size="sm" variant="outline" disabled={busy === request.id} onClick={() => void decide(request.id, false)}>거절</Button>
            </span>
          </li>
        ))}</ul>
      </>}
      {activity && access !== "public" && <>
        <h4>열어본 사람 {activity.views.length}</h4>
        {activity.views.length
          ? <ul>{activity.views.map(view => <li key={view.person + view.at}><span><b>{view.person}</b> · {view.count}번 <time>{date(view.at)}</time></span></li>)}</ul>
          : <p>아직 열어본 사람이 없어요.</p>}
      </>}
      {decided.length > 0 && <details>
        <summary>답한 요청 {decided.length}</summary>
        <ul>{decided.map(request => (
          <li key={request.id}>
            <span><b>{request.person}</b> · {request.status === "approved" ? "승인함" : "거절함"} <time>{date(request.at)}</time></span>
            <Button type="button" size="sm" variant="outline" disabled={busy === request.id}
              onClick={() => void decide(request.id, request.status !== "approved")}>{request.status === "approved" ? "승인 취소" : "승인"}</Button>
          </li>
        ))}</ul>
      </details>}
    </section>
  );
}
