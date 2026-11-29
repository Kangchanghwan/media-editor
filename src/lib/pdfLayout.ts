export interface Pt { x: number; y: number }
export interface Quad { tl: Pt; tr: Pt; br: Pt; bl: Pt }

const A4 = { w: 595.28, h: 841.89 }

/** 사진 비율을 지키면서 A4(가로/세로 자동) 안에 꽉 차는 쪽 크기(pt) */
export function pageSizeFor(w: number, h: number): { width: number; height: number } {
  const box = w > h ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h }
  const k = Math.min(box.w / w, box.h / h)
  return { width: +(w * k).toFixed(2), height: +(h * k).toFixed(2) }
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr.slice()
  const out = arr.slice()
  const [it] = out.splice(from, 1)
  out.splice(to, 0, it)
  return out
}

const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** 펴진 결과의 가로·세로 (마주 보는 변 중 긴 쪽) */
export function warpSize(q: Quad): { width: number; height: number } {
  return { width: Math.max(1, Math.round(Math.max(d(q.tl, q.tr), d(q.bl, q.br)))), height: Math.max(1, Math.round(Math.max(d(q.tl, q.bl), d(q.tr, q.br)))) }
}

export function quadArea(q: Quad): number {
  const p = [q.tl, q.tr, q.br, q.bl]
  let s = 0
  for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; s += a.x * b.y - b.x * a.y }
  return Math.abs(s) / 2
}

export function scaleQuad(q: Quad, k: number): Quad {
  const f = (p: Pt) => ({ x: p.x * k, y: p.y * k })
  return { tl: f(q.tl), tr: f(q.tr), br: f(q.br), bl: f(q.bl) }
}

export function clampQuad(q: Quad, w: number, h: number): Quad {
  const f = (p: Pt) => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) })
  return { tl: f(q.tl), tr: f(q.tr), br: f(q.br), bl: f(q.bl) }
}

export function fullQuad(w: number, h: number): Quad {
  return { tl: { x: 0, y: 0 }, tr: { x: w, y: 0 }, br: { x: w, y: h }, bl: { x: 0, y: h } }
}

/** 자동으로 찾은 모서리가 쓸 만한지: 사진의 10% 이상을 덮고 볼록한 사각형 */
export function plausibleQuad(q: Quad, w: number, h: number): boolean {
  if (quadArea(q) < w * h * 0.1) return false
  const p = [q.tl, q.tr, q.br, q.bl]
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-6) return false
    const s = Math.sign(cross)
    if (sign && s !== sign) return false
    sign = s
  }
  return true
}
