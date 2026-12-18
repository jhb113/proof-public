import type { CommunityValidation, CommunityValidationLookup } from "@/lib/ideas/community-validation";

const statusText: Record<CommunityValidation["status"], string> = {
  sample_excluded: "검증 대상 제외",
  reverification: "재검증 중",
  collecting_reviews: "평가 수집 중",
  quality_pending: "품질 미판정",
  criteria_not_met: "기준 미달",
  criteria_met: "검증 기준 충족",
};

const reasonText: Record<CommunityValidation["reason"], string> = {
  sample_practice: "공식 샘플의 체험 평가는 검증 우수 배지 집계에서 제외됩니다.",
  suspected_manipulation: "평가 활동을 확인하고 있습니다.",
  conditions_changed: "평가 조건이 바뀌어 지표를 다시 확인하고 있습니다.",
  scheduled_recheck: "30일 재검증 기한이 지났습니다.",
  aggregation_issue: "집계에 사용한 데이터를 확인하고 있습니다.",
  insufficient_reviewers: "현재 버전의 유효 평가자가 15명 미만입니다.",
  positive_intent_below_target: "긍정 구매·이용 의향이 40%에 미치지 않습니다.",
  quality_unscored: "현재 버전의 유효 평가에 아직 채점되지 않은 의견이 있습니다.",
  high_quality_below_target: "AI 품질 75점 이상인 평가의 비율이 60%에 미치지 않습니다.",
  issuance_disabled: "현재 버전에서 유효 평가자 15명 이상, 긍정 구매·이용 의향 40% 이상을 충족했습니다.",
};

/**
 * The AI quality gate is off (proof_private.validation_settings.require_quality = false), so the badge rests on
 * reviewers and purchase intent; the quality share is shown for reference only. Flip this with the setting.
 */
const qualityGate = false;

export function CommunityValidationPanel({validation, lookup, loading, demo = false}: {
  validation?: CommunityValidation | null;
  lookup?: CommunityValidationLookup;
  loading?: boolean;
  /** A seeded demo case: its reviewers are demo accounts, so its badge is a demo badge. */
  demo?: boolean;
}) {
  if (loading) return <p className="info-note" role="status">검증 지표를 불러오는 중입니다.</p>;
  if (lookup === "unavailable") return <p className="info-note" role="status">검증 지표를 불러오지 못했습니다.</p>;
  if (lookup === "not_found") return <p className="info-note">표시할 검증 지표가 없습니다.</p>;
  if (!validation) return <p className="info-note">검증 지표를 확인할 수 없습니다.</p>;
  const {reviewers, scored_reviews, purchase_percent, quality_percent, status, reason, benefits_held, badge_awarded} = validation;

  return (
    <div className="space-y-3">
      {status !== "sample_excluded" && <dl>
        <div className="qualification-condition">
          <dt>유효 평가자</dt>
          <dd><strong>{reviewers}명</strong> / 기준 15명</dd>
          <progress className="validation-count-progress" aria-label="유효 평가자 기준 진행률" max={15} value={Math.min(reviewers, 15)} />
        </div>
        <div className="qualification-condition">
          <dt>긍정 구매·이용 의향</dt>
          <dd><strong>{purchase_percent === null ? "응답 없음" : purchase_percent + "%"}</strong> / 기준 40%</dd>
        </div>
        {(scored_reviews > 0 || status === "quality_pending") && <div className="qualification-condition">
          <dt>AI 고품질 평가 비율</dt>
          <dd>
            <strong>{quality_percent === null ? "미판정" : quality_percent + "%"}</strong>{qualityGate ? " / 기준 60%" : " · 참고 지표"}
            {quality_percent === null && reviewers > 0 && <p>유효 평가 {reviewers}건 중 {scored_reviews}건 채점</p>}
            <p>{qualityGate ? "AI 품질 75점 이상인 평가를 집계합니다." : "AI 품질 75점 이상인 평가의 비율이에요. 지금은 배지 조건에 들어가지 않아요."}</p>
          </dd>
        </div>}
      </dl>}
      <div className="info-note" role="status">
        <div>
          <b>{badge_awarded ? (demo ? "시연 검증 배지" : "검증 우수 배지 발급") : statusText[status]}</b>
          <p>{badge_awarded ? (demo ? "시연 평가자의 평가로 기준을 채운 예시예요. 실제 커뮤니티 검증이 아니에요." : "현재 버전이 유효 평가자 15명 이상, 긍정 구매·이용 의향 40% 이상을 충족해 배지가 발급됐습니다. 새 버전이 적용되면 다시 집계합니다.") : reasonText[reason]}</p>
          {benefits_held && <p>검색·추천 혜택을 보류합니다.</p>}
        </div>
      </div>
    </div>
  );
}
