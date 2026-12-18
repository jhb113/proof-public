import type { FormEventHandler } from "react";
import { Button } from "@/components/ui/button";
import { needs, purchaseIntents, type IdeaReview } from "@/lib/ideas/reviews";
import { answerNoteMax, experienceLabels, experienceLevels, type IdeaQuestion } from "@/lib/ideas/questions";

export function StitchReviewForm({editingReview, deepEvaluation, reviewSaving, setDeepEvaluation, onSubmit, askExperience = false, questions = []}: {
  editingReview: IdeaReview | null;
  deepEvaluation: boolean;
  reviewSaving: boolean;
  setDeepEvaluation: (value: boolean) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  /** Ask whether the reader has met the problem (database ideas). */
  askExperience?: boolean;
  /** The creator's questions for the current version. */
  questions?: IdeaQuestion[];
}) {
  const previous = editingReview?.answers;
  const answerFor = (index: number) => previous?.answers.find(answer => answer.question === index);
  return (
    <form className="form stitch-review-form" onSubmit={onSubmit}>
      {askExperience && <fieldset className="evaluation-question">
        <legend>이 문제, 겪어본 적 있나요? <small>선택</small></legend>
        <div className="evaluation-options">
          {experienceLevels.map(level => (
            <label key={level}>
              <input type="radio" name="experience" value={level} defaultChecked={previous?.experience === level} />
              <span>{experienceLabels[level]}</span>
            </label>
          ))}
        </div>
      </fieldset>}
      {questions.map((question, index) => (
        <fieldset className="evaluation-question review-creator-question" key={index}>
          <legend><small>창작자의 질문 {index + 1}</small>{question.text}</legend>
          {question.options.length > 0 && <div className="evaluation-options">
            {question.options.map((option, choice) => (
              <label key={option}>
                <input type="radio" name={`answer-${index}`} value={choice} defaultChecked={answerFor(index)?.choice === choice} />
                <span>{option}</span>
              </label>
            ))}
          </div>}
          <input name={`answer-note-${index}`} maxLength={answerNoteMax} defaultValue={answerFor(index)?.note ?? ""}
            aria-label={`질문 ${index + 1}에 대한 ${question.options.length ? "이유" : "답"}`}
            placeholder={question.options.length ? "이유 한 줄 (선택)" : "한 줄로 답해 주세요"} />
        </fieldset>
      ))}
      {questions.length > 0 && <p className="muted">답하고 싶은 질문을 골라 주세요. 답변을 남긴 질문은 다른 평가자의 응답도 볼 수 있어요.</p>}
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
          ? "좋은 점과 개선할 점을 각각 50자 이상 적어 주세요."
          : "좋은 점과 개선할 점을 각각 10자 이상 적어 주세요."}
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
      <p className="info-note">AI 품질 분석을 사용하는 경우, 평가 내용과 아이디어의 제목·문제·해결 방법이 분석을 위해 Google Gemini로 전송됩니다. 품질 점수가 75점 이상이면 활동 점수 10점과 포인트 10P가 추가로 적립됩니다.</p>
      <Button data-slot="button" type="submit" disabled={reviewSaving}>
        평가 제출하기
      </Button>
    </form>
  );
}
