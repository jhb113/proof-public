import type { FormEventHandler } from "react";
import { Button } from "@/components/ui/button";
import { needs, purchaseIntents, type IdeaReview } from "@/lib/ideas/reviews";

export function StitchReviewForm({editingReview, deepEvaluation, reviewSaving, setDeepEvaluation, onSubmit}: {
  editingReview: IdeaReview | null;
  deepEvaluation: boolean;
  reviewSaving: boolean;
  setDeepEvaluation: (value: boolean) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  return (
    <form className="form stitch-review-form" onSubmit={onSubmit}>
      <fieldset className="evaluation-question">
        <legend>이 아이디어가 필요하다고 생각하나요?</legend>
        <div className="evaluation-options">
          {needs.map((option) => (
            <label key={option}>
              <input type="radio" name="needed" value={option} defaultChecked={editingReview?.needed===option} required />
              <span>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="evaluation-question">
        <legend>출시된다면?</legend>
        <div className="evaluation-options">
          {purchaseIntents.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name="purchase"
                value={option}
                defaultChecked={editingReview?.purchase===option}
                required
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        적절한 가격 (원)
        <input
          type="number"
          name="price"
          defaultValue={editingReview?.price}
          min="0"
          max="100000000"
          step="1"
          required
          placeholder="예: 39000"
          inputMode="numeric"
        />
      </label>
      <label className="check-label">
        <input
          type="checkbox"
          checked={deepEvaluation}
          onChange={(e) => setDeepEvaluation(e.target.checked)}
        />
        심층 평가로 작성하기
      </label>
      <p className="muted">
        {deepEvaluation
          ? "좋은 점과 개선할 점을 각각 50자 이상 작성해주세요. 심층 평가 수에 반영됩니다."
          : "짧고 솔직한 의견도 좋아요. 일반 평가는 평가자 수와 비율에 반영됩니다."}
      </p>
      <label>
        좋은 점
        <textarea
          name="good"
          defaultValue={editingReview?.good}
          required
          minLength={deepEvaluation ? 50 : 10}
          placeholder={
            deepEvaluation
              ? "어떤 점이 도움이 될까요? (50자 이상)"
              : "어떤 점이 도움이 될까요? (10자 이상)"
          }
        />
      </label>
      <label>
        개선할 점
        <textarea
          name="improve"
          defaultValue={editingReview?.improve}
          required
          minLength={deepEvaluation ? 50 : 10}
          placeholder={
            deepEvaluation
              ? "구체적인 개선 제안을 남겨주세요. (50자 이상)"
              : "망설여지는 이유나 개선 제안을 남겨주세요. (10자 이상)"
          }
        />
      </label>
      <p className="info-note">AI 품질 분석이 켜져 있으면 제출한 평가 내용(아이디어 제목·문제·해결 방법 포함)이 점수 산정을 위해 Google Gemini로 전송됩니다. 75점 이상이면 활동 점수 +10·포인트 +10P가 추가로 적립됩니다.</p>
      <Button data-slot="button" type="submit" disabled={reviewSaving}>
        평가 제출하기
      </Button>
    </form>
  );
}
