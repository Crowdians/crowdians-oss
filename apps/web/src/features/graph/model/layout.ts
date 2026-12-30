import type { GraphEdge, GraphNode } from "./types";

export type Point = { x: number; y: number };
export type GraphPositions = Record<string, Point>;
export const GRAPH_SIZE = { width: 1000, height: 640 };

// 필터로 남은 문서만 이동한다. 새로 나타나는 문서는 처음부터 제자리에 둔다.
export function interpolatePositions(from: GraphPositions, to: GraphPositions, progress: number): GraphPositions {
  if (progress >= 1) return to;
  const positions: GraphPositions = {};
  for (const [id, end] of Object.entries(to)) {
    const start = from[id];
    positions[id] = start ? {
      x: start.x + (end.x - start.x) * progress,
      y: start.y + (end.y - start.y) * progress,
    } : end;
  }
  return positions;
}

// 같은 입력이면 같은 배치가 나오도록 제목·ID로 결정되는 초기 위치(원형)에서 시작하는 간단한 힘 기반 배치.
export function layoutGraph(nodes: GraphNode[], edges: GraphEdge[]): GraphPositions {
  const { width, height } = GRAPH_SIZE;
  const ids = new Set(nodes.map(n => n.documentId));
  const connected = new Set(edges.flatMap(({ source, target }) =>
    source !== target && ids.has(source) && ids.has(target) ? [source, target] : []));
  const sorted = [...nodes].sort((a, b) => a.documentId.localeCompare(b.documentId));
  const ordered = sorted.filter(n => connected.has(n.documentId));
  const isolated = sorted.filter(n => !connected.has(n.documentId));
  const gridHeight = ordered.length ? Math.min(height / 2, Math.ceil(isolated.length / 6) * 88) : height;
  const clusterHeight = height - gridHeight;
  const cx = width / 2, cy = clusterHeight / 2;
  const pos = ordered.map((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(ordered.length, 1);
    return { id: n.documentId, x: cx + Math.cos(angle) * 220, y: cy + Math.sin(angle) * 220, vx: 0, vy: 0 };
  });
  const index = new Map(pos.map((p, i) => [p.id, i]));
  const links = edges.flatMap((e) => { const s = index.get(e.source), t = index.get(e.target); return s === undefined || t === undefined ? [] : [[s, t] as const]; });
  for (let step = 0; step < 300; step++) {
    const cooling = 1 - step / 300;
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        const a = pos[i]!, b = pos[j]!;
        let dx = a.x - b.x, dy = a.y - b.y;
        const d2 = Math.max(dx * dx + dy * dy, 100);
        const force = 26000 / d2, d = Math.sqrt(d2);
        dx /= d; dy /= d;
        a.vx += dx * force; a.vy += dy * force; b.vx -= dx * force; b.vy -= dy * force;
      }
    }
    for (const [s, t] of links) {
      const a = pos[s]!, b = pos[t]!;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(Math.hypot(dx, dy), 1);
      const force = (d - 180) * 0.02;
      a.vx += (dx / d) * force; a.vy += (dy / d) * force; b.vx -= (dx / d) * force; b.vy -= (dy / d) * force;
    }
    for (const p of pos) {
      p.vx += (cx - p.x) * 0.004; p.vy += (cy - p.y) * 0.004;
      p.x = Math.min(width - 80, Math.max(80, p.x + p.vx * cooling));
      p.y = Math.min(clusterHeight - 80, Math.max(80, p.y + p.vy * cooling));
      p.vx *= 0.6; p.vy *= 0.6;
    }
  }
  const positions: GraphPositions = Object.fromEntries(pos.map(p => [p.id, { x: p.x, y: p.y }]));
  if (!isolated.length) return positions;
  const columns = Math.min(isolated.length, 15, Math.ceil(Math.sqrt(isolated.length * width / gridHeight)));
  const rows = Math.ceil(isolated.length / columns);
  const dx = Math.min(190, (width - 160) / Math.max(1, columns - 1));
  const dy = Math.max(68, Math.min(112, (gridHeight - 112) / Math.max(1, rows - 1)));
  const top = clusterHeight + Math.max(36, (gridHeight - (rows - 1) * dy) / 2 - 12);
  isolated.forEach((node, i) => {
    const row = Math.floor(i / columns);
    const count = Math.min(columns, isolated.length - row * columns);
    positions[node.documentId] = {
      x: cx + (i % columns - (count - 1) / 2) * dx,
      y: top + row * dy,
    };
  });
  return positions;
}
