"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, CornerDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { replyMax, type IdeaReview } from "@/lib/ideas/reviews";

/** What a reviewer says they do for work, marked as their own words. */
export function WorkLabel({label}: {label?: string | null}) {
  if (!label) return null;
  return <span className="review-work-label" title="평가자가 프로필에 직접 적은 현업이에요.">현업 · {label}</span>;
}

/** The creator's reply and "반영했어요" mark under a review; the creator can write or change them. */
export function ReviewResponse({ideaId, review, onSaved}: {ideaId: string; review: IdeaReview; onSaved?: () => void}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const applied = Boolean(review.appliedAt);

  async function send(reply: string | null, nextApplied: boolean) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/ideas/${ideaId}/reviews/respond`, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({reviewId: review.id, reply, applied: nextApplied})});
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "답글을 저장하지 못했어요.");
      setEditing(false); onSaved?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "답글을 저장하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void send(String(form.get("reply") ?? "").trim() || null, form.has("applied"));
  }

  return (
    <div className="review-response">
      {applied && <span className="review-applied"><CheckCircle2 size={14} aria-hidden="true" />창작자가 이 의견을 반영했어요</span>}
      {review.creatorReply && !editing && <div className="review-reply">
        <CornerDownRight size={14} aria-hidden="true" />
        <div><b>창작자 답글</b><p>{review.creatorReply}</p></div>
      </div>}
      {review.canRespond && review.id && !editing && <div className="review-response-actions">
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>{review.creatorReply ? "답글 수정" : "답글 달기"}</Button>
        <Button type="button" size="sm" variant={applied ? "default" : "outline"} aria-pressed={applied} disabled={busy}
          onClick={() => void send(review.creatorReply ?? null, !applied)}>{applied ? "반영했어요 ✓" : "반영했어요"}</Button>
      </div>}
      {editing && <form className="review-response-form" onSubmit={submit}>
        <label>창작자 답글<textarea name="reply" maxLength={replyMax} defaultValue={review.creatorReply ?? ""}
          placeholder="고마운 점, 궁금한 점, 어떻게 바꿔볼지 적어보세요." /></label>
        <label className="check-label"><input type="checkbox" name="applied" defaultChecked={applied} />이 의견을 반영했어요</label>
        <div className="review-response-actions">
          <Button type="submit" size="sm" disabled={busy}>답글 저장</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>취소</Button>
        </div>
        <small>답글을 비우고 저장하면 답글이 지워져요.</small>
      </form>}
      {error && <p role="alert" className="backend-error">{error}</p>}
    </div>
  );
}
