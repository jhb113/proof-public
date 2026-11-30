"use client";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ThumbsUp, Award } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { type Evaluator, type Idea, evaluators } from "@/lib/mock";
import { reputationLevel, reputationTiers, seededReview } from "@/lib/reputation";
import "./stitch-account.css";

type Review = { ideaId: string; good: string; improve: string; purchase: string };
export function EvaluatorProfile({ person: p, ideas, reviews, helpful, onHelpful }: {
  person: Evaluator; ideas: Idea[]; reviews: Review[]; helpful: string[]; onHelpful: (key: string) => void;
}) {
  const level = reputationLevel(p.reputation);
  const index = evaluators.findIndex(person => person.id === p.id);
  const recent = p.id === "me" ? [...reviews].reverse().map(r => ({ ...r, idea: ideas.find(i => i.id === r.ideaId), count: 0 })) : ideas.filter(i => !i.id.startsWith("idea-")).slice(0, 3).map(i => ({ ideaId: i.id, idea: i, ...seededReview(i.category, index), purchase: index === 0 ? "구매/사용할 생각 있음" : "가격에 따라 고려", count: seededReview(i.category, index).helpful }));
  return <div className="evaluator-page stitch-evaluator-page">
    <header className="page-heading evaluator-heading"><span className="eyebrow">EVALUATOR PROFILE</span><h1>좋은 판단을 만드는 평가자</h1><p>아이디어를 더 구체적으로 만드는 의견과 그동안 쌓은 신뢰를 확인하세요.</p></header>
    <div className="profile-layout"><aside className="panel profile-card">
      <div className="profile-identity">
        <Image className="evaluator-image" src={`/avatars/${p.id}.svg`} alt={`${p.name} 프로필 이미지`} width={112} height={112} />
        <div><span className="profile-kicker">PROOF EVALUATOR</span><h2>{p.name}</h2><p className="profile-role">{p.role}</p></div>
      </div>
      <span className="profile-tier" data-testid="profile-tier"><Award size={15} />{level.current.name}</span>
      <p className="profile-bio">{p.bio}</p>
      <div className="profile-expertise"><h3 className="expertise-title">전문 분야</h3><div className="field-tags">{p.fields.length ? p.fields.map(field => <span key={field}>{field}</span>) : <p>첫 평가를 작성하면 분야가 표시돼요.</p>}</div></div>
      {p.id !== "me" && <Link className="profile-self-link" href="/profile/me">내 평가자 프로필 <ArrowUpRight size={14} /></Link>}
    </aside><div className="evaluator-main"><section className="panel reputation-panel" aria-label="Reputation 현황">
      <div className="reputation-title"><div><span className="profile-kicker">TRUST SCORE</span><h2>Reputation</h2></div><span className="reputation-level">{level.current.name}</span></div>
      <div className="reputation-number" data-testid="profile-reputation">{p.reputation.toLocaleString()} <span>REP</span></div>
      <p className="next-tier" data-testid="next-tier">{level.next ? <><b>{level.next.name}</b>까지 <strong>{level.remaining.toLocaleString()} REP</strong> 남았어요</> : <><Award size={17} /> 최고 등급 Expert에 도달했어요</>}</p>
      <Progress value={level.progress} aria-label="다음 등급 진행률" aria-valuenow={level.progress} className="idea-progress" />
      <div className="tier-track">{reputationTiers.map((tier, n) => <div className={tier.name === level.current.name ? "current" : ""} key={tier.name}><b>{tier.name}</b><small>{tier.minimum.toLocaleString()}{n === 4 ? "+" : "–" + (reputationTiers[n + 1].minimum - 1).toLocaleString()}</small></div>)}</div>
      <div className="profile-metrics"><div><span>평가 횟수</span><strong>{p.reviews}</strong><small>작성한 평가</small></div><div><span>Helpful</span><strong data-testid="profile-helpful">{p.helpful.toLocaleString()}</strong><small>다른 사용자에게 도움</small></div></div>
      <p className="info-note">이 화면의 Reputation은 체험용 Mock 데이터이며 이 브라우저에만 저장됩니다. 실제 계정 보상은 REP·MP 원장에서 확인할 수 있습니다.</p>
    </section><section aria-labelledby="recent-evaluations"><div className="evidence-section-heading profile-recent-heading"><h2 id="recent-evaluations">최근 평가</h2><span>{recent.length}개의 최근 의견</span></div>
      {recent.map((r, n) => { const key = `${r.ideaId}-${p.id}`; return <article className="evidence-review profile-review" key={r.ideaId}><Link className="review-project-link" href={`/ideas/${r.ideaId}`}><span>{r.idea?.category}</span><h3>{r.idea?.title || "아이디어"}</h3><ArrowUpRight size={17} /></Link><div className="review-verdict"><span>구매 의향 · {r.purchase}</span><span>최근 평가 {n + 1}</span></div><dl><dt>좋은 점</dt><dd>{r.good}</dd><dt>개선할 점</dt><dd>{r.improve}</dd></dl><button type="button" className="helpful" disabled={p.id === "me"} aria-pressed={helpful.includes(key)} onClick={() => onHelpful(key)}><ThumbsUp size={14} /> 도움이 됐어요 {r.count + Number(helpful.includes(key))}</button>{p.id === "me" && <small className="self-helpful-note">내 평가에는 Helpful을 누를 수 없어요.</small>}</article>; })}
      {!recent.length && <div className="empty"><h3>아직 작성한 평가가 없어요</h3><p>첫 의견을 나누고 Reputation을 쌓아보세요.</p><Link href="/ideas" className="profile-self-link">평가할 아이디어 찾기 <ArrowUpRight size={15} /></Link></div>}
      {p.id !== "me" && <p className="review-sample-note">전체 평가 중 최근 의견 3개를 보여주는 Mock 데이터입니다.</p>}
    </section></div></div>
  </div>;
}
