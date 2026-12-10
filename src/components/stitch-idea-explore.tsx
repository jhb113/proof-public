"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUp, MessageSquare, Search } from "lucide-react";
import type { Idea } from "@/lib/mock";
import type { DatabaseIdea } from "@/lib/ideas/types";
import { StitchAvatar, StitchBadge, StitchImage } from "./stitch-ui";
import { IdeaReviewLink, IdeaStageChip, IdeaStageMeter } from "./idea-card-status";
import { cardStatus } from "@/lib/idea-stage";
import "./stitch-idea-explore.css";

type Props = {
  ideas: Idea[];
  recentReviewIds: string[] | null;
  categories: readonly string[];
  category: string;
  query: string;
  sort: string;
  loading: boolean;
  error: boolean;
  likes: string[];
  viewerId?: string;
  reviewedIds?: string[] | null;
  onCategory: (category: string) => void;
  onQuery: (query: string) => void;
  onSort: (sort: string) => void;
  onLike: (id: string) => void;
  onRetry: () => void;
  onReset: () => void;
  /** True while the flow strip narrows the list to one step. */
  staged?: boolean;
  /** Shown above the search; when given, it owns the page's h1. */
  intro?: ReactNode;
};

const sortChoices = [
  {value:"인기순", label:"인기순"},
  {value:"피드백순", label:"피드백 많은순"},
  {value:"최신순", label:"최신순"},
];
const number = new Intl.NumberFormat("ko-KR", {maximumFractionDigits:2});
const isDatabase = (idea: Idea): idea is DatabaseIdea => "source" in idea && idea.source === "database";
const isSample = (idea: Idea) => isDatabase(idea) && Boolean(idea.sample);
const isDemo = (idea: Idea) => isDatabase(idea) && cardStatus(idea).stage === "demo";
const detailHref = (idea: Idea) => "/ideas/" + idea.id;
const reviewHref = (idea: Idea) => detailHref(idea) + "#idea-validation";

function summary(idea: Idea) {
  return isDatabase(idea) ? idea.summary || idea.sample?.summary || idea.description : idea.description;
}

function Creator({idea, spotlight = false}: {idea: Idea; spotlight?: boolean}) {
  return <div className={spotlight ? "stitch-creator stitch-creator-spotlight" : "stitch-creator"}>
    <StitchAvatar name={idea.creator} />
    <div>
      <span>{idea.creator}{!spotlight && " · " + idea.category}</span>
      {spotlight && <p>{idea.category}{idea.registeredAt && <> · <time dateTime={idea.registeredAt}>{idea.registeredAt}</time> 공개</>}</p>}
    </div>
  </div>;
}

function IdeaCard({idea, liked, onLike, viewerId, reviewed}: {idea: Idea; liked: boolean; onLike: (id: string) => void; viewerId?: string; reviewed?: boolean}) {
  const live = isDatabase(idea);
  const status = live ? cardStatus(idea) : null;
  return <article className="stitch-feed-card" data-stitch-idea-card>
    <div className="stitch-feed-media">
      <Link href={detailHref(idea)} aria-label={idea.title + " 상세 보기"}>
        <StitchImage src={idea.image} alt="" loading="lazy" />
      </Link>
      {status ? <IdeaStageChip status={status}/> : <StitchBadge tone="neutral">데모</StitchBadge>}
    </div>
    <div className="stitch-feed-content">
      <Creator idea={idea}/>
      <Link href={detailHref(idea)}><h3>{idea.title}</h3></Link>
      <p className="stitch-feed-summary">{summary(idea)}</p>
      {status && <IdeaStageMeter status={status} reviewed={reviewed}/>}
      <div className="stitch-feed-stats">
        {live ? <IdeaReviewLink idea={idea} href={reviewHref(idea)} viewerId={viewerId} reviewed={reviewed} title={idea.title}/> : <button type="button" className="stitch-vote" aria-pressed={liked} aria-label={idea.title + " 좋아요"} onClick={() => onLike(idea.id)}>
          <ArrowUp size={15}/> {number.format(idea.likes)}
        </button>}
        <div className="stitch-feed-numbers">
          <span>의향 {idea.evaluations ? number.format(idea.purchase) + "%" : "—"}</span>
          <Link href={reviewHref(idea)} aria-label={`평가 ${number.format(idea.evaluations)}건 보기`}><MessageSquare size={15} /> {number.format(idea.evaluations)}</Link>
        </div>
      </div>
    </div>
  </article>;
}

function Spotlight({idea, liked, onLike, Title}: {idea: Idea; liked: boolean; onLike: (id: string) => void; Title: "h1" | "h2"}) {
  const live = isDatabase(idea);
  return <section className="stitch-spotlight" aria-label="주목할 아이디어" data-stitch-idea-card>
    <div className="stitch-spotlight-media">
      <Link href={detailHref(idea)} aria-label={idea.title + " 상세 보기"}>
        <StitchImage src={idea.image} alt="" fetchPriority="high"/>
      </Link>
      <div className="stitch-spotlight-tags">
        <span className="stitch-spotlight-label">{isSample(idea) ? "샘플 프로젝트" : isDemo(idea) ? "시연 사례" : "주목할 아이디어"}</span>
        {live && !isSample(idea) && cardStatus(idea).chip !== "시연 사례" && <IdeaStageChip status={cardStatus(idea)}/>}
        {!live && <StitchBadge>데모</StitchBadge>}
      </div>
    </div>
    <div className="stitch-spotlight-content">
      <Creator idea={idea} spotlight/>
      <Link href={detailHref(idea)}><Title>{idea.title}</Title></Link>
      <p className="stitch-spotlight-summary">{summary(idea)}</p>
      <div className="stitch-spotlight-meter">
        <div><span>공개 평가 {number.format(idea.evaluations)}건</span><b>구매·사용 의향 {idea.evaluations ? number.format(idea.purchase) + "%" : "—"}</b></div>
        {idea.evaluations > 0 && <progress max={100} value={idea.purchase} aria-label="긍정 구매 및 사용 의향"/>}
      </div>
      <div className="stitch-spotlight-actions">
        {live ? <Link className="stitch-explore-button stitch-explore-primary" href={detailHref(idea)}><ArrowRight size={17}/> 아이디어 보기</Link> :
          <button type="button" className="stitch-explore-button stitch-explore-primary" aria-pressed={liked} onClick={() => onLike(idea.id)}><ArrowUp size={17}/> 응원하기 <b>{number.format(idea.likes)}</b></button>}
        <Link className="stitch-explore-button stitch-explore-outline" href={reviewHref(idea)}>평가 남기기</Link>
      </div>
    </div>
  </section>;
}

export function StitchIdeaExplore({
  ideas, recentReviewIds, categories, category, query, sort, loading, error, likes,
  onCategory, onQuery, onSort, onLike, onRetry, onReset, viewerId, reviewedIds, intro, staged = false,
}: Props) {
  const Title = intro ? "h2" : "h1";
  const filtering = Boolean(query) || category !== "전체" || staged;
  const newest = (items: Idea[]) => [...items].sort((a,b) => (b.registeredAt ?? "").localeCompare(a.registeredAt ?? ""))[0];
  const featured = !filtering && ideas.length
    ? newest(ideas.filter(idea => !isSample(idea) && !isDemo(idea))) ?? newest(ideas.filter(idea => !isSample(idea))) ?? newest(ideas) : undefined;
  const cards = ideas.filter(idea => idea.id !== featured?.id);
  const recent = (recentReviewIds ?? []).slice(0,3).flatMap(id => {
    const match = ideas.find(idea => idea.id === id);
    return match ? [match] : [];
  });

  return <div className="stitch-explore">
    {intro}
    <label className="stitch-explore-search">
      <Search size={18} aria-hidden="true"/>
      <input aria-label="아이디어 검색" placeholder="관심 있는 아이디어 검색" value={query} onChange={event => onQuery(event.target.value)}/>
    </label>
    {featured ? <Spotlight idea={featured} liked={likes.includes(featured.id)} onLike={onLike} Title={Title}/> : <Title className="stitch-explore-title">아이디어 둘러보기</Title>}
    <div className="stitch-explore-columns">
      <section className="stitch-explore-results" aria-labelledby="stitch-results-heading">
        <h2 className="sr-only" id="stitch-results-heading">등록 아이디어</h2>
        <div className="stitch-explore-controls">
          <div className="stitch-explore-categories" role="group" aria-label="아이디어 분야">
            {categories.map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => onCategory(item)}>{item}</button>)}
          </div>
          <div className="stitch-explore-order">
            <span className="stitch-explore-result-count">아이디어 {number.format(ideas.length)}개</span>
            <div className="stitch-explore-sorts" role="group" aria-label="정렬">
              {sortChoices.map(item => <button key={item.value} type="button" aria-pressed={sort === item.value} onClick={() => onSort(item.value)}>{item.label}</button>)}
            </div>
          </div>
        </div>
        {loading && <div className="stitch-feed-empty" role="status"><p>공개 아이디어를 불러오고 있어요</p><div className="stitch-explore-skeleton" aria-hidden="true"/></div>}
        {!loading && error && <div className="stitch-feed-empty" role="alert"><h2>아이디어를 조회할 수 없습니다</h2>
          <p>연결을 확인하고 다시 시도해 주세요.</p><button className="stitch-explore-button stitch-explore-outline" type="button" onClick={onRetry}>다시 불러오기</button>
        </div>}
        {!loading && !error && !ideas.length && <div className="stitch-feed-empty">
          <Search size={20} aria-hidden="true"/><h2>{filtering ? "검색 결과가 없어요" : "아직 공개된 아이디어가 없습니다"}</h2>
          <p>{filtering ? "다른 검색어나 카테고리를 선택해 보세요." : "새 아이디어가 공개되면 여기에 표시됩니다."}</p>
          <button className="stitch-explore-button stitch-explore-outline" type="button" onClick={onReset}>필터 초기화</button>
        </div>}
        <div className="stitch-explore-grid editorial-idea-list">
          {cards.map(idea => <IdeaCard key={idea.id} idea={idea} liked={likes.includes(idea.id)} onLike={onLike} viewerId={viewerId} reviewed={reviewedIds?.includes(idea.id)}/>)}
        </div>
      </section>
      <aside className="stitch-explore-side">
        <section className="stitch-community-activity" aria-label="최근 커뮤니티 평가">
          <h2>최근 커뮤니티 평가</h2>
          {recent.length > 0 ? <ul>{recent.map(idea => <li key={idea.id}>
            <Link href={reviewHref(idea)}>{idea.title}</Link>
            <span>{idea.creator} · {number.format(idea.evaluations)}건 평가</span>
          </li>)}</ul> : <p>{loading ? "평가 활동을 불러오고 있어요." : "현재 표시할 최근 평가 활동이 없어요."}</p>}
        </section>
        <section className="stitch-creator-journey" aria-label="아이디어 등록 안내">
          <h2>내 아이디어, 어떻게 시작할까요?</h2>
          <p>해결하고 싶은 문제와 방법을 소개해 보세요. 커뮤니티의 평가를 읽고 아이디어를 다듬을 수 있어요.</p>
          <Link className="stitch-explore-button stitch-explore-primary" href="/ideas/new">아이디어 등록 <ArrowRight size={16}/></Link>
        </section>
      </aside>
    </div>
  </div>;
}
