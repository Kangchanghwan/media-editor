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

export type PageMode = 'fit' | 'a4'

/** A4 한 장(가로/세로 자동) 안에 사진을 비율대로 가운데 맞춘 배치(pt) */
export function a4Layout(w: number, h: number): { page: { width: number; height: number }; image: { x: number; y: number; width: number; height: number } } {
  const page = w > h ? { width: A4.h, height: A4.w } : { width: A4.w, height: A4.h }
  const k = Math.min(page.width / w, page.height / h)
  const iw = +(w * k).toFixed(2), ih = +(h * k).toFixed(2)
  return { page, image: { x: +((page.width - iw) / 2).toFixed(2), y: +((page.height - ih) / 2).toFixed(2), width: iw, height: ih } }
}

/** 쪽 순서를 from → to 로 옮겼을 때, 선택돼 있던 쪽 번호가 가는 곳 */
export function remapIndex(sel: number, from: number, to: number): number {
  if (sel === from) return to
  if (from < to && sel > from && sel <= to) return sel - 1
  if (from > to && sel >= to && sel < from) return sel + 1
  return sel
}

/** 찾은 윤곽의 넓이가 네 모서리 사각형을 거의 채우는지. 사진 끝에 걸려 끊긴 윤곽이나 ㄱ자 모양은 여기서 걸러진다 */
export function fillsQuad(contourArea: number, q: Quad): boolean {
  const a = quadArea(q)
  return a > 0 && contourArea / a >= 0.85 && contourArea / a <= 1.15
}

/** 종이로 볼 만한 모양인지: 마주 보는 변의 길이가 비슷하고(원근은 허용) 각이 너무 뾰족하지 않다 */
export function paperShaped(q: Quad): boolean {
  const p = [q.tl, q.tr, q.br, q.bl]
  const side = p.map((a, i) => d(a, p[(i + 1) % 4]))
  const like = (a: number, b: number) => Math.min(a, b) >= Math.max(a, b) * 0.4
  if (!like(side[0], side[2]) || !like(side[1], side[3])) return false
  return p.every((c, i) => {
    const a = p[(i + 3) % 4], b = p[(i + 1) % 4]
    const cos = ((a.x - c.x) * (b.x - c.x) + (a.y - c.y) * (b.y - c.y)) / (d(a, c) * d(b, c) || 1)
    return Math.abs(cos) <= 0.77 // 약 40°~140°
  })
}

/** 점이 (볼록한) 사각형 안에 있는지. pad 만큼 바깥도 안으로 본다 */
export function insideQuad(x: number, y: number, q: Quad, pad = 0): boolean {
  const p = [q.tl, q.tr, q.br, q.bl] // 화면 좌표에서 시계 방향
  for (let i = 0; i < 4; i++) {
    const a = p[i], b = p[(i + 1) % 4]
    if (((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / (d(a, b) || 1) < -pad) return false
  }
  return true
}
