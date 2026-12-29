"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import Image from "next/image";
import clsx from "clsx";
import { AgentIcon } from "@/components/ui/AgentIcon/AgentIcon";
import { McpIcon } from "@/components/ui/McpApp/McpApp";
import s from "./AgentLines.module.scss";

const agents = ["claude", "claude-code", "codex", "antigravity"] as const;
// 데모에 나오는 Claude Code와 Codex는 매번, 나머지는 한 번에 하나씩 돌아가며 움직인다. 수가 바뀌면 SCSS의 $guests도 바꾼다.
const guests: readonly string[] = ["claude", "antigravity"];

// spots는 agents 순서의 [x, y, 지름]이다. 일부러 줄을 맞추지 않되 제목과 버튼은 비켜 간다.
// 선은 end 높이의 가운데 점으로 모이고, bend 높이까지 늘어졌다가 pull만큼 가운데로 당겨진다.
const layouts = {
  in: {
    wide: { width: 1200, height: 250, end: 250, bend: 234, pull: .5,
      spots: [[58, 44, 46], [214, 168, 60], [1046, 50, 54], [1146, 172, 44]] },
    compact: { width: 354, height: 88, end: 88, bend: 66, pull: 1,
      spots: [[36, 40, 34], [118, 20, 42], [226, 34, 38], [314, 17, 34]] },
  },
  out: {
    wide: { width: 1200, height: 250, end: 0, bend: 12, pull: .18,
      spots: [[34, 88, 46], [112, 204, 60], [1090, 126, 54], [1166, 220, 44]] },
    compact: { width: 354, height: 88, end: 0, bend: 22, pull: 1,
      spots: [[36, 50, 34], [118, 67, 42], [226, 52, 38], [314, 71, 34]] },
  },
} as const;

function Layout({ name, direction }: { name: "wide" | "compact"; direction: "in" | "out" }) {
  const { width, height, end, bend, pull, spots } = layouts[direction][name];
  const center = width / 2;
  const nodes = agents.map((agent, i) => {
    const [x, y, size] = spots[i]!;
    return {
      agent, size,
      turn: { "--turn": guests.indexOf(agent) } as CSSProperties,
      place: { left: `${x / width * 100}%`, top: `${y / height * 100}%`, width: size, height: size },
      path: `M${x} ${y}C${x} ${bend} ${x + (center - x) * pull} ${bend} ${center} ${end}`,
    };
  });
  return <div className={clsx(s.lines, s[name], s[direction])}>
    <svg viewBox={`0 0 ${width} ${height}`} fill="none">
      {nodes.map(({ agent, path }) => <path key={agent} className={s.line} d={path} />)}
      {nodes.map(({ agent, path, turn }) => <g key={agent} className={s.beam} data-agent={agent} style={turn}>
        <path pathLength="100" d={path} /><path pathLength="100" d={path} />
      </g>)}
    </svg>
    {nodes.map(({ agent, size, turn, place }) => {
      const logo = Math.round(size * .5);
      return <span key={agent} className={s.agent} data-agent={agent} style={{ ...turn, ...place }}>
        <span>{agent === "claude" ? <McpIcon app={{ name: "Claude", key: "claude" }} size={logo} /> : <AgentIcon agent={agent} size={logo} decorative />}</span>
      </span>;
    })}
    <span className={s.mark}><Image unoptimized src="/landing/brand.webp" alt="" width={32} height={32} /></span>
  </div>;
}

// 이름과 지원 목록은 Integrations가 알려 주므로 여기서는 흐름만 그린다.
export function AgentLines({ direction }: { direction: "in" | "out" }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 들어오는 선은 데모와 함께 멈추도록 HeroStory가 제어한다.
    if (direction === "in") return;
    const node = container.current!;
    const observer = new IntersectionObserver(([entry]) => node.toggleAttribute("data-away", !entry?.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [direction]);
  return <div className={s.root} ref={container} aria-hidden="true">
    <Layout name="wide" direction={direction} />
    <Layout name="compact" direction={direction} />
  </div>;
}
