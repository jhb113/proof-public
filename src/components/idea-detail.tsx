"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Expand,
  MessageCircle,
  ShieldCheck,
  ThumbsUp,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { evaluators, ideas, type Idea } from "@/lib/mock";
import { getDemoIdeaConditions } from "@/lib/idea-validation";
import type { DatabaseIdea } from "@/lib/ideas/types";
import type { CommunityValidation, CommunityValidationLookup } from "@/lib/ideas/community-validation";
import { CommunityValidationPanel } from "@/components/community-validation-panel";
import { IdeaStageTracker } from "@/components/idea-stage-tracker";
import { demoBadgeLabel, isDemoMaker } from "@/lib/demo-accounts";
import { RichIdeaContent } from "@/components/rich-idea-content";
import { IdeaQuestions, MethodActivity, MethodLocked, QuestionResultsView } from "@/components/idea-method";
import { ReviewResponse, WorkLabel } from "@/components/review-response";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import { StitchAvatar, StitchBadge, StitchImage } from "@/components/stitch-ui";

import { tierFor, seededReview } from "@/lib/reputation";

import type { IdeaReview } from "@/lib/ideas/reviews";
import { highQualityThreshold, qualityCriteria, qualityRubric } from "@/lib/ideas/review-quality";
import "./stitch-idea-detail.css";
type Props = {
  idea: Idea & { deepReviews: number } & Partial<DatabaseIdea>;
  reviews: (IdeaReview & { canEdit?:boolean; canDelete?:boolean; editCount?:number })[];
  evaluationDisabled?: boolean;
  inlineEvaluation?: ReactNode;
  controls?: ReactNode;
  communityValidation?: CommunityValidation | null;
  validationStatus?: CommunityValidationLookup;
  validationLoading?: boolean;
  demoMetrics?: boolean;
  liked: boolean;
  helpful: string[];
  applied: boolean;
  onLike: () => void;
  onHelpful: (key: string) => void;
  onEditReview?: (review: IdeaReview) => void;
  onDeleteReview?: () => void;
  onRetryReviewQuality?: (reviewId: string) => void;
  onRefreshReviews?: () => void;
  onEvaluate: () => void;
  onApply: () => void;
  onFindInvestor: () => void;
  building: boolean;
  sellDisabledReason: string;
  onBuild: () => void;
  onSell: () => void;
};

/**
 * The price evaluators said would be fair: the middle answer and the spread. Creators heading to funding need the
 * price range more than any single number, so the median and the middle half are shown, not the average.
 */
function PriceRange({prices}: {prices: number[]}) {
  const at = (q: number) => prices[Math.min(prices.length - 1, Math.max(0, Math.round((prices.length - 1) * q)))];
  const lowerMiddle = prices[Math.floor((prices.length - 1) / 2)];
  const upperMiddle = prices[Math.floor(prices.length / 2)];
  const median = (lowerMiddle + upperMiddle) / 2;
  const won = (value: number) => value.toLocaleString("ko-KR") + "원";
  return <div className="idea-price-range" aria-label="평가자가 본 적정 가격">
    <b>평가자가 본 적정 가격</b>
    <p><strong>{won(median)}</strong> 중간값 · 응답 {prices.length}건</p>
    <p>절반이 {won(at(0.25))} ~ {won(at(0.75))} 사이로 답했어요.</p>
  </div>;
}

export function IdeaDetail({
  idea: i,
  reviews,
  evaluationDisabled,
  inlineEvaluation,
  controls,
  communityValidation,
  validationStatus,
  validationLoading,
  demoMetrics = false,
  liked,
  helpful,
  applied,
  onLike,
  onHelpful,
  onEditReview,
  onDeleteReview,
  onRetryReviewQuality,
  onRefreshReviews,
  onEvaluate,
  onApply,
  onFindInvestor,
  building,
  sellDisabledReason,
  onBuild,
  onSell,
}: Props) {
  const viewerId = useIdeaBackend().user?.id;
  const conditions = demoMetrics ? getDemoIdeaConditions(i) : [];
  const completed = conditions.filter((c) => c.complete).length;
  const remaining = conditions.filter((c) => !c.complete);
  const hasSeedReviews = demoMetrics && ideas.some((idea) => idea.id === i.id);
  const alreadyReviewed = reviews.some(review => review.mine ?? !review.id);
  const story = "problem" in i && "solution" in i && typeof i.problem === "string" && typeof i.solution === "string"
    ? {problem:i.problem, solution:i.solution} : null;
  const demoCase = isDemoMaker(i.authorId);
  const priced = reviews.map(review => review.price).filter(price => price > 0).sort((a, b) => a - b);
  const locked = Boolean(i.solutionLocked);
  const owner = Boolean(viewerId && i.authorId === viewerId);
  const statusLabel = demoMetrics ? "체험 검증" : demoCase ? "시연 사례" : communityValidation?.status === "reverification" ? "재검증 중" :
    communityValidation?.status === "criteria_met" ? "검증 기준 충족" : communityValidation ? "검증 진행 중" : "커뮤니티 검증";
  return (
    <div className="idea-workspace stitch-idea-detail">
      <div className="stitch-detail-context">
        <Link className="back" href="/ideas">
          <ArrowLeft size={18} /><span className="stitch-detail-context-desktop">아이디어 목록으로 돌아가기</span><span className="stitch-detail-context-mobile">아이디어</span>
        </Link>
        <div className="stitch-detail-context-meta">
          <StitchBadge className="stitch-detail-status" tone="tertiary">
            {i.sample ? "샘플 프로젝트" : i.visibility === "draft" ? "작성자 전용 초안" : statusLabel}
          </StitchBadge>
          {i.registeredAt && i.visibility !== "draft" && <time dateTime={i.registeredAt}>{i.registeredAt.slice(0, 10).replaceAll("-", ".")} 공개</time>}
        </div>
      </div>
      {controls}
      {!demoMetrics && !i.sample && validationStatus !== "unavailable" &&
        <IdeaStageTracker visibility={i.visibility} validation={communityValidation} loading={validationLoading} demo={demoCase} />}
      <div className="stitch-detail-grid">
        <header className="idea-heading stitch-detail-intro">
          <div className="idea-byline">
            <StitchAvatar name={i.creator} />
            <div>
              {i.authorId && !i.sample ? <Link href={"/profile/" + i.authorId}>{i.creator}</Link> : <b>{i.creator}</b>}
              <p>{i.category} · {i.sample ? "샘플 작성자" : demoMetrics ? "체험 프로젝트" : "창작자"}</p>
            </div>
          </div>
          <h1>{i.title}</h1>
          {communityValidation?.badge_awarded && <p className="validated-badge" data-demo={demoCase || undefined}><ShieldCheck size={15} aria-hidden="true" /> {demoCase ? demoBadgeLabel : "커뮤니티 검증 우수"} · v{communityValidation.idea_version}</p>}
          {(i.summary || i.sample?.summary) ? <p>{i.summary || i.sample?.summary}</p> : !story && <p>{i.description}</p>}
          <figure className="idea-concept">
            <StitchImage
              src={(i.coverPath ? i.mediaUrlsByPath?.[i.coverPath] : undefined) || (!i.richContent ? i.mediaUrls?.[0] : undefined) || i.image}
              alt={i.title + " 대표 이미지"}
              width={1200}
              height={700}
              loading="eager"
            />
            <figcaption>
              {i.sample ? "사용 상황을 보여주는 참고 이미지입니다. 실제 제작 결과물 사진은 아닙니다." : i.mediaUrls?.length ? "작성자가 첨부한 이미지입니다." : "아이디어의 사용 환경을 보여주는 컨셉 이미지입니다."}
            </figcaption>
          </figure>
          <a href="#detail-evaluation-title" className="stitch-detail-jump">검증과 평가 보기 <ArrowRight size={14} aria-hidden="true" /></a>
        </header>
        <div className="stitch-detail-sidebar">
          <aside
          className="idea-qualification stitch-detail-score"
          id="idea-validation"
          aria-labelledby="qualification-title"
        >
          <div className="qualification-header">
            <h2 id="qualification-title">{demoMetrics ? "펀딩까지 얼마나 남았을까요?" : "커뮤니티 검증 지표"}</h2>
          </div>
          {demoMetrics ? <><div className="funding-score-detail">
            <div>
              <b>Funding Score</b>
              <strong>
                {i.score}
                <small> / 100</small>
              </strong>
            </div>
            <Progress
              value={i.score}
              max={100}
              aria-label="Funding Score"
              aria-valuenow={i.score}
              aria-valuemin={0}
              aria-valuemax={100}
              className="idea-progress"
            />
            <div className="score-scale">
              <span>0</span>
              <span>커뮤니티의 검증 수준</span>
              <span>100</span>
            </div>
          </div>
          <div className="qualification-count">
            <b>데모 검증 기준</b>
            <span>{completed} / 4 달성</span>
          </div>
          <div className="qualification-conditions">
            {conditions.map((c) => (
              <div
                className="qualification-condition"
                key={c.key}
                data-complete={c.complete}
              >
                <div>
                  <b>{c.label}</b>
                  <span
                    className={
                      c.complete
                        ? "condition-status achieved"
                        : "condition-status pending"
                    }
                  >
                    {c.complete ? (
                      <Check size={13} />
                    ) : (
                      <span aria-hidden="true">○</span>
                    )}
                    {c.complete ? "완료" : "미달"}
                  </span>
                </div>
                <p>
                  <strong>
                    {c.value}
                    {c.unit}
                  </strong>
                  <span>
                    {" "}
                    / {c.target}
                    {c.unit}
                  </span>
                </p>
                <Progress
                  value={Math.min(100, (c.value / c.target) * 100)}
                  aria-label={c.label + " 달성률"}
                  aria-valuenow={Math.min(100, (c.value / c.target) * 100)}
                  className={c.complete ? "fund-progress" : "idea-progress"}
                />
              </div>
            ))}
          </div>
          <div
            className={
              i.eligible
                ? "qualification-summary ready"
                : "qualification-summary"
            }
          >
            <ShieldCheck size={20} />
            <div>
              <b>
                {i.eligible
                  ? "체험 검증 완료"
                  : "다음 단계까지, 조금만 더"}
              </b>
              <p>
                {i.eligible
                  ? "데모 검증 기준을 충족했습니다. 직접 제작과 프로젝트 판매를 체험할 수 있습니다."
                  : remaining
                      .map(
                        (c) =>
                          `${c.label} ${c.remaining}${c.unit === "%" ? "%p" : c.unit}`,
                      )
                      .join(" · ") + " 더 필요해요."}
              </p>
            </div>
          </div></> : i.visibility === "draft" ? <p className="info-note">공개 후 검증 지표를 확인할 수 있습니다.</p> :
            i.sample && !communityValidation && validationStatus !== "unavailable" ?
              <p className="info-note">공식 샘플의 체험 평가는 검증 우수 배지 집계에서 제외됩니다.</p> :
              <CommunityValidationPanel validation={communityValidation} lookup={validationStatus} loading={validationLoading} demo={demoCase} />}
          {!demoMetrics && priced.length >= 3 && <PriceRange prices={priced} />}
          {i.sample && !!i.evaluations && <dl className="stitch-detail-practice">
            <div><dt>체험 평가</dt><dd>{i.evaluations}건</dd></div>
            <div><dt>긍정 평가율</dt><dd>{i.positive}%</dd></div>
            <div><dt>구매 의향</dt><dd>{i.purchase}%</dd></div>
          </dl>}
          {i.sample?.allowReviews === false ? <p className="info-note">샘플 프로젝트는 현재 평가를 받지 않습니다.</p> : i.sample ? <p className="info-note">체험 평가 · 이 프로젝트의 평가와 &lsquo;도움돼요&rsquo;는 샘플 화면에 표시되며, 정식 평가 활동과 활동 점수·포인트 보상에는 반영되지 않습니다.</p> : null}
          {demoMetrics && <><button
            className="secondary-action stitch-detail-support"
            aria-pressed={liked}
            onClick={onLike}
          >
            <ArrowUp size={17} /> 좋아요 <span>{i.likes}</span>
          </button>
            <div className="validated-paths">
              {i.eligible && <Button variant="outline" className="full" onClick={onBuild} disabled={building}>{building ? "직접 제작 계획 저장됨" : "직접 제작하기"}</Button>}
              <Button
              variant="outline"
              className="full"
              disabled={applied}
              onClick={onApply}
            >
              {applied ? (
                "펀딩 전환 신청 완료"
              ) : (
                <>
                  리워드 펀딩 시작하기 <ArrowRight size={16} />
                </>
              )}
            </Button>
            {i.eligible && <>
            <span title={sellDisabledReason} tabIndex={sellDisabledReason ? 0 : undefined}>
              <Button variant="outline" className="full" onClick={onSell} disabled={!!sellDisabledReason} aria-describedby={sellDisabledReason ? "sell-unavailable" : undefined}>프로젝트 판매하기 <ArrowRight size={16}/></Button>
            </span>
            {sellDisabledReason && <p id="sell-unavailable" className="prototype-note">{sellDisabledReason}</p>}
            <Button variant="outline" className="full" onClick={onFindInvestor}>투자자 찾기 <ArrowRight size={16}/></Button></>}</div>
          <details className="qualification-explainer">
            <summary>점수와 자격 조건은 어떻게 계산하나요?</summary>
            <p>
              데모 Funding Score는 평가 수 30%, 구매 의향 40%, 긍정 평가 30%를 반영합니다.
              데모 펀딩 신청은 검증 기준을 충족하기 전에도 할 수 있습니다.
            </p>
            <p>
              심층 평가는 좋은 점과 개선할 점을 각각 50자 이상 작성하고 심층
              평가로 제출한 의견입니다. 높은 점수나 긍정적인 의견만을 의미하지
              않아요.
            </p>
          </details></>}
        </aside>
          <section className="stitch-detail-evaluate" aria-labelledby="detail-evaluation-title">
            <div className="stitch-evaluate-heading">
              <h2 id="detail-evaluation-title">내 평가 남기기</h2>
              {inlineEvaluation && !alreadyReviewed && !evaluationDisabled &&
                <button type="button" className="stitch-eval-expand" onClick={onEvaluate} aria-label="아이디어 평가하기" title="아이디어 평가하기 · 평가 창 열기"><Expand size={17} aria-hidden="true" /></button>}
            </div>
            {inlineEvaluation && !alreadyReviewed && !evaluationDisabled ? <>
              {!demoMetrics && !i.sample && <p>보상 대상인 최초 유효 평가에는 5 REP와 5 잠정 MP가 적립됩니다.</p>}
              {inlineEvaluation}
            </> : <>
              <p>{alreadyReviewed ? "평가 내용은 아래 커뮤니티 피드백에서 확인할 수 있습니다." : "아이디어의 좋은 점과 개선할 점을 창작자에게 알려주세요."}</p>
              <Button
            className="full"
            onClick={onEvaluate}
            disabled={alreadyReviewed || evaluationDisabled}
          >
            {alreadyReviewed ? (
              <>
                <Check size={17} /> 평가를 남겼어요
              </>
            ) : (
              "아이디어 평가하기"
            )}
          </Button>
            </>}
            {!demoMetrics && i.visibility === "published" && !i.sample && <p className="stitch-detail-funding-note">리워드 펀딩은 운영자 심사를 거쳐 발행되며, 커뮤니티 검증 결과가 펀딩 페이지에 함께 공개됩니다. 작성자는 이 IDEA로 펀딩을 신청할 수 있습니다.</p>}
          </section>
        </div>
        <section className="idea-about stitch-detail-story">
          {story ? <>
            <div className="stitch-story-block">
              <span>SCENE</span><h2>이런 장면에서 불편해요</h2><p>{story.problem}</p>
            </div>
            {i.workaround && <div className="stitch-story-block">
              <span>NOW</span><h2>지금은 이렇게 버텨요</h2><p>{i.workaround}</p>
            </div>}
            <div className="stitch-story-block">
              <span>METHOD</span><h2>이렇게 풀어보려 해요</h2>
              {locked && i.id ? <MethodLocked ideaId={i.id} access={i.solutionAccess ?? "public"} request={i.solutionRequest} /> : <p>{story.solution}</p>}
            </div>
            {i.questions && i.questions.length > 0 && <div className="stitch-story-block">
              <span>QUESTIONS</span><h2>창작자가 묻고 싶은 것</h2>
              <IdeaQuestions questions={i.questions} />
{i.id.startsWith("db-") && <QuestionResultsView ideaId={i.id} owner={owner} refresh={reviews.map(review => `${review.id}:${review.editCount ?? 0}`).join(",")} />}
            </div>}
          </> : <div className="stitch-story-block"><h2>어떤 아이디어인가요?</h2><p>{i.description}</p></div>}
          {owner && i.id && i.solutionAccess && <MethodActivity ideaId={i.id} access={i.solutionAccess} />}
            {(i.targetAudience || i.sample?.targetAudience || i.developmentStage || i.sample?.developmentStage) && <dl className="stitch-story-facts">
              {(i.targetAudience || i.sample?.targetAudience) && <div><dt>대상 사용자</dt><dd>{i.targetAudience || i.sample?.targetAudience}</dd></div>}
              {(i.developmentStage || i.sample?.developmentStage) && <div><dt>개발 단계 · 작성자 자가 신고</dt><dd>{i.developmentStage || i.sample?.developmentStage}</dd></div>}
            </dl>}
            {i.richContent ? <RichIdeaContent content={i.richContent} imageUrls={i.mediaUrlsByPath}/> : i.details && <p className="whitespace-pre-wrap">{i.details}</p>}
            {i.evidenceUrl?.startsWith("https://") && <p><a className="underline" href={i.evidenceUrl} target="_blank" rel="noopener noreferrer">작성자가 첨부한 참고 자료</a></p>}
            {!i.richContent && i.mediaUrls?.slice(1).map((url,n) => <Image key={url} src={url} alt={`추가 첨부 이미지 ${n+1}`} width={900} height={600} unoptimized />)}
          </section>
        <section
            className="idea-reviews stitch-detail-feedback"
            aria-labelledby="idea-reviews-title"
          >
            <div className="evidence-section-heading">
              <div>
                <h2 id="idea-reviews-title">커뮤니티 평가 및 피드백</h2>
              </div>
              <span className="stitch-feedback-count">총 {i.evaluations}건</span>
            </div>
            {reviews.map((r, n) => (
              <article className="evidence-review" key={r.id ?? n}>
                <div className="review-author">
                  <StitchAvatar name={r.author ?? (r.mine ? "나" : "평가자")} />
                  <b>{r.author ?? (r.mine ? "나" : "평가자")}</b>
                  <WorkLabel label={r.authorWork} />
                  <StitchBadge tone="tertiary">
                    {(r.mine ?? !r.id) ? "내 평가" : "커뮤니티 평가"}{r.deep ? " · 심층" : ""}
                  </StitchBadge>
                </div>
                <div className="review-verdict">
                  <span>필요성 · {r.needed}</span>
                  <span>구매 의향 · {r.purchase}</span>
                  <span>적정 가격 · {r.price.toLocaleString()}원</span>
                </div>
                <dl>
                  <dt>좋은 점</dt>
                  <dd>{r.good}</dd>
                  <dt>개선할 점</dt>
                  <dd>{r.improve}</dd>
                </dl>
                {r.id && i.id.startsWith("db-") && (r.creatorReply || r.appliedAt || r.canRespond) && <ReviewResponse ideaId={i.id} review={r} onSaved={onRefreshReviews} />}
                {r.quality?.status === "completed" && r.quality.total !== null && (
                  <details>
                    <summary>AI 평가 품질 {r.quality.total}/100 · {r.quality.total >= highQualityThreshold ? "고품질" : "점수 근거 보기"}</summary>
                    <ul>{qualityCriteria.map(key => <li key={key}>{qualityRubric[key].label} {r.quality?.[key]}/{qualityRubric[key].max}</li>)}</ul>
                    <p>{r.quality.explanation}</p>
                    <small>AI가 분석한 참고 점수입니다.</small>
                  </details>
                )}
                {r.mine && r.quality && r.quality.status !== "completed" && (
                  <div>
                    <p>{!r.qualityAvailable ? "AI 품질 분석 준비 중" : r.quality.status === "blocked" ? "AI 분석에 운영자 확인이 필요합니다." : r.quality.status === "failed" ? "AI 분석을 자동으로 다시 시도할 예정입니다." : "AI 품질 분석 대기 중"}</p>
                    {r.qualityAvailable && <Button type="button" variant="outline" onClick={onRefreshReviews}>분석 상태 새로고침</Button>}
                    {r.qualityAvailable && r.id && r.quality.status === "pending" && (
                      <Button type="button" variant="outline" onClick={() => onRetryReviewQuality?.(r.id!)}>분석 다시 요청</Button>
                    )}
                  </div>
                )}
                <button className="helpful" disabled={!r.id || r.mine} aria-pressed={r.marked ?? false}
                  onClick={() => { if (r.id) onHelpful(r.id); }}>
                  <ThumbsUp size={14} /> 도움이 됐어요 {r.helpfulCount ?? 0}
                </button>
                {(r.mine ?? !r.id) && <small className="self-helpful-note">내 평가에는 &lsquo;도움돼요&rsquo;를 누를 수 없어요.</small>}
                {r.mine && <div className="flex flex-wrap gap-2 mt-3">
                  {r.canEdit && <Button type="button" variant="outline" size="sm" onClick={() => onEditReview?.(r)}>평가 수정</Button>}
                  {r.canDelete && <Button type="button" variant="outline" size="sm" onClick={onDeleteReview}>평가 삭제</Button>}
                  {!!r.editCount && <span className="muted">수정 {r.editCount}회</span>}
                </div>}
              </article>
            ))}
            {hasSeedReviews &&
              evaluators.map((person, index) => {
                const key = `${i.id}-${person.id}`;
                return (
                  <article className="evidence-review" key={key}>
                    <div className="review-author">
                      <Link href={`/profile/${person.id}`}>
                        <StitchAvatar name={person.name.slice(1)} />
                        <b>{person.name}</b>
                      </Link>
                      <span className="badge">{tierFor(person.reputation + helpful.filter(h => h.endsWith("-" + person.id)).length * 5)}</span>
                      <span className="review-kind">심층 평가</span>
                    </div>
                    <div className="review-verdict">
                      <span>
                        필요성 · {index === 0 ? "필요해요" : "공감해요"}
                      </span>
                      <span>
                        구매 의향 · {index === 0 ? "있어요" : "고민 중이에요"}
                      </span>
                    </div>
                    <dl>
                      <dt>좋은 점</dt>
                      <dd>
                        {seededReview(i.category, index).good}
                      </dd>
                      <dt>개선할 점</dt>
                      <dd>
                        {seededReview(i.category, index).improve}
                      </dd>
                    </dl>
                    <button
                      className="helpful"
                      aria-pressed={helpful.includes(key)}
                      onClick={() => onHelpful(key)}
                    >
                      <ThumbsUp size={14} /> 도움이 됐어요{" "}
                      {seededReview(i.category, index).helpful + Number(helpful.includes(key))}
                    </button>
                  </article>
                );
              })}
            {!hasSeedReviews && reviews.length === 0 && (
              <div className="empty">
                <MessageCircle size={24} />
                <h3>첫 번째 시선을 기다리고 있어요</h3>
                <p>이 아이디어를 더 나아지게 할 평가를 남겨주세요.</p>
              </div>
            )}
            {hasSeedReviews && (
              <p className="review-sample-note">
                전체 평가 집계 중 대표 의견을 표시합니다. 프로토타입용 예시
                평가입니다.
              </p>
            )}
          </section>
      </div>
    </div>
  );
}
