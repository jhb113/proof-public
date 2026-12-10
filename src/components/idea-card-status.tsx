import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cardStatus, reviewCallToAction, type CardStatus } from "@/lib/idea-stage";
import "./idea-card-status.css";

type CardIdea = Parameters<typeof cardStatus>[0] & Parameters<typeof reviewCallToAction>[0];

/** The stage chip. Same words and colours on every card, so the stages become familiar without explanation. */
export function IdeaStageChip({ status }: { status: CardStatus }) {
  return <span className="idea-stage-chip" data-stage={status.stage}>{status.chip}</span>;
}

/** Progress toward the community badge while reviews are coming in. */
export function IdeaStageMeter({ status }: { status: CardStatus }) {
  if (status.stage === "validated") return <p className="idea-stage-meter" data-stage="validated">펀딩·거래 단계로 갈 수 있어요</p>;
  if (!status.meter) return null;
  const { value, max, label } = status.meter;
  return <div className="idea-stage-meter" data-stage={status.stage}>
    <span>{label}</span>
    <progress max={max} value={value} aria-label={label} />
  </div>;
}

/** Review button whose label says what reviewing earns. */
export function IdeaReviewLink({ idea, href, viewerId, reviewed, title }: {
  idea: CardIdea; href: string; viewerId?: string; reviewed?: boolean; title: string;
}) {
  const action = reviewCallToAction(idea, viewerId, reviewed);
  if (!action) return null;
  return <Link className="idea-review-link" href={href} aria-label={`${title} ${action.label}${action.reward ? `, 첫 평가 시 ${action.reward}` : ""}`}>
    {action.label}{action.reward && <b>{action.reward}</b>}<ArrowRight size={14} aria-hidden="true" />
  </Link>;
}
