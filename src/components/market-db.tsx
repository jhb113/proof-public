"use client";

import { demoBadgeLabel, isDemoMaker } from "@/lib/demo-accounts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, FileLock2, Handshake, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";
import { StitchBadge, StitchImage } from "@/components/stitch-ui";
import {
  dealSteps, investmentStages, listingStatusLabels, saleTypeLabels, won,
  type AccessRequest, type Deal, type IdeaSummary, type Interest, type InvestorProject, type Listing, type Offer, type SaleType,
} from "@/lib/market/types";
import "./funding.css";

const fallbackImage = "/project-fallback.svg";

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error((data as {error?: string}).error ?? "요청을 처리하지 못했습니다."), {status: response.status});
  return data as T;
}
async function send<T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", payload?: unknown) {
  return readJson<T>(await fetch(url, {method, headers: {"Content-Type": "application/json"}, body: payload === undefined ? undefined : JSON.stringify(payload)}));
}
function useRemote<T>(url: string, revision: number) {
  const [state, setState] = useState<{key: string; data?: T; error?: string; status?: number} | null>(null);
  const key = url + "#" + revision;
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, {cache: "no-store", signal: abort.signal}).then(readJson<T>)
      .then(data => setState({key, data}))
      .catch((error: Error & {status?: number}) => { if (!abort.signal.aborted) setState({key, error: error.message, status: error.status}); });
    return () => abort.abort();
  }, [url, key]);
  return state?.key === key ? state : null;
}
const toastError = (error: unknown, fallback: string) => toast.error(error instanceof Error ? error.message : fallback);

function MockNotice({children}: {children: ReactNode}) {
  return <p className="funding-demo-note" role="note"><ShieldCheck size={16} aria-hidden="true" /><span>{children}</span></p>;
}
function Loading({label}: {label: string}) {
  return <div className="proof-skeleton" role="status"><span>{label}</span><div aria-hidden="true" /></div>;
}
function Failure({title, message}: {title: string; message?: string}) {
  return <div className="empty stitch-empty-state"><h2>{title}</h2>{message && <p>{message}</p>}</div>;
}
function IdeaEvidence({idea, demo}: {idea: IdeaSummary | null; demo: boolean}) {
  if (!idea) return null;
  return <section className="funding-validation-report" data-met={!demo} aria-label="커뮤니티 검증">
    <h2><ShieldCheck size={18} aria-hidden="true" /> {demo ? demoBadgeLabel : "커뮤니티 검증 우수"} · v{idea.version}</h2>
    {demo && <p className="funding-muted">시연 사례에 포함된 예시 평가입니다.</p>}
    <dl className="funding-validation-metrics">
      <div><dt>유효 평가자</dt><dd>{idea.reviewers}명</dd></div>
      <div><dt>구매·이용 의향</dt><dd>{idea.purchasePercent === null ? "—" : idea.purchasePercent + "%"}</dd></div>
      <div><dt>창작자</dt><dd>{idea.creator}</dd></div>
    </dl>
    <Link href={`/ideas/db-${idea.id}`}>원본 아이디어와 평가 보기 <ArrowRight size={13} aria-hidden="true" /></Link>
  </section>;
}

// Marketplace ------------------------------------------------------------------

type CatalogResponse = {listings: Listing[]; eligible: {id: string; title: string}[]; signedIn: boolean};

export function MarketCatalog() {
  const remote = useRemote<CatalogResponse>("/api/market", 0);
  if (!remote) return <Loading label="거래소를 불러오고 있어요" />;
  if (!remote.data) return <Failure title="거래소를 불러오지 못했습니다" message={remote.error} />;
  const {listings, eligible, signedIn} = remote.data;
  return <section className="funding-catalog" aria-labelledby="market-title">
    <header className="funding-catalog-head">
      <MockNotice><b>시연용 · 실제 거래 없음</b> 프로젝트 판매와 양도 절차를 체험할 수 있어요. 실제 계약이나 결제, 권리 이전은 없어요.</MockNotice>
      <h1 id="market-title">거래소</h1>
      <p>커뮤니티 검증 우수 배지를 받은 프로젝트의 사업계획·프로토타입 같은 실행 자산을 넘겨받을 사람을 찾습니다.</p>
      {signedIn && (eligible.length ? <div className="market-eligible">판매 등록할 수 있는 내 아이디어: {eligible.map(idea =>
        <Link key={idea.id} className="stitch-button" data-shape="pill" href={`/marketplace/new/${idea.id}`}>{idea.title} <ArrowRight size={14} aria-hidden="true" /></Link>)}</div>
        : <p className="funding-muted">검증 우수 배지를 받은 내 공개 아이디어가 생기면 여기에서 판매를 등록할 수 있습니다.</p>)}
    </header>
    {listings.length ? <div className="funding-grid">{listings.map(listing => <article key={listing.id} className="funding-campaign-card">
      <Link href={`/marketplace/${listing.id}`} className="funding-campaign-cover" aria-label={listing.idea?.title ?? "판매 프로젝트"}>
        <StitchImage src={listing.idea?.image || fallbackImage} alt="" />
        <span><StitchBadge tone={listing.status === "active" ? "tertiary" : "neutral"}>{listingStatusLabels[listing.status]}</StitchBadge>{isDemoMaker(listing.sellerId) ? <StitchBadge tone="neutral">{demoBadgeLabel}</StitchBadge> : <StitchBadge tone="primary">검증 우수</StitchBadge>}</span>
      </Link>
      <div>
        <p className="funding-campaign-maker">{listing.idea?.category} · {listing.idea?.creator}</p>
        <h2><Link href={`/marketplace/${listing.id}`}>{listing.idea?.title ?? "판매 프로젝트"}</Link></h2>
        <p>{listing.stage} · {saleTypeLabels[listing.saleType]}</p>
        <div className="funding-campaign-numbers"><span>{listing.saleType === "timed" ? `최저가 ${won(listing.reservePrice)}` : won(listing.askingPrice)}</span><b>제안 {listing.offers}건</b></div>
      </div>
    </article>)}</div> : <div className="empty stitch-empty-state"><Store size={27} aria-hidden="true" /><h2>판매 중인 프로젝트가 없습니다</h2></div>}
  </section>;
}

export function MarketCreateForm({ideaId}: {ideaId: string}) {
  const router = useRouter();
  const [saleType, setSaleType] = useState<SaleType>("best_offer");
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const list = (name: string) => String(form.get(name) ?? "").split(",").map(item => item.trim()).filter(Boolean);
    setSaving(true);
    try {
      const data = await send<{id: string}>("/api/market", "POST", {
        idea_id: ideaId, sale_type: saleType, stage: form.get("stage"), business_model: form.get("businessModel"), progress: form.get("progress"),
        asking_price: saleType === "timed" ? undefined : Number(form.get("price")), reserve_price: saleType === "timed" ? Number(form.get("price")) : undefined,
        offer_deadline: saleType === "timed" ? form.get("deadline") : undefined, included_assets: list("included"), excluded_assets: list("excluded"),
      });
      toast.success("판매를 등록했어요.");
      router.push(`/marketplace/${data.id}`);
    } catch (error) { toastError(error, "등록하지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <section className="funding-apply" aria-labelledby="market-new-title">
    <Link className="back" href="/marketplace"><ArrowLeft size={15} /> 거래소</Link>
    <h1 id="market-new-title">프로젝트 판매 등록</h1>
    <MockNotice><b>시연용 · 실제 거래 없음</b> 판매 등록은 검증 우수 배지가 있는 자신의 공개 아이디어만 가능하며, 펀딩 모집 중에는 등록할 수 없습니다.</MockNotice>
    <form className="form" onSubmit={submit}>
      <fieldset className="funding-methods"><legend>판매 방식</legend>
        {(Object.keys(saleTypeLabels) as SaleType[]).map(type => <label key={type} className="check-label">
          <input type="radio" name="saleType" checked={saleType === type} onChange={() => setSaleType(type)} />{saleTypeLabels[type]}</label>)}
      </fieldset>
      <label>{saleType === "timed" ? "최저 수락 가격 (원)" : saleType === "buy_now" ? "즉시 구매 가격 (원)" : "희망 가격 (원)"}
        <input name="price" type="number" min={1} required defaultValue={8000000} /></label>
      {saleType === "timed" && <label>제안 마감일<input name="deadline" type="date" required /></label>}
      <label>프로젝트 단계<input name="stage" required minLength={2} maxLength={40} placeholder="예: 작동 시제품" /></label>
      <label>수익 모델<textarea name="businessModel" required minLength={5} maxLength={1000} /></label>
      <label>진행 상황<textarea name="progress" required minLength={5} maxLength={1000} /></label>
      <label>양도에 포함되는 자산 (쉼표로 구분)<input name="included" required defaultValue="사업계획서, 시장 조사, 프로토타입, 브랜드 자산" /></label>
      <label>양도에서 제외되는 항목 (쉼표로 구분)<input name="excluded" defaultValue="특허, 기존 법인" /></label>
      <button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "등록하는 중" : "판매 등록"}</button>
    </form>
  </section>;
}

type ListingResponse = {listing: Listing; viewer: {signedIn: boolean; id: string | null; isSeller: boolean; dataRoom: boolean};
  offers: Offer[]; access: AccessRequest[]; deal: Deal | null};

export function MarketListingView({id}: {id: string}) {
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);
  const remote = useRemote<ListingResponse>(`/api/market/${id}`, revision);
  const [busy, setBusy] = useState(false);
  if (!remote) return <Loading label="판매 프로젝트를 불러오고 있어요" />;
  if (!remote.data) return <Failure title={remote.status === 404 ? "판매 프로젝트를 찾을 수 없어요" : "불러오지 못했습니다"} message={remote.error} />;
  const {listing, viewer, offers, access, deal} = remote.data;
  const mine = offers.find(offer => offer.buyerId === viewer.id && offer.status === "pending");
  const myAccess = access.find(request => request.buyerId === viewer.id);
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try { await action(); toast.success(success); reload(); }
    catch (error) { toastError(error, "처리하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <>
    <Link className="back" href="/marketplace"><ArrowLeft size={15} /> 거래소</Link>
    <div className="funding-detail">
      <article className="funding-detail-story">
        <StitchImage className="funding-detail-image" src={listing.idea?.image || fallbackImage} alt="" />
        <header>
          <span><StitchBadge tone={listing.status === "active" ? "tertiary" : "neutral"}>{listingStatusLabels[listing.status]}</StitchBadge> <StitchBadge>{saleTypeLabels[listing.saleType]}</StitchBadge></span>
          <h1>{listing.idea?.title ?? "판매 프로젝트"}</h1>
          <p className="funding-detail-summary">{listing.idea?.summary}</p>
        </header>
        <IdeaEvidence idea={listing.idea} demo={isDemoMaker(listing.sellerId)} />
        <section><h2>프로젝트 단계</h2><p>{listing.stage}</p></section>
        <section><h2>수익 모델</h2><p className="funding-prewrap">{listing.businessModel}</p></section>
        <section><h2>진행 상황</h2><p className="funding-prewrap">{listing.progress}</p></section>
        <section aria-labelledby="assets-title"><h2 id="assets-title"><FileLock2 size={18} aria-hidden="true" /> 양도 범위와 데이터룸</h2>
          <ul className="market-assets">{listing.includedAssets.map(asset => <li key={asset}><Check size={14} aria-hidden="true" /> {asset}
            <small>{viewer.dataRoom ? " · 열람 가능 (모의 자료)" : " · 데이터룸 승인 후 열람"}</small></li>)}</ul>
          {listing.excludedAssets.length > 0 && <p className="funding-muted">제외: {listing.excludedAssets.join(", ")}</p>}
          {!viewer.isSeller && viewer.signedIn && listing.status === "active" && (myAccess
            ? <p className="funding-muted">데이터룸 요청: {myAccess.status === "approved" ? "승인됨" : myAccess.status === "rejected" ? "거절됨" : "판매자 확인 대기"}</p>
            : <button type="button" className="stitch-button" data-shape="pill" disabled={busy}
                onClick={() => void run(() => send(`/api/market/${id}/access`, "POST", {}), "데이터룸 열람을 요청했어요.")}>데이터룸 열람 요청</button>)}
        </section>
        {deal && <DealTracker deal={deal} viewerId={viewer.id} busy={busy}
          onAdvance={() => void run(() => send(`/api/market/deals/${deal.id}`, "POST", {}), "다음 단계로 진행했어요.")} />}
      </article>
      <aside className="funding-detail-aside" aria-label="거래">
        <MockNotice><b>시연용 · 실제 거래 없음</b></MockNotice>
        <dl className="market-price">
          <div><dt>{listing.saleType === "timed" ? "최저 수락 가격" : listing.saleType === "buy_now" ? "즉시 구매 가격" : "희망 가격"}</dt>
            <dd>{won(listing.saleType === "timed" ? listing.reservePrice : listing.askingPrice)}</dd></div>
          {listing.offerDeadline && <div><dt>제안 마감</dt><dd>{listing.offerDeadline}</dd></div>}
          <div><dt>받은 제안</dt><dd>{listing.offers}건{listing.topOffer ? ` · 최고 ${won(listing.topOffer)}` : ""}</dd></div>
        </dl>
        {viewer.isSeller ? <SellerPanel id={id} listing={listing} offers={offers} access={access} busy={busy} run={run} />
          : !viewer.signedIn ? <Link className="stitch-button full" data-tone="primary" data-shape="pill" href={`/auth/login?next=/marketplace/${id}`}>로그인하고 제안하기</Link>
          : listing.status !== "active" ? <p className="funding-muted">{listingStatusLabels[listing.status]} 상태라 새 제안을 받지 않습니다.</p>
          : mine ? <div className="market-my-offer"><b>내 제안 {won(mine.price)}</b><small>판매자 검토 대기</small>
              <button type="button" className="stitch-button" data-shape="pill" disabled={busy}
                onClick={() => void run(() => send(`/api/market/${id}/offers`, "PATCH", {offerId: mine.id, action: "withdraw"}), "제안을 철회했어요.")}>제안 철회</button></div>
          : <OfferForm listing={listing} onDone={reload} />}
        {!viewer.isSeller && offers.filter(offer => offer.buyerId === viewer.id && offer.status !== "pending").map(offer =>
          <p key={offer.id} className="funding-muted">내 이전 제안 {won(offer.price)} · {offer.status === "accepted" ? "수락됨" : offer.status === "rejected" ? "거절됨" : "철회함"}</p>)}
      </aside>
    </div>
  </>;
}

function SellerPanel({id, listing, offers, access, busy, run}: {id: string; listing: Listing; offers: Offer[]; access: AccessRequest[]; busy: boolean;
  run: (action: () => Promise<unknown>, success: string) => Promise<void>}) {
  const router = useRouter();
  return <section className="market-seller" aria-label="판매자 관리">
    <h2>받은 제안 {offers.length}건</h2>
    {offers.length ? <ul>{offers.map(offer => <li key={offer.id}>
      <b>{won(offer.price)}</b> <small>{offer.buyerName} · {offer.organization} · {offer.kind === "buy_now" ? "즉시 구매" : "제안"}</small>
      <p>{offer.purpose} — {offer.message}</p>
      <small>요청 자산: {offer.requestedAssets.join(", ") || "—"}{offer.conditions ? ` · 조건: ${offer.conditions}` : ""}</small>
      {offer.status === "pending" && listing.status === "active" ? <span className="funding-version-actions">
        <button type="button" className="stitch-button" data-tone="primary" data-shape="pill" disabled={busy}
          onClick={() => { if (window.confirm(`${offer.buyerName}님의 ${won(offer.price)} 제안을 수락할까요? 다른 대기 중인 제안은 모두 거절됩니다.`))
            void run(() => send(`/api/market/${id}/offers`, "PATCH", {offerId: offer.id, action: "accept"}), "제안을 수락했어요. 양도 절차를 시작합니다."); }}>수락</button>
        <button type="button" className="stitch-button" data-shape="pill" disabled={busy}
          onClick={() => void run(() => send(`/api/market/${id}/offers`, "PATCH", {offerId: offer.id, action: "reject"}), "제안을 거절했어요.")}>거절</button>
      </span> : <small>{offer.status === "accepted" ? "수락됨" : offer.status === "rejected" ? "거절됨" : offer.status === "withdrawn" ? "구매자가 철회함" : ""}</small>}
    </li>)}</ul> : <p className="funding-muted">아직 받은 제안이 없습니다.</p>}
    <h2>데이터룸 요청 {access.length}건</h2>
    {access.length ? <ul>{access.map(request => <li key={request.id}>{request.buyerName} · {request.status === "pending" ? "대기" : request.status === "approved" ? "승인" : "거절"}
      {request.status === "pending" && <span className="funding-version-actions">
        <button type="button" className="stitch-button" data-shape="pill" disabled={busy}
          onClick={() => void run(() => send(`/api/market/${id}/access`, "PATCH", {requestId: request.id, approve: true}), "열람을 승인했어요.")}>승인</button>
        <button type="button" className="stitch-button" data-shape="pill" disabled={busy}
          onClick={() => void run(() => send(`/api/market/${id}/access`, "PATCH", {requestId: request.id, approve: false}), "열람을 거절했어요.")}>거절</button>
      </span>}</li>)}</ul> : <p className="funding-muted">열람 요청이 없습니다.</p>}
    {listing.status === "active" && <button type="button" className="stitch-button full" data-shape="pill" disabled={busy}
      onClick={() => { if (window.confirm("판매를 철회할까요? 대기 중인 제안은 모두 거절됩니다."))
        void run(() => send(`/api/market/${id}`, "DELETE"), "판매를 철회했어요.").then(() => router.push("/marketplace")); }}>판매 철회</button>}
  </section>;
}

function OfferForm({listing, onDone}: {listing: Listing; onDone: () => void}) {
  const [saving, setSaving] = useState(false);
  const requestId = useRef("");
  const fixed = listing.saleType === "buy_now";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!requestId.current) requestId.current = crypto.randomUUID();
    setSaving(true);
    try {
      await send(`/api/market/${listing.id}/offers`, "POST", {
        requestId: requestId.current, price: fixed ? listing.askingPrice : Number(form.get("price")), organization: form.get("organization"),
        purpose: form.get("purpose"), intended_use: form.get("intendedUse"), requested_assets: form.getAll("assets"),
        conditions: form.get("conditions") ?? "", message: form.get("message"),
      });
      toast.success(fixed ? "즉시 구매 의사를 보냈어요." : "제안을 보냈어요.");
      requestId.current = "";
      onDone();
    } catch (error) {
      toastError(error, "제안하지 못했습니다.");
      if (!(error instanceof TypeError)) requestId.current = "";
    } finally { setSaving(false); }
  }
  return <form className="form market-offer-form" onSubmit={submit}>
    <h2>{fixed ? "즉시 구매 의사" : "가격 제안"}</h2>
    {fixed ? <p className="funding-muted">고정 가격 {won(listing.askingPrice)}</p>
      : <label>제안 금액 (원)<input name="price" type="number" min={listing.reservePrice ?? 1} required defaultValue={listing.askingPrice ?? listing.reservePrice ?? undefined} /></label>}
    <label>소속<input name="organization" required maxLength={80} /></label>
    <label>인수 목적<input name="purpose" required minLength={2} maxLength={200} placeholder="예: 직접 사업화" /></label>
    <label>활용 계획<textarea name="intendedUse" required minLength={5} maxLength={1000} /></label>
    <fieldset className="funding-methods"><legend>넘겨받고 싶은 자산</legend>
      {listing.includedAssets.map(asset => <label key={asset} className="check-label"><input type="checkbox" name="assets" value={asset} defaultChecked />{asset}</label>)}
    </fieldset>
    <label>조건 (선택)<input name="conditions" maxLength={1000} /></label>
    <label>판매자에게 메시지<textarea name="message" required minLength={10} maxLength={1000} /></label>
    <button type="submit" className="stitch-button full" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "보내는 중" : fixed ? "즉시 구매 의사 보내기" : "제안 보내기"}</button>
  </form>;
}

function DealTracker({deal, viewerId, busy, onAdvance}: {deal: Deal; viewerId: string | null; busy: boolean; onAdvance: () => void}) {
  const index = dealSteps.findIndex(step => step.status === deal.status);
  const next = dealSteps[index + 1];
  const role = viewerId === deal.sellerId ? "seller" : viewerId === deal.buyerId ? "buyer" : null;
  return <section className="market-deal" aria-labelledby="deal-title">
    <h2 id="deal-title"><Handshake size={18} aria-hidden="true" /> 모의 양도 진행 · {won(deal.price)}</h2>
    <ol>{dealSteps.map((step, position) => <li key={step.status} data-done={position <= index || undefined} aria-current={position === index ? "step" : undefined}>{step.label}</li>)}</ol>
    {next && role === next.party ? <button type="button" className="stitch-button" data-tone="primary" data-shape="pill" disabled={busy} onClick={onAdvance}>
      {next.status === "completed" ? "인수 확인하고 양도 완료" : `${next.label}(으)로 진행`}</button>
      : next ? <p className="funding-muted">다음 단계는 {next.party === "seller" ? "판매자" : "구매자"}가 진행합니다.</p>
      : <p className="funding-muted">양도가 완료됐습니다. (모의: 실제 권리 이전 없음)</p>}
  </section>;
}

// Investor Connect -------------------------------------------------------------

type ProjectsResponse = {projects: InvestorProject[]; eligible: {id: string; title: string}[]; signedIn: boolean};

export function InvestorCatalog() {
  const remote = useRemote<ProjectsResponse>("/api/investor-projects", 0);
  if (!remote) return <Loading label="투자 연결을 불러오고 있어요" />;
  if (!remote.data) return <Failure title="투자 연결을 불러오지 못했습니다" message={remote.error} />;
  const {projects, eligible, signedIn} = remote.data;
  return <section className="funding-catalog" aria-labelledby="investors-title">
    <header className="funding-catalog-head">
      <MockNotice><b>시연용 · 실제 투자 없음</b> 프로젝트에 관심을 남기는 과정을 체험할 수 있어요. 실제 투자나 계약은 없어요.</MockNotice>
      <h1 id="investors-title">투자 연결</h1>
      <p>커뮤니티 검증을 통과한 프로젝트와 투자 관심을 연결합니다. 투자자는 검증 결과를 보고 미팅을 요청합니다.</p>
      {signedIn && (eligible.length ? <div className="market-eligible">투자자에게 소개할 수 있는 내 아이디어: {eligible.map(idea =>
        <Link key={idea.id} className="stitch-button" data-shape="pill" href={`/investors/new/${idea.id}`}>{idea.title} <ArrowRight size={14} aria-hidden="true" /></Link>)}</div>
        : <p className="funding-muted">검증 우수 배지를 받은 내 공개 아이디어가 생기면 여기에서 투자자에게 소개할 수 있습니다.</p>)}
    </header>
    {projects.length ? <div className="funding-grid">{projects.map(project => <article key={project.id} className="funding-campaign-card">
      <Link href={`/investors/${project.id}`} className="funding-campaign-cover" aria-label={project.idea?.title ?? "프로젝트"}>
        <StitchImage src={project.idea?.image || fallbackImage} alt="" />
        <span><StitchBadge tone="tertiary">{project.investmentStage}</StitchBadge>{isDemoMaker(project.ownerId) ? <StitchBadge tone="neutral">{demoBadgeLabel}</StitchBadge> : <StitchBadge tone="primary">검증 우수</StitchBadge>}</span>
      </Link>
      <div>
        <p className="funding-campaign-maker">{project.idea?.category} · 팀 {project.teamSize}명</p>
        <h2><Link href={`/investors/${project.id}`}>{project.idea?.title ?? "프로젝트"}</Link></h2>
        <p>{project.market}</p>
        <div className="funding-campaign-numbers"><span>희망 {won(project.desiredAmount)}</span><b>관심 {project.interests}건</b></div>
      </div>
    </article>)}</div> : <div className="empty stitch-empty-state"><Handshake size={27} aria-hidden="true" /><h2>소개 중인 프로젝트가 없습니다</h2></div>}
  </section>;
}

export function InvestorProjectForm({ideaId}: {ideaId: string | null}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  if (!ideaId) return <Failure title="소개할 아이디어를 선택해주세요" message="투자 연결 목록에서 내 검증 우수 아이디어를 고르세요." />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const data = await send<{id: string}>("/api/investor-projects", "POST", {idea_id: ideaId, investment_stage: form.get("stage"),
        desired_amount: Number(form.get("amount")), team_size: Number(form.get("teamSize")), market: form.get("market"),
        business_model: form.get("businessModel"), progress: form.get("progress"), team: form.get("team"), use_of_funds: form.get("useOfFunds")});
      toast.success("투자자에게 프로젝트를 소개했어요.");
      router.push(`/investors/${data.id}`);
    } catch (error) { toastError(error, "등록하지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <section className="funding-apply" aria-labelledby="investor-new-title">
    <Link className="back" href="/investors"><ArrowLeft size={15} /> 투자 연결</Link>
    <h1 id="investor-new-title">투자자에게 프로젝트 소개</h1>
    <MockNotice><b>시연용 · 실제 투자 없음</b> 지분 제공이나 투자 계약을 약속하는 기능이 아닙니다.</MockNotice>
    <form className="form" onSubmit={submit}>
      <label>투자 단계<select name="stage">{investmentStages.map(stage => <option key={stage}>{stage}</option>)}</select></label>
      <label>희망 금액 (원)<input name="amount" type="number" min={1000000} required defaultValue={150000000} /></label>
      <label>팀 규모 (명)<input name="teamSize" type="number" min={1} max={500} required defaultValue={3} /></label>
      <label>시장과 고객<textarea name="market" required minLength={5} maxLength={1000} /></label>
      <label>수익 모델<textarea name="businessModel" required minLength={5} maxLength={1000} /></label>
      <label>진행 상황<textarea name="progress" required minLength={5} maxLength={1000} /></label>
      <label>팀 소개<textarea name="team" required minLength={5} maxLength={1000} /></label>
      <label>자금 사용 계획<textarea name="useOfFunds" required minLength={5} maxLength={1000} /></label>
      <button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "등록하는 중" : "소개하기"}</button>
    </form>
  </section>;
}

type ProjectResponse = {project: InvestorProject; viewer: {signedIn: boolean; id: string | null; isOwner: boolean}; interests: Interest[]};

export function InvestorProjectView({id}: {id: string}) {
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);
  const remote = useRemote<ProjectResponse>(`/api/investor-projects/${id}`, revision);
  const [busy, setBusy] = useState(false);
  if (!remote) return <Loading label="프로젝트를 불러오고 있어요" />;
  if (!remote.data) return <Failure title={remote.status === 404 ? "프로젝트를 찾을 수 없어요" : "불러오지 못했습니다"} message={remote.error} />;
  const {project, viewer, interests} = remote.data;
  const mine = interests.find(interest => interest.investorId === viewer.id);
  async function respond(interest: Interest, meeting: boolean) {
    const reply = window.prompt(meeting ? "미팅 요청 답장을 적어주세요." : "정중한 거절 답장을 적어주세요.");
    if (!reply || reply.trim().length < 2) return;
    setBusy(true);
    try { await send(`/api/investor-projects/${id}/interests`, "PATCH", {interestId: interest.id, meeting, reply}); toast.success("답장을 보냈어요."); reload(); }
    catch (error) { toastError(error, "답장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function close() {
    if (!window.confirm("소개를 종료할까요? 목록에서 내려가고 새 관심을 받지 않습니다.")) return;
    setBusy(true);
    try {
      await send(`/api/investor-projects/${id}`, "PATCH", {investment_stage: project.investmentStage, desired_amount: project.desiredAmount, team_size: project.teamSize,
        market: project.market, business_model: project.businessModel, progress: project.progress, team: project.team, use_of_funds: project.useOfFunds, status: "closed"});
      toast.success("소개를 종료했어요."); reload();
    } catch (error) { toastError(error, "종료하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <>
    <Link className="back" href="/investors"><ArrowLeft size={15} /> 투자 연결</Link>
    <div className="funding-detail">
      <article className="funding-detail-story">
        <StitchImage className="funding-detail-image" src={project.idea?.image || fallbackImage} alt="" />
        <header>
          <span><StitchBadge tone="tertiary">{project.investmentStage}</StitchBadge>{project.status === "closed" && <> <StitchBadge>소개 종료</StitchBadge></>}</span>
          <h1>{project.idea?.title ?? "프로젝트"}</h1>
          <p className="funding-detail-summary">{project.idea?.summary}</p>
        </header>
        <IdeaEvidence idea={project.idea} demo={isDemoMaker(project.ownerId)} />
        {([["시장과 고객", project.market], ["수익 모델", project.businessModel], ["진행 상황", project.progress], ["팀", project.team], ["자금 사용 계획", project.useOfFunds]] as const)
          .map(([title, body]) => <section key={title}><h2>{title}</h2><p className="funding-prewrap">{body}</p></section>)}
      </article>
      <aside className="funding-detail-aside" aria-label="투자 관심">
        <MockNotice><b>시연용 · 실제 투자 없음</b></MockNotice>
        <dl className="market-price">
          <div><dt>희망 금액</dt><dd>{won(project.desiredAmount)}</dd></div>
          <div><dt>팀 규모</dt><dd>{project.teamSize}명</dd></div>
          <div><dt>받은 관심</dt><dd>{project.interests}건</dd></div>
        </dl>
        {viewer.isOwner ? <section className="market-seller" aria-label="받은 관심">
          <h2>받은 관심 {interests.length}건</h2>
          {interests.length ? <ul>{interests.map(interest => <li key={interest.id}>
            <b>{interest.investorName} · {interest.organization}</b>{interest.amount ? <small> · 관심 금액 {won(interest.amount)}</small> : null}
            <p>{interest.message}</p>
            {interest.status === "sent" ? <span className="funding-version-actions">
              <button type="button" className="stitch-button" data-tone="primary" data-shape="pill" disabled={busy} onClick={() => void respond(interest, true)}>미팅 요청</button>
              <button type="button" className="stitch-button" data-shape="pill" disabled={busy} onClick={() => void respond(interest, false)}>거절</button>
            </span> : <small>{interest.status === "meeting_requested" ? "미팅 요청함" : "거절함"} · {interest.reply}</small>}
          </li>)}</ul> : <p className="funding-muted">아직 받은 관심이 없습니다.</p>}
          {project.status === "open" && <button type="button" className="stitch-button full" data-shape="pill" disabled={busy} onClick={() => void close()}>소개 종료</button>}
        </section>
          : !viewer.signedIn ? <Link className="stitch-button full" data-tone="primary" data-shape="pill" href={`/auth/login?next=/investors/${id}`}>로그인하고 관심 보내기</Link>
          : mine ? <div className="market-my-offer"><b>보낸 관심 · {mine.organization}</b>
              <small>{mine.status === "sent" ? "창작자 답장 대기" : mine.status === "meeting_requested" ? `미팅 요청을 받았어요: ${mine.reply}` : `거절됨: ${mine.reply}`}</small></div>
          : project.status === "open" ? <InterestForm id={id} onDone={reload} /> : <p className="funding-muted">소개가 종료된 프로젝트입니다.</p>}
      </aside>
    </div>
  </>;
}

function InterestForm({id, onDone}: {id: string; onDone: () => void}) {
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await send(`/api/investor-projects/${id}/interests`, "POST", {organization: form.get("organization"),
        amount: form.get("amount") ? Number(form.get("amount")) : "", message: form.get("message")});
      toast.success("관심을 보냈어요."); onDone();
    } catch (error) { toastError(error, "보내지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <form className="form market-offer-form" onSubmit={submit}>
    <h2>투자 관심 보내기</h2>
    <label>소속<input name="organization" required maxLength={80} /></label>
    <label>관심 금액 (원, 선택)<input name="amount" type="number" min={1} /></label>
    <label>창작자에게 메시지<textarea name="message" required minLength={10} maxLength={1000} /></label>
    <button type="submit" className="stitch-button full" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "보내는 중" : "관심 보내기"}</button>
  </form>;
}
