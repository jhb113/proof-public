import Link from "next/link";
import { Check, CircleDot, Circle, PauseCircle } from "lucide-react";
import type { CommunityValidation } from "@/lib/ideas/community-validation";
import { ideaStage, type IdeaStage, type StageState } from "@/lib/idea-stage";
import "./idea-stage-tracker.css";

const stateLabel: Record<StageState, string> = { done: "완료", current: "진행 중", upcoming: "예정", held: "보류" };
const StateIcon = ({ state }: { state: StageState }) =>
  state === "done" ? <Check size={14} aria-hidden="true" /> :
  state === "current" ? <CircleDot size={14} aria-hidden="true" /> :
  state === "held" ? <PauseCircle size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />;

/**
 * The card's colour for each step, so the detail page speaks the same colours as the list:
 * collecting reviews is orange, the badge being checked is blue, and a validated idea is green.
 */
const tone = (stage: IdeaStage) =>
  stage.key === "badge" ? (stage.state === "done" ? "validated" : "checking") :
  stage.key === "next" ? "validated" : "collecting";

/** Shows which of the four stages this idea is in and what it still needs. */
export function IdeaStageTracker({ visibility, validation, loading, demo = false }: {
  visibility?: "published" | "draft";
  validation: CommunityValidation | null | undefined;
  loading?: boolean;
  /** A seeded demo case: the steps are real, but the reviews behind them came from demo accounts. */
  demo?: boolean;
}) {
  const { stages, next } = ideaStage(visibility, validation);
  return (
    <section className="idea-stage-tracker" aria-labelledby="idea-stage-title" aria-busy={loading || undefined}>
      <div className="idea-stage-head">
        <h2 id="idea-stage-title">이 아이디어의 진행 단계</h2>
        <Link href="/guide#guide-flow">단계 설명</Link>
      </div>
      <ol>
        {stages.map((stage, index) => (
          <li key={stage.key} data-state={stage.state} data-stage={tone(stage)} aria-current={stage.state === "current" ? "step" : undefined}>
            <span className="idea-stage-marker"><StateIcon state={stage.state} /></span>
            <span className="idea-stage-text">
              <b>{index + 1}. {stage.title}</b>
              <small>{loading && stage.key !== "publish" ? "불러오는 중" : stage.detail}</small>
            </span>
            <span className="sr-only"> ({stateLabel[stage.state]})</span>
          </li>
        ))}
      </ol>
      <p className="idea-stage-next" role="status">{loading ? "검증 현황을 불러오고 있어요." : next}</p>
      {demo && <p className="idea-stage-demo">시연 사례예요. 시연 평가자의 평가로 진행한 예시라 실제 커뮤니티 검증이 아니에요.</p>}
    </section>
  );
}
