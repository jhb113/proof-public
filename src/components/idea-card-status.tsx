import Link from "next/link";
import { ArrowRight, Award, Hourglass } from "lucide-react";
import { reviewCallToAction, type CardStatus } from "@/lib/idea-stage";
import "./idea-card-status.css";

type CardIdea = Parameters<typeof reviewCallToAction>[0];

/** Chip for the states the dots can't show. Same words and colours on every card. */
export function IdeaStageChip({ status }: { status: CardStatus }) {
  if (!status.chip) return null;
  return <span className="idea-stage-chip" data-stage={status.stage}>
    {status.stage === "validated" && <Award size={13} aria-hidden="true" />}
    {status.stage === "checking" && <Hourglass size={12} aria-hidden="true" />}
    {status.chip}
  </span>;
}

/**
 * Fifteen seats that fill as people review, ending in the badge they unlock.
 * Filling seats reads without words; the sentence is kept for screen readers and the tooltip.
 */
export function IdeaStageMeter({ status, reviewed }: { status: CardStatus; reviewed?: boolean }) {
  if (status.stage === "validated") {
    return <p className="idea-seat-meter" data-stage="validated" title="검증 배지를 받았어요">
      <Award size={18} aria-hidden="true" /><span className="sr-only">검증 배지를 받았어요</span>
    </p>;
  }
  if (!status.meter) return null;
  const { value, max, label } = status.meter;
  return <p className="idea-seat-meter" data-stage={status.stage} role="img" aria-label={label} title={label}>
    {Array.from({ length: max }, (_, index) => (
      <span key={index} className="idea-seat" data-filled={index < value || undefined}
        data-mine={reviewed && index === Math.min(value, max) - 1 ? "" : undefined} />
    ))}
    {status.stage === "checking"
      ? <Hourglass className="idea-seat-goal" size={14} aria-hidden="true" />
      : <Award className="idea-seat-goal" size={16} aria-hidden="true" />}
  </p>;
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
