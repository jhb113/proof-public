"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Gift, HandHeart, Lightbulb, MessageSquareText, Rocket } from "lucide-react";
import { journeySteps, rolePaths } from "@/lib/journey";
import { areas, formatMp, terms, tierLabel } from "@/lib/terms";
import "./home-journey.css";

const stepIcons = { idea: Lightbulb, review: MessageSquareText, funding: HandHeart, next: BadgeCheck } as const;
const roleIcons = { creator: Rocket, reviewer: Gift } as const;

type MallStatus = { usable_mp: number; tier: string } | null;

/** Top of the home page: what Proof is, the four stages, and where each kind of member starts. */
export function HomeJourney({ signedIn, displayName }: { signedIn: boolean; displayName?: string }) {
  const [status, setStatus] = useState<MallStatus>(null);
  useEffect(() => {
    if (!signedIn) return;
    const abort = new AbortController();
    fetch("/api/rewards/mall", { cache: "no-store", signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!abort.signal.aborted) setStatus(data?.status ?? null); })
      .catch(() => {});
    return () => abort.abort();
  }, [signedIn]);

  return <div className="home-journey">
    <section className="home-hero" aria-labelledby="home-title">
      <p className="home-hero-eyebrow">아이디어 검증 커뮤니티</p>
      <h1 id="home-title">좋은 아이디어를 함께 검증하고, 다음 단계로 이어가요</h1>
      <p className="home-hero-lead">아이디어를 올리면 사람들이 평가하고, 검증을 통과하면 펀딩과 거래·투자 연결로 이어집니다. 평가한 사람은 {terms.rep}와 {terms.mp}로 보상받아요.</p>
      <div className="home-hero-actions">
        <Link href="/ideas/new" className="stitch-button" data-tone="primary" data-shape="pill">아이디어 올리기 <ArrowRight size={16} aria-hidden="true" /></Link>
        <Link href={areas.ideas.href} className="stitch-button" data-shape="pill">평가할 아이디어 찾기</Link>
        <Link href={areas.guide.href} className="home-hero-guide">처음이라면 이용 안내 보기</Link>
      </div>
      {signedIn && <p className="home-hero-status">
        {displayName ? `${displayName}님, ` : ""}
        {status ? <>지금 <b>{tierLabel(status.tier)}</b> 등급 · 사용 가능 <b>{formatMp(status.usable_mp)}</b></> : "내 활동을 확인해 보세요"}
        {" · "}<Link href="/dashboard">내 활동</Link>{" · "}<Link href={areas.rewards.href}>{areas.rewards.label}</Link>
      </p>}
    </section>

    <section className="home-steps" aria-labelledby="home-steps-title">
      <h2 id="home-steps-title">아이디어가 거치는 4단계</h2>
      <ol>
        {journeySteps.map((step, index) => {
          const Icon = stepIcons[step.key];
          return <li key={step.key}>
            <span className="home-step-number" aria-hidden="true">{index + 1}</span>
            <Icon className="home-step-icon" size={22} aria-hidden="true" />
            <h3><span className="sr-only">{index + 1}단계 </span>{step.title}</h3>
            <p>{step.summary}</p>
            <p className="home-step-detail">{step.detail}</p>
            <div className="home-step-links">{step.links.map(link => <Link key={link.href} href={link.href}>{link.label} <ArrowRight size={14} aria-hidden="true" /></Link>)}</div>
          </li>;
        })}
      </ol>
    </section>

    <section className="home-roles" aria-label="어디서부터 시작할까요">
      {rolePaths.map(role => {
        const Icon = roleIcons[role.key];
        return <article key={role.key}>
          <h2><Icon size={20} aria-hidden="true" /> {role.title}</h2>
          <ol>{role.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <Link href={role.cta.href} className="stitch-button" data-tone={role.key === "creator" ? "primary" : undefined} data-shape="pill">{role.cta.label} <ArrowRight size={16} aria-hidden="true" /></Link>
        </article>;
      })}
    </section>
  </div>;
}
