"use client";

import { Check, Circle, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { maxOptions, maxQuestions, optionLength, questionLength, solutionAccessLabels, solutionAccessLevels, type IdeaQuestion, type SolutionAccess } from "@/lib/ideas/questions";
import { writingChecks, type WritingSnapshot } from "@/lib/ideas/writing-checks";

/** A question while it is being written: options are one line each so a comma can stay inside an option. */
export type QuestionDraft = {text: string; options: string};
export const toQuestionDrafts = (questions?: IdeaQuestion[]): QuestionDraft[] => (questions ?? []).map(q => ({text: q.text, options: q.options.join("\n")}));
export const fromQuestionDrafts = (drafts: QuestionDraft[]): IdeaQuestion[] => drafts
  .filter(draft => draft.text.trim() || draft.options.trim())
  .map(draft => ({text: draft.text.trim(), options: draft.options.split("\n").map(option => option.trim()).filter(Boolean)}));

export function QuestionsEditor({value, onChange}: {value: QuestionDraft[]; onChange: (next: QuestionDraft[]) => void}) {
  const [examples, setExamples] = useState(false);
  const id = useId();
  const update = (index: number, patch: Partial<QuestionDraft>) => onChange(value.map((draft, n) => n === index ? {...draft, ...patch} : draft));
  return (
    <section className="idea-questions-editor" aria-labelledby={`${id}-title`}>
      <div className="idea-questions-head">
        <h3 id={`${id}-title`}>평가자에게 묻고 싶은 질문 <small>선택 · {maxQuestions}개까지</small></h3>
        <p>평가자에게 가격이나 사용 상황에 대해 물어볼 수 있어요.</p>
        <button type="button" className="idea-questions-examples-toggle" aria-expanded={examples} onClick={() => setExamples(open => !open)}>
          {examples ? "예시 닫기" : "예시 보기"}
        </button>
      </div>
      {examples && <div className="idea-questions-examples">
        <div><b>구체적인 질문</b><ul>
          <li>이 제품을 어느 정도 가격이면 구매하겠어요? · 1만 원 미만 / 1만~2만 원 / 2만 원 초과</li>
          <li>2만 원대라면 몇 개를 사겠어요? · 1개 / 2~3개 / 사지 않음</li>
          <li>지금은 물 줄 때를 어떻게 기억하나요? · 자유 답변</li>
        </ul></div>
        <div><b>범위가 넓은 질문</b><ul>
          <li>이 아이디어 좋은가요?</li>
          <li>필요하다고 생각하세요?</li>
        </ul></div>
      </div>}
      <ol className="idea-questions-list">
        {value.map((draft, index) => (
          <li key={index}>
            <label>
              질문 {index + 1}
              <input value={draft.text} maxLength={questionLength.max} placeholder="질문 입력"
                onChange={event => update(index, {text: event.target.value})} />
            </label>
            <label>
              선택지 <small>한 줄에 하나씩 · 2~{maxOptions}개 · 비워 두면 자유 답변</small>
              <textarea value={draft.options} rows={3}
                onChange={event => update(index, {options: event.target.value})} />
            </label>
            <button type="button" className="idea-questions-remove" aria-label={`질문 ${index + 1} 지우기`}
              onClick={() => onChange(value.filter((_, n) => n !== index))}><X size={16} aria-hidden="true" /></button>
          </li>
        ))}
      </ol>
      {value.length < maxQuestions &&
        <Button type="button" variant="outline" onClick={() => onChange([...value, {text: "", options: ""}])}>
          <Plus size={16} aria-hidden="true" /> 질문 추가
        </Button>}
      <small className="idea-questions-limits">질문 {questionLength.min}~{questionLength.max}자 · 선택지 {optionLength.min}~{optionLength.max}자</small>
    </section>
  );
}

/** Coaches while writing. It never blocks saving. */
export function WritingCheck({snapshot}: {snapshot: WritingSnapshot}) {
  const checks = writingChecks(snapshot);
  const done = checks.filter(check => check.done).length;
  return (
    <aside className="idea-writing-check" aria-label="글 점검">
      <h3>글 점검 <span>{done}/{checks.length}</span></h3>
      <ul>
        {checks.map(check => (
          <li key={check.key} data-done={check.done}>
            {check.done ? <Check size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
            <span>{check.label}</span>
            {!check.done && <small>{check.hint}</small>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

const accessNotes: Record<SolutionAccess, string> = {
  public: "누구나 해결 방법과 본문을 읽을 수 있어요.",
  members: "로그인한 회원만 읽을 수 있어요. 누가 열어봤는지 기록이 남아요.",
  contributors: "이 아이디어에 평가를 남긴 사람만 읽을 수 있어요. 누가 열어봤는지 기록이 남아요.",
  approved: "읽고 싶은 사람이 요청하고, 내가 승인한 사람만 읽을 수 있어요. 누가 열어봤는지 기록이 남아요.",
};

export function SolutionAccessPicker({value, onChange}: {value: SolutionAccess; onChange: (next: SolutionAccess) => void}) {
  return (
    <fieldset className="idea-access-picker">
      <legend>해결 방법 공개 범위</legend>
      <p>아이디어를 공개하면 문제 상황, 현재 쓰는 방법, 질문은 누구나 볼 수 있어요. 아래 설정은 해결 방법과 자유 상세 설명에만 적용돼요.</p>
      {solutionAccessLevels.map(level => (
        <label key={level} data-selected={value === level}>
          <input type="radio" name="solution_access" value={level} checked={value === level} onChange={() => onChange(level)} />
          <span><b>{solutionAccessLabels[level]}</b><small>{accessNotes[level]}</small></span>
        </label>
      ))}
    </fieldset>
  );
}

export function PublishGuide() {
  return (
    <details className="idea-publish-guide">
      <summary>공개하기 전에 알아두세요</summary>
      <div>
        <h4>공개 범위를 확인할 내용</h4>
        <ul>
          <li>핵심 기술의 구체적인 작동 방식</li>
          <li>원가 구조와 공급처</li>
          <li>아직 확정되지 않은 협업·계약 내용</li>
        </ul>
        <p>자세한 내용은 공개 범위를 제한하거나 나중에 추가할 수 있어요.</p>
        <h4>특허를 생각하고 있다면</h4>
        <p>특허 출원을 계획 중이라면 공개 전에 변리사에게 공개 시점을 확인해 보세요.</p>
      </div>
    </details>
  );
}
