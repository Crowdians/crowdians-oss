"use client";

import { useEffect, useRef, useState } from "react";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { McpIcon } from "@/components/ui/McpApp/McpApp";
import { useLocale } from "@/i18n/LocaleProvider";
import s from "./Integrations.module.scss";

function Tools({ duplicate = false }: { duplicate?: boolean }) {
  return <ul aria-hidden={duplicate}>
    <li><McpIcon app={{ name: "Claude", key: "claude" }} />Claude</li>
    {["claude-code","codex","antigravity"].map((agent,i) =>
      <li key={agent}><AgentIcon agent={agent} decorative />{["Claude Code","Codex","Antigravity"][i]}</li>)}
  </ul>;
}

export function Integrations() {
  const { t } = useLocale();
  const rail = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const node = rail.current!;
    const small = matchMedia("(width < 768px) and (prefers-reduced-motion: no-preference)");
    let visible = false;
    let frame = 0;
    let last = 0;
    let offset = 0;
    function advance(now: number) {
      const cycle = node.scrollWidth / 2;
      offset = (offset + (last ? now - last : 0) * cycle / 28000) % cycle;
      node.scrollLeft = offset;
      last = now;
      frame = requestAnimationFrame(advance);
    }
    function update() {
      cancelAnimationFrame(frame);
      last = 0;
      if (small.matches && visible && !paused && !document.hidden) {
        offset = node.scrollLeft;
        frame = requestAnimationFrame(advance);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      update();
    });
    observer.observe(node);
    small.addEventListener("change",update);
    document.addEventListener("visibilitychange",update);
    return () => {
      cancelAnimationFrame(frame);
      small.removeEventListener("change",update);
      document.removeEventListener("visibilitychange",update);
      observer.disconnect();
    };
  }, [paused]);
  return <div className={s.band}>
    {t("지금 쓰는 AI와 함께 사용하세요")}
    <div className={s.row}>
      <div className={s.rail} ref={rail} onPointerDown={() => setPaused(true)} onFocus={() => setPaused(true)}>
        <Tools /><Tools duplicate />
      </div>
      <button type="button" onClick={() => setPaused(!paused)} aria-label={t("연결 도구") + " · " + t(paused ? "재생" : "일시정지")}>{paused ? "▶" : "Ⅱ"}</button>
    </div>
  </div>;
}
