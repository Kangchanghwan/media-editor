export type Method = 'blur' | 'mosaic' | 'fill'
export interface Rect { x: number; y: number; w: number; h: number }

/** 박스 크기에 비례해 강해진다 (짧은 변 기준) */
export function blurRadius(r: Rect, k = 1): number { return Math.max(4, Math.round((Math.min(r.w, r.h) / 5) * k)) }
export function mosaicBlock(r: Rect, k = 1): number { return Math.max(6, Math.round((Math.min(r.w, r.h) / 8) * k)) }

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

/** strength: 1 이 기본 강도(박스 크기에 비례), 0.5~2 로 줄이고 키운다 */
export function applyEffect(ctx: CanvasRenderingContext2D, rect: Rect, method: Method, strength = 1, abs?: { block?: number; radius?: number }) {
  const cv = ctx.canvas
  const r = clampRect(rect, cv.width, cv.height)
  if (r.w < 1 || r.h < 1) return
  if (method === 'fill') {
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.restore()
    return
  }
  if (method === 'mosaic') {
    const b = abs?.block ?? mosaicBlock(r, strength)
    const sw = Math.max(1, Math.ceil(r.w / b)), sh = Math.max(1, Math.ceil(r.h / b))
    const small = document.createElement('canvas')
    small.width = sw; small.height = sh
    const sctx = small.getContext('2d')!
    sctx.imageSmoothingEnabled = true
    sctx.drawImage(cv, r.x, r.y, r.w, r.h, 0, 0, sw, sh)
    ctx.save()
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(small, 0, 0, sw, sh, r.x, r.y, sw * b, sh * b)
    ctx.restore()
    return
  }
  // blur
  const rad = abs?.radius ?? blurRadius(r, strength)
  const pad = rad * 3
  const e = clampRect({ x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }, cv.width, cv.height)
  const copy = document.createElement('canvas')
  copy.width = e.w; copy.height = e.h
  copy.getContext('2d')!.drawImage(cv, e.x, e.y, e.w, e.h, 0, 0, e.w, e.h)
  ctx.save()
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip()
  const c2 = ctx as any
  if ('filter' in c2) {
    c2.filter = `blur(${rad}px)`
    ctx.drawImage(copy, e.x, e.y)
  } else {
    // filter 가 없는 브라우저: 축소→확대를 두 번 해서 부드럽게 뭉갠다
    for (const f of [rad * 1.2, rad * 2.4]) {
      const sw = Math.max(1, Math.round(e.w / f)), sh = Math.max(1, Math.round(e.h / f))
      const tiny = document.createElement('canvas'); tiny.width = sw; tiny.height = sh
      const tc = tiny.getContext('2d')!; tc.imageSmoothingQuality = 'high'
      tc.drawImage(copy, 0, 0, sw, sh)
      c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high'
      c2.drawImage(tiny, 0, 0, sw, sh, e.x, e.y, e.w, e.h)
    }
  }
  ctx.restore()
}
