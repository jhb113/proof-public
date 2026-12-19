"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Award, Gift, MessageSquareText } from "lucide-react";
import { flowCounts, type FlowStage } from "@/lib/idea-stage";
import { pointsGoal, type GoalItem } from "@/lib/points-goal";
import { formatMp } from "@/lib/terms";
import "./home-top.css";

type MallResponse = { status: { usable_mp: number; tier: string } | null; items: GoalItem[] };

/**
 * Filters the idea list by stage and links to members’ reward progress.
 */
export function HomeTop({ ideas, signedIn, stage, onStage }: {
  ideas: Parameters<typeof flowCounts>[0];
  signedIn: boolean;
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
    <h1 className="sr-only">아이디어 탐색</h1>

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

    <nav className="home-flow" aria-label="아이디어 흐름">
      <button {...step("collecting")}>
        <MessageSquareText size={18} aria-hidden="true" /><b>{counts.collecting}</b><span>평가 중</span>
      </button>
      <button {...step("validated")}>
        <Award size={18} aria-hidden="true" /><b>{counts.validated}</b><span>검증 완료</span>
      </button>
    </nav>
  </div>;
}
