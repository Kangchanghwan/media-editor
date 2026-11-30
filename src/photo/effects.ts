export interface Rect { x: number; y: number; w: number; h: number }

export function clampRect(r: Rect, w: number, h: number): Rect {
  const x = Math.max(0, Math.floor(r.x))
  const y = Math.max(0, Math.floor(r.y))
  const x2 = Math.min(w, Math.ceil(r.x + r.w))
  const y2 = Math.min(h, Math.ceil(r.y + r.h))
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) }
}

export function iou(a: Rect, b: Rect): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const u = a.w * a.h + b.w * b.h - inter
  return u > 0 ? inter / u : 0
}

/** 겹치는 박스 병합 (큰 것 우선) */
export function mergeBoxes<T extends Rect>(boxes: T[], thr = 0.4): T[] {
  const sorted = [...boxes].sort((a, b) => b.w * b.h - a.w * a.h)
  const out: T[] = []
  for (const b of sorted) if (!out.some((o) => iou(o, b) > thr)) out.push(b)
  return out
}

export function expandRect(r: Rect, ratio: number): Rect {
  const dx = r.w * ratio, dy = r.h * ratio
  return { x: r.x - dx, y: r.y - dy, w: r.w + dx * 2, h: r.h + dy * 2 }
}
