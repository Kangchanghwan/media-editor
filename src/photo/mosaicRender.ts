import { ellipsesMask, type Ellipse } from '../lib/faceShape'
import { compositeByMask, maskCovered, rectsMask, unionMask } from '../lib/mosaicMask'
import type { Rect } from './effects'

export const MIN_BLOCK = 2, MAX_BLOCK = 100, DEFAULT_BLOCK = 12

export interface MosaicOpts {
  /** true 면 사진 전체, false 면 선택 영역(사각형·브러시·얼굴 타원)만 */
  scopeAll: boolean
  rects: Rect[]
  ellipses?: Ellipse[]
  brush: Uint8Array | null
  /** 모자이크 한 칸의 한 변(원본 픽셀) */
  block: number
  gray: boolean
}

export function clampBlock(b: number): number { return Math.min(MAX_BLOCK, Math.max(MIN_BLOCK, Math.round(b) || DEFAULT_BLOCK)) }

/** 픽셀화: 원점에서 block×block 칸으로 나눠 칸 평균색으로 채운다. mask 가 있으면 mask 안쪽만 바뀐다. gray 면 바뀐 픽셀은 R=G=B */
export function pixelate(src: Uint8ClampedArray, w: number, h: number, block: number, mask: Uint8Array | null, gray: boolean): Uint8ClampedArray {
  const b = clampBlock(block)
  const eff = new Uint8ClampedArray(src)
  for (let by = 0; by < h; by += b) {
    const y1 = Math.min(h, by + b)
    for (let bx = 0; bx < w; bx += b) {
      const x1 = Math.min(w, bx + b)
      if (mask) {
        let any = false
        for (let y = by; y < y1 && !any; y++) for (let x = bx; x < x1; x++) if (mask[y * w + x]) { any = true; break }
        if (!any) continue
      }
      let r = 0, g = 0, bl = 0, a = 0
      for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const o = (y * w + x) * 4; r += src[o]; g += src[o + 1]; bl += src[o + 2]; a += src[o + 3] }
      const n = (y1 - by) * (x1 - bx)
      r = Math.round(r / n); g = Math.round(g / n); bl = Math.round(bl / n); a = Math.round(a / n)
      if (gray) r = g = bl = Math.round(0.299 * r + 0.587 * g + 0.114 * bl)
      for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const o = (y * w + x) * 4; eff[o] = r; eff[o + 1] = g; eff[o + 2] = bl; eff[o + 3] = a }
    }
  }
  return mask ? compositeByMask(src, eff, mask) : eff
}

/** 순수 픽셀 버전. 선택 모드인데 선택이 비었으면 null */
export function renderMosaicData(src: Uint8ClampedArray, w: number, h: number, o: MosaicOpts): Uint8ClampedArray | null {
  if (o.scopeAll) return pixelate(src, w, h, o.block, null, o.gray)
  const faces = ellipsesMask(w, h, o.ellipses ?? [], clampBlock(o.block))
  const mask = unionMask(unionMask(rectsMask(w, h, o.rects), o.brush, w * h), faces, w * h)
  if (!maskCovered(mask)) return null
  return pixelate(src, w, h, o.block, mask, o.gray)
}

export function renderMosaic(src: HTMLCanvasElement, o: MosaicOpts, base?: ImageData): ImageData | null {
  const W = src.width, H = src.height
  const img = base ?? src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H)
  const out = renderMosaicData(img.data, W, H, o)
  return out ? new ImageData(out as Uint8ClampedArray<ArrayBuffer>, W, H) : null
}
