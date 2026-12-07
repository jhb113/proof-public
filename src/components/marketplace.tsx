"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Eye,
  FileCheck2,
  FolderLock,
  Handshake,
  History,
  LockKeyhole,
  PackageCheck,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import {
  saleLabels,
  transactionSteps,
  type MarketAction,
  type MarketplaceListing,
  type MarketplaceState,
  type Offer,
  type OfferInput,
  type SaleType,
} from "@/lib/marketplace";
import type { Idea } from "@/lib/mock";
import "./marketplace.css";
import "./stitch-commerce.css";

type Role = "buyer" | "seller";

const money = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;
const date = (value: string) =>
  value
    ? new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value))
    : "협의 중";

const listingStatus: Record<MarketplaceListing["status"], string> = {
  ACTIVE: "Active",
  OFFER_ACCEPTED: "Offer Accepted",
  TRANSFER_PENDING: "Transfer Pending",
  SOLD: "SOLD",
};

function salePrice(listing: MarketplaceListing) {
  if (listing.saleType === "TIMED") return `Reserve ${money(listing.reservePrice)}`;
  return money(listing.askingPrice);
}

const saleGuides: Record<SaleType, { title: string; summary: string }> = {
  BEST_OFFER: {
    title: "조건을 함께 제안",
    summary: "희망 가격과 인수 계획을 제출하고 판매자가 제안을 비교합니다.",
  },
  BUY_NOW: {
    title: "고정 가격으로 의사 표시",
    summary: "표시 가격으로 구매 의사를 남기면 모의 거래 준비 단계가 시작됩니다.",
  },
  TIMED: {
    title: "마감 전 경쟁 제안",
    summary: "정해진 기간 안에 기준가 이상의 조건을 제안하는 체험 방식입니다.",
  },
};

function RoleSwitch({ role, onRole }: { role: Role; onRole: (role: Role, buyerId?: string) => void }) {
  return (
    <div className="market-role" aria-label="Marketplace demo role">
      <span>Demo view</span>
      <button type="button" className={role === "buyer" ? "active" : ""} aria-pressed={role === "buyer"} onClick={() => onRole("buyer")}>
        Buyer
      </button>
      <button type="button" className={role === "seller" ? "active" : ""} aria-pressed={role === "seller"} onClick={() => onRole("seller")}>
        Seller
      </button>
    </div>
  );
}

export function MarketplaceCard({
  listing,
  idea,
  offerCount,
}: {
  listing: MarketplaceListing;
  idea: Idea;
  offerCount: number;
}) {
  return (
    <article className="project-card market-card">
      <div className="card-image">
        <Link href={`/marketplace/${listing.id}`}>
          <Image src={idea.image} alt={idea.title} width={1200} height={800} unoptimized />
        </Link>
        <span className="image-label validated"><ShieldCheck size={13} /> Community Validated</span>
        {listing.status === "SOLD" && <span className="market-sold-ribbon">SOLD</span>}
      </div>
      <div className="card-body">
        <div className="card-meta"><span>{idea.category}</span><span>{listing.stage}</span></div>
        <Link href={`/marketplace/${listing.id}`}><h3>{idea.title}</h3></Link>
        <div className="market-card-score" title="Community Validation Score. This is not a project valuation or investment return.">
          <span>Funding Score</span><strong>{idea.score}<small>/100</small></strong>
          <Progress value={idea.score} aria-label={`Funding Score ${idea.score}`} />
        </div>
        <div className="market-card-proof">
          <span>{idea.evaluations.toLocaleString("ko-KR")} Evaluators</span>
          <span>{idea.purchase}% Usage Intent</span>
        </div>
        <div className="market-card-sale">
          <div><span>{saleLabels[listing.saleType]}</span><strong>{salePrice(listing)}</strong></div>
          <div><span>Offers</span><strong>{offerCount}</strong></div>
        </div>
        <p className="market-card-condition"><Handshake /> {saleGuides[listing.saleType].title}</p>
        <Button asChild variant="outline" className="full"><Link href={`/marketplace/${listing.id}`}>View Project <ArrowRight /></Link></Button>
      </div>
    </article>
  );
}

function MarketplaceHeader({ role, onRole }: { role: Role; onRole: (role: Role, buyerId?: string) => void }) {
  return (
    <div className="market-heading-row">
      <div>
        <span className="eyebrow">PROJECT MARKETPLACE</span>
        <h1>검증된 프로젝트의 다음 주인을 찾습니다</h1>
        <p>검증 데이터와 양도 자산을 비교하고, 목적에 맞는 방식으로 인수 조건을 제안해보세요.</p>
      </div>
      <RoleSwitch role={role} onRole={onRole} />
    </div>
  );
}

function MarketplaceList({
  state,
  ideas,
  role,
  onRole,
}: {
  state: MarketplaceState;
  ideas: Idea[];
  role: Role;
  onRole: (role: Role, buyerId?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [saleType, setSaleType] = useState<"ALL" | SaleType>("ALL");
  const items = state.listings.flatMap((listing) => {
    const idea = ideas.find((candidate) => candidate.id === listing.projectId);
    return idea && (idea.eligible || listing.status === "SOLD") ? [{ listing, idea }] : [];
  });
  const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
  const visibleItems = items.filter(({ listing, idea }) => {
    const matchesType = saleType === "ALL" || listing.saleType === saleType;
    const matchesQuery = !normalizedQuery || `${idea.title} ${idea.category} ${listing.stage}`.toLocaleLowerCase("ko-KR").includes(normalizedQuery);
    return matchesType && matchesQuery;
  });
  return (
    <div className="marketplace-listing">
      <MarketplaceHeader role={role} onRole={onRole} />
      <div className="market-trust-note">
        <BadgeCheck />
        <div><b>DEMO / 실제 거래 없음</b><p>Project Package의 조건을 검토하는 대학 과제용 체험입니다. 결제·송금·에스크로·법적 권리 이전은 발생하지 않습니다.</p></div>
      </div>
      <section className="commerce-catalog-heading">
        <div><span className="eyebrow">AVAILABLE PROJECTS</span><h2>양도 조건을 비교해보세요</h2><p>프로젝트 자산과 제안 방식을 함께 확인할 수 있습니다.</p></div>
        <label className="commerce-search"><Search aria-hidden="true" /><span className="sr-only">Marketplace 프로젝트 검색</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="프로젝트 검색" /></label>
      </section>
      <div className="commerce-filter-row" aria-label="판매 방식 필터">
        {(["ALL", "BEST_OFFER", "BUY_NOW", "TIMED"] as const).map((type) => <button key={type} type="button" className={saleType === type ? "active" : ""} aria-pressed={saleType === type} onClick={() => setSaleType(type)}>{type === "ALL" ? "전체" : saleLabels[type]}</button>)}
      </div>
      <div className="card-grid market-grid commerce-market-grid">
        {visibleItems.map(({ listing, idea }) => (
          <MarketplaceCard
            key={listing.id}
            listing={listing}
            idea={idea}
            offerCount={state.offers.filter((offer) => offer.listingId === listing.id).length}
          />
        ))}
        {visibleItems.length === 0 && <div className="commerce-empty"><h3>조건에 맞는 프로젝트가 없습니다</h3><p>검색어나 판매 방식 필터를 변경해보세요.</p></div>}
      </div>
      <div className="market-sale-guide" aria-label="판매 방식 안내">
        {(Object.keys(saleGuides) as SaleType[]).map((type) => (
          <div key={type}>
            <span>{saleLabels[type]}</span>
            <strong>{saleGuides[type].title}</strong>
            <p>{saleGuides[type].summary}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ValidationPanel({ idea, helpfulReviews }: { idea: Idea; helpfulReviews: number }) {
  return (
    <section className="market-validation panel">
      <div className="market-section-heading"><div><span className="eyebrow">COMMUNITY VALIDATION</span><h2>검증 데이터</h2></div><Link href={`/ideas/${idea.id}`}>평가 원문 보기 <ArrowRight /></Link></div>
      <div className="market-validation-grid">
        <div className="market-score"><span>Funding Score</span><strong>{idea.score}<small>/100</small></strong><Progress value={idea.score} /></div>
        <div><span>Evaluator Count</span><strong>{idea.evaluations.toLocaleString("ko-KR")}</strong></div>
        <div><span>Positive Rate</span><strong>{idea.positive}%</strong></div>
        <div><span>Purchase / Usage Intent</span><strong>{idea.purchase}%</strong></div>
        <div><span>Helpful Reviews</span><strong>{helpfulReviews}</strong></div>
      </div>
      <p className="market-score-note">Community Validation Score. This score does not represent project valuation or investment return.</p>
    </section>
  );
}

function TransferPackage({ listing, state }: { listing: MarketplaceListing; state: MarketplaceState }) {
  const assets = state.assets.filter((asset) => asset.listingId === listing.id);
  return (
    <section className="panel market-package">
      <span className="eyebrow">TRANSFER PACKAGE</span>
      <h2>양도 범위</h2>
      <div className="market-package-columns">
        <div><h3>Included</h3>{assets.filter((asset) => asset.included).map((asset) => <p key={asset.id}><Check /> {asset.name}{asset.confidential && <LockKeyhole aria-label="Confidential" />}</p>)}</div>
        <div className="excluded"><h3>Not Included</h3>{assets.filter((asset) => !asset.included).map((asset) => <p key={asset.id}><X /> {asset.name}</p>)}</div>
      </div>
    </section>
  );
}

function OfferDialog({
  listing,
  assets,
  open,
  buyNow,
  onOpenChange,
  onAction,
}: {
  listing: MarketplaceListing;
  assets: MarketplaceState["assets"];
  open: boolean;
  buyNow: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (action: MarketAction) => boolean;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const requestedAssets = form.getAll("requestedAssets").map(String);
    const input: OfferInput = {
      listingId: listing.id,
      buyerName: String(form.get("buyerName") ?? ""),
      organization: String(form.get("organization") ?? ""),
      offerPrice: buyNow ? listing.askingPrice : Number(form.get("offerPrice")),
      purchasePurpose: String(form.get("purchasePurpose") ?? ""),
      intendedUse: String(form.get("intendedUse") ?? ""),
      requestedAssets,
      conditions: String(form.get("conditions") ?? ""),
      message: String(form.get("message") ?? ""),
      kind: buyNow ? "BUY_NOW" : "OFFER",
    };
    if (onAction({ type: "SUBMIT_OFFER", input })) {
      event.currentTarget.reset();
      onOpenChange(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="proof-dialog market-dialog">
        <DialogHeader>
          <DialogTitle>{buyNow ? "Buy Now" : "Submit Offer"}</DialogTitle>
          <DialogDescription>{buyNow ? `${money(listing.askingPrice)} 고정 가격으로 구매 의사를 확인하고 거래 준비 요청을 생성합니다. 판매자에게 알림이 남으며 실제 결제는 진행되지 않습니다.` : "가격, 조건, 실행 계획을 판매자에게 제안합니다."}</DialogDescription>
        </DialogHeader>
        <div className="market-demo-boundary" role="note"><BadgeCheck /><div><strong>DEMO / 실제 결제 없음</strong><span>이 단계는 의사 표시와 조건 협의를 체험합니다. 구매·송금·계약·권리 이전은 실행되지 않습니다.</span></div></div>
        <form className="form market-form" onSubmit={submit}>
          <label>Offer Price<input name="offerPrice" type="number" min="1" step="1" required={!buyNow} readOnly={buyNow} defaultValue={buyNow ? listing.askingPrice : listing.saleType === "TIMED" ? listing.reservePrice : listing.askingPrice} /></label>
          <div className="market-form-pair">
            <label>Buyer Name<input name="buyerName" required /></label>
            <label>Company / Organization<input name="organization" required /></label>
          </div>
          <label>Purchase Purpose<input name="purchasePurpose" required placeholder="예: Direct commercialization" /></label>
          <label>Intended Use<textarea name="intendedUse" required placeholder="인수 후 실행 계획을 알려주세요." /></label>
          <fieldset className="market-asset-select"><legend>Requested Transfer Items</legend>{assets.filter((asset) => asset.included).map((asset) => <label key={asset.id}><input type="checkbox" name="requestedAssets" value={asset.name} defaultChecked /> {asset.name}</label>)}</fieldset>
          <label>Additional Conditions<textarea name="conditions" placeholder="인수인계 지원 등 추가 조건" /></label>
          <label>Message<textarea name="message" required minLength={10} placeholder="판매자에게 보낼 메시지를 10자 이상 입력해주세요." /></label>
          <div className="info-note">제출 후 판매자 알림과 거래 준비 상태만 Mock으로 생성됩니다.</div>
          <Button type="submit">{buyNow ? "Confirm Buy Now" : "Submit Offer"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RequestAccessDialog({ listingId, open, onOpenChange, onAction }: { listingId: string; open: boolean; onOpenChange: (open: boolean) => void; onAction: (action: MarketAction) => boolean }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (onAction({ type: "REQUEST_ACCESS", listingId, buyerName: String(form.get("buyerName") ?? "") })) onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="proof-dialog"><DialogHeader><DialogTitle>Request Data Room Access</DialogTitle><DialogDescription>판매자가 승인하면 현재 Demo Buyer에게만 비공개 자료가 표시됩니다.</DialogDescription></DialogHeader><form className="form" onSubmit={submit}><label>Buyer Name<input name="buyerName" required /></label><div className="info-note">실제 신원 인증은 아직 연결하지 않았습니다.</div><Button type="submit">Request Data Room Access</Button></form></DialogContent></Dialog>
  );
}

function SaleSidebar({
  listing,
  state,
  role,
  buyerId,
  onAction,
}: {
  listing: MarketplaceListing;
  state: MarketplaceState;
  role: Role;
  buyerId: string;
  onAction: (action: MarketAction) => boolean;
}) {
  const [offerOpen, setOfferOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const allOffers = state.offers.filter((offer) => offer.listingId === listing.id);
  const ownOffer = allOffers.findLast((offer) => offer.buyerId === buyerId);
  const ownRequest = state.requests.findLast((request) => request.listingId === listing.id && request.buyerId === buyerId);
  const active = listing.status === "ACTIVE";
  const included = state.assets.filter((asset) => asset.listingId === listing.id && asset.included);
  return (
    <aside className="panel market-sale-sidebar">
      <div className={`market-status status-${listing.status.toLowerCase()}`}>{listing.status === "SOLD" && <CheckCircle2 />} {listingStatus[listing.status]}</div>
      {listing.status === "SOLD" && <p className="market-completed">Exclusive Transfer Completed</p>}
      <span className="eyebrow">SALE INFORMATION</span>
      <h2>{saleLabels[listing.saleType]}</h2>
      <div className="market-sale-method">
        <span>거래 방식</span>
        <strong>{saleGuides[listing.saleType].title}</strong>
        <p>{saleGuides[listing.saleType].summary}</p>
      </div>
      <dl>
        <div><dt>{listing.saleType === "TIMED" ? "Reserve Price" : "Asking Price"}</dt><dd>{listing.saleType === "TIMED" ? money(listing.reservePrice) : money(listing.askingPrice)}</dd></div>
        <div><dt>Offers Received</dt><dd>{allOffers.length}</dd></div>
        {listing.saleType === "TIMED" && <div><dt>Offer Deadline</dt><dd>{listing.periodClosed ? "Closed" : date(listing.offerDeadline)}</dd></div>}
      </dl>
      {role === "buyer" && active && (
        <div className="market-actions">
          {listing.saleType === "BUY_NOW" && <Button className="full" onClick={() => setBuyOpen(true)} disabled={ownOffer?.status === "PENDING"}>Buy Now <ShoppingBag /></Button>}
          {listing.saleType !== "BUY_NOW" && <Button className="full market-primary" onClick={() => setOfferOpen(true)} disabled={(listing.saleType === "TIMED" && listing.periodClosed) || ownOffer?.status === "PENDING"}>Submit Offer <Send /></Button>}
          <Button className="full" variant="outline" onClick={() => setAccessOpen(true)} disabled={ownRequest?.status === "PENDING" || ownRequest?.status === "APPROVED"}><FolderLock /> {ownRequest ? `Data Room · ${ownRequest.status}` : "Request Data Room Access"}</Button>
        </div>
      )}
      {role === "seller" && <div className="market-actions"><Button asChild className="full"><Link href={`/marketplace/${listing.id}/offers`}>Manage Offers <ArrowRight /></Link></Button><Button asChild variant="outline" className="full"><Link href={`/marketplace/${listing.id}/data-room`}>Manage Data Room</Link></Button></div>}
      {role === "buyer" && <Button asChild variant="outline" className="full"><Link href={`/marketplace/${listing.id}/data-room`}><FolderLock />{ownRequest?.status === "APPROVED" ? "Open Data Room" : "Confidential Data Room"}</Link></Button>}
      {ownOffer && role === "buyer" && <div className="market-own-offer" aria-live="polite"><span>Your Offer</span><strong>{money(ownOffer.offerPrice)}</strong><small>{ownOffer.status}</small></div>}
      {!active && <p className="info-note">이 프로젝트는 양도 절차가 진행 중이거나 완료되어 새로운 Offer와 접근 요청을 받지 않습니다.</p>}
      <p className="market-payment-note"><b>DEMO / 실제 거래 없음</b> 결제, 송금, 에스크로 또는 법적 권리 이전을 처리하지 않습니다.</p>
      <OfferDialog listing={listing} assets={included} open={offerOpen} buyNow={false} onOpenChange={setOfferOpen} onAction={onAction} />
      <OfferDialog listing={listing} assets={included} open={buyOpen} buyNow onOpenChange={setBuyOpen} onAction={onAction} />
      <RequestAccessDialog listingId={listing.id} open={accessOpen} onOpenChange={setAccessOpen} onAction={onAction} />
    </aside>
  );
}

function MarketplaceDetail({ listing, idea, state, ideas, helpfulReviews, role, buyerId, onRole, onAction }: { listing: MarketplaceListing; idea: Idea; state: MarketplaceState; ideas: Idea[]; helpfulReviews: Record<string, number>; role: Role; buyerId: string; onRole: (role: Role, buyerId?: string) => void; onAction: (action: MarketAction) => boolean }) {
  const similar = state.listings
    .filter((item) => item.id !== listing.id)
    .flatMap((item) => {
      const matchingIdea = ideas.find((candidate) => candidate.id === item.projectId);
      return matchingIdea ? [{ item, matchingIdea }] : [];
    });
  return (
    <div className="market-detail">
      <div className="market-topbar"><Link className="back" href="/marketplace"><ArrowLeft /> Marketplace</Link><RoleSwitch role={role} onRole={onRole} /></div>
      <div className="market-demo-strip" role="note"><BadgeCheck /><span><b>Project transfer demo</b> · 아래 가격과 제안은 체험용이며 실제 결제나 법적 양도가 발생하지 않습니다.</span></div>
      <section className="market-hero">
        <div className="market-hero-image"><Image src={idea.image} alt={idea.title} width={1200} height={800} priority unoptimized />{listing.status === "SOLD" && <span>SOLD · Exclusive Transfer Completed</span>}</div>
        <div className="market-hero-copy"><div className="idea-heading-meta"><span className="badge">{idea.category}</span><span className="qualification-pill complete"><ShieldCheck /> Community Validated</span></div><h1>{idea.title}</h1><p>{idea.description}</p><div className="market-hero-facts"><span><BriefcaseBusiness /> {listing.stage}</span><span><Handshake /> {saleLabels[listing.saleType]}</span></div><p className="market-registration"><History /> First registered on Proof <b>{date(listing.firstRegisteredAt)}</b></p></div>
      </section>
      <ValidationPanel idea={idea} helpfulReviews={helpfulReviews[idea.id] ?? 0} />
      <div className="market-detail-layout">
        <div className="market-detail-main">
          <section className="market-overview"><span className="eyebrow">PUBLIC OVERVIEW</span><h2>Project overview</h2><div className="market-overview-grid">{[["Problem", listing.problem], ["Solution", listing.solution], ["Target User", listing.targetUser], ["Business Model", listing.businessModel], ["Current Progress", listing.progress]].map(([label, value]) => <article className="panel" key={label}><h3>{label}</h3><p>{value}</p></article>)}</div></section>
          <TransferPackage listing={listing} state={state} />
          <section className="panel market-history"><span className="eyebrow">PROOF REGISTRATION RECORD</span><h2>Version History</h2>{listing.versions.map((version) => <div key={`${version.date}-${version.label}`}><time>{date(version.date)}</time><p>{version.label}</p></div>)}</section>
          <section className="market-similar"><span className="eyebrow">SIMILAR PROJECTS</span><h2>비슷한 문제를 다루는 프로젝트</h2><div>{similar.slice(0, 2).map(({ item, matchingIdea }) => <Link key={item.id} href={`/marketplace/${item.id}`} className="panel"><span>{matchingIdea?.category ?? "Project"}</span><b>{matchingIdea?.title ?? item.id}</b><ChevronRight /></Link>)}</div><p>유사 아이디어의 존재는 독점권을 의미하거나 프로젝트를 자동 삭제하는 기준이 아닙니다.</p></section>
        </div>
        <SaleSidebar listing={listing} state={state} role={role} buyerId={buyerId} onAction={onAction} />
      </div>
    </div>
  );
}

function DataRoom({ listing, idea, state, role, buyerId, onRole, onAction }: { listing: MarketplaceListing; idea: Idea; state: MarketplaceState; role: Role; buyerId: string; onRole: (role: Role, buyerId?: string) => void; onAction: (action: MarketAction) => boolean }) {
  const [requestOpen, setRequestOpen] = useState(false);
  const request = state.requests.findLast((item) => item.listingId === listing.id && item.buyerId === buyerId);
  const unlocked = role === "seller" || request?.status === "APPROVED";
  const privateAssets = state.assets.filter((asset) => asset.listingId === listing.id && asset.included && asset.confidential);
  const privateDocuments = [
    ...privateAssets.map((asset) => ({ id: asset.id, name: asset.name, description: asset.description })),
    { id: "financial", name: "Detailed Financial Model", description: "수익·비용 가정을 검토하는 Mock 재무 모델입니다." },
    { id: "interviews", name: "Customer Interviews", description: "주요 고객 인터뷰 인사이트와 원문 분류의 Mock preview입니다." },
    { id: "operations", name: "Internal Operations", description: "운영 절차와 인수인계 범위를 설명하는 Mock 문서입니다." },
    { id: "technical", name: "Detailed Technical Documentation", description: "구조, 배포, 유지보수 항목을 정리한 Mock 기술 문서입니다." },
  ];
  return (
    <div className="market-subpage">
      <div className="market-topbar"><Link className="back" href={`/marketplace/${listing.id}`}><ArrowLeft /> {idea.title}</Link><RoleSwitch role={role} onRole={onRole} /></div>
      <div className="market-subpage-heading"><span className="eyebrow">CONFIDENTIAL</span><h1>Data Room</h1><p>승인된 구매자와 판매자만 상세 자료를 확인할 수 있습니다.</p></div>
      {!unlocked ? <section className="panel market-lock"><LockKeyhole /><h2>Verified Buyer Access Required</h2><p>현재 요청 상태: {request?.status ?? "요청 전"}</p><Button onClick={() => setRequestOpen(true)} disabled={listing.status !== "ACTIVE" || request?.status === "PENDING"}>Request Data Room Access</Button></section> : <section className="market-private"><div className="info-note"><ShieldCheck /> Mock Data Room입니다. 브라우저 UI 수준의 접근 제어이며 실제 서버 보안이나 파일 권한을 제공하지 않습니다.</div><div className="market-private-grid">{privateDocuments.map((asset) => <article className="panel" key={asset.id}><FileCheck2 /><div><h2>{asset.name}</h2><p>{asset.description}</p><span>Private preview available</span></div></article>)}</div></section>}
      <RequestAccessDialog listingId={listing.id} open={requestOpen} onOpenChange={setRequestOpen} onAction={onAction} />
    </div>
  );
}

function BuyerDialog({ offer, open, onOpenChange }: { offer: Offer | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="proof-dialog"><DialogHeader><DialogTitle>Buyer Profile</DialogTitle><DialogDescription>이 정보는 판매자 Demo에만 표시됩니다.</DialogDescription></DialogHeader>{offer && <div className="market-buyer-profile"><UserRound /><h2>{offer.buyerName}</h2><b>{offer.organization}</b><dl><div><dt>Purchase Purpose</dt><dd>{offer.purchasePurpose}</dd></div><div><dt>Intended Use</dt><dd>{offer.intendedUse}</dd></div><div><dt>Message</dt><dd>{offer.message}</dd></div></dl></div>}</DialogContent></Dialog>;
}

function OfferManager({ listing, idea, state, role, onRole, onAction }: { listing: MarketplaceListing; idea: Idea; state: MarketplaceState; role: Role; onRole: (role: Role, buyerId?: string) => void; onAction: (action: MarketAction) => boolean }) {
  const [selected, setSelected] = useState<Offer | null>(null);
  const offers = state.offers.filter((offer) => offer.listingId === listing.id);
  const transaction = state.transactions.find((item) => item.listingId === listing.id);
  const pendingRequests = state.requests.filter((request) => request.listingId === listing.id && request.status === "PENDING" && listing.status === "ACTIVE");
  return (
    <div className="market-subpage">
      <div className="market-topbar"><Link className="back" href={`/marketplace/${listing.id}`}><ArrowLeft /> {idea.title}</Link><RoleSwitch role={role} onRole={onRole} /></div>
      <div className="market-subpage-heading"><span className="eyebrow">SELLER WORKSPACE</span><h1>Offers Received</h1><p>가격과 함께 구매 목적, 실행 계획, 조건을 검토해 직접 선택합니다. 최고가가 자동 선택되지 않습니다.</p></div>
      {role !== "seller" ? <section className="panel market-lock"><LockKeyhole /><h2>Seller access required</h2><p>다른 구매자의 정확한 제안 금액과 상세 정보는 공개하지 않습니다.</p><Button onClick={() => onRole("seller")}>Seller Demo로 전환</Button></section> : <>
        {transaction && <div className="market-transfer-callout panel"><div><span>Accepted Offer</span><b>거래 이전 절차가 준비되었습니다.</b></div><Button asChild><Link href={`/marketplace/${listing.id}/transfer`}>Continue Transfer <ArrowRight /></Link></Button></div>}
        {pendingRequests.length > 0 && <section className="market-request-queue"><h2>Data Room Access Requests</h2>{pendingRequests.map((request) => <div className="panel" key={request.id}><div><b>{request.buyerName}</b><span>Verified Buyer Access 요청</span></div><Button size="sm" onClick={() => onAction({ type: "DECIDE_ACCESS", requestId: request.id, approved: true })}>Approve</Button><Button size="sm" variant="outline" onClick={() => onAction({ type: "DECIDE_ACCESS", requestId: request.id, approved: false })}>Reject</Button></div>)}</section>}
        {listing.saleType === "TIMED" && !listing.periodClosed && listing.status === "ACTIVE" && <div className="market-period panel"><div><Clock3 /><span>Timed offer period</span><b>{date(listing.offerDeadline)}까지 · {offers.length} Offers Received</b></div><Button variant="outline" onClick={() => onAction({ type: "CLOSE_PERIOD", listingId: listing.id })}>Close Offer Period</Button></div>}
        <div className="market-offer-list">{offers.map((offer) => <article className={`panel market-offer status-${offer.status.toLowerCase()}`} key={offer.id}><header><div><span>{offer.organization}</span><h2>{offer.buyerName}</h2></div><div><span>Offer</span><strong>{money(offer.offerPrice)}</strong><small>{offer.status}</small></div></header><dl><div><dt>Purpose</dt><dd>{offer.purchasePurpose}</dd></div><div><dt>Requested</dt><dd>{offer.requestedAssets.join(" · ")}</dd></div><div><dt>Conditions</dt><dd>{offer.conditions || "조건 없음"}</dd></div></dl><div className="market-offer-actions"><Button variant="outline" onClick={() => setSelected(offer)}><Eye /> View Buyer</Button>{offer.status === "PENDING" && listing.status === "ACTIVE" && <><Button onClick={() => onAction({ type: "ACCEPT_OFFER", offerId: offer.id })} disabled={listing.saleType === "TIMED" && !listing.periodClosed}>Accept Offer</Button><Button variant="outline" onClick={() => onAction({ type: "REJECT_OFFER", offerId: offer.id })}>Reject</Button></>}</div></article>)}</div>
      </>}
      <BuyerDialog offer={selected} open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }} />
    </div>
  );
}

function TransactionView({ listing, idea, state, role, buyerId, onRole, onAction }: { listing: MarketplaceListing; idea: Idea; state: MarketplaceState; role: Role; buyerId: string; onRole: (role: Role, buyerId?: string) => void; onAction: (action: MarketAction) => boolean }) {
  const transaction = state.transactions.find((item) => item.listingId === listing.id);
  if (!transaction) return <Missing title="거래 준비 전입니다" message="판매자가 Offer를 수락하면 Mock 거래 단계가 생성됩니다." href={`/marketplace/${listing.id}/offers`} />;
  if (role === "buyer" && buyerId !== transaction.buyerId) {
    return <div className="market-subpage"><div className="market-topbar"><Link className="back" href={`/marketplace/${listing.id}`}><ArrowLeft /> {idea.title}</Link><RoleSwitch role={role} onRole={onRole} /></div><section className="panel market-lock"><LockKeyhole /><h1>Selected Buyer Access Required</h1><p>거래 금액, 조건, 이전 체크리스트는 선택된 구매자와 판매자에게만 표시됩니다.</p><Button onClick={() => onRole("seller")}>Seller Demo로 전환</Button></section></div>;
  }
  const step = transactionSteps.findIndex((item) => item.status === transaction.status);
  const checklist = state.checklist.filter((item) => item.transactionId === transaction.id);
  const accepted = state.offers.find((offer) => offer.id === transaction.acceptedOfferId);
  const isBuyer = role === "buyer" && buyerId === transaction.buyerId;
  const canCheck = isBuyer && ["TRANSFER_IN_PROGRESS", "BUYER_CONFIRMATION"].includes(transaction.status);
  return (
    <div className="market-subpage">
      <div className="market-topbar"><Link className="back" href={`/marketplace/${listing.id}`}><ArrowLeft /> {idea.title}</Link><RoleSwitch role={role} onRole={onRole} /></div>
      <div className="market-subpage-heading"><span className="eyebrow">EXCLUSIVE TRANSFER</span><h1>{transaction.status === "COMPLETED" ? "Exclusive Transfer Completed" : "Transaction Progress"}</h1><p>{accepted ? `${accepted.organization} · ${money(accepted.offerPrice)}` : "선택된 Offer의 이전 준비 상태"}</p></div>
      <ol className="market-steps">{transactionSteps.map((item, index) => <li key={item.status} className={index < step ? "done" : index === step ? "current" : ""}><span>{index < step ? <Check /> : index + 1}</span><b>{item.label}</b></li>)}</ol>
      {transaction.status === "PAYMENT_PENDING" && <div className="info-note market-pg-note">실제 서비스에서는 PG / 안전결제 시스템을 통해 거래 대금이 처리됩니다.</div>}
      <div className="market-transaction-layout">
        <section className="panel market-checklist"><span className="eyebrow">TRANSFER CHECKLIST</span><h2>이전 항목 확인</h2>{checklist.map((item) => <label key={item.id}><input type="checkbox" checked={item.confirmed} disabled={!canCheck} onChange={(event) => onAction({ type: "CHECK_ASSET", checklistId: item.id, confirmed: event.target.checked })} /><span><PackageCheck /> {item.assetName} received</span></label>)}{isBuyer && <Button className="full" onClick={() => onAction({ type: "CONFIRM_TRANSFER", transactionId: transaction.id })} disabled={transaction.status !== "BUYER_CONFIRMATION" || !checklist.every((item) => item.confirmed)}>Confirm Transfer</Button>}</section>
        <aside className="panel market-next-action"><span className="eyebrow">NEXT ACTION</span><h2>{transactionSteps[Math.min(step + 1, transactionSteps.length - 1)].label}</h2>{role === "seller" && step < 4 && <Button onClick={() => onAction({ type: "ADVANCE_TRANSACTION", transactionId: transaction.id })}>Advance Mock Status <ArrowRight /></Button>}{role === "seller" && step >= 4 && transaction.status !== "COMPLETED" && <Button onClick={() => onRole("buyer", transaction.buyerId)}>구매자 확인 체험</Button>}{role === "buyer" && !isBuyer && <p className="info-note">선택된 구매자만 이전 항목을 확인할 수 있습니다.</p>}{transaction.status === "COMPLETED" && <div className="market-complete-mark"><CheckCircle2 /><b>SOLD</b><p>모든 이전 항목의 구매자 확인이 완료되었습니다.</p></div>}</aside>
      </div>
    </div>
  );
}

function Missing({ title = "프로젝트를 찾을 수 없습니다", message = "Marketplace 목록에서 다른 프로젝트를 확인해주세요.", href = "/marketplace" }: { title?: string; message?: string; href?: string }) {
  return <div className="panel market-missing"><h1>{title}</h1><p>{message}</p><Button asChild><Link href={href}>Marketplace로 이동</Link></Button></div>;
}

export function MarketplaceWorkspace({
  path,
  state,
  ideas,
  role,
  buyerId,
  onRole,
  onAction,
  helpfulReviews = {},
}: {
  path: string;
  state: MarketplaceState;
  ideas: Idea[];
  role: Role;
  buyerId: string;
  onRole: (role: Role, buyerId?: string) => void;
  onAction: (action: MarketAction) => boolean;
  helpfulReviews?: Record<string, number>;
}) {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1) return <MarketplaceList state={state} ideas={ideas} role={role} onRole={onRole} />;
  const listing = state.listings.find((item) => item.id === parts[1]);
  const idea = listing ? ideas.find((item) => item.id === listing.projectId) : undefined;
  if (!listing || !idea) return <Missing />;
  if (parts[2] === "data-room") return <DataRoom listing={listing} idea={idea} state={state} role={role} buyerId={buyerId} onRole={onRole} onAction={onAction} />;
  if (parts[2] === "offers") return <OfferManager listing={listing} idea={idea} state={state} role={role} onRole={onRole} onAction={onAction} />;
  if (parts[2] === "transaction" || parts[2] === "transfer") return <TransactionView listing={listing} idea={idea} state={state} role={role} buyerId={buyerId} onRole={onRole} onAction={onAction} />;
  return <MarketplaceDetail listing={listing} idea={idea} state={state} ideas={ideas} helpfulReviews={helpfulReviews} role={role} buyerId={buyerId} onRole={onRole} onAction={onAction} />;
}

const packageAssets = ["Business Plan", "Market Research", "Figma Prototype", "Source Code", "Brand Assets", "Domain"];
const excludedAssets = ["Patent / Patent Application", "Existing Company", "Seller Personal Accounts"];

export function MarketplaceSetup({ idea, blockedReason, onAction }: { idea: Idea; blockedReason: string; onAction: (action: MarketAction) => boolean }) {
  const [saleType, setSaleType] = useState<SaleType>("BEST_OFFER");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onAction({ type: "CREATE_LISTING", input: { projectId: idea.id, saleType, askingPrice: Number(form.get("askingPrice")), reservePrice: Number(form.get("reservePrice")), offerDeadline: String(form.get("offerDeadline") ?? ""), stage: String(form.get("stage") ?? ""), included: form.getAll("included").map(String), excluded: form.getAll("excluded").map(String) } });
  }
  return (
    <div className="market-setup">
      <Link className="back" href={`/ideas/${idea.id}`}><ArrowLeft /> {idea.title}</Link>
      <div className="market-subpage-heading"><span className="eyebrow">SELL PROJECT PACKAGE</span><h1>판매 설정</h1><p>거래에 포함되는 자산과 제외 항목, 판매 방식을 명확히 설정합니다.</p></div>
      {blockedReason && <div className="info-note market-blocked"><LockKeyhole /> {blockedReason}</div>}
      <form className="market-setup-form" onSubmit={submit}>
        <section className="panel"><span className="eyebrow">01 · SALE TYPE</span><h2>판매 방식</h2><div className="market-sale-types">{(["BEST_OFFER", "BUY_NOW", "TIMED"] as SaleType[]).map((type) => <label key={type} className={saleType === type ? "selected" : ""}><input type="radio" name="saleType" value={type} checked={saleType === type} onChange={() => setSaleType(type)} /><b>{saleLabels[type]}</b><span>{type === "BEST_OFFER" ? "가격과 조건을 함께 비교합니다." : type === "BUY_NOW" ? "고정 가격으로 구매 의사를 받습니다." : "기간 동안 비공개 Offer를 받습니다."}</span></label>)}</div></section>
        <section className="panel form"><span className="eyebrow">02 · PROJECT</span><h2>프로젝트 상태와 가격</h2><label>Project Stage<input name="stage" required placeholder="예: Prototype, MVP, 작동 시제품" /></label>{saleType !== "TIMED" ? <label>Asking Price<input name="askingPrice" type="number" min="1" step="1" required /></label> : <><label>Reserve Price<input name="reservePrice" type="number" min="1" step="1" required /></label><label>Offer Deadline<input name="offerDeadline" type="date" required /></label></>}</section>
        <section className="panel"><span className="eyebrow">03 · TRANSFER PACKAGE</span><h2>포함·제외 항목</h2><div className="market-package-columns market-package-picker"><fieldset><legend>Included</legend>{packageAssets.map((asset) => <label key={asset}><input name="included" value={asset} type="checkbox" defaultChecked /> <Check /> {asset}</label>)}</fieldset><fieldset className="excluded"><legend>Not Included</legend>{excludedAssets.map((asset) => <label key={asset}><input name="excluded" value={asset} type="checkbox" defaultChecked /> <X /> {asset}</label>)}</fieldset></div></section>
        <div className="market-setup-submit"><p>판매 등록은 Mock 상태로 저장되며 실제 계약이나 결제가 생성되지 않습니다.</p><Button type="submit" size="lg" disabled={Boolean(blockedReason)}>Create Marketplace Listing</Button></div>
      </form>
    </div>
  );
}

export function MarketplaceDashboard({ state, ideas, onAction, onRole, role, buyerId }: { state: MarketplaceState; ideas: Idea[]; onAction: (action: MarketAction) => boolean; onRole: (role: Role, buyerId?: string) => void; role: Role; buyerId: string }) {
  const counts = {
    active: state.listings.filter((item) => item.status === "ACTIVE").length,
    offers: state.offers.filter((item) => item.status === "PENDING").length,
    accepted: state.listings.filter((item) => item.status === "OFFER_ACCEPTED").length,
    pending: state.listings.filter((item) => item.status === "TRANSFER_PENDING").length,
    completed: state.listings.filter((item) => item.status === "SOLD").length,
  };
  const pendingRequests = state.requests.filter((request) => request.status === "PENDING" && state.listings.some(l => l.id === request.listingId && l.status === "ACTIVE"));
  return (
    <section className="market-dashboard">
      <div className="market-dashboard-heading"><div><span className="eyebrow">MY SALES</span><h2>Marketplace</h2></div><RoleSwitch role={role} onRole={onRole} /></div>
      <div className="market-dashboard-stats">{[["Active Listings", counts.active], ["Offers Received", counts.offers], ["Accepted Offer", counts.accepted], ["Pending Transfer", counts.pending], ["Completed", counts.completed]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      {role === "seller" && pendingRequests.length > 0 && <div className="market-access-queue"><h3>Data Room Access Requests</h3>{pendingRequests.map((request) => { const listing = state.listings.find((item) => item.id === request.listingId); const idea = ideas.find((item) => item.id === listing?.projectId); return <div className="panel" key={request.id}><div><b>{request.buyerName}</b><span>{idea?.title ?? request.listingId}</span></div><Button size="sm" onClick={() => onAction({ type: "DECIDE_ACCESS", requestId: request.id, approved: true })}>Approve</Button><Button size="sm" variant="outline" onClick={() => onAction({ type: "DECIDE_ACCESS", requestId: request.id, approved: false })}>Reject</Button></div>; })}</div>}
      <div className="market-dashboard-list">{state.listings.map((listing) => { const idea = ideas.find((item) => item.id === listing.projectId); const tx = state.transactions.find((item) => item.listingId === listing.id); return <article className="panel" key={listing.id}><div><span>{listingStatus[listing.status]}</span><h3>{idea?.title ?? listing.projectId}</h3><p>{saleLabels[listing.saleType]} · {state.offers.filter((offer) => offer.listingId === listing.id).length} Offers</p></div><div><Button asChild size="sm" variant="outline"><Link href={`/marketplace/${listing.id}`}>Detail</Link></Button><Button asChild size="sm" variant="outline"><Link href={`/marketplace/${listing.id}/offers`}>Offers</Link></Button>{tx && <Button asChild size="sm"><Link href={`/marketplace/${listing.id}/transfer`}>Transfer</Link></Button>}</div></article>; })}</div>
      {role === "buyer" && <p className="market-dashboard-buyer">현재 Buyer ID: <b>{buyerId}</b></p>}
    </section>
  );
}
