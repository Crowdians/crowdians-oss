"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { useLocale } from "@/i18n/LocaleProvider";
import s from "./HeroRecordScene.module.scss";

// 대화의 어느 말이 기록의 어느 단락이 되는지 잇는다. 나타나는 시각은 SCSS의 $tones에 있다.
const tones = ["detail", "background", "open"] as const;
type Tone = (typeof tones)[number];
type Message = { text: string; lead?: string; user?: boolean; tone?: Tone };

const messages: readonly Message[] = [
  { user: true, lead: "결제 직전에 많이 이탈해.", text: "8명 중 5명은 결제할 때야 배송비를 알았대.", tone: "background" },
  { text: "장바구니에서 예상 배송비를 보여 주면 어때요?" },
  { user: true, text: "좋아. 주문 금액 옆에 보여 주자.", tone: "detail" },
  { text: "어느 주소로 계산할까요?" },
  { user: true, text: "그건 나중에 정하자.", tone: "open" },
];

// 움직이는 중에도 제자리를 알 수 있도록 transform이 빠진 배치 좌표를 쓴다.
function place(node: HTMLElement, root: HTMLElement) {
  let left = 0;
  let top = 0;
  for (let at: HTMLElement | null = node; at && at !== root; at = at.offsetParent as HTMLElement | null) {
    left += at.offsetLeft;
    top += at.offsetTop;
  }
  return { left, right: left + node.offsetWidth, middle: top + node.offsetHeight / 2 };
}

function connect(root: HTMLElement, tone: Tone) {
  const from = place(root.querySelector<HTMLElement>(`[data-from=${tone}]`)!, root);
  const to = place(root.querySelector<HTMLElement>(`[data-to=${tone}]`)!, root);
  if (to.left > from.right) {
    const center = (from.right + to.left) / 2;
    return `M${from.right} ${from.middle}C${center} ${from.middle} ${center} ${to.middle} ${to.left} ${to.middle}`;
  }
  // 위아래로 놓이면 왼쪽 여백으로 돌아 내려간다. 멀리 갈수록 바깥쪽으로 그려 서로 겹치지 않게 한다.
  const bend = Math.min(30, 12 + (to.middle - from.middle) / 18);
  return `M${from.left} ${from.middle}C${from.left - bend} ${from.middle} ${to.left - bend} ${to.middle} ${to.left} ${to.middle}`;
}

export function HeroRecordScene({ title, decision }: { title: string; decision: string }) {
  const { t } = useLocale();
  const board = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);

  useEffect(() => {
    const node = board.current!;
    const observer = new ResizeObserver(() => setPaths(tones.map(tone => connect(node, tone))));
    observer.observe(node);
    for (const card of node.querySelectorAll("[data-card]")) observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const sections: Record<Tone, readonly [string, string]> = {
    detail: [t("내용"), decision],
    background: [t("배경"), t("인터뷰 참여자 8명 중 5명이 결제 단계에서야 배송비를 알았다. AI가 미리 보여 주자고 제안했고 사용자가 동의했다.")],
    open: [t("남은 것"), t("배송비를 계산할 주소는 아직 정하지 않았다.")],
  };
  return <div className={s.scene}><div className={s.board} ref={board}>
    <div className={s.chat} data-card="">
      <div className={s.bar}><AgentIcon agent="claude-code" size={16} decorative />Claude Code<span>~/store</span></div>
      {messages.map(({ text, lead, user, tone }) =>
        <div key={text} className={clsx(s.message, user && s.user)} data-from={tone}>
          {lead && t(lead) + " "}{tone ? <mark data-tone={tone}>{t(text)}</mark> : t(text)}
        </div>)}
    </div>
    <div className={s.note} data-card="">
      <div className={s.bar}>note.md<span className={s.sent}>✓ {t("검토함으로 보냈어요")}</span></div>
      <b className={s.title}>{title}</b>
      {tones.map(tone => <div key={tone} className={s.section} data-tone={tone} data-to={tone}>
        <strong>{sections[tone][0]}</strong>
        <div>{sections[tone][1]}</div>
      </div>)}
    </div>
    {/* 다른 요소와 같은 시각에 재생되도록 좌표를 재기 전에도 자리를 만들어 둔다. */}
    <svg className={s.lines} fill="none">
      {tones.map((tone, i) => <path key={tone} data-tone={tone} pathLength={1} d={paths[i]} />)}
    </svg>
  </div></div>;
}
