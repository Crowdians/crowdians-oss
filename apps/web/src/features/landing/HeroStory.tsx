"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { AgentLines } from "./AgentLines";
import { HeroCodexScene } from "./HeroCodexScene";
import { HeroInboxScene } from "./HeroInboxScene";
import { HeroRecordScene } from "./HeroRecordScene";
import s from "./HeroStory.module.scss";

// 순서와 개수가 바뀌면 SCSS의 $captions도 바꾼다.
const captions = [
  "평소처럼 AI와 이야기하세요.",
  "대화 전체가 아니라, 결정과 이유만.",
  "남길 기록은 직접 골라요.",
  "다른 AI도 같은 결정에서 시작해요.",
] as const;

export function HeroStory() {
  const { t } = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = container.current!;
    let visible = true;
    function update() {
      node.toggleAttribute("data-away", document.hidden || !visible);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      update();
    });
    update();
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const label = t("Crowdians 사용 과정 데모");
  // 기록 장면에서 정리한 내용이 검토함과 Codex 장면까지 그대로 이어진다.
  const title = t("장바구니에서 배송비 미리 보여 주기");
  const decision = t("사용자는 예상 배송비를 장바구니의 주문 금액 옆에 보여 주기로 했다.");
  return <div className={s.frame} role="group" aria-label={label}>
    <AgentLines direction="in" />
    <div className={s.story} data-paused={paused} ref={container}>
      <div className={s.scenes} aria-hidden="true" inert>
        <HeroRecordScene title={title} decision={decision} />
        <HeroInboxScene title={title} decision={decision} />
        <HeroCodexScene title={title} />
      </div>
      <div className={s.captions} aria-hidden="true">
        {captions.map(caption => <span key={caption}>{t(caption)}</span>)}
      </div>
      <button className={s.toggle} type="button" aria-label={label + " · " + t(paused ? "재생" : "일시정지")}
        onClick={() => setPaused(value => !value)}>
        <svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path d={paused ? "M5 2l13 8-13 8z" : "M4 3h4v14H4zM12 3h4v14h-4z"} />
        </svg>
      </button>
      <span className={s.summary}>{t("Claude Code와 나눈 대화에서 결정과 이유만 기록으로 정리해요. 검토함에서 확인해 문서로 등록하면, 일주일 뒤 Codex가 같은 결정을 찾아 작업을 이어 가요.")}</span>
    </div>
  </div>;
}
