"use client";

import { useEffect, useRef, useState } from "react";
import { formatMp, terms } from "@/lib/terms";
import "./reward-burst.css";

/** What the server says a review just earned (from the reward ledger, not a guess). */
export type EarnedReward = { rep: number; mp: number; capped: boolean };

const eventName = "proof:reward";

/** Show the earned points rising from the page and flying into the account / points link. */
export function celebrateReward(reward: EarnedReward) {
  window.dispatchEvent(new CustomEvent<EarnedReward>(eventName, { detail: reward }));
}

/** The first visible element marked data-reward-target: the header account link, or the points tab on mobile. */
function rewardTarget() {
  return [...document.querySelectorAll<HTMLElement>("[data-reward-target]")]
    .map(element => ({ element, rect: element.getBoundingClientRect() }))
    .find(({ rect }) => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) ?? null;
}

export function RewardBurst() {
  const [reward, setReward] = useState<(EarnedReward & { key: number }) | null>(null);
  const badge = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const show = (event: Event) => setReward({ ...(event as CustomEvent<EarnedReward>).detail, key: Date.now() });
    window.addEventListener(eventName, show);
    return () => window.removeEventListener(eventName, show);
  }, []);

  useEffect(() => {
    const element = badge.current;
    if (!reward || !element) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = rewardTarget();
    const start = element.getBoundingClientRect();
    const dx = target ? target.rect.left + target.rect.width / 2 - (start.left + start.width / 2) : 0;
    const dy = target ? target.rect.top + target.rect.height / 2 - (start.top + start.height / 2) : -80;
    const frames: Keyframe[] = still
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { transform: "translate(0, 24px) scale(.6)", opacity: 0 },
          { transform: "translate(0, 0) scale(1.12)", opacity: 1, offset: 0.18 },
          { transform: "translate(0, 0) scale(1)", opacity: 1, offset: 0.28 },
          { transform: "translate(0, 0) scale(1)", opacity: 1, offset: 0.55 },
          { transform: `translate(${dx}px, ${dy}px) scale(.35)`, opacity: 0.2 },
        ];
    const animation = element.animate(frames, { duration: still ? 1800 : 1500, easing: "cubic-bezier(.3,.7,.3,1)", fill: "forwards" });
    animation.finished.then(() => {
      // The pulse outlives this effect (clearing the burst re-runs it), so its timer is not cancelled on cleanup.
      const landing = target?.element.isConnected ? target.element : rewardTarget()?.element;
      if (landing && !still) {
        landing.classList.add("reward-target-pulse");
        window.setTimeout(() => landing.classList.remove("reward-target-pulse"), 700);
      }
      setReward(current => current?.key === reward.key ? null : current);
    }).catch(() => {});
    return () => animation.cancel();
  }, [reward]);

  if (!reward) return null;
  return <div className="reward-burst-layer" aria-live="polite">
    <div ref={badge} key={reward.key} className="reward-burst">
      <b>+{formatMp(reward.mp)}</b>
      {reward.rep > 0 && <span>{terms.rep} +{reward.rep}</span>}
      <span className="sr-only">평가를 저장했어요. 포인트 {reward.mp}P와 {terms.rep} {reward.rep}점을 받았어요.</span>
    </div>
  </div>;
}
