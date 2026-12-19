"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Gift, HandCoins, Handshake, Lightbulb, MessageSquare, PenLine, Search, Store } from "lucide-react";
import { daysLeft, fundingPhase, type FundingCampaign } from "@/lib/funding/types";
import { won, type InvestorProject, type Listing } from "@/lib/market/types";
import { cardStatus, type FlowStage } from "@/lib/idea-stage";
import type { DatabaseIdea } from "@/lib/ideas/types";
import { rewardTierFor, type RewardSummary } from "@/lib/rewards";
import { formatMp, tierLabel } from "@/lib/terms";
import { useIdeaBackend } from "./idea-backend-provider";
import { IdeaStageMeter } from "./idea-card-status";
import { HomeTop } from "./home-top";
import { StitchImage, StitchAvatar } from "./stitch-ui";
import { Progress } from "./ui/progress";
import "./portal-home.css";

const shortcuts = [
  ["아이디어", "/ideas", Lightbulb], ["펀딩", "/funding", HandCoins],
  ["거래소", "/marketplace", Store], ["투자 연결", "/investors", Handshake],
  ["리워드", "/rewards", Gift], ["등록", "/ideas/new", PenLine],
] as const;

function useCatalog<T>(url: string, key: string) {
  const [items, setItems] = useState<T[] | null>();
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, {cache:"no-store", signal:abort.signal}).then(async res => {
      const data = res.ok && await res.json();
      if (!abort.signal.aborted) setItems(Array.isArray(data?.[key]) ? data[key] : null);
    }).catch(() => { if (!abort.signal.aborted) setItems(null); });
    return () => abort.abort();
  }, [url,key]);
  return items;
}

function Empty({items, href}: {items: unknown[] | null | undefined; href: string}) {
  if (items === undefined) return <div className="ph-loading" role="status" aria-label="불러오는 중"/>;
  return items === null ? <Link href={href}>조회 실패 · 목록에서 다시 보기</Link> : <p>등록된 프로젝트가 없습니다.</p>;
}

function Heading({title, href, notice}: {title:string; href:string; notice?:string}) {
  return <div className="ph-heading"><h2>{title}</h2>{notice && <small>{notice}</small>}
    <Link href={href} aria-label={title + " 전체보기"}>전체보기<ChevronRight size={15}/></Link></div>;
}

function Card({idea, reviewed}: {idea:DatabaseIdea; reviewed?:boolean}) {
  const status = cardStatus(idea);
  const href = "/ideas/" + idea.id;
  return <article data-stitch-idea-card>
    <Link href={href}>
      <div className="ph-photo"><StitchImage src={idea.image} alt=""/>{status.chip && <small>{status.chip}</small>}</div>
      <span className="ph-category">{idea.category}</span>
      <h3>{idea.title}</h3>
    </Link>
    <IdeaStageMeter status={status} reviewed={reviewed}/>
    <Link className="ph-stats stitch-spotlight-meter" href={href+"#idea-validation"}>
      <MessageSquare size={14}/> 평가 {idea.evaluations}
      {idea.evaluations > 0 && <><span>구매·사용 의향</span><b>{idea.purchase}%</b></>}
      {idea.evaluations > 0 && <progress max={100} value={idea.purchase} aria-label="긍정 구매 및 사용 의향"/>}
    </Link>
  </article>;
}

function FundingShelf() {
  const campaigns = useCatalog<FundingCampaign>("/api/funding","campaigns");
  const active = campaigns?.filter(item => fundingPhase(item).open).slice(0,2);
  return <section className="ph-funds">
    <Heading title="진행 중인 펀딩" href="/funding" notice="모의 후원"/>
    {active?.length ? active.map(item => {
      const percent = item.goalAmount > 0 ? Math.floor(100 * item.raised / item.goalAmount) : 0;
      const days = daysLeft(item.endsAt);
      return <Link key={item.id} className="ph-campaign" href={"/funding/"+item.id}>
        <div className="ph-photo"><StitchImage alt="" src={item.idea?.image}/></div>
        <div><small>{item.idea?.category}</small><h3>{item.title}</h3>
          <div className="ph-amount"><b>{percent}%</b>{won(item.raised)}{days !== null && <strong>D-{days}</strong>}</div>
          <Progress value={Math.min(100,percent)} aria-label={item.title+" 달성률"} className="fund-progress"/>
        </div>
      </Link>;
    }) : campaigns ? <p>진행 중인 펀딩이 없습니다.</p> : <Empty items={campaigns} href="/funding"/>}
  </section>;
}

function Opportunities() {
  const listings = useCatalog<Listing>("/api/market","listings");
  const projects = useCatalog<InvestorProject>("/api/investor-projects","projects");
  return <div className="ph-pair">
    <section><Heading title="거래소" href="/marketplace" notice="모의 거래"/>
      {listings?.length ? listings.slice(0,3).map(item => <Link className="ph-row" key={item.id} href={"/marketplace/"+item.id}>
        <StitchImage alt="" src={item.idea?.image}/><span>{item.idea?.title ?? "프로젝트"}</span>
        <b>{item.saleType === "timed" ? "최저 "+won(item.reservePrice) : won(item.askingPrice)}</b>
      </Link>) : <Empty href="/marketplace" items={listings}/>}
    </section>
    <section><Heading title="투자 연결" href="/investors" notice="시연용"/>
      {projects?.length ? projects.slice(0,3).map(item => <Link className="ph-row" key={item.id} href={"/investors/"+item.id}>
        <StitchImage alt="" src={item.idea?.image}/><span>{item.idea?.title ?? "프로젝트"}</span><b>{item.investmentStage}</b>
      </Link>) : <Empty href="/investors" items={projects}/>}
    </section>
  </div>;
}

export function PortalHome({onStage,rewards}:{onStage:(stage:FlowStage|null)=>void; rewards?:RewardSummary|null}) {
  const {user,ideas,loading,error,configured,reload,reviewedIdeaIds,recentReviewIds} = useIdeaBackend();
  const latest = ideas.filter(i=> i.visibility === "published" && !i.deletedAt)
    .sort((a,b)=>(b.registeredAt ?? "").localeCompare(a.registeredAt ?? ""));
  const ranked = [...latest].sort((a,b)=>b.evaluations-a.evaluations);
  const members = ranked.filter(i=>!i.sample && cardStatus(i).stage !== "demo");
  const featured = [...new Set([...members,...ranked])].slice(0,3);
  const fresh = latest.filter(i=>!featured.includes(i)).slice(0,4);
  const byId = new Map(latest.map(i=>[i.id, i]));
  const recent = Array.from(new Set(recentReviewIds)).flatMap(id=>byId.get(id) ?? []);
  const active = (recent.length ? recent : ranked.filter(i=>i.evaluations>0)).slice(0,5);
  const card = (idea:DatabaseIdea) => <Card key={idea.id} idea={idea} reviewed={reviewedIdeaIds?.includes(idea.id)}/>;
  return <div className="portal-home">
    <h1 className="sr-only">아이디어를 함께 검증하는 곳</h1>
    <div className="ph-tools">
      <form action="/ideas" role="search">
        <input name="q" type="search" aria-label="아이디어 검색" placeholder="아이디어 또는 메이커 검색"/>
        <button aria-label="검색"><Search size={23}/></button>
      </form>
      <nav aria-label="바로가기">{shortcuts.map(([title,href,Icon])=>
        <Link href={href} key={href}><span><Icon size={22}/></span>{title}</Link>)}</nav>
    </div>
    <div className="ph-layout">
      <section className="ph-hot" aria-label="주목할 아이디어">
        <Heading title="주목할 아이디어" href="/ideas"/>
        {loading ? <div className="ph-loading" role="status" aria-label="불러오는 중"/> :
          error || !configured ? <div role="alert">아이디어 조회 실패 <button onClick={()=>void reload()}>다시 시도</button></div> :
          featured.length ? <div className="ph-grid">{featured.map(card)}</div> : <Link href="/ideas/new">첫 아이디어 등록하기</Link>}
      </section>
      <aside className="ph-account">
        {loading ? <div className="ph-loading"/> : user ? <>
          <Link className="ph-user" href="/dashboard"><StitchAvatar name={user.displayName}/>{user.displayName}<ChevronRight size={16}/></Link>
          {rewards && <Link className="ph-balance" href="/dashboard">{tierLabel(rewardTierFor(rewards.rep))} · {rewards.rep} REP <b>{formatMp(rewards.pending_mp)} 잠정</b></Link>}
        </> : <div className="ph-guest">
          <Link href="/auth/login">로그인</Link>
          <div><Link href="/auth/signup">회원가입</Link><Link href="/auth/forgot-password">비밀번호 찾기</Link></div>
        </div>}
        <HomeTop compact ideas={latest} signedIn={Boolean(user)} stage={null} onStage={onStage}/>
      </aside>
      <FundingShelf/>
      {active.length > 0 && <section className="ph-active" aria-label="최근 커뮤니티 평가">
        <Heading title={recent.length ? "최근 평가" : "평가 순위"} href="/ideas"/>
        {active.map((idea,i)=><Link key={idea.id} className="ph-row" href={"/ideas/"+idea.id+"#idea-validation"}>
          {!recent.length && <b>{i+1}</b>}<StitchImage alt="" src={idea.image}/>
          <span>{idea.sample ? <small>샘플 · </small> : cardStatus(idea).stage === "demo" && <small>시연 · </small>}{idea.title}</span><small><MessageSquare size={13}/>{idea.evaluations}</small>
        </Link>)}
      </section>}
    </div>
    {fresh.length > 0 && <section className="ph-fresh"><Heading title="새로운 아이디어" href="/ideas"/><div className="ph-grid">{fresh.map(card)}</div></section>}
    <Opportunities/>
  </div>;
}
