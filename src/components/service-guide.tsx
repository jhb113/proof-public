import Link from "next/link";
import { ArrowRight, BadgeCheck, BookOpen, Coins, Info, Map as MapIcon, Trophy } from "lucide-react";
import { journeySteps } from "@/lib/journey";
import { rewardTiers, tierBenefits } from "@/lib/rewards";
import { areas, formatMp, rewardRules, terms, tierLabel } from "@/lib/terms";
import "./home-journey.css";
import "./service-guide.css";

const number = new Intl.NumberFormat("ko-KR");
const { firstReview, helpful, aiQuality, dailyCap, validation } = rewardRules;

const glossary = [
  { term: "아이디어", meaning: "해결하고 싶은 문제와 방법을 적은 글이에요. 공개하면 평가를 받을 수 있어요." },
  { term: "평가", meaning: "필요성, 구매 의향, 적정 가격과 좋은 점·개선할 점을 남기는 의견이에요." },
  { term: terms.badge, meaning: `평가자 ${validation.reviewers}명 이상, 긍정 구매 의향 ${validation.purchaseIntent}% 이상인 아이디어가 받는 표시예요. 거래소·투자 연결에 올릴 수 있는 조건이에요.` },
  { term: terms.rep, meaning: "커뮤니티에 기여한 만큼 쌓이는 점수예요. 많이 쌓일수록 등급이 올라가요. 쓰거나 줄어들지 않아요." },
  { term: "등급", meaning: `${terms.rep}에 따라 ${rewardTiers.map(tier => tierLabel(tier.name)).join(" → ")}로 올라가요.` },
  { term: terms.mp, meaning: "활동으로 받는 모의 포인트예요. 상품 교환과 후원 할인에 쓸 수 있고, 현금으로 바꿀 수는 없어요." },
  { term: `‘${terms.helpful}’`, meaning: "다른 사람의 평가가 도움이 됐을 때 누르는 버튼이에요. 받은 사람에게 보상이 쌓여요." },
  { term: terms.demo, meaning: "결제·배송·계약·지분 이동이 실제로 일어나지 않는 체험용 기능이나 데이터예요." },
] as const;

const rewardRows = [
  { action: "아이디어에 처음 평가 남기기", rep: firstReview.rep, mp: firstReview.mp, note: "아이디어마다 한 번" },
  { action: `내 평가가 ‘${terms.helpful}’ 받기`, rep: helpful.rep, mp: helpful.mp, note: "다른 사람이 눌렀을 때" },
  { action: `AI 품질 점수 ${aiQuality.threshold}점 이상`, rep: aiQuality.rep, mp: aiQuality.mp, note: "평가 내용이 Google Gemini로 분석돼요" },
] as const;

const pointUses = [
  { title: "후원 할인", text: `모의 후원 때 ${rewardRules.mpDiscountShare}까지 포인트로 할인받아요. 예약을 취소하면 돌려받아요.`, href: areas.funding.href, link: "펀딩 둘러보기" },
  { title: "교환소 상품", text: "스티커, 쿠폰, 상품권 같은 시연용 상품으로 바꿔요. 교환 코드는 실제로 쓸 수 없어요.", href: areas.rewards.href, link: areas.rewards.label },
  { title: "평가자 전용 리워드", text: "창작자가 평가자에게 내놓은 펀딩 리워드를 포인트만으로 받아요.", href: areas.funding.href, link: "펀딩 둘러보기" },
] as const;

const menuGuide = [
  { ...areas.ideas, text: "아이디어를 둘러보고 평가해요. 직접 올릴 수도 있어요." },
  { ...areas.funding, text: "검증 결과와 함께 열린 첫 생산 펀딩에 모의 후원해요." },
  { ...areas.marketplace, text: `${terms.badge}를 받은 아이디어를 양도하는 시연용 거래소예요.` },
  { ...areas.investors, text: `${terms.badge}를 받은 아이디어를 투자자에게 소개하는 시연용 공간이에요.` },
  { ...areas.rewards, text: "모은 포인트로 상품을 교환하고 등급별 혜택을 확인해요." },
  { href: "/dashboard", label: "내 활동", text: `내 아이디어, 평가, ${terms.rep}·${terms.mp} 내역, 후원을 한곳에서 봐요.` },
] as const;

/** One page that explains how Proof fits together: stages, terms, rewards and where points go. */
export function ServiceGuide() {
  return <article className="service-guide" aria-labelledby="guide-title">
    <header className="home-hero">
      <p className="home-hero-eyebrow">이용 안내</p>
      <h1 id="guide-title">Proof는 이렇게 움직여요</h1>
      <p className="home-hero-lead">아이디어가 평가를 거쳐 검증되고, 펀딩과 거래·투자 연결로 이어지는 흐름과 보상 규칙을 한곳에 모았어요.</p>
      <nav className="guide-toc" aria-label="이용 안내 목차">
        <a href="#guide-flow">전체 흐름</a><a href="#guide-terms">용어</a><a href="#guide-rewards">보상 규칙</a>
        <a href="#guide-tiers">등급</a><a href="#guide-points">포인트 쓰는 곳</a><a href="#guide-menu">메뉴 안내</a>
      </nav>
    </header>

    <section id="guide-flow" className="home-steps" aria-labelledby="guide-flow-title">
      <h2 id="guide-flow-title"><MapIcon size={20} aria-hidden="true" /> 전체 흐름</h2>
      <ol>{journeySteps.map((step, index) => <li key={step.key}>
        <span className="home-step-number" aria-hidden="true">{index + 1}</span>
        <h3><span className="sr-only">{index + 1}단계 </span>{step.title}</h3>
        <p>{step.summary}</p>
        <p className="home-step-detail">{step.detail}</p>
        <div className="home-step-links">{step.links.map(link => <Link key={link.href} href={link.href}>{link.label} <ArrowRight size={14} aria-hidden="true" /></Link>)}</div>
      </li>)}</ol>
    </section>

    <section id="guide-terms" className="guide-section" aria-labelledby="guide-terms-title">
      <h2 id="guide-terms-title"><BookOpen size={20} aria-hidden="true" /> 용어</h2>
      <dl className="guide-glossary">{glossary.map(item => <div key={item.term}><dt>{item.term}</dt><dd>{item.meaning}</dd></div>)}</dl>
    </section>

    <section id="guide-rewards" className="guide-section" aria-labelledby="guide-rewards-title">
      <h2 id="guide-rewards-title"><Coins size={20} aria-hidden="true" /> 보상 규칙</h2>
      <div className="guide-table-wrap"><table className="guide-table">
        <thead><tr><th scope="col">활동</th><th scope="col">{terms.rep}</th><th scope="col">{terms.mp}</th><th scope="col">조건</th></tr></thead>
        <tbody>{rewardRows.map(row => <tr key={row.action}>
          <th scope="row">{row.action}</th><td>+{row.rep}점</td><td>+{formatMp(row.mp)}</td><td>{row.note}</td>
        </tr>)}</tbody>
      </table></div>
      <ul className="guide-notes">
        <li>하루에 받을 수 있는 보상은 {terms.rep} {dailyCap.rep}점, {terms.mp} {formatMp(dailyCap.mp)}까지예요. 넘은 만큼은 적립되지 않고 다음 날로 넘어가지 않아요.</li>
        <li>샘플 프로젝트에 남긴 평가는 연습용이라 보상이 없어요.</li>
        <li>자기 아이디어는 평가할 수 없고, 자기 평가에는 &lsquo;{terms.helpful}&rsquo;를 누를 수 없어요.</li>
      </ul>
    </section>

    <section id="guide-tiers" className="guide-section" aria-labelledby="guide-tiers-title">
      <h2 id="guide-tiers-title"><Trophy size={20} aria-hidden="true" /> 등급과 포인트 가치</h2>
      <div className="guide-table-wrap"><table className="guide-table">
        <thead><tr><th scope="col">등급</th><th scope="col">필요 {terms.rep}</th><th scope="col">혜택</th></tr></thead>
        <tbody>{rewardTiers.map(tier => <tr key={tier.name}>
          <th scope="row">{tierLabel(tier.name)}</th><td>{number.format(tier.minimum)}점</td><td>{tierBenefits[tier.name].perks}</td>
        </tr>)}</tbody>
      </table></div>
    </section>

    <section id="guide-points" className="guide-section" aria-labelledby="guide-points-title">
      <h2 id="guide-points-title"><BadgeCheck size={20} aria-hidden="true" /> 포인트 쓰는 곳</h2>
      <ul className="guide-cards">{pointUses.map(use => <li key={use.title}>
        <h3>{use.title}</h3><p>{use.text}</p><Link href={use.href}>{use.link} <ArrowRight size={14} aria-hidden="true" /></Link>
      </li>)}</ul>
    </section>

    <section id="guide-menu" className="guide-section" aria-labelledby="guide-menu-title">
      <h2 id="guide-menu-title"><MapIcon size={20} aria-hidden="true" /> 메뉴 안내</h2>
      <ul className="guide-cards">{menuGuide.map(item => <li key={item.href}>
        <h3><Link href={item.href}>{item.label}</Link></h3><p>{item.text}</p>
      </li>)}</ul>
    </section>

    <p className="guide-demo"><Info size={16} aria-hidden="true" /> 모든 결제·후원·거래·투자와 포인트는 {terms.demo} 모의 기능이에요. 실제 돈이나 물건, 권리가 오가지 않아요.</p>
  </article>;
}
