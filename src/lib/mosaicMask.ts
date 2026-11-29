/** 모자이크 영역 합성: (브러시 마스크 ∪ 박스) 안은 효과를 입힌 픽셀, 밖은 원본 픽셀 */
export interface R { x: number; y: number; w: number; h: number }

/** 박스들을 w×h 마스크(0/255)로 */
export function rectsMask(w: number, h: number, rects: R[]): Uint8Array {
  const m = new Uint8Array(w * h)
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y))
    const x1 = Math.min(w, Math.ceil(r.x + r.w)), y1 = Math.min(h, Math.ceil(r.y + r.h))
    for (let y = y0; y < y1; y++) m.fill(255, y * w + x0, y * w + Math.max(x0, x1))
  }
  return m
}

/** 두 마스크의 합집합 (null 은 빈 마스크). 부드러운 값은 큰 쪽을 쓴다 */
export function unionMask(a: Uint8Array | null, b: Uint8Array | null, size: number): Uint8Array {
  const out = new Uint8Array(size)
  for (let i = 0; i < size; i++) out[i] = Math.max(a ? a[i] : 0, b ? b[i] : 0)
  return out
}

/** RGBA 의 알파가 thr 이상인 곳을 255 로 */
export function thresholdAlpha(rgba: Uint8ClampedArray, thr = 96): Uint8Array {
  const n = rgba.length / 4
  const m = new Uint8Array(n)
  for (let i = 0; i < n; i++) m[i] = rgba[i * 4 + 3] >= thr ? 255 : 0
  return m
}

export const maskCovered = (m: Uint8Array) => { for (let i = 0; i < m.length; i++) if (m[i]) return true; return false }
export const maskCount = (m: Uint8Array) => { let n = 0; for (let i = 0; i < m.length; i++) if (m[i]) n++; return n }

/** 마스크 값(0..255)만큼 eff 를 섞는다. 255 는 eff, 0 은 src, 사이는 알파 합성 */
export function compositeByMask(src: Uint8ClampedArray, eff: Uint8ClampedArray, mask: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src)
  for (let i = 0; i < mask.length; i++) {
    const a = mask[i]
    if (!a) continue
    const o = i * 4
    if (a === 255) { out[o] = eff[o]; out[o + 1] = eff[o + 1]; out[o + 2] = eff[o + 2]; out[o + 3] = eff[o + 3]; continue }
    const k = a / 255
    for (let c = 0; c < 4; c++) out[o + c] = Math.round(src[o + c] + (eff[o + c] - src[o + c]) * k)
  }
  return out
}

/** 슬라이더 값(긴 변 대비 %)을 픽셀 크기로. 사진 크기와 무관하게 비슷한 느낌이 나온다 */
export function pctToPx(percent: number, w: number, h: number, min = 4): number {
  return Math.max(min, Math.round((percent / 100) * Math.max(w, h)))
}

/** 마스크 캔버스(저해상도) 크기: 긴 변이 max 를 넘지 않게 */
export function maskSize(w: number, h: number, max = 768): { w: number; h: number; k: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k }
}
