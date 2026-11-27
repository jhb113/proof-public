"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Heart,
  MessageCircle,
  ShieldCheck,
  ThumbsUp,
  Users,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { evaluators, ideas, type Idea } from "@/lib/mock";
import { getDemoIdeaConditions } from "@/lib/idea-validation";
import type { DatabaseIdea } from "@/lib/ideas/types";
import type { CommunityValidation, CommunityValidationLookup } from "@/lib/ideas/community-validation";
import { CommunityValidationPanel } from "@/components/community-validation-panel";
import { RichIdeaContent } from "@/components/rich-idea-content";

import { tierFor, seededReview } from "@/lib/reputation";

import type { IdeaReview } from "@/lib/ideas/reviews";
import { highQualityThreshold, qualityCriteria, qualityRubric } from "@/lib/ideas/review-quality";
type Props = {
  idea: Idea & { deepReviews: number } & Partial<DatabaseIdea>;
  reviews: (IdeaReview & { canEdit?:boolean; canDelete?:boolean; editCount?:number })[];
  evaluationDisabled?: boolean;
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

export function IdeaDetail({
  idea: i,
  reviews,
  evaluationDisabled,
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
  const conditions = demoMetrics ? getDemoIdeaConditions(i) : [];
  const completed = conditions.filter((c) => c.complete).length;
  const remaining = conditions.filter((c) => !c.complete);
  const hasSeedReviews = demoMetrics && ideas.some((idea) => idea.id === i.id);
  const alreadyReviewed = reviews.some(review => review.mine ?? !review.id);
  const story = "problem" in i && "solution" in i && typeof i.problem === "string" && typeof i.solution === "string"
    ? {problem:i.problem, solution:i.solution} : null;
  return (
    <div className="idea-workspace">
      <Link className="back" href="/ideas">
        <ArrowLeft size={15} /> 아이디어 둘러보기
      </Link>
      <header className="idea-heading">
        <div className="idea-heading-meta">
          <span className="badge">IDEA · {i.category}</span>
          {i.sample && <span className="sample-mark">샘플 프로젝트</span>}
          {demoMetrics && <span
            className={
              i.eligible ? "qualification-pill complete" : "qualification-pill"
            }
          >
            <ShieldCheck size={14} />
            {i.eligible ? "체험 검증 완료" : "체험 검증 중"}
          </span>}
        </div>
        <h1>{i.title}</h1>
        {(i.summary || i.sample?.summary) ? <p>{i.summary || i.sample?.summary}</p> : !story && <p>{i.description}</p>}
        <div className="idea-byline">
          <span className="avatar">{i.creator.slice(0, 2)}</span>
          <b>{i.creator}</b>
          <span>{i.sample ? "샘플 작성자" : "창작자"}</span>
          {"source" in i && i.source === "database" ? null : <span>체험 프로젝트</span>}
        </div>
      </header>
      {(demoMetrics || i.sample) && <section className="idea-interest" aria-label={i.sample ? "체험 평가 현황" : "커뮤니티 관심 현황"}>
        {demoMetrics && <div>
          <span>
            <Heart size={15} /> 관심을 보인 사람
          </span>
          <strong>
            {i.likes.toLocaleString()}
            <small>명</small>
          </strong>
        </div>}
        <div>
          <span>
            <Users size={15} /> 평가자 수
          </span>
          <strong>
            {i.evaluations.toLocaleString()}
            <small>명</small>
          </strong>
        </div>
        <div>
          <span>긍정 평가율</span>
          <strong>
            {i.evaluations ? i.positive + "%" : "—"}
          </strong>
          <p>이 아이디어가 필요해요</p>
        </div>
        <div className="purchase-stat">
          <span>실제 구매 의향</span>
          <strong>
            {i.evaluations ? i.purchase + "%" : "—"}
          </strong>
          <p>출시되면 사용·구매하고 싶어요</p>
        </div>
      </section>}
      <div className="idea-evidence-layout">
        <div className="idea-story-column">
          <figure className="idea-concept">
            <Image
              src={(i.coverPath ? i.mediaUrlsByPath?.[i.coverPath] : undefined) || (!i.richContent ? i.mediaUrls?.[0] : undefined) || i.image}
              alt={i.title + " 사용 환경 컨셉 이미지"}
              width={1200}
              height={700}
              unoptimized
              priority
              onError={event => {
                if (!event.currentTarget.src.endsWith("/project-fallback.svg")) event.currentTarget.src = "/project-fallback.svg";
              }}
            />
            <figcaption>
              {i.sample ? "사용 상황을 보여주는 참고 이미지입니다. 실제 제작 결과물 사진은 아닙니다." : i.mediaUrls?.length ? "작성자가 첨부한 이미지입니다." : "아이디어의 사용 환경을 보여주는 컨셉 이미지입니다."}
            </figcaption>
          </figure>
          <section className="idea-about">
            <h2>어떤 아이디어인가요?</h2>
            {story ? <dl className="editorial-story"><dt>해결하려는 문제</dt><dd>{story.problem}</dd><dt>제안하는 해결 방법</dt><dd>{story.solution}</dd></dl> : <p>{i.description}</p>}
            {(i.targetAudience || i.sample?.targetAudience || i.developmentStage || i.sample?.developmentStage) && <dl className="editorial-story">
              {(i.targetAudience || i.sample?.targetAudience) && <><dt>대상 사용자</dt><dd>{i.targetAudience || i.sample?.targetAudience}</dd></>}
              {(i.developmentStage || i.sample?.developmentStage) && <><dt>개발 단계 · 작성자 자가 신고</dt><dd>{i.developmentStage || i.sample?.developmentStage}</dd></>}
            </dl>}
            {i.richContent ? <RichIdeaContent content={i.richContent} imageUrls={i.mediaUrlsByPath}/> : i.details && <p className="whitespace-pre-wrap">{i.details}</p>}
            {i.evidenceUrl?.startsWith("https://") && <p><a className="underline" href={i.evidenceUrl} target="_blank" rel="noopener noreferrer">작성자가 첨부한 참고 자료</a></p>}
            {!i.richContent && i.mediaUrls?.slice(1).map((url,n) => <Image key={url} src={url} alt={`추가 첨부 이미지 ${n+1}`} width={900} height={600} unoptimized />)}
            <div className="idea-question">
              <MessageCircle size={19} />
              <p>
                어떤 상황에서 필요할까요? 구매를 망설이게 하는 점과 개선할 점을
                함께 들려주세요.
              </p>
            </div>
          </section>
          <section
            className="idea-reviews"
            aria-labelledby="idea-reviews-title"
          >
            <div className="evidence-section-heading">
              <div>
                <h2 id="idea-reviews-title">사람들은 이렇게 평가했어요</h2>
                <p>찬성보다 중요한 건 구체적이고 도움이 되는 의견이에요.</p>
              </div>
              <span className="badge">심층 평가 {i.deepReviews}개</span>
            </div>
            {reviews.map((r, n) => (
              <article className="evidence-review" key={r.id ?? n}>
                <div className="review-author">
                  <span className="avatar">{r.author?.slice(0, 2) ?? "지우"}</span>
                  <b>{r.author ?? "김지우"}</b>
                  <span className="badge">
                    {(r.mine ?? !r.id) ? "내 평가" : "커뮤니티 평가"}{r.deep ? " · 심층" : ""}
                  </span>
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
                {(r.mine ?? !r.id) && <small className="self-helpful-note">내 평가에는 Helpful을 누를 수 없어요.</small>}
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
                        <span className="avatar">{person.name.slice(1)}</span>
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
        <aside
          className="idea-qualification"
          id="idea-validation"
          aria-labelledby="qualification-title"
        >
          <div className="qualification-header">
            <span className="eyebrow">{demoMetrics ? "데모 지표" : "커뮤니티 검증"}</span>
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
              <CommunityValidationPanel validation={communityValidation} lookup={validationStatus} loading={validationLoading} />}
          {i.sample?.allowReviews === false ? <p className="info-note">샘플 프로젝트는 현재 평가를 받지 않습니다.</p> : i.sample ? <p className="info-note">체험 평가 · 이 프로젝트의 평가와 Helpful은 샘플 화면에 표시되며, 정식 평가 활동과 REP·MP 보상에는 반영되지 않습니다.</p> : null}
          {!demoMetrics && i.visibility === "published" && !i.sample && <p className="info-note">운영 펀딩 신청이 열리면 검증 우수 배지와 별도로 운영자 심사를 거칩니다.</p>}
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
          {demoMetrics && <><button
            className="secondary-action"
            aria-pressed={liked}
            onClick={onLike}
          >
            <Heart size={17} fill={liked ? "currentColor" : "none"} /> 좋아요{" "}
            {i.likes}
            <MessageCircle size={16} /> 의견 {i.comments}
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
      </div>
      <div className="idea-mobile-action"><a href="#idea-validation">검증과 평가 보기 <ArrowRight size={16} /></a></div>
    </div>
  );
}
