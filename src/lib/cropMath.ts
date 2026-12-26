/** 자르기 틀 계산 (사진 픽셀 좌표) */
export interface Frame { x: number; y: number; w: number; h: number }
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

export const fullFrame = (W: number, H: number): Frame => ({ x: 0, y: 0, w: W, h: H })
export const isFull = (f: Frame, W: number, H: number, ratio: number | null = null) => { const r = roundFrame(f, W, H, ratio); return r.x === 0 && r.y === 0 && r.w === W && r.h === H }

/** 틀 가운데를 지키면서 비율에 맞는 가장 큰 틀 */
export function fitRatio(cur: Frame, ratio: number | null, W: number, H: number): Frame {
  if (!ratio) return cur
  const w = Math.min(W, H * ratio), h = w / ratio
  return { x: clamp(cur.x + cur.w / 2 - w / 2, 0, W - w), y: clamp(cur.y + cur.h / 2 - h / 2, 0, H - h), w, h }
}

export function moveFrame(f: Frame, dx: number, dy: number, W: number, H: number): Frame {
  return { ...f, x: clamp(f.x + dx, 0, W - f.w), y: clamp(f.y + dy, 0, H - f.h) }
}

/** 손잡이를 (dx,dy) 만큼 끈 결과. 반대쪽 변(모서리)은 움직이지 않는다 */
export function resizeFrame(f: Frame, hd: Handle, dx: number, dy: number, ratio: number | null, W: number, H: number, min: number): Frame {
  const L = hd.includes('w'), R = hd.includes('e'), T = hd.includes('n'), B = hd.includes('s')
  const mw = Math.min(min, W), mh = Math.min(min, H)
  let l = f.x, t = f.y, r = f.x + f.w, b = f.y + f.h
  if (L) l = clamp(l + dx, 0, r - mw)
  if (R) r = clamp(r + dx, l + mw, W)
  if (T) t = clamp(t + dy, 0, b - mh)
  if (B) b = clamp(b + dy, t + mh, H)
  if (!ratio) return { x: l, y: t, w: r - l, h: b - t }
  // 비율 고정: 끈 쪽 길이를 따르고, 사진 밖으로 나가면 줄인다. 변 손잡이는 가운데를 지킨다
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2
  const maxW = L ? f.x + f.w : R ? W - f.x : 2 * Math.min(cx, W - cx)
  const maxH = T ? f.y + f.h : B ? H - f.y : 2 * Math.min(cy, H - cy)
  let w = L || R ? (T || B ? Math.max(r - l, (b - t) * ratio) : r - l) : (b - t) * ratio
  w = Math.min(w, maxW, maxH * ratio)
  w = Math.max(w, Math.min(maxW, maxH * ratio, Math.max(mw, mh * ratio)))
  const h = w / ratio
  return { x: L ? f.x + f.w - w : R ? f.x : cx - w / 2, y: T ? f.y + f.h - h : B ? f.y : cy - h / 2, w, h }
}

/** 실제로 잘라낼 정수 픽셀. 비율이 있으면 짧은 변을 먼저 정하고 긴 변을 거기에 맞춘다(따로 반올림하면 1px 넘게 어긋난다) */
export function roundFrame(f: Frame, W: number, H: number, ratio: number | null = null): Frame {
  let w = clamp(Math.round(f.w), 1, W), h = clamp(Math.round(f.h), 1, H)
  if (ratio && ratio > 1) w = clamp(Math.round(h * ratio), 1, W)
  else if (ratio) h = clamp(Math.round(w / ratio), 1, H)
  return { x: clamp(Math.round(f.x), 0, W - w), y: clamp(Math.round(f.y), 0, H - h), w, h }
}
