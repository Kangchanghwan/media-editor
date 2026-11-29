import { compositeByMask, maskCovered, pctToPx, rectsMask, unionMask } from '../lib/mosaicMask'
import { applyEffect, type Method, type Rect } from './effects'

export interface MosaicOpts { scopeAll: boolean; rects: Rect[]; brush: Uint8Array | null; method: Method; percent: number }

/** 효과를 입힌 결과 픽셀. 대상이 비었으면 null */
export function renderMosaic(src: HTMLCanvasElement, o: MosaicOpts): ImageData | null {
  const W = src.width, H = src.height
  const mask = o.scopeAll ? rectsMask(W, H, [{ x: 0, y: 0, w: W, h: H }]) : unionMask(rectsMask(W, H, o.rects), o.brush, W * H)
  if (!maskCovered(mask)) return null
  const eff = document.createElement('canvas')
  eff.width = W; eff.height = H
  const ectx = eff.getContext('2d', { willReadFrequently: true })!
  ectx.drawImage(src, 0, 0)
  const block = pctToPx(o.percent, W, H)
  applyEffect(ectx, { x: 0, y: 0, w: W, h: H }, o.method, 1, { block, radius: Math.max(4, Math.round(block / 2)) })
  const base = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H)
  const out = compositeByMask(base.data, ectx.getImageData(0, 0, W, H).data, mask)
  return new ImageData(out as Uint8ClampedArray<ArrayBuffer>, W, H)
}
