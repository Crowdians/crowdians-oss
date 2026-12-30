"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import { useGraphPositions } from "../../hooks/use-graph-positions";
import { GRAPH_SIZE } from "../../model/layout";
import type { GraphEdge, GraphNode } from "../../model/types";
import styles from "./GraphCanvas.module.scss";

type Props = { showLabels: boolean; nodes: GraphNode[]; edges: GraphEdge[]; selectedId: string | null; zoom: number; onSelect: (id: string | null) => void };

const MAX_LABEL = 14;
const shorten = (t: string) => (t.length > MAX_LABEL ? `${t.slice(0, MAX_LABEL)}…` : t);

// 문서(노드)와 링크(선)를 SVG로 그린다. 선택한 문서와 이어진 선만 진하게, 나머지는 옅게 보여 준다.
export function GraphCanvas({ showLabels, nodes, edges, selectedId, zoom, onSelect }: Props) {
  const { t: msg } = useLocale();
  const positions = useGraphPositions(nodes, edges);
  const height = Object.values(positions).reduce((max, p) => Math.max(max, p.y + 68), GRAPH_SIZE.height);
  const related = useMemo(() => {
    if (selectedId === null) return null;
    const ids = new Set([selectedId]);
    for (const { source, target } of edges) {
      if (source === selectedId) ids.add(target);
      if (target === selectedId) ids.add(source);
    }
    return ids;
  }, [edges, selectedId]);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  return (
    <svg
      className={clsx(styles.svg, !showLabels && styles.compact)}
      role="group"
      aria-label={msg("문서 링크 그래프")}
      viewBox={`0 0 ${GRAPH_SIZE.width} ${height}`}
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; try { (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId); } catch { /* 포인터가 이미 끝난 경우 무시 */ } }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        d.x = e.clientX; d.y = e.clientY;
        setPan((p) => ({ x: p.x + dx / zoom, y: p.y + dy / zoom }));
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) onSelect(null); drag.current = null; }}
    >
      <g transform={`translate(${GRAPH_SIZE.width / 2} ${height / 2}) scale(${zoom}) translate(${pan.x - GRAPH_SIZE.width / 2} ${pan.y - height / 2})`}>
        {edges.map((e) => {
          const a = positions[e.source], b = positions[e.target];
          if (!a || !b) return null;
          const active = selectedId !== null && (e.source === selectedId || e.target === selectedId);
          return <line key={`${e.source}>${e.target}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            className={clsx(styles.edge, active && styles.edgeActive, related && !active && styles.dimmed)} />;
        })}
        {nodes.map((n) => {
          const p = positions[n.documentId]; if (!p) return null;
          const selected = n.documentId === selectedId;
          return (
            <g
              key={n.documentId}
              transform={`translate(${p.x} ${p.y})`}
              className={clsx(styles.node, selected && styles.selected, related && !related.has(n.documentId) && styles.dimmed)}
              role="button"
              tabIndex={0}
              aria-label={n.title}
              aria-pressed={selected}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onSelect(n.documentId); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(n.documentId); } }}
            >
              <circle r={22} className={styles.circle} />
              <image href={`/assets/icons/type-${n.type}.svg`} x={-8} y={-8} width={16} height={16} className={clsx(styles.icon, selected && styles.iconSelected)} />
              <text y={42} textAnchor="middle" className={styles.label}>{shorten(n.title)}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
