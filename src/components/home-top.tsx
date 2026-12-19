"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Award, ChevronRight, Gift, HandHeart, Lock, MessageSquareText } from "lucide-react";
import { flowCounts, type FlowStage } from "@/lib/idea-stage";
import { pointsGoal, type GoalItem } from "@/lib/points-goal";
import { formatMp } from "@/lib/terms";
import "./home-top.css";

type MallResponse = { status: { usable_mp: number; tier: string } | null; items: GoalItem[] };

/**
 * Top of the home page. No manual: one line saying what Proof is, the flow drawn with live counts,
 * and for members the next reward their points are heading toward. Pressing a step filters the list below to it.
 */
export function HomeTop({ ideas, signedIn, stage, onStage, compact }: {
  ideas: Parameters<typeof flowCounts>[0];
  signedIn: boolean; compact?: boolean;
  stage: FlowStage | null;
  onStage: (stage: FlowStage | null) => void;
}) {
  const counts = flowCounts(ideas);
  const [mall, setMall] = useState<MallResponse | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    const abort = new AbortController();
    fetch("/api/rewards/mall", { cache: "no-store", signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!abort.signal.aborted && data) setMall(data); })
      .catch(() => {});
    return () => abort.abort();
  }, [signedIn]);
  const goal = signedIn && mall?.status ? pointsGoal(mall.status.usable_mp, mall.status.tier, mall.items ?? []) : null;

  const step = (key: FlowStage) => ({
    type: "button" as const, "data-step": key, "aria-pressed": stage === key,
    onClick: () => onStage(stage === key ? null : key),
  });

  return <div className="home-top">
    {!compact && <h1 className="home-top-title">아이디어를 함께 검증하는 곳</h1>}

    {goal && <Link href="/rewards" className="home-goal" data-kind={goal.kind}>
      <span className="home-goal-points">{formatMp(mall!.status!.usable_mp)}</span>
      {goal.kind === "saving" ? <>
        <span className="home-goal-bar" role="img" aria-label={`${goal.title}까지 ${formatMp(goal.price - goal.have)} 남음`}>
          <span style={{ width: `${Math.round(goal.have * 100 / goal.price)}%` }} />
        </span>
        <span className="home-goal-target"><Gift size={16} aria-hidden="true" /> {formatMp(goal.price)}</span>
        <span className="home-goal-hint">{goal.title} · 평가 {goal.reviews}번</span>
      </> : <>
        <span className="home-goal-target"><Gift size={16} aria-hidden="true" /> 교환 가능</span>
        <span className="home-goal-hint">{goal.title}</span>
      </>}
    </Link>}

    {(!compact || counts.collecting + counts.validated > 0) && <nav className="home-flow" aria-label="아이디어 흐름">
      <button {...step("collecting")}>
        <MessageSquareText size={18} aria-hidden="true" /><b>{counts.collecting}</b><span>평가 중</span>
      </button>
      <ChevronRight className="home-flow-arrow" size={18} aria-hidden="true" />
      <button {...step("validated")}>
        <Award size={18} aria-hidden="true" /><b>{counts.validated}</b><span>검증 완료</span>
      </button>
      <ChevronRight className="home-flow-arrow" size={18} aria-hidden="true" />
      {!compact && <Link href="/funding" data-step="locked">
        <HandHeart size={18} aria-hidden="true" /><Lock size={14} aria-hidden="true" /><span>펀딩 준비 중</span>
      </Link>}
    </nav>}
  </div>;
}
