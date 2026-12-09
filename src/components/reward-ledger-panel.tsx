import Link from "next/link";
import { rewardTierFor, type RewardEntry, type RewardSummary } from "@/lib/rewards";
import { formatDelta, formatMp, formatRep, rewardRules, terms, tierLabel } from "@/lib/terms";

const rewardNames: Record<RewardEntry["kind"], string> = {
  first_review: "최초 유효 평가",
  helpful: `받은 '${terms.helpful}'`,
  ai_quality: "AI 품질 보상",
  adjustment: "보상 정정",
};
const timestamp = new Intl.DateTimeFormat("ko-KR", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul"});

export function RewardLedgerPanel({rewards, loading = false}: {rewards?: RewardSummary | null; loading?: boolean}) {
  return <section className="panel space-y-4 stitch-reward-panel" aria-label="활동 점수·포인트 보상">
    <div className="stitch-reward-heading"><div><span>활동과 신뢰</span><h2>활동 점수·포인트</h2></div><p>커뮤니티에 기여한 활동을 원장 기준으로 확인합니다. <Link href="/guide">적립 규칙 보기</Link></p></div>
    {loading ? <p role="status">보상 내역을 불러오는 중입니다.</p> : rewards ? <>
      <dl className="grid gap-4 sm:grid-cols-3 stitch-reward-summary">
        <div><dt>평가자 등급</dt><dd className="font-semibold">{tierLabel(rewardTierFor(rewards.rep))} · {terms.rep} {formatRep(rewards.rep)}</dd></div>
        <div><dt>{terms.pendingMp}</dt><dd className="font-semibold">{formatMp(rewards.pending_mp)}</dd></div>
        <div><dt>후원 할인에 쓸 수 있는 포인트</dt><dd className="font-semibold">{rewards.usable_mp === null || rewards.usable_mp === undefined ? "확인할 수 없음" : formatMp(rewards.usable_mp)}</dd></div>
      </dl>
      <p className="info-note">활동 점수와 포인트는 원장 도입 이후 인정된 활동부터 반영합니다. 기존 평가와 &lsquo;{terms.helpful}&rsquo;는 활동 내역에 남습니다. 포인트는 모의 포인트입니다. 모의 후원 때 1P = 100원으로 {rewardRules.mpDiscountShare}까지 할인받을 수 있고, 예약을 취소하면 돌려받습니다. 현금 교환은 없습니다.</p>
      {!rewards.entries.some(entry => entry.kind === "ai_quality") && <p>AI 품질 보상 · 아직 없음 (평가가 {rewardRules.aiQuality.threshold}점 이상이면 활동 점수 +{rewardRules.aiQuality.rep}·포인트 +{rewardRules.aiQuality.mp}P)</p>}
      <h3 className="font-semibold stitch-ledger-title">최근 적립·정정</h3>
      {rewards.entries.length ? <ul className="stitch-ledger" aria-label="최근 적립과 정정 내역">
        {rewards.entries.map(entry => <li className="grid gap-1 border-t border-border py-3 sm:grid-cols-[1fr_auto]" key={entry.id}>
          <div>
            <p className="font-medium">{rewardNames[entry.kind]}</p>
            <time className="text-sm" dateTime={entry.created_at}>{timestamp.format(new Date(entry.created_at))}</time>
            {entry.reason && <p className="text-sm">{entry.reason}</p>}
            {entry.state === "cap_pending" && <p className="text-sm">일일 한도 초과로 미적립 · 이월 없음</p>}
          </div>
          <p className="text-sm sm:text-right">{terms.rep} {formatDelta(entry.rep_delta, "점")} · 포인트 {formatDelta(entry.pending_mp_delta, "P")}</p>
        </li>)}
      </ul> : <p>아직 기록된 적립이나 정정이 없습니다.</p>}
    </> : <p role="status">보상 내역을 불러올 수 없습니다.</p>}
  </section>;
}
