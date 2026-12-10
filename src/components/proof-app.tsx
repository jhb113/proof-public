"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Asterisk,
  HandHeart,
  Handshake,
  Store as StoreIcon,
  ArrowRight,
  Check,
  Search,
  Heart,
  Users,
  Sparkles,
  ShieldCheck,
  SlidersHorizontal,
  Bookmark,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Toaster, toast } from "sonner";
import {
  ideas,
  fundings,
  evaluators,
  type Idea,
  type Funding,
} from "@/lib/mock";

import {
  recentIdeaEvaluations,
} from "@/lib/home-discovery";

import { IdeaDetail } from "@/components/idea-detail";
import { StitchReviewForm } from "@/components/stitch-review-form";
import { StitchIdeaExplore } from "@/components/stitch-idea-explore";
import {
  getDemoIdeaConditions,
  meetsDemoIdeaConditions,
  seededDemoDeepReviews,
} from "@/lib/idea-validation";

import { evaluationMetrics } from "@/lib/evaluation-metrics";

import { tierFor } from "@/lib/reputation";
import { EvaluatorProfile } from "@/components/evaluator-profile";

import { investorProjects, makeInvestorProject, type InvestorProject, type InvestorInterest } from "@/lib/investors";
import { InvestorCard, InvestorListing, InvestorDetail } from "@/components/investor-connect";

import { BUYER_ID, emptyMarketplace, restoreMarketplace, reduceMarketplace, marketplaceIdeas, type MarketplaceState, type MarketAction } from "@/lib/marketplace";
import { MarketplaceCard, MarketplaceWorkspace, MarketplaceSetup, MarketplaceDashboard } from "@/components/marketplace";

import { useIdeaBackend } from "@/components/idea-backend-provider";
import { AuthPanel } from "@/components/auth-panel";
import { PasswordRecoveryPanel } from "@/components/password-recovery-panel";
import { AccountProfile } from "@/components/account-profile";
import { RewardLedgerPanel } from "@/components/reward-ledger-panel";
import { DatabaseIdeaForm } from "@/components/database-idea-form";
import { FundingApplicationForm, FundingCampaignView, FundingCatalog, FundingReviewQueue, MyFundingActivity } from "@/components/funding-campaigns";
import { MpRewardsMall } from "@/components/mp-rewards";
import { InvestorCatalog, InvestorProjectForm, InvestorProjectView, MarketCatalog, MarketCreateForm, MarketListingView } from "@/components/market-db";
import { uuidOf } from "@/lib/market/types";
import { campaignUuid } from "@/lib/funding/types";
import type { DatabaseIdea } from "@/lib/ideas/types";
import type { CommunityValidation, CommunityValidationLookup } from "@/lib/ideas/community-validation";
import { databaseIdeaId } from "@/lib/ideas/types";
import type { IdeaReview } from "@/lib/ideas/reviews";
import { rewardTierFor, type RewardSummary } from "@/lib/rewards";
import { StitchAvatar, StitchBadge, StitchImage } from "@/components/stitch-ui";
import { StitchNavigation } from "@/components/stitch-navigation";
import { formatMp, formatRep, tierLabel } from "@/lib/terms";
import { HomeTop } from "@/components/home-top";
import { RewardBurst, celebrateReward, type EarnedReward } from "@/components/reward-burst";
import { IdeaReviewLink, IdeaStageChip, IdeaStageMeter } from "@/components/idea-card-status";
import { cardStatus } from "@/lib/idea-stage";
import { ServiceGuide } from"@/components/service-guide";
import "./editorial.css";
import "./stitch-system.css";
import "./stitch-surfaces.css";
const isDatabaseIdea = (idea: Idea): idea is DatabaseIdea => "source" in idea && idea.source === "database";
const demoMode = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_PROOF_DEMO === "1";
const pendingAreas = {
  funding: { icon: HandHeart, title: "펀딩", description: "공개된 펀딩이 없습니다. 신청과 모의 후원은 준비 중입니다." },
  marketplace: { icon: StoreIcon, title: "거래소", description: "공개된 판매 프로젝트가 없습니다. 모의 제안과 거래는 준비 중입니다." },
  investors: { icon: Handshake, title: "투자 연결", description: "공개된 프로젝트가 없습니다. 투자 관심 연결은 준비 중입니다." },
} as const;

type Review = {
  deep?: boolean;
  ideaId: string;
  needed: string;
  purchase: string;
  price: number;
  good: string;
  improve: string;
};
type Pledge = { fundingId: string; reward: string; amount: number };
type Store = {
  ideas: Idea[];
  reviews: Review[];
  likes: string[];
  helpful: string[];
  pledges: Pledge[];
  applications: string[];
  investorListings: InvestorProject[];
  investorInterests: InvestorInterest[];
  marketplace: MarketplaceState;
  marketRole: "buyer" | "seller";
  marketBuyerId: string;
};
const initial: Store = {
  ideas: [],
  reviews: [],
  likes: [],
  helpful: [],
  pledges: [],
  applications: [],
  investorListings: [],
  investorInterests: [],
  marketplace: emptyMarketplace(),
  marketRole: "buyer",
  marketBuyerId: BUYER_ID,
};
const money = (n: number) => n.toLocaleString("ko-KR");
const categories = [
  "전체",
  "생산성",
  "테크·가전",
  "홈리빙",
  "라이프스타일",
  "친환경",
  "푸드",
];
function Badge({
  children,
  green = false,
}: {
  children: React.ReactNode;
  green?: boolean;
}) {
  return <span className={`badge ${green ? "green" : ""}`}>{children}</span>;
}
function Photo({
  src,
  alt,
  className = "",
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <Image
      width={1200}
      height={800}
      unoptimized
      src={src}
      alt={alt}
      className={className}
      onError={(e) => {
        if (!e.currentTarget.src.endsWith("/project-fallback.svg")) e.currentTarget.src = "/project-fallback.svg";
      }}
    />
  );
}
function Score({ value }: { value: number }) {
  return (
    <span className="score">
      <Sparkles size={13} /> {value}
      <span> / 100</span>
    </span>
  );
}

function IdeaCard({
  item,
  store,
  like,
  viewerId,
  reviewed,
}: {
  item: Idea;
  store: Store;
  like: (id: string) => void;
  viewerId?: string;
  reviewed?: boolean;
}) {
  const status = isDatabaseIdea(item) ? cardStatus(item) : null;
  return (
    <article className="project-card idea-card">
      <div className="card-image">
        <Link href={`/ideas/${item.id}`}>
          <Photo src={isDatabaseIdea(item) ? item.mediaUrls?.[0] || item.image : item.image} alt={item.title} />
        </Link>
        {demoMode && !isDatabaseIdea(item) && <button
          className={`save ${store.likes.includes(item.id) ? "selected" : ""}`}
          onClick={() => like(item.id)}
          aria-label={`${item.title} 좋아요`}
          aria-pressed={store.likes.includes(item.id)}
        >
          <Heart
            size={17}
            fill={store.likes.includes(item.id) ? "currentColor" : "none"}
          />
        </button>}
        {status ? <IdeaStageChip status={status} /> : <span className="image-label">아이디어</span>}
      </div>
      <div className="card-body">
        <div className="card-meta">
          {item.category}
          <span>{item.creator}</span>
        </div>
        <Link href={`/ideas/${item.id}`}>
          <h3>{item.title}</h3>
        </Link>
        <p className="card-description">{isDatabaseIdea(item) ? item.summary || item.sample?.summary || item.description : item.description}</p>
        {demoMode && !isDatabaseIdea(item) && <><div className="score-row">
          <span>Funding Score</span>
          <Score value={item.score} />
        </div>
        <Progress value={item.score} aria-label="Funding Score" className="idea-progress" /></>}
        {status && <IdeaStageMeter status={status} reviewed={reviewed} />}
        <div className="card-bottom">
          <span>
            <Users size={13} /> {item.evaluations}명 평가
          </span>
          {isDatabaseIdea(item) ? <IdeaReviewLink idea={item} href={`/ideas/${item.id}#idea-validation`} viewerId={viewerId} reviewed={reviewed} title={item.title} /> : <span>
            구매 의향 <b>{item.evaluations ? item.purchase + "%" : "—"}</b>
          </span>}
        </div>
        {demoMode && !isDatabaseIdea(item) && item.eligible && (
          <div className="eligible">
            <ShieldCheck size={13} /> Community Validated
          </div>
        )}
      </div>
    </article>
  );
}

function FundingCard({ item, store }: { item: Funding; store: Store }) {
  const extra = store.pledges
    .filter((p) => p.fundingId === item.id)
    .reduce((n, p) => n + p.amount, 0);
  return (
    <article className="project-card funding-card">
      <div className="card-image">
        <Link href={`/funding/${item.id}`}>
          <Photo src={item.image} alt={item.title} />
        </Link>
        {item.validated && (
          <span className="image-label validated">
            <ShieldCheck size={13} /> Community Validated
          </span>
        )}
      </div>
      <div className="card-body">
        <div className="card-meta">
          {item.category}
          <span>{item.creator}</span>
        </div>
        <Link href={`/funding/${item.id}`}>
          <h3>{item.title}</h3>
        </Link>
        {item.rewards.length > 0 && <p className="funding-entry-price">리워드 <strong>{money(Math.min(...item.rewards.map(reward => reward.price)))}원부터</strong></p>}
        <div className="funding-numbers">
          <strong>
            {Math.round(((item.raised + extra) / item.goal) * 100)}%
          </strong>
          <span>{money(item.raised + extra)}원</span>
          <small>{item.days}일 남음</small>
        </div>
        <Progress
          value={Math.min(100, ((item.raised + extra) / item.goal) * 100)}
          className="fund-progress"
        />
      </div>
    </article>
  );
}

function Heading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="page-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

export function ProofApp() {
  const path = usePathname();
  const router = useRouter();
  const backend = useIdeaBackend();
  const [signingOut, setSigningOut] = useState(false);
  const [store, setStore] = useState<Store>(initial);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("전체");
  const [sort, setSort] = useState("추천순");
  const [ideaSort, setIdeaSort] = useState("인기순");
  const [mobile, setMobile] = useState(false);
  const [evaluation, setEvaluation] = useState(false);
  const [editingReview, setEditingReview] = useState<IdeaReview | null>(null);
  const [remoteReviews, setRemoteReviews] = useState<{key:string; reviews:IdeaReview[]; validation?:CommunityValidation|null; validationStatus?:CommunityValidationLookup; error?:string} | null>(null);
  const [reviewRevision, setReviewRevision] = useState(0);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [activity, setActivity] = useState<{userId:string; reviews:{ideaId:string; good:string}[]; rewards:RewardSummary|null; helpful:number; error?:string} | null>(null);
  const userId = backend.user?.id;
  useEffect(() => {
    if (!userId || path !== "/dashboard") return;
    const abort = new AbortController();
    void fetch("/api/auth/activity", {cache:"no-store", signal:abort.signal}).then(async response => {
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.reviews)) throw new Error("계정 평가 활동을 불러오지 못했습니다.");
      if (!abort.signal.aborted) setActivity({userId, reviews:body.reviews, rewards:body.rewards ?? null, helpful:body.helpful});
    }).catch(() => {
      if (!abort.signal.aborted) setActivity({userId, reviews:[], rewards:null, helpful:0, error:"계정 평가 활동을 불러오지 못했습니다."});
    });
    return () => abort.abort();
  }, [path, userId]);
  const accountActivity = activity?.userId === userId ? activity : null;
  const reviewLock = useRef(false);
  const detailId = path.startsWith("/ideas/") && !path.endsWith("/edit") ? path.split("/")[2] : "";
  const reviewKey = detailId + ":" + (backend.user?.id ?? "guest");
  const reviewUrl = "/api/ideas/" + detailId + "/reviews";
  useEffect(() => {
    if (!databaseIdeaId(detailId) || backend.loading) return;
    const abort = new AbortController();
    void fetch(reviewUrl, {cache:"no-store", signal:abort.signal}).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (!abort.signal.aborted) setRemoteReviews({key:reviewKey, reviews:body.reviews, validation:body.validation, validationStatus:body.validationStatus});
    }).catch(error => {
      if (!abort.signal.aborted) setRemoteReviews({key:reviewKey, reviews:[], validationStatus:"unavailable", error:error.message || "평가를 불러오지 못했습니다."});
    });
    return () => abort.abort();
  }, [detailId, reviewKey, reviewUrl, backend.loading, reviewRevision]);
  const currentReviews = remoteReviews?.key === reviewKey ? remoteReviews : null;
  async function saveReview(method: "POST" | "PATCH" | "PUT" | "DELETE", payload: object): Promise<false | true | {reward: EarnedReward | null}> {
    if (reviewLock.current) return false;
    reviewLock.current = true;
    setReviewSaving(true);
    try {
      const response = await fetch(reviewUrl, {method, headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)});
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "요청을 저장하지 못했습니다.");
      setReviewRevision(previous => previous + 1);
      return body && typeof body === "object" && "reward" in body ? {reward: body.reward as EarnedReward | null} : true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "서버 연결을 확인해주세요.");
      return false;
    } finally {
      reviewLock.current = false;
      setReviewSaving(false);
    }
  }
  function requireReviewer() {
    if (backend.user) return true;
    router.push("/auth/login?next=" + encodeURIComponent(path));
    return false;
  }
  const [deepEvaluation, setDeepEvaluation] = useState(false);
  const [reward, setReward] = useState<Funding["rewards"][number] | null>(null);
  const [support, setSupport] = useState(false);
  const [direct, setDirect] = useState(false);
  useEffect(() => {
    if (path !== "/ideas" && path !== "/funding") return;
    const readFilters = () => {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("category");
      setQuery(params.get("q") ?? "");
      setCategory(categories.find(item => item === requested) ?? "전체");
    };
    queueMicrotask(readFilters);
    window.addEventListener("popstate", readFilters);
    return () => window.removeEventListener("popstate", readFilters);
  }, [path]);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = demoMode ? JSON.parse(localStorage.getItem("proof-v1") || "null") : null;
        if (
          saved &&
          Array.isArray(saved.ideas) &&
          Array.isArray(saved.reviews) &&
          Array.isArray(saved.likes) &&
          Array.isArray(saved.helpful) &&
          Array.isArray(saved.pledges) &&
          Array.isArray(saved.applications)
        )
          setStore({ ...initial, ...saved, investorListings: Array.isArray(saved.investorListings) ? saved.investorListings : [], investorInterests: Array.isArray(saved.investorInterests) ? saved.investorInterests : [], marketplace: restoreMarketplace(saved.marketplace), marketRole: saved.marketRole === "seller" ? "seller" : "buyer", marketBuyerId: typeof saved.marketBuyerId === "string" ? saved.marketBuyerId : BUYER_ID });
      } catch {}
      setReady(true);
    });
  }, []);
  function update(next: Store) {
    if (!demoMode) return;
    setStore(next);
    try {
      localStorage.setItem("proof-v1", JSON.stringify(next));
    } catch {
      toast.error("저장 공간이 부족해 이번 변경은 현재 화면에만 반영됩니다.");
    }
  }
  const remoteIdeas = backend.loading ? [] : backend.ideas;
  const legacyIdeas = store.ideas.filter(i => !i.id.startsWith("db-"));
  const allIdeas = [...remoteIdeas, ...(demoMode ? [...legacyIdeas, ...ideas, ...marketplaceIdeas] : [])].map((i) => {
    if (isDatabaseIdea(i)) return {...i, deepReviews:i.deepReviews ?? 0};
    const added = store.reviews.filter((r) => r.ideaId === i.id);
    const {
      evaluations: count,
      purchase,
      positive,
      score,
    } = evaluationMetrics(i, added);
    const deepReviews =
      (i.deepReviews ?? seededDemoDeepReviews[i.id] ?? 0) +
      added.filter((r) => r.deep).length;
    return {
      ...i,
      deepReviews,
      evaluations: count,
      purchase,
      positive,
      score,
      eligible: meetsDemoIdeaConditions({
        evaluations: count,
        positive,
        purchase,
        deepReviews,
      }),
      likes: i.likes + Number(store.likes.includes(i.id)),
      comments: i.comments + added.length,
    };
  });
  const activeIdea = allIdeas.find((i) => i.id === path.split("/")[2]);
  const activeFunding = demoMode ? fundings.find((f) => f.id === path.split("/")[2]) : undefined;
  const investorItems = [...investorProjects, ...store.investorListings.filter(p => !investorProjects.some(seed => seed.id === p.id))].flatMap(project => {
    const idea = allIdeas.find(i => i.id === project.ideaId);
    return idea?.eligible ? [{ project, idea }] : [];
  });
  const activeFundingIds = fundings.filter(f => f.days > 0 && f.ideaId).map(f => f.ideaId!);
  function marketRole(role: "buyer" | "seller", buyerId = BUYER_ID) {
    update({...store, marketRole: role, marketBuyerId: buyerId});
  }
  function marketAction(action: MarketAction) {
    if (action.type === "CREATE_LISTING" && action.input.projectId.startsWith("db-")) {
      toast.error("DB 아이디어의 판매 전환은 다음 단계에서 연결합니다. 현재 판매 체험은 Mock 프로젝트로 이용해주세요."); return false;
    }
    try {
      const marketplace = reduceMarketplace(store.marketplace, action, {ideas: allIdeas, activeFundingIds, role: store.marketRole, buyerId: store.marketBuyerId});
      update({...store, marketplace});
      if (action.type === "CREATE_LISTING") {
        const listing = marketplace.listings.find(l => l.projectId === action.input.projectId)!;
        toast.success("Project Package를 공개했어요.");
        router.push(`/marketplace/${listing.id}`);
      } else if (action.type === "SUBMIT_OFFER") toast.success(action.input.kind === "BUY_NOW" ? "구매 의사가 접수됐어요. 판매자 검토를 기다려주세요." : "Offer submitted successfully");
      else if (action.type === "REQUEST_ACCESS") toast.success("Data Room 접근 요청이 등록됐어요.");
      else if (action.type === "ACCEPT_OFFER") toast.success("Offer Accepted · 거래 준비 상태가 생성됐어요.");
      else if (action.type === "CONFIRM_TRANSFER") toast.success("Exclusive Transfer Completed · SOLD");
      else if (action.type === "START_BUILD") toast.success("직접 제작 계획을 대시보드에 저장했어요.");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "변경을 처리할 수 없습니다.");
      return false;
    }
  }
  function navigateReset() {
    setCategory("전체");
    setQuery("");
    setMobile(false);
  }
  function like(id: string) {
    update({
      ...store,
      likes: store.likes.includes(id)
        ? store.likes.filter((x) => x !== id)
        : [...store.likes, id],
    });
  }

  function filters() {
    return (
      <div className="filters">
        <div className="category-list">
          {categories.map((c) => (
            <button
              key={c}
              className={category === c ? "active" : ""}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <label className="sort">
          <SlidersHorizontal size={15} />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="정렬"
          >
            <option>추천순</option>
            <option>인기순</option>
            <option>최신순</option>
          </select>
        </label>
      </div>
    );
  }
  const match = (i: Idea | Funding) =>
    (!query ||
      `${i.title} ${i.description} ${i.creator}`
        .toLowerCase()
        .includes(query.toLowerCase())) &&
    (category === "전체" ||
      i.category.includes(category) ||
      (category === "테크·가전" && /테크|디지털/.test(i.category)));
  const area = path.split("/")[1];
  const pending = !demoMode && area !== "funding" && Object.hasOwn(pendingAreas, area) ? pendingAreas[area as keyof typeof pendingAreas] : null;
  const fundingSegments = path.split("/");
  const fundingId = !demoMode && fundingSegments[1] === "funding" ? campaignUuid(fundingSegments[2]) : null;
  async function submitEvaluation(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (
      !activeIdea ||
      (!isDatabaseIdea(activeIdea) && store.reviews.some((r) => r.ideaId === activeIdea.id))
    )
      return;
    const fd = new FormData(form);
    if (
      String(fd.get("good")).trim().length <
        (deepEvaluation ? 50 : 10) ||
      String(fd.get("improve")).trim().length <
        (deepEvaluation ? 50 : 10)
    ) {
      toast.error(
        deepEvaluation
          ? "심층 평가는 각 의견을 50자 이상 작성해주세요."
          : "좋은 점과 개선할 점을 각각 10자 이상 작성해주세요.",
      );
      return;
    }
    const review: Review = {
      ideaId: activeIdea.id,
      needed: String(fd.get("needed")),
      purchase: String(fd.get("purchase")),
      price: Number(fd.get("price")),
      good: String(fd.get("good")).trim(),
      improve: String(fd.get("improve")).trim(),
      deep: deepEvaluation,
    };
    if (isDatabaseIdea(activeIdea)) {
      const {ideaId: _ideaId, ...payload} = review;
      void _ideaId;
      const saved = await saveReview(editingReview ? "PUT" : "POST", payload);
      if (!saved) return;
      setEvaluation(false);
      form.reset();
      setEditingReview(null);
      setDeepEvaluation(false);
      const earned = saved === true ? null : saved.reward;
      if (earned?.capped) toast.success("평가를 저장했어요. 오늘 적립 한도를 채워서 이번 평가는 포인트가 쌓이지 않았어요.");
      else if (!earned || earned.mp <= 0) toast.success("평가를 저장했어요.");
      // Reloading swaps the header for a moment, so the points fly only once the account link is back.
      if (earned && !earned.capped && earned.mp > 0) void backend.reload().finally(() => celebrateReward(earned));
      else void backend.reload();
      return;
    }
    update({ ...store, reviews: [...store.reviews, review] });
    setEvaluation(false);
    setDeepEvaluation(false);
    const next = evaluationMetrics(activeIdea, [review]);
    toast.success("체험 평가가 반영됐어요. 체험 Reputation +10", {
      description:
        "평가자 " +
        activeIdea.evaluations +
        " → " +
        next.evaluations +
        "명 · 구매 의향 " +
        activeIdea.purchase +
        "% → " +
        next.purchase +
        "% · Funding Score " +
        activeIdea.score +
        " → " +
        next.score,
      duration: 7000,
    });
  }


  let content: React.ReactNode;
  if (path === "/auth/forgot-password" || path === "/auth/reset-password") {
    content = <PasswordRecoveryPanel key={path} reset={path === "/auth/reset-password"} />;
  } else if (path === "/auth/login" || path === "/auth/signup") {
    content = <AuthPanel mode={path.endsWith("signup") ? "signup" : "login"}/>;
  } else if (!demoMode && path.startsWith("/profile/")) {
    content = <AccountProfile key={path} id={path.split("/")[2]} />;
  } else if (!demoMode && path === "/funding") {
    content = <FundingCatalog />;
  } else if (!demoMode && path === "/funding/apply") {
    content = <FundingApplicationForm />;
  } else if (fundingId && fundingSegments.length === 4 && fundingSegments[3] === "edit") {
    content = <FundingApplicationForm key={fundingId} campaignId={fundingId} />;
  } else if (fundingId && fundingSegments.length === 3) {
    content = <FundingCampaignView key={fundingId} id={fundingId} />;
  } else if (!demoMode && path.startsWith("/funding/")) {
    content = <NotFound />;
  } else if (path === "/rewards") {
    content = <MpRewardsMall />;
  } else if (path === "/guide") {
    content = <ServiceGuide />;
  } else if (!demoMode && path === "/marketplace") {
    content = <MarketCatalog />;
  } else if (!demoMode && path.startsWith("/marketplace/new/")) {
    content = <MarketCreateForm key={path} ideaId={uuidOf(path.split("/")[3]) ?? ""} />;
  } else if (!demoMode && path.startsWith("/marketplace/") && uuidOf(path.split("/")[2])) {
    content = <MarketListingView key={path} id={uuidOf(path.split("/")[2])!} />;
  } else if (!demoMode && path === "/investors") {
    content = <InvestorCatalog />;
  } else if (!demoMode && path.startsWith("/investors/new/")) {
    content = <InvestorProjectForm key={path} ideaId={uuidOf(path.split("/")[3])} />;
  } else if (!demoMode && path.startsWith("/investors/") && uuidOf(path.split("/")[2])) {
    content = <InvestorProjectView key={path} id={uuidOf(path.split("/")[2])!} />;
  } else if (!demoMode && path === "/admin/funding") {
    content = <FundingReviewQueue />;
  } else if (pending) {
    content = <section className="stitch-unavailable" aria-labelledby="area-title">
      <div className="stitch-unavailable-icon"><pending.icon aria-hidden="true" size={25} /></div>
      <div><h1 id="area-title">{pending.title}</h1><p>{pending.description}</p></div>
      <Link href="/ideas" className="stitch-button" data-tone="primary">아이디어 둘러보기 <ArrowRight aria-hidden="true" size={16}/></Link>
    </section>;
  } else if (path === "/") {
    const publicIdeas = remoteIdeas.filter(idea => idea.visibility === "published" && !idea.deletedAt);
    const latestIdeas = publicIdeas.filter(idea => !idea.sample)
      .sort((a,b) => (b.registeredAt ?? "").localeCompare(a.registeredAt ?? "")).slice(0, 4);
    const samplesByCategory = new Map<string, DatabaseIdea>();
    for (const idea of publicIdeas) {
      if (idea.sample && !samplesByCategory.has(idea.category)) samplesByCategory.set(idea.category, idea);
    }
    const featuredSamples = [...samplesByCategory.values()].slice(0, 6);
    const displayed = new Set([...latestIdeas, ...featuredSamples].map(idea => idea.id));
    const recentlyReviewed = (backend.recentReviewIds ?? []).flatMap(id => {
      const idea = publicIdeas.find(item => item.id === id);
      return idea ? [idea] : [];
    });
    const reviewShelf = recentlyReviewed.filter(idea => !displayed.has(idea.id)).slice(0, 4);
    const rankedIdeas = publicIdeas.filter(idea => idea.evaluations > 0 && !displayed.has(idea.id) && !reviewShelf.some(item => item.id === idea.id))
      .sort((a,b) => b.evaluations - a.evaluations).slice(0, 4);
    const risingIdeas = allIdeas.filter(idea => (recentIdeaEvaluations[idea.id] ?? 0) > 0)
      .sort(
        (a, b) =>
          (recentIdeaEvaluations[b.id] ?? 0) -
          (recentIdeaEvaluations[a.id] ?? 0),
      )
      .slice(0, 4);
    const almostReady = allIdeas
      .filter((i) => !i.eligible && i.score >= 70 && i.evaluations >= 80)
      .sort(
        (a, b) =>
          getDemoIdeaConditions(a).reduce(
            (sum, c) => sum + c.remaining / c.target,
            0,
          ) -
          getDemoIdeaConditions(b).reduce(
            (sum, c) => sum + c.remaining / c.target,
            0,
          ),
      )
      .slice(0, 4);
    const popularFunding = [...fundings].sort(
      (a, b) =>
        b.backers +
        store.pledges.filter((p) => p.fundingId === b.id).length -
        (a.backers + store.pledges.filter((p) => p.fundingId === a.id).length),
    );
    content = (
      <div className="discovery-home">
        {!demoMode && <HomeTop ideas={backend.ideas} signedIn={Boolean(backend.user)} />}
        <section className="discovery-tools" aria-labelledby="discovery-title">
          <div className="stitch-home-intro">
            {demoMode ? <h1 id="discovery-title">프로젝트 탐색</h1> : <h2 id="discovery-title">아이디어 둘러보기</h2>}
            {!demoMode && <p>아이디어를 발견하고, 실제 사용 경험을 바탕으로 평가를 나눠보세요.</p>}
          </div>
          <form className="discovery-search" action="/ideas" method="get">
            <label><Search size={18} /><input aria-label="아이디어 검색" name="q" placeholder="아이디어 또는 창작자 검색" /></label>
            <Button type="submit">검색</Button>
          </form>
          <nav className="discovery-categories" aria-label="분야별 아이디어">
            {categories.map(item => <Link key={item} href={item === "전체" ? "/ideas" : "/ideas?category=" + encodeURIComponent(item)}>{item}</Link>)}
          </nav>
        </section>
        {(!demoMode || latestIdeas.length > 0) && <section className="live-discovery" aria-labelledby="latest-ideas">
          <div className="section-heading"><div><h2 id="latest-ideas">새로 공개된 아이디어</h2><p>회원이 직접 등록한 공개 프로젝트입니다.</p></div><Link href="/ideas">전체 보기 <ArrowRight size={16} /></Link></div>
          <div className="card-grid">{latestIdeas.map(item => <IdeaCard key={item.id} item={item} store={store} like={like} viewerId={backend.user?.id} reviewed={backend.reviewedIdeaIds?.includes(item.id)} />)}</div>
          {latestIdeas.length === 0 && <p className="info-note">{backend.loading ? "공개 아이디어를 불러오는 중입니다." : backend.error || !backend.configured ? "공개 아이디어를 지금 조회할 수 없습니다." : "아직 공개된 아이디어가 없습니다."}</p>}
        </section>}
        {!demoMode && featuredSamples.length > 0 && <section className="live-discovery sample-discovery" aria-labelledby="sample-ideas">
          <div className="section-heading"><div><h2 id="sample-ideas">분야별 샘플 프로젝트</h2><p>어떤 아이디어를 제안할 수 있는지 살펴보세요.</p></div><Link href="/ideas">전체 보기 <ArrowRight size={16} /></Link></div>
          <div className="card-grid">{featuredSamples.map(item => <IdeaCard key={item.id} item={item} store={store} like={like} viewerId={backend.user?.id} reviewed={backend.reviewedIdeaIds?.includes(item.id)} />)}</div>
        </section>}
        {!demoMode && <>
          {rankedIdeas.length > 0 && <section className="live-discovery" aria-labelledby="most-reviewed">
            <div className="section-heading"><div><h2 id="most-reviewed">평가가 많이 모인 아이디어</h2><p>공개 IDEA의 누적 평가 수 기준</p></div></div>
            <div className="card-grid">{rankedIdeas.map(item => <IdeaCard key={item.id} item={item} store={store} like={like} viewerId={backend.user?.id} reviewed={backend.reviewedIdeaIds?.includes(item.id)} />)}</div>
          </section>}
          {reviewShelf.length > 0 && <section className="live-discovery" aria-labelledby="recently-reviewed">
            <div className="section-heading"><div><h2 id="recently-reviewed">최근 평가된 아이디어</h2><p>최근 7일에 새 평가를 받은 공개 프로젝트입니다.</p></div></div>
            <div className="card-grid">{reviewShelf.map(item => <IdeaCard key={item.id} item={item} store={store} like={like} viewerId={backend.user?.id} reviewed={backend.reviewedIdeaIds?.includes(item.id)} />)}</div>
          </section>}
          {reviewShelf.length === 0 && recentlyReviewed.length > 0 && <p className="home-review-links">최근 평가: {recentlyReviewed.slice(0,3).map(item => <Link key={item.id} href={`/ideas/${item.id}`}>{item.title}</Link>)}</p>}
          <div className="home-discovery-actions"><Button asChild><Link href="/ideas/new">아이디어 등록</Link></Button><Button asChild variant="outline"><Link href="/ideas">평가할 아이디어 찾기</Link></Button></div>
          <nav className="discovery-categories" aria-label="서비스 영역">{(["funding", "marketplace", "investors"] as const).map(key => <Link key={key} href={"/" + key}>{pendingAreas[key].title} <ArrowRight size={14} /></Link>)}</nav>
        </>}
        {demoMode && <>
        <HomeShelf
          id="rising-ideas"
          title="Trending Ideas"
          description="데모 프로젝트 · 예시 평가 추이"
          href="/ideas"
          kind="idea"
        >
          {risingIdeas.map((item) => (
            <div key={item.id} className="discovery-item">
              <IdeaCard store={store} like={like} item={item} />
              <p className="discovery-context">예시 · 7일 평가 +{recentIdeaEvaluations[item.id]}</p>
            </div>
          ))}
        </HomeShelf>
        <HomeShelf
          id="almost-ready"
          title="Almost Validated"
          description="예시 검증 지표에서 기준을 앞둔 프로젝트"
          href="/ideas"
          kind="idea"
        >
          {almostReady.map((item) => (
            <div key={item.id} className="discovery-item">
              <IdeaCard store={store} like={like} item={item} />
              <p className="readiness-note">
                <ShieldCheck size={14} />
                {getDemoIdeaConditions(item)
                  .filter((c) => !c.complete)
                  .map(
                    (c) =>
                      c.label +
                      " " +
                      c.remaining +
                      (c.unit === "%" ? "%p" : c.unit),
                  )
                  .join(" · ")}{" "}
                더 필요해요
              </p>
            </div>
          ))}
          {almostReady.length === 0 && (
            <p className="discovery-empty">
              자격 달성을 앞둔 아이디어가 아직 없어요. 새로운 아이디어에 첫
              평가를 남겨주세요.
            </p>
          )}
        </HomeShelf>
        <HomeShelf
          id="popular-funding"
          title="Popular Funding"
          description="데모 리워드와 모의 후원 금액을 비교해 보세요."
          href="/funding"
          kind="funding"
        >
          {popularFunding.map((item) => (
            <FundingCard key={item.id} store={store} item={item} />
          ))}
        </HomeShelf>
        <HomeShelf id="projects-for-acquisition" title="Projects for Acquisition" description="검증된 가능성과 실행 자산을 함께 인수하세요" href="/marketplace" kind="idea">
          {store.marketplace.listings.filter(l => l.status !== "SOLD").slice(0,4).map(listing => {
            const idea = allIdeas.find(i => i.id === listing.projectId);
            return idea?.eligible ? <MarketplaceCard key={listing.id} listing={listing} idea={idea} offerCount={store.marketplace.offers.filter(o => o.listingId === listing.id).length}/> : null;
          })}
        </HomeShelf>
        <HomeShelf id="seeking-investment" title="Seeking Investment" description="커뮤니티의 검증을 바탕으로, 다음 성장의 파트너를 찾습니다" href="/investors" kind="idea">
          {investorItems.slice(0, 4).map(({project, idea}) => <InvestorCard key={project.id} project={project} idea={idea} />)}
        </HomeShelf>
        </>}
      </div>
    );
  } else if (path.startsWith("/marketplace/new/")) {
    const idea = allIdeas.find(i => i.id === path.split("/")[3]);
    const listing = store.marketplace.listings.find(l => l.projectId === idea?.id);
    const blockedReason = idea && isDatabaseIdea(idea) ? "DB 아이디어의 판매 전환은 아직 연결되지 않았습니다. Mock 프로젝트로 판매를 체험해주세요." : !idea?.eligible ? "커뮤니티 검증을 완료한 프로젝트만 판매할 수 있습니다." : activeFundingIds.includes(idea.id) ? "현재 펀딩이 진행 중인 프로젝트는 일반 프로젝트 판매를 시작할 수 없습니다." : listing ? listing.status === "SOLD" ? "독점 양도가 완료된 프로젝트는 다시 판매할 수 없습니다." : "이미 Marketplace에 등록된 프로젝트입니다." : "";
    content = idea ? <><div className="market-rolebar"><span>판매 설정 · 판매자 데모</span>{store.marketRole !== "seller" && <Button variant="outline" onClick={() => marketRole("seller")}>판매자 데모로 전환</Button>}</div><MarketplaceSetup idea={idea} blockedReason={blockedReason} onAction={marketAction}/></> : <NotFound/>;
  } else if (path === "/marketplace" || path.startsWith("/marketplace/")) {
    content = <MarketplaceWorkspace path={path} state={store.marketplace} ideas={allIdeas} role={store.marketRole} buyerId={store.marketBuyerId} onRole={marketRole} onAction={marketAction} helpfulReviews={Object.fromEntries(allIdeas.map(i => [i.id, ideas.some(seed => seed.id === i.id) ? 2 : 0]))}/>;
  } else if (path === "/investors") {
    content = <InvestorListing items={investorItems} />;
  } else if (path.startsWith("/investors/")) {
    const item = investorItems.find(({project}) => project.id === path.split("/")[2]);
    content = item ? <InvestorDetail {...item} onInterest={interest => {
      update({...store, investorInterests: [...store.investorInterests, {...interest, id: crypto.randomUUID(), createdAt: new Date().toISOString()}]});
      toast.success("관심 메시지를 이 브라우저에 저장했어요. 대시보드에서 확인하세요.");
    }} /> : <NotFound />;
  } else if (path === "/ideas") {
    const list = allIdeas
      .filter(idea => (isDatabaseIdea(idea) ? idea.visibility === "published" && !idea.deletedAt : demoMode) && match(idea))
      .sort((a, b) =>
        ideaSort === "최신순"
          ? (b.registeredAt ?? "").localeCompare(a.registeredAt ?? "")
          : ideaSort === "피드백순" ? b.comments - a.comments : b.evaluations - a.evaluations,
      );
    content = <StitchIdeaExplore
      ideas={list}
      recentReviewIds={backend.recentReviewIds}
      categories={categories}
      category={category}
      query={query}
      sort={ideaSort}
      loading={!demoMode && backend.loading}
      error={!demoMode && (!backend.configured || Boolean(backend.error))}
      likes={store.likes}
      viewerId={backend.user?.id}
      reviewedIds={backend.reviewedIdeaIds}
      onCategory={setCategory}
      onQuery={setQuery}
      onSort={setIdeaSort}
      onLike={like}
      onRetry={() => void backend.reload()}
      onReset={() => {setQuery(""); setCategory("전체");}}
    />;
  } else if (path === "/funding") {
    const funds = fundings
      .filter(match)
      .sort((a, b) =>
        sort === "인기순"
          ? b.backers - a.backers
          : sort === "추천순"
            ? Number(b.validated) - Number(a.validated)
            : 0,
      );
    const featured = funds[0];
    const featuredExtra = store.pledges.filter(pledge => pledge.fundingId === featured?.id)
      .reduce((sum, pledge) => sum + pledge.amount, 0);
    const featuredTotal = featured ? featured.raised + featuredExtra : 0;
    content = (
      <>
        {featured ? <section className="stitch-funding-spotlight" aria-label="주목할 모의 펀딩">
          <Link className="stitch-funding-cover" href={`/funding/${featured.id}`} aria-label={featured.title}>
            <StitchImage src={featured.image} alt="" />
            <span className="stitch-cover-badges"><StitchBadge tone="tertiary">예시 {Math.round(featuredTotal / featured.goal * 100)}% 달성</StitchBadge><StitchBadge>D-{featured.days}</StitchBadge></span>
          </Link>
          <div className="stitch-funding-copy">
            <div className="stitch-funding-maker"><StitchAvatar name={featured.creator} /><span><b>{featured.creator}</b><small>{featured.category} · 창작자 데모</small></span></div>
            <h1><Link href={`/funding/${featured.id}`}>{featured.title}</Link></h1>
            <p>{featured.description}</p>
            <div className="stitch-funding-meter"><strong>{money(featuredTotal)}원</strong><span>목표 {money(featured.goal)}원</span><Progress value={Math.min(100, featuredTotal / featured.goal * 100)} className="fund-progress" /></div>
            <div className="stitch-funding-links">
              <Link className="stitch-button" data-tone="primary" data-shape="pill" href={`/funding/${featured.id}#funding-rewards`}><HandHeart size={17} aria-hidden="true"/>리워드 선택</Link>
              <span className="demo-disclosure">DEMO / 실제 결제 없음</span>
            </div>
          </div>
        </section> : <Heading eyebrow="FUNDING" title="리워드 펀딩" description="리워드를 살펴보고 모의 후원에 참여해 보세요." />}
        <div className="stitch-funding-tools">
          <h2>펀딩 프로젝트</h2>
          <button type="button" className="stitch-button" data-shape="pill" onClick={() => setDirect(true)}>직접 펀딩 신청 <ArrowUpRight size={16} aria-hidden="true" /></button>
        </div>
        <label className="list-search">
          <Search size={18} />
          <input
            aria-label="프로젝트 검색"
            placeholder="프로젝트 또는 창작자 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {filters()}
        <p className="result-count">
          총 <b>{funds.length}</b>개의 프로젝트
        </p>
        <div className="card-grid">
          {funds.map((f) => (
                <FundingCard store={store} item={f} key={f.id} />
              ))}
        </div>
        {funds.length === 0 && (
          <div className="empty">
            <Search />
            <h3>검색 결과가 없어요</h3>
            <p>다른 검색어나 카테고리를 선택해보세요.</p>
            <Button
              data-slot="button"
              variant="outline"
              onClick={() => {
                setQuery("");
                setCategory("전체");
              }}
            >
              필터 초기화
            </Button>
          </div>
        )}
      </>
    );
  } else if (path === "/ideas/new") {
    content = <DatabaseIdeaForm/>;
  } else if (path.startsWith("/ideas/db-") && backend.loading) {
    content = <div className="backend-shell"><h1>아이디어를 불러오고 있어요</h1></div>;
  } else if (path.startsWith("/ideas/") && path.endsWith("/edit")) {
    content = activeIdea && isDatabaseIdea(activeIdea) ? <DatabaseIdeaForm key={activeIdea.id} idea={activeIdea}/> : <div className="backend-shell panel"><h1>수정할 DB 아이디어가 없습니다</h1><p>기존 Mock과 로컬 보관 아이디어는 변경되지 않습니다.</p><Link href="/ideas">아이디어 둘러보기</Link></div>;
  }
  else if (path.startsWith("/ideas/") && activeIdea && isDatabaseIdea(activeIdea) && activeIdea.deletedAt) {
    content = <Empty title="삭제 요청된 아이디어" text="이 아이디어는 공개되지 않습니다. 복구 상태는 관리 화면에서 확인할 수 있습니다." href={`/ideas/${activeIdea.id}/edit`} action="삭제 상태 관리" />;
  }
  else if (path.startsWith("/ideas/") && activeIdea) {
    const i = activeIdea;
    const validation = currentReviews?.validation;
    const communityValidation = isDatabaseIdea(i) && validation?.idea_id === databaseIdeaId(i.id)
      && (i.version === undefined || validation.idea_version === i.version) ? validation : null;
    const canInlineEvaluate = !evaluation && (!isDatabaseIdea(i) || Boolean(backend.user));
    content = (
      <IdeaDetail
        inlineEvaluation={canInlineEvaluate ? <StitchReviewForm editingReview={editingReview} deepEvaluation={deepEvaluation} reviewSaving={reviewSaving} setDeepEvaluation={setDeepEvaluation} onSubmit={submitEvaluation} /> : undefined}
        controls={isDatabaseIdea(i) && (backend.user?.id === i.authorId || currentReviews?.error) ? (
          <div className="stitch-detail-controls">
            {currentReviews?.error ? <><p role="alert">{currentReviews.error}</p><Button variant="outline" onClick={() => setReviewRevision(n => n + 1)}>평가 다시 불러오기</Button></> : <p>자신의 아이디어는 평가할 수 없습니다.</p>}
            {backend.user?.id === i.authorId && <Button asChild variant="outline"><Link href={"/ideas/" + i.id + "/edit"}>아이디어 수정</Link></Button>}
            {backend.user?.id === i.authorId && i.visibility === "published" && !i.sample && <Button asChild variant="outline"><Link href={"/funding/apply?idea=" + encodeURIComponent(i.id)}>리워드 펀딩 신청 <ArrowRight size={15} aria-hidden="true" /></Link></Button>}
          </div>
        ) : undefined}
        onRefreshReviews={() => setReviewRevision(value => value + 1)}
        onRetryReviewQuality={reviewId => {
          void saveReview("POST", {retryQuality: reviewId}).then(saved => {
            if (saved) toast.info("분석을 요청했어요. 잠시 뒤 상태를 새로고침해주세요.");
          });
        }}
        idea={i}
        reviews={isDatabaseIdea(i) ? currentReviews?.reviews ?? [] : store.reviews.filter((r) => r.ideaId === i.id)}
        evaluationDisabled={isDatabaseIdea(i) && (i.visibility === "draft" || i.authorId === backend.user?.id || i.sample?.allowReviews === false || !currentReviews || !!currentReviews.error)}
        communityValidation={communityValidation}
        validationStatus={currentReviews?.validationStatus}
        validationLoading={isDatabaseIdea(i) && !currentReviews}
        demoMetrics={demoMode && !isDatabaseIdea(i)}
        liked={store.likes.includes(i.id)}
        helpful={store.helpful}
        applied={store.applications.includes(i.id)}
        onLike={() => like(i.id)}
        onEvaluate={() => { if (!isDatabaseIdea(i) || requireReviewer()) { setEditingReview(null); setEvaluation(true); } }}
        onEditReview={review => {
          setEditingReview(review); setDeepEvaluation(!!review.deep); setEvaluation(true);
        }}
        onDeleteReview={async () => {
          if (!window.confirm("평가를 공개 화면에서 삭제할까요? 삭제된 평가는 현재 집계에서 제외됩니다.")) return;
          if (await saveReview("DELETE", {})) { toast.success("평가를 삭제했어요."); void backend.reload(); }
        }}
        onHelpful={(key) => {
          if (isDatabaseIdea(i)) {
            const review = currentReviews?.reviews.find(item => item.id === key);
            if (review && requireReviewer()) void saveReview("PATCH", {reviewId:key, marked:!review.marked});
            return;
          }
          update({
            ...store,
            helpful: store.helpful.includes(key)
              ? store.helpful.filter((h) => h !== key)
              : [...store.helpful, key],
          });
        }}
        building={store.marketplace.builds.includes(i.id)}
        sellDisabledReason={activeFundingIds.includes(i.id) ? "현재 펀딩이 진행 중인 프로젝트는 일반 프로젝트 판매를 시작할 수 없습니다." : store.marketplace.listings.some(l => l.projectId === i.id && l.status === "SOLD") ? "독점 양도가 완료된 프로젝트는 다시 판매할 수 없습니다." : ""}
        onBuild={() => marketAction({type: "START_BUILD", projectId: i.id})}
        onSell={() => {
          if (isDatabaseIdea(i)) { toast.error("DB 아이디어의 판매 전환은 아직 연결되지 않았습니다."); return; }
          if (!i.eligible || activeFundingIds.includes(i.id)) return;
          marketRole("seller");
          const listing = store.marketplace.listings.find(l => l.projectId === i.id);
          router.push(listing ? `/marketplace/${listing.id}/offers` : `/marketplace/new/${i.id}`);
        }}
        onFindInvestor={() => {
          if (isDatabaseIdea(i)) { toast.error("DB 아이디어의 투자자 연결은 아직 Mock입니다."); return; }
          if (!i.eligible) return;
          const project = investorItems.find(item => item.idea.id === i.id)?.project ?? makeInvestorProject(i);
          if (!investorItems.some(item => item.project.id === project.id)) update({...store, investorListings: [...store.investorListings, project]});
          router.push(`/investors/${project.id}`);
        }}
        onApply={() => {
          if (isDatabaseIdea(i)) { toast.error("DB 아이디어의 펀딩 전환은 다음 단계에서 연결합니다."); return; }
          if (store.applications.includes(i.id)) return;
          update({ ...store, applications: [...store.applications, i.id] });
          toast.success(
            "펀딩 전환 신청이 접수됐어요. 대시보드에서 확인하세요.",
          );
        }}
      />
    );
  } else if (path.startsWith("/funding/") && activeFunding) {
    const f = activeFunding;
    const pledges = store.pledges.filter((p) => p.fundingId === f.id);
    const raised = f.raised + pledges.reduce((n, p) => n + p.amount, 0);
    const validatedIdea = allIdeas.find((i) => i.id === f.ideaId);
    content = (
      <>
        <Link className="back" href="/funding">
          <ArrowLeft size={15} /> 펀딩 둘러보기
        </Link>
        <div className="detail-grid">
          <div className="stitch-funding-story">
            <Photo className="detail-image" src={f.image} alt={f.title} />
            <div className="stitch-funding-story-heading">
              <StitchBadge tone="primary">DEMO / 실제 결제 없음</StitchBadge>
              <h1>{f.title}</h1>
              <p>{f.category} · {f.creator}</p>
            </div>
            <Tabs defaultValue="story" className="detail-tabs">
              <TabsList data-slot="tabs-list">
                <TabsTrigger data-slot="tabs-trigger" value="story">
                  프로젝트 소개
                </TabsTrigger>
                <TabsTrigger data-slot="tabs-trigger" value="rewards">
                  리워드
                </TabsTrigger>
                <TabsTrigger data-slot="tabs-trigger" value="creator">
                  창작자
                </TabsTrigger>
              </TabsList>
              <TabsContent value="story">
                <h2>프로젝트 소개</h2>
                <p>{f.description}</p>
                <h3>예시 제작 일정</h3>
                <div className="timeline">
                  <p>
                    <b>01 · 설계와 시제품</b>
                    <span>프로토타입 제작 완료</span>
                  </p>
                  <p>
                    <b>02 · 펀딩과 피드백</b>
                    <span>현재 진행 중</span>
                  </p>
                  <p>
                    <b>03 · 제작과 배송</b>
                    <span>펀딩 종료 후 약 8주 예상</span>
                  </p>
                </div>
              </TabsContent>
              <TabsContent value="rewards">
                <h2>첫 시작을 함께할 리워드</h2>
                {f.rewards.map((r) => (
                  <button
                    key={r.id}
                    className="reward-card"
                    onClick={() => setReward(r)}
                  >
                    <Badge green>리워드 선택</Badge>
                    <h3>{r.title}</h3>
                    <strong>{money(r.price)}원</strong>
                    <p>{r.description}</p>
                    <span>
                      펀딩 종료 후 약 8주 배송 예정 <ArrowRight size={15} />
                    </span>
                  </button>
                ))}
              </TabsContent>
              <TabsContent value="creator">
                <h2>{f.creator}</h2>
                <p>데모 프로젝트에 표시되는 창작자입니다.</p>
                <Badge green>
                  <ShieldCheck size={14} /> 프로토타입 준비 완료
                </Badge>
              </TabsContent>
            </Tabs>
          </div>
          <aside className="detail-summary">
            {f.validated ? (
              <Badge green>
                <ShieldCheck size={14} /> Community Validated
              </Badge>
            ) : (
              <Badge green>DIRECT FUNDING · 시제품 보유</Badge>
            )}
            <h2>모의 후원 현황</h2>
            <div className="funding-total">
              <p>예시 후원금 · 체험 참여 포함</p>
              <strong>
                {Math.round((raised / f.goal) * 100)}% <small>달성</small>
              </strong>
              <h2>
                {money(raised)}
                <small>원</small>
              </h2>
              <p>목표 금액 {money(f.goal)}원</p>
              <Progress
                value={Math.min(100, (raised / f.goal) * 100)}
                className="fund-progress"
              />
              <div className="stats">
                <div>
                  <b>{f.backers + pledges.length}명</b>
                  <span>후원자</span>
                </div>
                <div>
                  <b>{f.days}일</b>
                  <span>남은 기간</span>
                </div>
              </div>
            </div>
            {f.validated && validatedIdea && (
              <div className="validation-panel">
                <b>
                  <ShieldCheck size={17} /> 커뮤니티가 먼저 검증했어요
                </b>
                <div className="stats">
                  <div>
                    <b>{validatedIdea.evaluations}명</b>
                    <span>IDEA 평가자</span>
                  </div>
                  <div>
                    <b>{validatedIdea.positive}%</b>
                    <span>긍정 평가</span>
                  </div>
                  <div>
                    <b>{validatedIdea.purchase}%</b>
                    <span>구매 의향</span>
                  </div>
                  <div>
                    <b>{validatedIdea.score}</b>
                    <span>Funding Score</span>
                  </div>
                </div>
                <Link href={`/ideas/${validatedIdea.id}`}>
                  검증 과정 보기 <ArrowRight size={14} />
                </Link>
              </div>
            )}
            <section className="reward-picker" id="funding-rewards" aria-labelledby="reward-picker-title">
              <h2 id="reward-picker-title">리워드 선택</h2>
              {f.rewards.map(item => <button type="button" className="reward-option" key={item.id} onClick={() => setReward(item)}>
                <span><b>{item.title}</b><small>{item.description}</small></span>
                <strong>{money(item.price)}원</strong><ArrowRight size={16} aria-hidden="true" />
              </button>)}
            </section>
            <Button
              data-slot="button"
              className="full green-button"
              onClick={() => setReward(f.rewards[0])}
            >
              이 프로젝트 펀딩하기 <ArrowRight size={17} />
            </Button>
            <Button data-slot="button" variant="outline" className="full support-button" onClick={() => setSupport(true)}>리워드 없이 응원하기</Button>
            <p className="prototype-note">제품·서비스 등의 리워드를 받는 후원이며, 지분이나 투자 수익을 제공하지 않습니다.</p>
            <p className="prototype-note">
              체험용 펀딩입니다. 실제 결제는 발생하지 않습니다.
            </p>
          </aside>
        </div>
        <div className="funding-mobile-action"><span>DEMO / 실제 결제 없음</span><a href="#funding-rewards">리워드 보기 <ArrowRight size={16} /></a></div>
      </>
    );
  } else if (path.startsWith("/profile/")) {
    const found =
      path.split("/")[2] === "me"
        ? {
            id: "me",
            name: "김지우",
            role: "새로운 가능성을 찾는 평가자",
            reputation: store.reviews.length * 10,
            tier: tierFor(store.reviews.length * 10),
            reviews: store.reviews.length,
            helpful: 0,
            fields: [
              ...new Set(
                store.reviews.map(
                  (r) =>
                    allIdeas.find((i) => i.id === r.ideaId)?.category ||
                    "라이프스타일",
                ),
              ),
            ],
            bio: "일상에서 발견한 불편과 사용 경험을 바탕으로 아이디어를 평가합니다.",
          }
        : evaluators.find((p) => p.id === path.split("/")[2]);
    const received = store.helpful.filter((h) =>
      h.endsWith(`-${found?.id}`),
    ).length;
    const p = found
      ? {
          ...found,
          helpful: found.helpful + received,
          reputation: found.reputation + received * 5,
          tier: tierFor(found.reputation + received * 5),
        }
      : undefined;
    content = p ? <EvaluatorProfile person={p} ideas={allIdeas} reviews={store.reviews} helpful={store.helpful} onHelpful={key => update({...store, helpful: store.helpful.includes(key) ? store.helpful.filter(h => h !== key) : [...store.helpful, key]})} /> : <NotFound />;
  } else if (path === "/dashboard" && !demoMode) {
    const own = remoteIdeas.filter(idea => idea.authorId === userId);
    content = !userId ? <Empty title="내 대시보드" text={backend.loading ? "계정을 확인하는 중입니다." : "로그인하면 등록한 아이디어와 평가를 볼 수 있습니다."} href="/auth/login?next=%2Fdashboard" action="로그인" /> : <>
      <section className="stitch-dashboard-hero" aria-labelledby="dashboard-title">
        <div className="stitch-dashboard-person">
          <StitchAvatar name={backend.user?.displayName ?? "내 계정"} />
          <div><h1 id="dashboard-title">{backend.user?.displayName ?? "내 대시보드"}</h1><Link href="/profile/me">내 프로필 관리 <ArrowRight size={14} aria-hidden="true" /></Link></div>
        </div>
        {accountActivity?.rewards && <dl className="stitch-dashboard-balances">
          <div><dt>활동 점수 · {tierLabel(rewardTierFor(accountActivity.rewards.rep))} 등급</dt><dd>{formatRep(accountActivity.rewards.rep)}</dd></div>
          <div><dt>보유 포인트</dt><dd>{formatMp(accountActivity.rewards.pending_mp)}</dd></div>
        </dl>}
      </section>
      <dl className="stitch-dashboard-stats" aria-label="내 활동 요약">
        <div><dt>등록한 아이디어</dt><dd>{own.length}건</dd></div>
        <div><dt>공개한 아이디어</dt><dd>{own.filter(idea => idea.visibility === "published" && !idea.deletedAt).length}건</dd></div>
        <div><dt>작성한 평가</dt><dd>{accountActivity && !accountActivity.error ? `${accountActivity.reviews.length}건` : "—"}</dd></div>
        <div><dt>받은 &lsquo;도움돼요&rsquo;</dt><dd>{accountActivity && !accountActivity.error ? `${accountActivity.helpful}회` : "—"}</dd></div>
      </dl>
      <Tabs className="stitch-dashboard-tabs" defaultValue="ideas">
        <TabsList data-slot="tabs-list" aria-label="대시보드 보기">
          <TabsTrigger data-slot="tabs-trigger" value="ideas">내 아이디어 현황</TabsTrigger>
          <TabsTrigger data-slot="tabs-trigger" value="reviews">내가 평가한 프로젝트</TabsTrigger>
          <TabsTrigger data-slot="tabs-trigger" value="ledger">활동 점수 · 포인트 내역</TabsTrigger>
          <TabsTrigger data-slot="tabs-trigger" value="funding">펀딩 · 모의 후원</TabsTrigger>
        </TabsList>
      <TabsContent value="ideas"><section className="live-discovery" aria-label="내 아이디어">
        <div className="section-heading"><h2>내 아이디어</h2><Link href="/ideas/new">아이디어 등록 <ArrowRight size={16} /></Link></div>
        {own.length ? <div className="stitch-dashboard-ideas">{own.map(item => <article key={item.id}>
          <div><StitchBadge tone={item.visibility === "published" && !item.deletedAt ? "tertiary" : "neutral"}>{item.deletedAt ? "삭제 요청" : item.visibility === "published" ? "공개" : "초안"}</StitchBadge><span>평가 {item.evaluations}건</span></div>
          <h3><Link href={`/ideas/${item.id}`}>{item.title}</Link></h3>
          <p>{item.summary ?? item.description}</p>
          <footer><span>{item.category}</span><Link className="stitch-button" data-shape="pill" href={`/ideas/${item.id}/edit`}>{item.deletedAt ? "삭제 상태 확인" : "아이디어 관리"} <ArrowRight size={14} aria-hidden="true" /></Link></footer>
        </article>)}</div> : <p className="info-note">등록한 아이디어가 없습니다.</p>}
      </section></TabsContent>
      <TabsContent value="reviews"><section className="panel" aria-label="계정 평가 활동">
        <h2>계정 평가 활동</h2>
        {accountActivity?.error ? <p role="alert">{accountActivity.error}</p> : accountActivity ? <>
          <p>작성한 평가 {accountActivity.reviews.length}건 · 받은 &lsquo;도움돼요&rsquo; {accountActivity.helpful}회</p>
          {accountActivity.reviews.map(review => <Link key={review.ideaId} className="activity-row" href={"/ideas/" + review.ideaId}>{allIdeas.find(idea => idea.id === review.ideaId)?.title ?? "평가한 아이디어"} · {review.good}</Link>)}
        </> : <p role="status">평가 활동을 불러오는 중입니다.</p>}
      </section></TabsContent>
      <TabsContent value="ledger"><RewardLedgerPanel rewards={accountActivity?.rewards} loading={!accountActivity} /><p className="info-note"><Link href="/rewards">포인트 교환소에서 포인트를 상품·리워드로 바꾸기 →</Link></p></TabsContent>
      <TabsContent value="funding"><MyFundingActivity /></TabsContent>
      </Tabs>
    </>;
  } else if (path === "/dashboard")
    content = (
      <>
        <Heading
          eyebrow="MY PROOF"
          title={`안녕하세요, ${backend.user?.displayName ?? "지우"}님 👋`}
          description="당신이 발견하고, 응원하고, 만들어가는 가능성들."
        />
        <div className="dashboard-stats">
          {[
            ["등록한 아이디어", legacyIdeas.length + remoteIdeas.filter(i => i.authorId === backend.user?.id).length],
            ["작성한 평가 (체험)", store.reviews.length],
            ["참여한 펀딩", store.pledges.length],
            ["Reputation (체험)", store.reviews.length * 10],
          ].map(([label, n]) => (
            <div className="panel" key={label}>
              <span>{label}</span>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
        {userId && <section className="panel" aria-label="계정 평가 활동">
          <h2>계정 평가 활동</h2>
          {accountActivity?.error ? <p role="alert">{accountActivity.error}</p> : accountActivity ? <>
            <p>받은 Helpful {accountActivity.helpful}회</p>
            <p>작성한 평가 {accountActivity.reviews.length}건</p>
            {accountActivity.reviews.map(review => <Link key={review.ideaId} className="activity-row" href={"/ideas/" + review.ideaId}>
              {allIdeas.find(idea => idea.id === review.ideaId)?.title ?? "평가한 아이디어"} · {review.good}
            </Link>)}
          </> : <p>계정 평가 활동을 불러오고 있어요.</p>}
        </section>}
        <Tabs defaultValue="ideas">
          <TabsList data-slot="tabs-list">
            <TabsTrigger data-slot="tabs-trigger" value="ideas">
              내 아이디어
            </TabsTrigger>
            <TabsTrigger data-slot="tabs-trigger" value="reviews">
              내 평가
            </TabsTrigger>
            <TabsTrigger data-slot="tabs-trigger" value="funding">
              참여한 펀딩
            </TabsTrigger>
            <TabsTrigger data-slot="tabs-trigger" value="applications">
              펀딩 신청
            </TabsTrigger>
            <TabsTrigger data-slot="tabs-trigger" value="investor-interest">Investor Interest</TabsTrigger>
            <TabsTrigger data-slot="tabs-trigger" value="my-sales">My Sales</TabsTrigger>
          </TabsList>
          <TabsContent value="ideas">
            {(legacyIdeas.length || remoteIdeas.some(i => i.authorId === backend.user?.id)) ? (
              <div className="card-grid">
                {allIdeas
                  .filter((i) => isDatabaseIdea(i) ? i.authorId === backend.user?.id : legacyIdeas.some((s) => s.id === i.id))
                  .map((i) => (
                    <IdeaCard store={store} like={like} key={i.id} item={i} />
                  ))}
              </div>
            ) : (
              <Empty
                title="아직 공유한 아이디어가 없어요"
                text="일상에서 발견한 작은 불편, 여기서 시작해보세요."
                href="/ideas/new"
                action="첫 아이디어 등록"
              />
            )}
          </TabsContent>
          <TabsContent value="reviews">
            {store.reviews.length ? (
              store.reviews.map((r) => (
                <Link
                  className="activity-row"
                  href={`/ideas/${r.ideaId}`}
                  key={r.ideaId}
                >
                  <Check />
                  <div>
                    <b>{allIdeas.find((i) => i.id === r.ideaId)?.title}</b>
                    <p>{r.good}</p>
                  </div>
                  <Badge>작성 완료 · +10 REP</Badge>
                </Link>
              ))
            ) : (
              <Empty
                title="당신의 첫 평가를 기다려요"
                text="구체적인 피드백으로 아이디어의 다음 단계를 도와주세요."
                href="/ideas"
                action="평가할 아이디어 찾기"
              />
            )}
          </TabsContent>
          <TabsContent value="funding">
            {store.pledges.length ? (
              store.pledges.map((p, n) => (
                <Link
                  className="activity-row"
                  key={n}
                  href={`/funding/${p.fundingId}`}
                >
                  <ShieldCheck />
                  <div>
                    <b>{fundings.find((f) => f.id === p.fundingId)?.title}</b>
                    <p>
                      {p.reward} · {money(p.amount)}원 · 체험 참여 완료
                    </p>
                  </div>
                  <Badge green>결제 없음</Badge>
                </Link>
              ))
            ) : (
              <Empty
                title="아직 참여한 펀딩이 없어요"
                text="현실로 만들고 싶은 아이디어를 찾아보세요."
                href="/funding"
                action="펀딩 둘러보기"
              />
            )}
          </TabsContent>
          <TabsContent value="my-sales">
            <MarketplaceDashboard state={store.marketplace} ideas={allIdeas} role={store.marketRole} buyerId={store.marketBuyerId} onRole={marketRole} onAction={marketAction}/>
            {store.marketplace.builds.length > 0 && <div className="panel"><h3>직접 제작 중 · BUILD</h3>{store.marketplace.builds.map(id => <p key={id}><Link href={`/ideas/${id}`}>{allIdeas.find(i => i.id === id)?.title}</Link></p>)}</div>}
          </TabsContent>
          <TabsContent value="investor-interest">
            <h2 className="spaced-heading">Investor Interest</h2>
            <p className="muted">창작자 대시보드 체험 · 이 브라우저에서 작성한 관심 메시지입니다. 실제 발송이나 투자 계약은 진행되지 않습니다.</p>
            {store.investorInterests.length ? [...store.investorInterests].reverse().map(interest => {
              const project = [...investorProjects, ...store.investorListings].find(p => p.id === interest.projectId);
              const idea = allIdeas.find(i => i.id === project?.ideaId);
              return <article className="panel investor-interest" key={interest.id}>
                <Link href={`/investors/${interest.projectId}`}>{idea?.title ?? interest.projectId} <ArrowUpRight size={14}/></Link>
                <h3>{interest.investorName}</h3><p>{interest.organization}</p>
                <strong>관심 투자 규모 {money(interest.amount)}원</strong><p className="interest-message">{interest.message}</p>
                <small>{new Date(interest.createdAt).toLocaleDateString("ko-KR")} · 연락 의향만 저장됨</small>
              </article>;
            }) : <Empty title="아직 투자 관심 메시지가 없어요" text="검증된 프로젝트에서 관심 보내기를 체험해보세요." href="/investors" action="INVESTORS 둘러보기" />}
          </TabsContent>
          <TabsContent value="applications">
            {store.applications.length ? (
              store.applications.map((a, n) => (
                <div className="activity-row" key={n}>
                  <ShieldCheck />
                  <div>
                    <b>{allIdeas.find((i) => i.id === a)?.title || a}</b>
                    <p>
                      신청이 접수되었습니다. 프로토타입 심사 대기 상태입니다.
                    </p>
                  </div>
                  <Badge>검토 대기</Badge>
                </div>
              ))
            ) : (
              <Empty
                title="접수한 펀딩 신청이 없어요"
                text="검증된 아이디어 또는 준비된 시제품으로 신청할 수 있어요."
                href="/funding"
                action="펀딩 살펴보기"
              />
            )}
          </TabsContent>
        </Tabs>
        <div className="info-note spaced-heading">
          평가·Reputation·펀딩·거래는 이 브라우저에 보존되는 공통 Mock 기록입니다. 현재 등급: {tierFor(store.reviews.length * 10)} · 평가 작성 시 체험용
          Reputation 10점이 추가됩니다. Helpful에 따른 신뢰도와 등급은{" "}
          <Link href="/profile/me" className="underline">
            내 평가자 프로필
          </Link>
          에서 확인할 수 있어요.
        </div>
      </>
    );
  else content = <NotFound />;
  return (
    <>
      <a className="skip-to-content" href="#proof-main">본문으로 이동</a>
      <StitchNavigation
        path={path}
        extended={demoMode}
        ideaSearch={path === "/ideas" ? {query, onQuery:setQuery} : undefined}
        user={backend.user}
        loading={backend.loading}
        rep={path === "/dashboard" ? accountActivity?.rewards?.rep : undefined}
        profileHref={demoMode ? `/profile/${evaluators[0].id}` : "/profile/me"}
        menuOpen={mobile}
        detail={Boolean(activeIdea && path === `/ideas/${activeIdea.id}`)}
        signingOut={signingOut}
        onNavigate={navigateReset}
        onToggleMenu={() => setMobile(open => !open)}
        onLogout={async () => {
          setSigningOut(true);
          try {
            const response = await fetch("/api/auth/logout", {method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
            if (!response.ok) throw new Error("로그아웃을 완료하지 못했습니다.");
            await backend.reload();
            router.refresh();
            toast.success("로그아웃했습니다. 기존 체험 기록은 보존됩니다.");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "로그아웃 오류");
          } finally {
            setSigningOut(false);
          }
        }}
      />
      <main id="proof-main" tabIndex={-1} className={`container editorial stitch-main ${path === "/ideas" ? "editorial-list" : activeIdea && path === `/ideas/${activeIdea.id}` ? "editorial-detail" : "stitch-surface-page"} ${path === "/" ? "editorial-home" : path === "/dashboard" ? "stitch-dashboard" : path === "/funding" ? "funding-catalog" : activeFunding && path === `/funding/${activeFunding.id}` ? "funding-product" : ""}`}>
        {ready && !backend.loading && backend.error && <div className="backend-error spaced-heading" role="alert">{backend.error}</div>}
        {ready ? content : <div className="proof-skeleton" role="status"><span>프로젝트를 불러오고 있어요</span><div aria-hidden="true" /><div aria-hidden="true" /></div>}
      </main>
      <footer className="stitch-footer"><div>
        <Link href="/" className="stitch-brand">proof<Asterisk aria-hidden="true" size={20} strokeWidth={2.7} /></Link>
        <small>© 2026 Proof</small>
      </div></footer>
      <Dialog
        open={evaluation}
        onOpenChange={(open) => {
          setEvaluation(open);
          if (!open) { setDeepEvaluation(false); setEditingReview(null); }
        }}
      >
        <DialogContent className="proof-dialog evaluation-dialog stitch-evaluation-dialog">
          <DialogHeader>
            <DialogTitle data-slot="dialog-title">
              {editingReview ? "내 평가 수정하기" : "당신의 시선을 나눠주세요"}
            </DialogTitle>
            <DialogDescription>
              {activeIdea?.title}
              <br />
              {activeIdea && isDatabaseIdea(activeIdea) ? "제출한 평가는 서버에 저장되며 다른 사용자도 볼 수 있습니다." : "제출한 평가는 이 브라우저의 체험 데이터에만 반영됩니다."}
            </DialogDescription>
          </DialogHeader>
          {evaluation && <StitchReviewForm editingReview={editingReview} deepEvaluation={deepEvaluation} reviewSaving={reviewSaving} setDeepEvaluation={setDeepEvaluation} onSubmit={submitEvaluation} />}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!reward}
        onOpenChange={(open) => {
          if (!open) setReward(null);
        }}
      >
        <DialogContent className="proof-dialog">
          <DialogHeader>
            <DialogTitle data-slot="dialog-title">
              모의 후원 확인
            </DialogTitle>
            <DialogDescription>
              선택한 리워드와 금액을 확인하세요.
            </DialogDescription>
          </DialogHeader>
          {activeFunding && reward && (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                update({
                  ...store,
                  pledges: [
                    ...store.pledges,
                    {
                      fundingId: activeFunding.id,
                      reward: reward.title,
                      amount: reward.price,
                    },
                  ],
                });
                setReward(null);
                toast.success("펀딩 참여 완료! 대시보드에서 확인할 수 있어요.");
              }}
            >
              <label>
                리워드
                <select
                  value={reward.id}
                  onChange={(e) =>
                    setReward(
                      activeFunding.rewards.find(
                        (r) => r.id === e.target.value,
                      )!,
                    )
                  }
                >
                  {activeFunding.rewards.map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.title} · {money(r.price)}원
                    </option>
                  ))}
                </select>
              </label>
              <p>{reward.description}</p>
              <div className="checkout-total">
                <span>참여 금액</span>
                <strong>{money(reward.price)}원</strong>
              </div>
              <div className="info-note">
                <b>DEMO / 실제 결제 없음</b><br />배송은 진행되지 않습니다. 체험 참여 내역만 이
                브라우저에 저장됩니다.
              </div>
              <label className="check-label">
                <input type="checkbox" required />
                체험용 참여임을 확인했습니다.
              </label>
              <Button data-slot="button" type="submit" className="green-button">
                펀딩 참여 완료하기
              </Button>
              <Button type="button" variant="outline" onClick={() => setReward(null)}>선택 취소</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={support} onOpenChange={setSupport}>
        <DialogContent className="proof-dialog">
          <DialogHeader><DialogTitle>리워드 없이 응원하기</DialogTitle><DialogDescription>DEMO / 실제 결제 없음. 이 브라우저에 응원 기록을 저장합니다.</DialogDescription></DialogHeader>
          <form className="form" onSubmit={e => {
            e.preventDefault();
            const amount = Number(new FormData(e.currentTarget).get("amount"));
            if (!activeFunding || !Number.isSafeInteger(amount) || amount < 1) return;
            update({...store, pledges: [...store.pledges, {fundingId: activeFunding.id, reward: "순수 응원 후원 (리워드 없음)", amount}]});
            setSupport(false); toast.success("응원 후원을 체험했어요. 대시보드에서 확인하세요.");
          }}>
            <label>응원 금액 (원)<input name="amount" type="number" min="1" max="9007199254740991" step="1" required defaultValue="10000" /></label>
            <Button data-slot="button" type="submit" className="green-button">응원 후원 완료하기</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={direct} onOpenChange={setDirect}>
        <DialogContent className="proof-dialog">
          <DialogHeader>
            <DialogTitle data-slot="dialog-title">
              준비된 제품으로 펀딩 시작하기
            </DialogTitle>
            <DialogDescription>
              IDEA 검증 없이도 제품이나 시제품이 있다면 신청할 수 있어요.
            </DialogDescription>
          </DialogHeader>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              update({
                ...store,
                applications: [
                  ...store.applications,
                  `직접 신청 · ${fd.get("title")}`,
                ],
              });
              setDirect(false);
              toast.success("직접 펀딩 신청이 접수됐어요.");
              router.push("/dashboard");
            }}
          >
            <label>
              프로젝트 이름
              <input name="title" required minLength={5} />
            </label>
            <label>
              제품 준비 단계
              <select>
                <option>작동하는 프로토타입 보유</option>
                <option>완제품 보유</option>
              </select>
            </label>
            <label>
              제품 소개
              <textarea
                required
                minLength={20}
                placeholder="제품의 핵심 기능과 준비 상황을 알려주세요. (20자 이상)"
              />
            </label>
            <label className="check-label">
              <input type="checkbox" required />
              제품 또는 시제품을 보유하고 있습니다.
            </label>
            <Button data-slot="button" type="submit" className="green-button">
              펀딩 심사 신청하기
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Toaster position="bottom-right" richColors />
      <RewardBurst />
    </>
  );
}
function Empty({
  title,
  text,
  href,
  action,
}: {
  title: string;
  text: string;
  href: string;
  action: string;
}) {
  return (
    <div className="empty stitch-empty-state">
      <Bookmark size={27} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{text}</p>
      <Button data-slot="button" asChild>
        <Link href={href}>
          {action} <ArrowRight size={16} />
        </Link>
      </Button>
    </div>
  );
}
function NotFound() {
  return (
    <Empty
      title="프로젝트를 찾을 수 없어요"
      text="주소를 확인하거나 새로운 가능성을 찾아보세요."
      href="/"
      action="홈으로 돌아가기"
    />
  );
}

function HomeShelf({
  id,
  title,
  description,
  href,
  kind,
  children,
}: {
  id: string;
  title: string;
  description: string;
  href: string;
  kind: "idea" | "funding";
  children: React.ReactNode;
}) {
  return (
    <section
      className={"discovery-shelf " + kind + "-shelf"}
      aria-labelledby={id}
    >
      <div className="section-heading">
        <div>
          <h2 id={id}>{title}</h2>
          <p>{description}</p>
        </div>
        <Link href={href} aria-label={title + " 전체 보기"}>
          전체 보기 <ArrowRight size={16} />
        </Link>
      </div>
      <div className="card-grid">{children}</div>
    </section>
  );
}
