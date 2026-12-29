type Anchor = Pick<DOMRect, "top" | "bottom" | "left" | "width">;

const edge = 8;

export function clampListLeft(left: number, width: number, viewportWidth: number) {
  return Math.max(edge, Math.min(left, viewportWidth - edge - width));
}

export function listPosition(anchor: Anchor, listHeight: number, viewport: { width: number; height: number }) {
  const gap = 4;
  const below = viewport.height - anchor.bottom - gap - edge;
  const above = anchor.top - gap - edge;
  const opensUp = listHeight > below && above > below;
  const height = Math.max(0, Math.min(listHeight, opensUp ? above : below));
  const width = Math.min(anchor.width, Math.max(0, viewport.width - 2 * edge));
  const left = clampListLeft(anchor.left, width, viewport.width);
  return {
    left: `${left}px`,
    top: `${opensUp ? anchor.top - gap - height : anchor.bottom + gap}px`,
    width: `${width}px`,
    maxHeight: `${height}px`,
  };
}
