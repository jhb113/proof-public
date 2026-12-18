"use client";

import { demoBadgeLabel, isDemoMaker } from "@/lib/demo-accounts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ClipboardCheck, ExternalLink, HandHeart, History, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { StitchAvatar, StitchBadge, StitchImage } from "@/components/stitch-ui";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import {
  MP_WON, daysLeft, earliestDeliveryDate, fundingEventLabels, maxMpFor, fundingPhase, fundingStatusLabels, mockPaymentMethods, validateFundingApplication,
  type FundingCampaign, type FundingEvent, type FundingPledge, type FundingReward, type MockPaymentMethod, type ReviewDecision,
} from "@/lib/funding/types";
import type { CommunityValidation } from "@/lib/ideas/community-validation";
import { tierLabel } from "@/lib/terms";
import "./funding.css";

const money = (n: number) => n.toLocaleString("ko-KR");
const percent = (raised: number, goal: number) => goal > 0 ? Math.floor(raised * 100 / goal) : 0;
const dateText = (value: string | null) => value ? new Date(value).toLocaleDateString("ko-KR", {year: "numeric", month: "long", day: "numeric"}) : "—";
const fallbackImage = "/project-fallback.svg";

type DetailResponse = {campaign: FundingCampaign; viewer: {signedIn: boolean; isCreator: boolean; isOperator: boolean; emailConfirmed: boolean};
  history: FundingEvent[] | null; myPledges: FundingPledge[];
  validation?: CommunityValidation | null; highlights?: ReviewHighlight[]; usableMp?: number; mpRate?: number; tier?: string | null};
type ReviewHighlight = {id: string; author: string; purchase: string; good: string; improve: string; helpfulCount: number};

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null) as (T & {error?: string}) | null;
  if (!response.ok || !body) throw Object.assign(new Error(body?.error || "서버 응답을 확인할 수 없습니다."), {status: response.status});
  return body;
}
async function send<T>(url: string, method: "POST" | "PATCH", payload: unknown) {
  return readJson<T>(await fetch(url, {method, headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)}));
}

function useRemote<T>(url: string | null, revision: number) {
  const [state, setState] = useState<{key: string; data?: T; error?: string; status?: number} | null>(null);
  const key = url + "#" + revision;
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    void fetch(url, {cache: "no-store", signal: abort.signal}).then(readJson<T>).then(data => {
      if (!abort.signal.aborted) setState({key, data});
    }).catch((error: Error & {status?: number}) => {
      if (!abort.signal.aborted) setState({key, error: error.message || "불러오지 못했습니다.", status: error.status});
    });
    return () => abort.abort();
  }, [url, key]);
  return state?.key === key ? state : null;
}

function DemoNotice({compact = false}: {compact?: boolean}) {
  return <p className="funding-demo-note" role="note"><ShieldCheck size={16} aria-hidden="true" />
    <span><b>시연용 · 실제 결제 없음</b>{compact ? "" : " 카드번호·계좌 등 결제정보를 받지 않고, 승인·송금·배송이 일어나지 않는 모의 후원입니다."}</span></p>;
}

function StatusBadge({campaign}: {campaign: Pick<FundingCampaign, "status" | "endsAt" | "raised" | "goalAmount">}) {
  const phase = fundingPhase(campaign);
  return <StitchBadge tone={phase.key === "recruiting" ? "tertiary" : phase.key === "approved" ? "primary" : "neutral"}>{phase.label}</StitchBadge>;
}

function Meter({campaign}: {campaign: FundingCampaign}) {
  const value = percent(campaign.raised, campaign.goalAmount);
  const left = daysLeft(campaign.endsAt);
  return <div className="funding-meter">
    <p><strong>{money(campaign.raised)}원</strong><span>{value}% · 목표 {money(campaign.goalAmount)}원</span></p>
    <Progress value={Math.min(100, value)} aria-label="모의 후원 달성률" className="fund-progress" />
    <dl><div><dt>후원자</dt><dd>{campaign.backers}명</dd></div>
      <div><dt>남은 기간</dt><dd>{left === null ? `${campaign.durationDays}일 (발행 후)` : `${left}일`}</dd></div></dl>
  </div>;
}

function LoginLink({next, children}: {next: string; children: React.ReactNode}) {
  return <Link className="stitch-button" data-tone="primary" data-shape="pill" href={"/auth/login?next=" + encodeURIComponent(next)}>{children}</Link>;
}

export function FundingCatalog() {
  const backend = useIdeaBackend();
  const remote = useRemote<{campaigns: FundingCampaign[]; ready?: boolean; configured?: boolean}>("/api/funding", 0);
  const applyHref = "/funding/apply";
  const apply = backend.user
    ? <Link className="stitch-button" data-shape="pill" href={applyHref}>펀딩 신청하기 <ArrowRight size={16} aria-hidden="true" /></Link>
    : <LoginLink next={applyHref}>로그인하고 펀딩 신청 <ArrowRight size={16} aria-hidden="true" /></LoginLink>;
  return <>
    <section className="funding-catalog-head" aria-labelledby="funding-catalog-title">
      <div><StitchBadge tone="primary">시연용 · 실제 결제 없음</StitchBadge>
        <h1 id="funding-catalog-title">리워드 펀딩</h1>
        <p>공개 아이디어를 바탕으로 신청하고, 운영자 심사를 통과한 프로젝트만 발행됩니다. 검증 배지가 없어도 신청할 수 있으며, 원본 아이디어의 커뮤니티 평가는 펀딩 페이지에 검증 리포트로 함께 공개됩니다.</p></div>
      {apply}
    </section>
    {!remote ? <div className="proof-skeleton" role="status"><span>펀딩을 불러오고 있어요</span><div aria-hidden="true" /></div>
      : remote.error ? <div className="stitch-unavailable" role="alert"><div><h2>펀딩 목록을 불러오지 못했습니다</h2><p>{remote.error}</p></div></div>
      : remote.data?.configured === false || remote.data?.ready === false
        ? <section className="stitch-unavailable" aria-labelledby="funding-pending-title"><div className="stitch-unavailable-icon"><HandHeart aria-hidden="true" size={25} /></div>
          <div><h2 id="funding-pending-title">펀딩</h2><p>공개된 펀딩이 없습니다. 신청과 모의 후원은 준비 중입니다.</p></div></section>
      : remote.data?.campaigns.length
        ? <div className="funding-campaign-grid">{remote.data.campaigns.map(campaign => <FundingCard key={campaign.id} campaign={campaign} />)}</div>
        : <div className="empty stitch-empty-state"><HandHeart size={27} aria-hidden="true" /><h2>공개된 펀딩이 아직 없습니다</h2>
          <p>공개한 아이디어가 있다면 실행 계획과 결과물 자료를 준비해 펀딩을 신청해 보세요.</p>{apply}</div>}
  </>;
}

function FundingCard({campaign}: {campaign: FundingCampaign}) {
  const value = percent(campaign.raised, campaign.goalAmount);
  const left = daysLeft(campaign.endsAt);
  const minimum = campaign.rewards.length ? Math.min(...campaign.rewards.map(reward => reward.price)) : null;
  return <article className="funding-campaign-card">
    <Link href={`/funding/${campaign.id}`} className="funding-campaign-cover" aria-label={campaign.title}>
      <StitchImage src={campaign.idea?.image || fallbackImage} alt="" />
      <span><StatusBadge campaign={campaign} />{left !== null && left > 0 && <StitchBadge>D-{left}</StitchBadge>}{campaign.idea?.validated && (isDemoMaker(campaign.creatorId) ? <StitchBadge tone="neutral">{demoBadgeLabel}</StitchBadge> : <StitchBadge tone="primary">검증 우수</StitchBadge>)}</span>
    </Link>
    <div>
      <p className="funding-campaign-maker">{campaign.idea?.category ?? "펀딩"} · {campaign.creator}</p>
      <h2><Link href={`/funding/${campaign.id}`}>{campaign.title}</Link></h2>
      <p>{campaign.summary}</p>
      {minimum !== null && <p className="funding-entry-price">리워드 <strong>{money(minimum)}원부터</strong></p>}
      <Progress value={Math.min(100, value)} aria-label={campaign.title + " 달성률"} className="fund-progress" />
      <p className="funding-campaign-numbers"><b>{value}%</b><span>{money(campaign.raised)}원 · {campaign.backers}명</span></p>
    </div>
  </article>;
}

export function FundingCampaignView({id}: {id: string}) {
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const remote = useRemote<DetailResponse>(`/api/funding/${id}`, revision);
  const [checkout, setCheckout] = useState<{reward: FundingReward | null} | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => setRevision(value => value + 1);
  if (!remote) return <div className="proof-skeleton" role="status"><span>펀딩을 불러오고 있어요</span><div aria-hidden="true" /></div>;
  if (remote.error || !remote.data) return <div className="empty stitch-empty-state"><HandHeart size={27} aria-hidden="true" />
    <h2>{remote.status === 404 ? "펀딩을 찾을 수 없어요" : "펀딩을 불러오지 못했습니다"}</h2><p>{remote.error}</p>
    <Link className="stitch-button" data-shape="pill" href="/funding">펀딩 둘러보기</Link></div>;
  const {campaign, viewer, history, myPledges, validation, highlights, usableMp, mpRate, tier} = remote.data;
  const phase = fundingPhase(campaign);
  const lastOperatorNote = [...(history ?? [])].reverse().find(event => event.actorRole === "operator" && event.note);
  const canBack = phase.open && viewer.signedIn && !viewer.isCreator;
  const editable = viewer.isCreator && ["submitted", "changes_requested", "approved"].includes(campaign.status);

  async function act(action: "withdraw" | "publish") {
    const question = action === "publish"
      ? "지금 펀딩을 발행할까요? 발행 시점부터 모집 기간이 시작되고, 리워드와 계획은 더 이상 수정할 수 없습니다."
      : "펀딩 신청을 철회할까요? 철회 기록은 남고, 같은 아이디어로 새로 신청할 수 있습니다.";
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await send(`/api/funding/${id}`, "PATCH", {action, revision: campaign.revision});
      toast.success(action === "publish" ? "펀딩을 발행했어요. 이제 모의 후원을 받을 수 있습니다." : "펀딩 신청을 철회했어요.");
      reload();
    } catch (error) { toast.error(error instanceof Error ? error.message : "요청을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function cancelPledge(pledge: FundingPledge) {
    if (!window.confirm(`${money(pledge.amount)}원 모의 후원 예약을 취소할까요?`)) return;
    setBusy(true);
    try {
      await send(`/api/funding/${id}/pledges`, "PATCH", {pledgeId: pledge.id});
      toast.success("모의 후원 예약을 취소했어요.");
      reload();
    } catch (error) { toast.error(error instanceof Error ? error.message : "취소하지 못했습니다."); }
    finally { setBusy(false); }
  }

  return <>
    <Link className="back" href={viewer.isOperator && campaign.status === "submitted" ? "/admin/funding" : "/funding"}><ArrowLeft size={15} /> {viewer.isOperator && campaign.status === "submitted" ? "심사 목록" : "펀딩 둘러보기"}</Link>
    {campaign.status !== "published" && <section className="funding-status-banner" data-status={campaign.status} aria-label="신청 상태">
      <ClipboardCheck size={20} aria-hidden="true" />
      <div><b>{fundingStatusLabels[campaign.status]}</b>
        <p>{campaign.status === "submitted" ? "운영자의 기본 적정성 심사를 기다리고 있습니다. 공개 목록에는 아직 표시되지 않습니다."
          : campaign.status === "approved" ? "운영자 승인을 받았습니다. 발행하면 모집이 시작됩니다."
          : campaign.status === "changes_requested" ? "운영자 의견을 반영해 신청서를 보완한 뒤 다시 제출해주세요."
          : campaign.status === "rejected" ? "이 신청은 반려됐습니다. 반려 기록은 보존됩니다."
          : "신청을 철회했습니다."}</p>
        {lastOperatorNote && <blockquote><span>운영자 의견</span>{lastOperatorNote.note}</blockquote>}
      </div>
    </section>}
    <div className="funding-detail">
      <article className="funding-detail-story">
        <StitchImage className="funding-detail-image" src={campaign.idea?.image || fallbackImage} alt="" />
        <header>
          <StatusBadge campaign={campaign} />
          <h1>{campaign.title}</h1>
          <p className="funding-detail-summary">{campaign.summary}</p>
          <p className="funding-campaign-maker"><StitchAvatar name={campaign.creator} /> {campaign.creator}
            {campaign.idea ? <> · <Link href={`/ideas/db-${campaign.ideaId}`}>원본 아이디어 보기</Link></> : null}</p>
        </header>
        <ValidationReport ideaId={campaign.ideaId} validation={validation ?? null} highlights={highlights ?? []} demo={isDemoMaker(campaign.creatorId)} />
        <section aria-labelledby="funding-plan-title"><h2 id="funding-plan-title">실행·제작 계획</h2><p className="funding-prewrap">{campaign.plan}</p></section>
        <section aria-labelledby="funding-schedule-title"><h2 id="funding-schedule-title">제작·리워드 제공 일정</h2><p className="funding-prewrap">{campaign.schedule}</p>
          <p className="funding-fact">최초 약속 리워드 제공 예정일 <b>{dateText(campaign.rewardDeliveryDate)}</b></p></section>
        <section aria-labelledby="funding-materials-title"><h2 id="funding-materials-title">결과물 이해 자료</h2>
          <p className="funding-muted">목업·콘셉트 이미지·영상·도면 등 창작자가 제출한 외부 자료입니다. 개념 자료와 실제 구현 결과물은 구분해서 확인해주세요.</p>
          <ul className="funding-links">{campaign.materialUrls.map(url => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer nofollow">{url} <ExternalLink size={13} aria-hidden="true" /></a></li>)}</ul>
          <p className="funding-fact">{campaign.hasWorkingPrototype
            ? <>창작자가 <b>작동하는 프로토타입 보유</b>를 신고했습니다. 증빙은 운영자 심사 대상입니다.{campaign.prototypeEvidenceUrl && <> <a href={campaign.prototypeEvidenceUrl} target="_blank" rel="noopener noreferrer nofollow">증빙 자료 <ExternalLink size={13} aria-hidden="true" /></a></>}</>
            : <>개념·목업 단계 자료로 신청했습니다. 작동하는 프로토타입은 펀딩 신청 필수 조건이 아닙니다.</>}</p>
        </section>
        {history && history.length > 0 && <section aria-labelledby="funding-history-title" className="funding-history">
          <h2 id="funding-history-title"><History size={18} aria-hidden="true" /> 신청·심사 이력</h2>
          <ol>{history.map(event => <li key={event.id}><b>{fundingEventLabels[event.action] ?? event.action}</b>
            <span>{event.actorRole === "operator" ? "운영자" : "창작자"} · {new Date(event.createdAt).toLocaleString("ko-KR")}</span>
            {event.note && <p>{event.note}</p>}</li>)}</ol>
        </section>}
      </article>
      <aside className="funding-detail-aside" aria-label="모의 후원">
        <DemoNotice compact />
        <Meter campaign={campaign} />
        {phase.key === "recruiting" && <p className="funding-muted">All-or-Nothing: 종료 시 목표에 도달하면 예약이 모의 결제로 확정되고, 미달하면 모든 예약이 취소됩니다.</p>}
        {(phase.key === "succeeded" || phase.key === "failed") && <FundingOutcome campaign={campaign} succeeded={phase.key === "succeeded"} />}
        <section className="funding-rewards" aria-labelledby="funding-rewards-title" id="funding-rewards">
          <h2 id="funding-rewards-title">리워드</h2>
          {campaign.rewards.map(reward => {
            const soldOut = reward.quantityLimit !== null && reward.reserved >= reward.quantityLimit;
            const mpLeft = reward.mpPrice && reward.mpQuantity ? reward.mpQuantity - (reward.mpExchanged ?? 0) : 0;
            return <div key={reward.id} className="funding-reward-entry">
              <button type="button" className="funding-reward-option" disabled={!canBack || soldOut} onClick={() => setCheckout({reward})}>
                <span><b>{reward.title}</b><small>{reward.description}</small>
                  {reward.quantityLimit !== null && <small>{soldOut ? "수량 마감" : `남은 수량 ${reward.quantityLimit - reward.reserved}/${reward.quantityLimit}`}</small>}</span>
                <strong>{money(reward.price)}원</strong>
              </button>
              {reward.mpPrice ? <MpRewardExchange campaignId={campaign.id} reward={reward} left={mpLeft} usableMp={usableMp ?? 0}
                disabled={!canBack || soldOut || mpLeft <= 0} onDone={reload} /> : null}
              {viewer.isCreator && phase.key !== "succeeded" && phase.key !== "failed" && ["submitted", "changes_requested", "approved", "published"].includes(campaign.status) &&
                <MpOfferForm campaignId={campaign.id} reward={reward} onDone={reload} />}
            </div>;
          })}
        </section>
        {canBack ? <button type="button" className="stitch-button full" data-shape="pill" onClick={() => setCheckout({reward: null})}>리워드 없이 응원하기</button>
          : phase.open && !viewer.signedIn ? <LoginLink next={`/funding/${id}`}>로그인하고 모의 후원하기</LoginLink>
          : <p className="funding-muted" role="note">{viewer.isCreator ? "자신의 펀딩에는 후원할 수 없습니다." : phase.open ? "" : campaign.status === "published" ? "모집이 종료되어 새 모의 후원을 받지 않습니다." : "발행 전 펀딩은 후원할 수 없습니다."}</p>}
        <p className="funding-muted">제품·서비스 리워드를 받는 모의 후원이며 지분이나 투자 수익을 제공하지 않습니다.</p>
        {myPledges.length > 0 && <section className="funding-my-pledges" aria-labelledby="my-pledges-title">
          <h2 id="my-pledges-title">내 모의 후원</h2>
          <ul>{myPledges.map(pledge => <li key={pledge.id}>
            <span><b>{pledge.rewardId ? campaign.rewards.find(reward => reward.id === pledge.rewardId)?.title ?? "리워드" : "순수 응원"}</b>
              <small>{money(pledge.amount)}원{pledge.mpUsed > 0 ? ` (포인트 ${money(pledge.mpUsed)}P 할인 -${money(pledge.mpUsed * (pledge.mpRate ?? MP_WON))}원)` : ""} · {mockPaymentMethods.find(method => method.id === pledge.paymentMethod)?.label} · {pledgeStatusText(pledge, phase.key)}</small></span>
            {pledge.status === "reserved" && phase.open && <button type="button" className="stitch-button" data-shape="pill" disabled={busy} onClick={() => void cancelPledge(pledge)}>예약 취소</button>}
          </li>)}</ul>
        </section>}
        {viewer.isCreator && <section className="funding-owner-actions" aria-label="창작자 관리">
          <h2>창작자 관리</h2>
          {campaign.status === "approved" && <button type="button" className="stitch-button full" data-tone="primary" data-shape="pill" disabled={busy} onClick={() => void act("publish")}>펀딩 발행하기</button>}
          {editable && <Link className="stitch-button full" data-shape="pill" href={`/funding/${id}/edit`}>{campaign.status === "approved" ? "수정 후 재심사 받기" : "신청서 수정·재제출"}</Link>}
          {editable && <button type="button" className="stitch-button full" data-shape="pill" disabled={busy} onClick={() => void act("withdraw")}>신청 철회</button>}
          {campaign.status === "published" && <p className="funding-muted">모집 중인 펀딩의 취소·계획 변경은 운영자 검토가 필요합니다.</p>}
        </section>}
        {viewer.isOperator && !viewer.isCreator && campaign.status === "submitted" &&
          <ReviewDecisionForm campaign={campaign} onDone={() => { reload(); router.refresh(); }} />}
        {viewer.isOperator && viewer.isCreator && campaign.status === "submitted" && <p className="funding-muted" role="note">자신이 신청한 펀딩은 다른 운영자가 심사해야 합니다.</p>}
      </aside>
    </div>
    <Dialog open={!!checkout} onOpenChange={open => { if (!open) setCheckout(null); }}>
      <DialogContent className="proof-dialog funding-checkout-dialog">
        <DialogHeader><DialogTitle>모의 후원 주문서</DialogTitle>
          <DialogDescription>{campaign.title} · 시연용 · 실제 결제 없음</DialogDescription></DialogHeader>
        {checkout && <CheckoutForm campaign={campaign} initialReward={checkout.reward} usableMp={usableMp ?? 0} mpRate={mpRate ?? MP_WON} tier={tier ?? null} onDone={() => { setCheckout(null); reload(); }} />}
      </DialogContent>
    </Dialog>
  </>;
}

/** Community evidence for the source IDEA: the differentiator backers read before pledging. */
function ValidationReport({ideaId, validation, highlights, demo}: {ideaId: string; validation: CommunityValidation | null; highlights: ReviewHighlight[]; demo: boolean}) {
  if (!validation || validation.status === "sample_excluded") return null;
  const met = validation.status === "criteria_met";
  return <section aria-labelledby="funding-validation-title" className="funding-validation-report" data-met={met}>
    <h2 id="funding-validation-title"><ShieldCheck size={18} aria-hidden="true" /> 커뮤니티 검증 리포트</h2>
    <p className="funding-muted">{demo ? `시연 사례예요. 원본 아이디어(v${validation.idea_version})의 평가는 시연 평가자가 남긴 예시라 실제 커뮤니티 검증이 아니에요.` : `펀딩 전에 원본 아이디어의 현재 버전(v${validation.idea_version})이 받은 커뮤니티 평가입니다.`}</p>
    <dl className="funding-validation-metrics">
      <div><dt>유효 평가자</dt><dd>{validation.reviewers}명</dd></div>
      <div><dt>구매·이용 의향</dt><dd>{validation.purchase_percent === null ? "응답 없음" : validation.purchase_percent + "%"}</dd></div>
      <div><dt>검증 상태</dt><dd>{met ? (demo ? demoBadgeLabel : "검증 기준 충족") : validation.status === "collecting_reviews" ? "평가 수집 중" : validation.status === "reverification" ? "재검증 중" : "기준 미달"}</dd></div>
    </dl>
    {highlights.length > 0 && <ul className="funding-validation-feedback">{highlights.map(review => <li key={review.id}>
      <p><b>좋은 점</b> {review.good}</p>
      <p><b>개선 제안</b> {review.improve}</p>
      <small>{review.author} · {review.purchase}{review.helpfulCount > 0 ? ` · 도움돼요 ${review.helpfulCount}` : ""}</small>
    </li>)}</ul>}
    <Link href={`/ideas/db-${ideaId}`}>전체 평가 보기 <ArrowRight size={13} aria-hidden="true" /></Link>
  </section>;
}

/** All-or-Nothing outcome once recruiting ends. Derived from totals; 시연용 · 실제 결제 없음. */
function FundingOutcome({campaign, succeeded}: {campaign: FundingCampaign; succeeded: boolean}) {
  const percent = Math.floor(campaign.raised * 100 / campaign.goalAmount);
  return <section className="funding-outcome" data-succeeded={succeeded} aria-label="펀딩 결과">
    <b>{succeeded ? `펀딩 성공 · ${percent}% 달성` : `목표 미달 · ${percent}%`}</b>
    <p>{succeeded
      ? `후원자 ${campaign.backers}명의 예약 ${money(campaign.raised)}원이 모의 결제로 확정됐습니다. 창작자는 약속한 일정에 따라 리워드를 준비합니다.`
      : `목표 ${money(campaign.goalAmount)}원에 도달하지 못해 후원자 ${campaign.backers}명의 예약이 모두 취소되고 사용한 MP도 돌려받은 것으로 처리됩니다.`}</p>
    <small>시연용 · 실제 결제·환불 없음</small>
  </section>;
}

function pledgeStatusText(pledge: FundingPledge, phase: string) {
  if (pledge.status === "cancelled") return "취소됨";
  if (phase === "succeeded") return "모의 결제 확정";
  if (phase === "failed") return "모의 환불(예약 취소)";
  return "예약됨";
}

/** A backer takes one MP-only unit of a reward. Mock: the code is not redeemable and nothing ships. */
function MpRewardExchange({campaignId, reward, left, usableMp, disabled, onDone}: {campaignId: string; reward: FundingReward; left: number; usableMp: number; disabled: boolean; onDone: () => void}) {
  const [busy, setBusy] = useState(false);
  const requestId = useRef("");
  const price = reward.mpPrice ?? 0;
  async function exchange() {
    if (!window.confirm(`${money(price)} MP로 '${reward.title}' 리워드를 교환할까요? 펀딩이 목표에 미달하면 MP를 돌려받습니다.`)) return;
    setBusy(true);
    if (!requestId.current) requestId.current = crypto.randomUUID();
    try {
      const data = await send<{code: string}>(`/api/funding/${campaignId}/mp-exchange`, "POST", {rewardId: reward.id, requestId: requestId.current});
      toast.success(`MP로 리워드를 교환했어요. 교환 코드 ${data.code} (모의)`);
      requestId.current = "";
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "교환하지 못했습니다.");
      if (!(error instanceof TypeError)) requestId.current = "";
    } finally { setBusy(false); }
  }
  return <button type="button" className="funding-mp-exchange" disabled={disabled || busy || usableMp < price} onClick={() => void exchange()}>
    <span>포인트로 교환 <b>{money(price)}P</b></span>
    <small>{left > 0 ? `평가자 전용 ${left}개 남음` : "포인트 교환 마감"}{usableMp < price && left > 0 ? ` · 보유 ${money(usableMp)}P` : ""}</small>
  </button>;
}

/** The creator sets aside units of a reward that reviewers can take with MP only. */
function MpOfferForm({campaignId, reward, onDone}: {campaignId: string; reward: FundingReward; onDone: () => void}) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(reward.mpPrice ?? 20);
  const [quantity, setQuantity] = useState(reward.mpQuantity ?? 5);
  const [busy, setBusy] = useState(false);
  async function save(clear: boolean) {
    setBusy(true);
    try {
      await send(`/api/funding/${campaignId}/rewards`, "PATCH", {rewardId: reward.id, mpPrice: clear ? null : price, mpQuantity: clear ? null : quantity});
      toast.success(clear ? "포인트 교환을 껐어요." : "포인트 교환 조건을 저장했어요.");
      setOpen(false); onDone();
    } catch (error) { toast.error(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  if (!open) return <button type="button" className="funding-mp-offer-toggle" onClick={() => setOpen(true)}>
    {reward.mpPrice ? `포인트 교환 설정 변경 (${money(reward.mpPrice)}P · ${reward.mpQuantity}개)` : "평가자에게 포인트 교환으로 내놓기"}</button>;
  return <div className="funding-mp-offer">
    <label>필요 포인트<input type="number" min={1} max={100000} value={price} onChange={event => setPrice(Number(event.target.value))} /></label>
    <label>포인트 교환 수량<input type="number" min={1} max={reward.quantityLimit ?? 10000} value={quantity} onChange={event => setQuantity(Number(event.target.value))} /></label>
    <span>
      <button type="button" className="stitch-button" data-tone="primary" data-shape="pill" disabled={busy} onClick={() => void save(false)}>저장</button>
      {reward.mpPrice ? <button type="button" className="stitch-button" data-shape="pill" disabled={busy} onClick={() => void save(true)}>포인트 교환 끄기</button> : null}
      <button type="button" className="stitch-button" data-shape="pill" onClick={() => setOpen(false)}>닫기</button>
    </span>
    <small>포인트 교환분도 리워드 전체 수량에 포함되며, 이미 교환된 뒤에는 필요 포인트를 바꿀 수 없습니다.</small>
  </div>;
}

function CheckoutForm({campaign, initialReward, usableMp, mpRate, tier, onDone}: {campaign: FundingCampaign; initialReward: FundingReward | null; usableMp: number; mpRate: number; tier: string | null; onDone: () => void}) {
  const [rewardId, setRewardId] = useState(initialReward?.id ?? "");
  const [supportAmount, setSupportAmount] = useState(10000);
  const [method, setMethod] = useState<MockPaymentMethod>("mock_card");
  const [saving, setSaving] = useState(false);
  // One request id per opened order form: a retried submit cannot create a second reservation.
  const requestId = useRef("");
  const reward = campaign.rewards.find(item => item.id === rewardId) ?? null;
  const amount = reward ? reward.price : supportAmount;
  const [mpInput, setMpInput] = useState(0);
  const mpLimit = maxMpFor(amount, usableMp, mpRate);
  const useMp = Math.min(Math.max(0, Math.floor(mpInput || 0)), mpLimit);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    if (!requestId.current) requestId.current = crypto.randomUUID();
    try {
      await send(`/api/funding/${campaign.id}/pledges`, "POST", {rewardId: reward?.id ?? null, amount, paymentMethod: method, requestId: requestId.current, useMp});
      toast.success(useMp > 0 ? `${useMp} MP로 ${money(useMp * mpRate)}원 할인받아 모의 후원을 예약했어요.` : "모의 후원 예약을 완료했어요. 실제 결제는 발생하지 않았습니다.");
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "모의 후원을 완료하지 못했습니다.");
      // A refused request may be retried with changed input; a network retry keeps the same id.
      if (!(error instanceof TypeError)) requestId.current = "";
    } finally { setSaving(false); }
  }
  return <form className="form funding-checkout" onSubmit={submit} aria-busy={saving}>
    <label>리워드
      <select value={rewardId} onChange={event => setRewardId(event.target.value)}>
        <option value="">리워드 없이 응원하기</option>
        {campaign.rewards.map(item => <option key={item.id} value={item.id} disabled={item.quantityLimit !== null && item.reserved >= item.quantityLimit && item.id !== initialReward?.id}>
          {item.title} · {money(item.price)}원</option>)}
      </select>
    </label>
    {reward ? <p className="funding-muted">{reward.description}</p> :
      <label>응원 금액 (원)<input type="number" min={1000} max={10000000} step={1000} required value={supportAmount}
        onChange={event => setSupportAmount(Number(event.target.value))} /></label>}
    <fieldset className="funding-methods"><legend>가상 결제수단</legend>
      {mockPaymentMethods.map(option => <label key={option.id} className="check-label">
        <input type="radio" name="payment-method" value={option.id} checked={method === option.id} onChange={() => setMethod(option.id)} />{option.label}</label>)}
    </fieldset>
    {usableMp > 0 && <label className="funding-mp">평가로 모은 포인트 사용 <small>보유 {money(usableMp)}P · {tier ? `${tierLabel(tier)} 등급 ` : ""}1P = {mpRate}원 · 후원 금액의 절반까지</small>
      <span><input type="number" min={0} max={mpLimit} step={1} value={mpInput} onChange={event => setMpInput(Number(event.target.value))} />
        <button type="button" className="stitch-button" data-shape="pill" onClick={() => setMpInput(mpLimit)}>최대 {money(mpLimit)}P</button></span></label>}
    <div className="checkout-total"><span>모의 후원 금액</span><strong>{money(amount)}원</strong></div>
    {useMp > 0 && <div className="checkout-total"><span>포인트 할인 ({money(useMp)}P)</span><strong>-{money(useMp * mpRate)}원</strong></div>}
    {useMp > 0 && <div className="checkout-total"><span>모의 결제 금액</span><strong>{money(amount - useMp * mpRate)}원</strong></div>}
    <DemoNotice />
    <p className="funding-muted">모집 중에는 언제든 예약을 취소할 수 있습니다. 리워드 제공 예정일: {dateText(campaign.rewardDeliveryDate)} (실제 배송 없음)</p>
    <label className="check-label"><input type="checkbox" required />실제 결제가 발생하지 않는 모의 후원임을 확인했습니다.</label>
    <button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "예약하는 중" : "모의 후원 예약하기"}</button>
  </form>;
}

function ReviewDecisionForm({campaign, onDone}: {campaign: FundingCampaign; onDone: () => void}) {
  const [decision, setDecision] = useState<ReviewDecision>("approve");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await send(`/api/funding/${campaign.id}/review`, "POST", {decision, note, revision: campaign.revision});
      toast.success(decision === "approve" ? "신청을 승인했어요. 창작자가 발행할 수 있습니다." : decision === "reject" ? "신청을 반려했어요." : "보완을 요청했어요.");
      onDone();
    } catch (error) { toast.error(error instanceof Error ? error.message : "심사 결과를 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <form className="form funding-review-form" onSubmit={submit} aria-label="운영자 심사">
    <h2>운영자 심사</h2>
    <p className="funding-muted">계획의 구체성, 결과물 이해 자료, 주장한 구현 증빙, 리워드·일정의 적정성을 확인합니다. 커뮤니티 검증 배지는 심사 조건이 아닙니다.</p>
    <fieldset className="funding-methods"><legend>심사 결정</legend>
      {([["approve", "승인"], ["request_changes", "보완 요청"], ["reject", "반려"]] as const).map(([value, label]) =>
        <label key={value} className="check-label"><input type="radio" name="decision" value={value} checked={decision === value} onChange={() => setDecision(value)} />{label}</label>)}
    </fieldset>
    <label>심사 의견{decision === "approve" ? " (선택)" : " (필수, 5자 이상)"}
      <textarea value={note} maxLength={1000} required={decision !== "approve"} minLength={decision === "approve" ? undefined : 5}
        onChange={event => setNote(event.target.value)} placeholder="창작자에게 전달할 판단 근거를 적어주세요." /></label>
    <button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving}>{saving ? "저장하는 중" : "심사 결과 저장"}</button>
  </form>;
}

type RewardDraft = {title: string; description: string; price: string; quantity_limit: string};
const emptyReward = (): RewardDraft => ({title: "", description: "", price: "", quantity_limit: ""});

export function FundingApplicationForm({campaignId}: {campaignId?: string}) {
  const router = useRouter();
  const backend = useIdeaBackend();
  const existing = useRemote<DetailResponse>(campaignId ? `/api/funding/${campaignId}` : null, 0);
  const ownIdeas = backend.ideas.filter(idea => idea.authorId === backend.user?.id && idea.visibility === "published" && !idea.deletedAt && !idea.sample);
  if (!campaignId && backend.loading) return <div className="proof-skeleton" role="status"><span>계정을 확인하고 있어요</span><div aria-hidden="true" /></div>;
  if (!backend.user && !backend.loading) return <div className="empty stitch-empty-state"><HandHeart size={27} aria-hidden="true" /><h2>로그인 후 펀딩을 신청할 수 있습니다</h2>
    <p>자신이 공개한 아이디어를 바탕으로 신청합니다.</p><LoginLink next={campaignId ? `/funding/${campaignId}/edit` : "/funding/apply"}>로그인</LoginLink></div>;
  if (campaignId) {
    if (!existing) return <div className="proof-skeleton" role="status"><span>신청서를 불러오고 있어요</span><div aria-hidden="true" /></div>;
    if (!existing.data) return <div className="empty stitch-empty-state"><h2>신청서를 열 수 없습니다</h2><p>{existing.error}</p><Link className="stitch-button" data-shape="pill" href="/dashboard">대시보드</Link></div>;
    const {campaign, viewer} = existing.data;
    if (!viewer.isCreator || !["submitted", "changes_requested", "approved"].includes(campaign.status))
      return <div className="empty stitch-empty-state"><h2>수정할 수 없는 신청서입니다</h2><p>심사 대기·보완 요청·발행 대기 상태의 본인 신청서만 수정할 수 있습니다.</p>
        <Link className="stitch-button" data-shape="pill" href={`/funding/${campaign.id}`}>신청 보기</Link></div>;
    return <ApplicationEditor key={campaign.id + ":" + campaign.revision} campaign={campaign} ideas={[]} onSaved={id => router.push(`/funding/${id}`)} />;
  }
  return <ApplicationEditor ideas={ownIdeas} onSaved={id => router.push(`/funding/${id}`)} />;
}

function ApplicationEditor({campaign, ideas, onSaved}: {campaign?: FundingCampaign; ideas: {id: string; title: string}[]; onSaved: (id: string) => void}) {
  const [ideaId, setIdeaId] = useState(campaign ? "db-" + campaign.ideaId : "");
  const [title, setTitle] = useState(campaign?.title ?? "");
  const [summary, setSummary] = useState(campaign?.summary ?? "");
  const [plan, setPlan] = useState(campaign?.plan ?? "");
  const [schedule, setSchedule] = useState(campaign?.schedule ?? "");
  const [materials, setMaterials] = useState<string[]>(campaign?.materialUrls ?? [""]);
  const [prototype, setPrototype] = useState(campaign?.hasWorkingPrototype ?? false);
  const [evidence, setEvidence] = useState(campaign?.prototypeEvidenceUrl ?? "");
  const [goal, setGoal] = useState(String(campaign?.goalAmount ?? 1000000));
  const [duration, setDuration] = useState(String(campaign?.durationDays ?? 30));
  const [delivery, setDelivery] = useState(campaign?.rewardDeliveryDate ?? "");
  const [rewards, setRewards] = useState<RewardDraft[]>(campaign?.rewards.map(reward => ({title: reward.title, description: reward.description,
    price: String(reward.price), quantity_limit: reward.quantityLimit === null ? "" : String(reward.quantityLimit)})) ?? [emptyReward()]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const ideaKey = ideas.map(idea => idea.id).join(",");
  useEffect(() => {
    if (campaign || !ideaKey) return;
    // Preselect once from ?idea=db-… (IDEA detail link) or the only eligible IDEA; never override a choice.
    queueMicrotask(() => {
      const options = ideaKey.split(",");
      const requested = new URLSearchParams(window.location.search).get("idea");
      setIdeaId(previous => previous || (requested && options.includes(requested) ? requested : options.length === 1 ? options[0] : ""));
    });
  }, [campaign, ideaKey]);
  const minDelivery = earliestDeliveryDate(Number(duration) >= 7 ? Number(duration) : 7);
  const updateReward = (index: number, key: keyof RewardDraft, value: string) =>
    setRewards(previous => previous.map((reward, position) => position === index ? {...reward, [key]: value} : reward));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const payload = {
      ...(campaign ? {} : {idea_id: ideaId.replace(/^db-/, "")}),
      title, summary, plan, schedule,
      material_urls: materials.map(url => url.trim()).filter(Boolean),
      has_working_prototype: prototype, prototype_evidence_url: evidence.trim() || null,
      goal_amount: Number(goal), duration_days: Number(duration), reward_delivery_date: delivery,
      rewards: rewards.map(reward => ({title: reward.title, description: reward.description, price: Number(reward.price),
        quantity_limit: reward.quantity_limit.trim() ? Number(reward.quantity_limit) : null})),
    };
    if (!campaign && !ideaId) { setError("펀딩을 신청할 아이디어를 선택해주세요."); return; }
    const validated = validateFundingApplication(payload);
    if (validated.error) { setError(validated.error); return; }
    setError("");
    setSaving(true);
    try {
      if (campaign) {
        await send(`/api/funding/${campaign.id}`, "PATCH", {action: "resubmit", revision: campaign.revision, input: validated.data});
        toast.success("신청서를 다시 제출했어요. 운영자 심사를 기다려주세요.");
        onSaved(campaign.id);
      } else {
        const body = await send<{id: string}>("/api/funding", "POST", validated.data);
        toast.success("펀딩 신청을 접수했어요. 운영자 심사 후 발행할 수 있습니다.");
        onSaved(body.id);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "신청을 저장하지 못했습니다.");
    } finally { setSaving(false); }
  }

  return <form className="form funding-application" onSubmit={submit} aria-busy={saving} noValidate>
    <header className="funding-application-head">
      <StitchBadge tone="primary">시연용 · 실제 결제 없음</StitchBadge>
      <h1>{campaign ? "펀딩 신청서 수정" : "펀딩 신청"}</h1>
      <p>공개한 아이디어를 바탕으로 리워드형 모의 펀딩을 신청합니다. 운영자의 기본 심사를 통과하면 발행할 수 있습니다.</p>
      <ul className="funding-requirements">
        <li><ShieldCheck size={15} aria-hidden="true" /> 원본 아이디어의 커뮤니티 평가가 검증 리포트로 함께 공개됩니다. 배지·최소 평가 인원은 신청 조건이 아닙니다.</li>
        <li><ShieldCheck size={15} aria-hidden="true" /> 구체적인 실행·제작 계획과 결과물을 이해할 수 있는 자료가 필요합니다.</li>
        <li><ShieldCheck size={15} aria-hidden="true" /> 작동하는 프로토타입은 필수가 아니며, 보유를 주장하면 증빙을 검토합니다.</li>
      </ul>
      {campaign?.status === "approved" && <p className="funding-status-banner" data-status="approved" role="note">승인된 신청을 수정하면 다시 심사 대기 상태가 됩니다.</p>}
    </header>
    {!campaign && <label>펀딩할 아이디어
      {ideas.length ? <select value={ideaId} onChange={event => setIdeaId(event.target.value)} required>
        <option value="">공개한 아이디어 선택</option>
        {ideas.map(idea => <option key={idea.id} value={idea.id}>{idea.title}</option>)}
      </select> : <span className="funding-muted">공개 중인 내 아이디어가 없습니다. <Link href="/ideas/new">아이디어 등록하기</Link></span>}
    </label>}
    <label>펀딩 제목<input value={title} onChange={event => setTitle(event.target.value)} minLength={5} maxLength={80} required /></label>
    <label>한 줄 소개<input value={summary} onChange={event => setSummary(event.target.value)} minLength={10} maxLength={160} required /></label>
    <label>실행·제작 계획<small>무엇을, 어떤 순서와 방법으로 만들고 누가 수행하는지 100자 이상 구체적으로 적어주세요.</small>
      <textarea value={plan} onChange={event => setPlan(event.target.value)} minLength={100} maxLength={8000} rows={8} required /></label>
    <label>제작·리워드 제공 일정<textarea value={schedule} onChange={event => setSchedule(event.target.value)} minLength={20} maxLength={2000} rows={4} required /></label>
    <fieldset className="funding-materials"><legend>결과물 이해 자료 (HTTPS 링크 1~5개)</legend>
      <small>목업·콘셉트 이미지·영상·도면 등. 개념 자료는 개념 자료로 표시되며 실제 구현 결과물로 소개하지 않습니다.</small>
      {materials.map((url, index) => <div key={index} className="funding-row">
        <input type="url" inputMode="url" aria-label={`자료 링크 ${index + 1}`} placeholder="https://" value={url}
          onChange={event => setMaterials(previous => previous.map((item, position) => position === index ? event.target.value : item))} />
        {materials.length > 1 && <button type="button" className="stitch-button" aria-label={`자료 링크 ${index + 1} 삭제`} onClick={() => setMaterials(previous => previous.filter((_, position) => position !== index))}><Trash2 size={15} aria-hidden="true" /></button>}
      </div>)}
      {materials.length < 5 && <button type="button" className="stitch-button" data-shape="pill" onClick={() => setMaterials(previous => [...previous, ""])}><Plus size={15} aria-hidden="true" /> 자료 추가</button>}
    </fieldset>
    <fieldset className="funding-methods"><legend>작동하는 프로토타입</legend>
      <label className="check-label"><input type="radio" name="prototype" checked={!prototype} onChange={() => setPrototype(false)} />아직 없음 (개념·목업 자료로 신청)</label>
      <label className="check-label"><input type="radio" name="prototype" checked={prototype} onChange={() => setPrototype(true)} />있음 (증빙 링크 제출)</label>
      {prototype && <label>프로토타입 증빙 링크<input type="url" value={evidence} onChange={event => setEvidence(event.target.value)} placeholder="https://" required /></label>}
    </fieldset>
    <div className="funding-grid-3">
      <label>모의 목표 금액 (원)<input type="number" min={100000} max={100000000} step={10000} value={goal} onChange={event => setGoal(event.target.value)} required /></label>
      <label>모집 기간 (일)<input type="number" min={7} max={60} value={duration} onChange={event => setDuration(event.target.value)} required /></label>
      <label>리워드 제공 예정일<input type="date" min={minDelivery} value={delivery} onChange={event => setDelivery(event.target.value)} required />
        <small>모집 종료 7일 이후 · 최초 약속일로 보존됩니다.</small></label>
    </div>
    <fieldset className="funding-reward-editor"><legend>리워드 (1~5개)</legend>
      {rewards.map((reward, index) => <div key={index} className="funding-reward-draft">
        <div className="funding-row"><b>리워드 {index + 1}</b>
          {rewards.length > 1 && <button type="button" className="stitch-button" aria-label={`리워드 ${index + 1} 삭제`} onClick={() => setRewards(previous => previous.filter((_, position) => position !== index))}><Trash2 size={15} aria-hidden="true" /></button>}</div>
        <label>이름<input value={reward.title} onChange={event => updateReward(index, "title", event.target.value)} minLength={2} maxLength={60} required /></label>
        <label>구성 설명<textarea value={reward.description} onChange={event => updateReward(index, "description", event.target.value)} minLength={10} maxLength={400} rows={2} required /></label>
        <div className="funding-grid-3">
          <label>모의 금액 (원)<input type="number" min={1000} max={5000000} step={1000} value={reward.price} onChange={event => updateReward(index, "price", event.target.value)} required /></label>
          <label>수량 제한 (선택)<input type="number" min={1} max={10000} value={reward.quantity_limit} onChange={event => updateReward(index, "quantity_limit", event.target.value)} /></label>
        </div>
      </div>)}
      {rewards.length < 5 && <button type="button" className="stitch-button" data-shape="pill" onClick={() => setRewards(previous => [...previous, emptyReward()])}><Plus size={15} aria-hidden="true" /> 리워드 추가</button>}
    </fieldset>
    <DemoNotice />
    {error && <p className="funding-error" role="alert">{error}</p>}
    <button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving || (!campaign && !ideas.length)}>
      {saving ? "제출하는 중" : campaign ? "보완 내용 제출" : "운영자 심사 신청"}</button>
  </form>;
}

export function FundingReviewQueue() {
  const backend = useIdeaBackend();
  const remote = useRemote<{queue: FundingCampaign[]; decided: FundingCampaign[]}>(backend.user ? "/api/funding/review-queue" : null, 0);
  if (!backend.loading && !backend.user) return <div className="empty stitch-empty-state"><h2>운영자 로그인이 필요합니다</h2><LoginLink next="/admin/funding">로그인</LoginLink></div>;
  if (!remote) return <div className="proof-skeleton" role="status"><span>심사 목록을 불러오고 있어요</span><div aria-hidden="true" /></div>;
  if (!remote.data) return <div className="empty stitch-empty-state"><ClipboardCheck size={27} aria-hidden="true" />
    <h2>{remote.status === 403 ? "운영자 권한이 필요합니다" : "심사 목록을 불러오지 못했습니다"}</h2>
    <p>{remote.status === 403 ? "운영자 권한은 가입 화면이 아니라 서버에서 별도로 부여됩니다." : remote.error}</p></div>;
  return <section className="funding-review-queue" aria-labelledby="review-queue-title">
    <h1 id="review-queue-title">운영자 심사</h1>
    <p className="funding-muted">운영자의 기본 적정성 심사입니다. 검증 우수 배지 여부와 관계없이 계획·자료·증빙·리워드 적정성을 확인합니다.</p>
    <h2>펀딩 신청 심사 대기 {remote.data.queue.length}건</h2>
    {remote.data.queue.length ? <ul>{remote.data.queue.map(campaign => <QueueRow key={campaign.id} campaign={campaign} />)}</ul> : <p className="info-note">심사를 기다리는 신청이 없습니다.</p>}
    {remote.data.decided.length > 0 && <><h2>최근 처리</h2><ul>{remote.data.decided.map(campaign => <QueueRow key={campaign.id} campaign={campaign} />)}</ul></>}
    <IdeaVersionQueue />
  </section>;
}

type VersionRequest = {ideaId: string; revision: number; version: number; changeKind: string; reason: string; createdAt: string; author: string;
  changes: {field: string; before: string; after: string}[]};
const versionFieldLabels: Record<string, string> = {title: "제목", category: "카테고리", summary: "한 줄 소개", problem: "해결하려는 문제",
  solution: "해결 방법", target_audience: "대상 사용자", development_stage: "개발 단계", details: "상세 설명", evidence_url: "근거 링크",
  workaround: "지금의 대안", questions: "평가자에게 묻는 질문"};

/** Material IDEA edits wait here until an operator applies them as a new version. */
function IdeaVersionQueue() {
  const [revision, setRevision] = useState(0);
  const remote = useRemote<{queue: VersionRequest[]}>("/api/admin/idea-versions", revision);
  const [busy, setBusy] = useState(false);
  async function decide(item: VersionRequest, approve: boolean) {
    const note = approve ? null : window.prompt("반려 사유를 적어주세요. 창작자에게 보입니다.");
    if (!approve && (!note || note.trim().length < 2)) return;
    setBusy(true);
    try {
      await send("/api/admin/idea-versions", "POST", {ideaId: item.ideaId, revision: item.revision, approve, note});
      toast.success(approve ? `v${item.version}로 적용했어요. 이후 평가는 새 버전으로 집계됩니다.` : "수정 요청을 반려했어요.");
      setRevision(value => value + 1);
    } catch (error) { toast.error(error instanceof Error ? error.message : "처리하지 못했습니다."); }
    finally { setBusy(false); }
  }
  if (!remote) return <p role="status">아이디어 수정 심사를 불러오는 중입니다.</p>;
  if (!remote.data) return <p role="alert">{remote.error}</p>;
  return <section aria-labelledby="version-queue-title" className="funding-version-queue">
    <h2 id="version-queue-title">아이디어 중요 수정 심사 {remote.data.queue.length}건</h2>
    <p className="funding-muted">중요·본질적 수정은 적용하면 새 버전이 되고, 커뮤니티 검증은 새 버전의 평가로 다시 집계됩니다.</p>
    {remote.data.queue.length ? <ul>{remote.data.queue.map(item => <li key={`${item.ideaId}-${item.revision}`} className="funding-queue-row">
      <div><h3><Link href={`/ideas/db-${item.ideaId}`}>{item.changes.find(change => change.field === "title")?.after || "아이디어 수정 요청"}</Link> → v{item.version}</h3>
        <p>{item.author} · {item.changeKind === "fundamental" ? "본질적 수정" : "중요한 수정"} · {new Date(item.createdAt).toLocaleString("ko-KR")}</p>
        <p><b>사유</b> {item.reason}</p>
        <dl className="funding-version-diff">{item.changes.map(change => <div key={change.field}><dt>{versionFieldLabels[change.field] ?? change.field}</dt>
          <dd><del>{change.before || "(비어 있음)"}</del><ins>{change.after || "(비어 있음)"}</ins></dd></div>)}</dl></div>
      <span className="funding-version-actions">
        <button type="button" className="stitch-button" data-tone="primary" data-shape="pill" disabled={busy} onClick={() => void decide(item, true)}>적용</button>
        <button type="button" className="stitch-button" data-shape="pill" disabled={busy} onClick={() => void decide(item, false)}>반려</button>
      </span>
    </li>)}</ul> : <p className="info-note">심사를 기다리는 아이디어 수정이 없습니다.</p>}
  </section>;
}

function QueueRow({campaign}: {campaign: FundingCampaign}) {
  return <li className="funding-queue-row">
    <div><StatusBadge campaign={campaign} /><h3><Link href={`/funding/${campaign.id}`}>{campaign.title}</Link></h3>
      <p>{campaign.creator} · 목표 {money(campaign.goalAmount)}원 · {campaign.durationDays}일 · 리워드 {campaign.rewards.length}개 · 자료 {campaign.materialUrls.length}개{campaign.hasWorkingPrototype ? " · 프로토타입 증빙 제출" : ""}</p></div>
    <span>{new Date(campaign.submittedAt).toLocaleString("ko-KR")}</span>
    <Link className="stitch-button" data-shape="pill" href={`/funding/${campaign.id}`}>{campaign.status === "submitted" ? "심사하기" : "보기"} <ArrowRight size={14} aria-hidden="true" /></Link>
  </li>;
}

export function MyFundingActivity() {
  const remote = useRemote<{ready: boolean; isOperator: boolean; applications: FundingCampaign[]; pledges: FundingPledge[]}>("/api/funding/mine", 0);
  if (!remote) return <p role="status">펀딩 활동을 불러오는 중입니다.</p>;
  if (!remote.data) return <p role="alert">{remote.error}</p>;
  if (!remote.data.ready) return <p className="info-note">펀딩 신청과 모의 후원은 준비 중입니다.</p>;
  const {applications, pledges, isOperator} = remote.data;
  return <div className="funding-activity">
    {isOperator && <Link className="stitch-button" data-tone="primary" data-shape="pill" href="/admin/funding"><ClipboardCheck size={15} aria-hidden="true" /> 운영자 심사</Link>}
    <section aria-labelledby="my-funding-applications"><div className="section-heading"><h2 id="my-funding-applications">내 펀딩 신청</h2>
      <Link href="/funding/apply">새로 신청 <ArrowRight size={16} /></Link></div>
      {applications.length ? <ul>{applications.map(campaign => <li key={campaign.id} className="funding-queue-row">
        <div><StatusBadge campaign={campaign} /><h3><Link href={`/funding/${campaign.id}`}>{campaign.title}</Link></h3>
          <p>목표 {money(campaign.goalAmount)}원 · 모의 후원 {money(campaign.raised)}원 · {campaign.backers}명</p></div>
        <Link className="stitch-button" data-shape="pill" href={`/funding/${campaign.id}`}>{campaign.status === "approved" ? "발행하기" : "관리"} <ArrowRight size={14} aria-hidden="true" /></Link>
      </li>)}</ul> : <p className="info-note">접수한 펀딩 신청이 없습니다. 공개한 아이디어 상세 화면이나 펀딩 목록에서 신청할 수 있어요.</p>}
    </section>
    <section aria-labelledby="my-funding-pledges"><h2 id="my-funding-pledges">참여한 모의 후원</h2>
      {pledges.length ? <ul>{pledges.map(pledge => <li key={pledge.id} className="funding-queue-row">
        <div><StitchBadge tone={pledge.status === "reserved" ? "tertiary" : "neutral"}>{pledge.status === "reserved" ? "예약됨" : "취소됨"}</StitchBadge>
          <h3><Link href={`/funding/${pledge.campaignId}`}>{pledge.campaignTitle}</Link></h3>
          <p>{pledge.rewardTitle ?? "순수 응원"} · {money(pledge.amount)}원 · 결제 없음</p></div>
        <span>{new Date(pledge.createdAt).toLocaleDateString("ko-KR")}</span>
      </li>)}</ul> : <p className="info-note">참여한 모의 후원이 없습니다.</p>}
    </section>
    <DemoNotice />
  </div>;
}
