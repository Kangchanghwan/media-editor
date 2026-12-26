/** 사진 위에 얹는 화살표·글자·형광펜. 좌표는 모두 사진 픽셀이라 확대하거나 저장해도 자리가 같다 */
export type Pt = [number, number]
interface Base { id: number; color: string; /** 굵기(화살표·형광펜) 또는 글자 크기, 사진 픽셀 */ size: number }
export interface Arrow extends Base { kind: 'arrow'; a: Pt; b: Pt }
export interface Mark extends Base { kind: 'mark'; pts: Pt[] }
export interface Txt extends Base { kind: 'text'; at: Pt; text: string }
export type Item = Arrow | Mark | Txt
export interface Bounds { x: number; y: number; w: number; h: number }

export const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'
export const fontOf = (px: number) => `700 ${px}px ${FONT}`
export const LINE = 1.25
/** 작게·보통·크게 → 사진 긴 변에 비례한 픽셀 */
export const SIZES = { arrow: [0.004, 0.0075, 0.013], mark: [0.014, 0.024, 0.04], text: [0.026, 0.042, 0.068] } as const
export const sizeFor = (kind: Item['kind'], step: number, side: number) => Math.max(kind === 'text' ? 12 : 2, side * SIZES[kind][step])

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const u = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy)
}

type Measure = (s: string, px: number) => number
export function boundsOf(it: Item, measure: Measure): Bounds {
  if (it.kind === 'text') {
    const ls = it.text.split('\n')
    return { x: it.at[0], y: it.at[1], w: Math.max(it.size * 0.5, ...ls.map((s) => measure(s, it.size))), h: ls.length * it.size * LINE }
  }
  const pts = it.kind === 'arrow' ? [it.a, it.b] : it.pts
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), r = it.kind === 'arrow' ? it.size * 1.8 : it.size / 2
  const x = Math.min(...xs) - r, y = Math.min(...ys) - r
  return { x, y, w: Math.max(...xs) + r - x, h: Math.max(...ys) + r - y }
}

/** 맨 위에 있는 것부터 찾는다. slop: 손가락 여유(사진 픽셀) */
export function hitItem(items: Item[], p: Pt, slop: number, measure: Measure): Item | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.kind === 'text') {
      const b = boundsOf(it, measure)
      if (p[0] >= b.x - slop && p[0] <= b.x + b.w + slop && p[1] >= b.y - slop && p[1] <= b.y + b.h + slop) return it
    } else {
      const pts = it.kind === 'arrow' ? [it.a, it.b] : it.pts, r = it.size / 2 + slop
      for (let k = 0; k < pts.length; k++) if (segDist(p, pts[Math.max(0, k - 1)], pts[k]) <= r) return it
    }
  }
  return null
}

export function moveItem(it: Item, dx: number, dy: number): Item {
  const m = (p: Pt): Pt => [p[0] + dx, p[1] + dy]
  return it.kind === 'arrow' ? { ...it, a: m(it.a), b: m(it.b) } : it.kind === 'mark' ? { ...it, pts: it.pts.map(m) } : { ...it, at: m(it.at) }
}

/** 화살촉 꼭짓점: 끝, 양 날개, 몸통이 닿는 곳 */
export function arrowHead(a: Pt, b: Pt, size: number): { tip: Pt; l: Pt; r: Pt; neck: Pt } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len
  const hl = Math.min(size * 4.2, len * 0.75), hw = hl * 0.42
  const bx = b[0] - ux * hl, by = b[1] - uy * hl
  return { tip: b, l: [bx - uy * hw, by + ux * hw], r: [bx + uy * hw, by - ux * hw], neck: [b[0] - ux * hl * 0.8, b[1] - uy * hl * 0.8] }
}

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
/** 어떤 사진 위에서도 보이게 두르는 테두리 색 */
export const edgeOf = (hex: string) => (lum(hex) > 0.6 ? '#1b1b1b' : '#ffffff')

export function drawItem(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, it: Item) {
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  if (it.kind === 'mark') {
    ctx.globalAlpha = 0.42
    ctx.strokeStyle = it.color; ctx.lineWidth = it.size
    ctx.beginPath()
    it.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
    if (it.pts.length === 1) ctx.lineTo(it.pts[0][0] + 0.01, it.pts[0][1])
    ctx.stroke()
  } else if (it.kind === 'arrow') {
    const hd = arrowHead(it.a, it.b, it.size), edge = Math.max(1, it.size * 0.45)
    const shape = (grow: number) => {
      ctx.lineWidth = it.size + grow
      ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(hd.neck[0], hd.neck[1]); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(hd.tip[0], hd.tip[1]); ctx.lineTo(hd.l[0], hd.l[1]); ctx.lineTo(hd.neck[0], hd.neck[1]); ctx.lineTo(hd.r[0], hd.r[1]); ctx.closePath()
      ctx.fill(); ctx.lineWidth = it.size * 0.35 + grow; ctx.stroke()
    }
    ctx.strokeStyle = ctx.fillStyle = edgeOf(it.color); shape(edge)
    ctx.strokeStyle = ctx.fillStyle = it.color; shape(0)
  } else {
    ctx.font = fontOf(it.size); ctx.textBaseline = 'middle'
    ctx.strokeStyle = edgeOf(it.color); ctx.fillStyle = it.color; ctx.lineWidth = Math.max(1.5, it.size * 0.16)
    it.text.split('\n').forEach((s, i) => { const y = it.at[1] + (i + 0.5) * it.size * LINE; ctx.strokeText(s, it.at[0], y); ctx.fillText(s, it.at[0], y) })
  }
  ctx.restore()
}
