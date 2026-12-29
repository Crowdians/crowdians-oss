"use client";

import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { interpolatePositions, layoutGraph } from "../model/layout";
import type { GraphEdge, GraphNode } from "../model/types";

// 그래프의 CSS 전환 시간(styles/_tokens.scss의 --motion-layout)과 맞춘다.
const LAYOUT_DURATION_MS = 280;
const motionQuery = "(prefers-reduced-motion: no-preference)";

function subscribeMotion(notify: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function useGraphPositions(nodes: GraphNode[], edges: GraphEdge[]) {
  const target = useMemo(() => layoutGraph(nodes, edges), [nodes, edges]);
  const animate = useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const [positions, setPositions] = useState(target);
  const current = useRef(target);
  if (!animate && positions !== target) setPositions(target);

  useLayoutEffect(() => {
    // 연속으로 필터를 바꾸면 직전 목표가 아니라 마지막으로 그린 위치에서 이어 간다.
    const from = current.current;
    if (from === target) return;
    if (!animate) {
      current.current = target;
      return;
    }
    const start = performance.now();
    let frame: number;
    function move(now: number) {
      const progress = Math.min(1, Math.max(0, now - start) / LAYOUT_DURATION_MS);
      const eased = 1 - (1 - progress) ** 3;
      current.current = interpolatePositions(from, target, eased);
      setPositions(current.current);
      if (progress < 1) frame = requestAnimationFrame(move);
    }
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [target, animate]);

  return positions;
}
