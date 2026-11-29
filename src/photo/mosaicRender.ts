import { ellipsesMask, type Ellipse } from '../lib/faceShape'
import { compositeByMask, maskCovered, pctToPx, rectsMask, unionMask } from '../lib/mosaicMask'
import { applyEffect, type Method, type Rect } from './effects'

export interface MosaicOpts { scopeAll: boolean; rects: Rect[]; ellipses?: Ellipse[]; brush: Uint8Array | null; method: Method; percent: number }

/** 효과를 입힌 결과 픽셀. 대상이 비었으면 null */
export function renderMosaic(src: HTMLCanvasElement, o: MosaicOpts): ImageData | null {
  const W = src.width, H = src.height
  const block = pctToPx(o.percent, W, H)
  // 얼굴 타원은 모자이크일 때 블록 단위로 판정하고 경계 블록만 감쇠한다. 블러·칠하기는 픽셀 단위 페더
  const faces = ellipsesMask(W, H, o.ellipses ?? [], o.method === 'mosaic' ? block : 0)
  const mask = o.scopeAll ? rectsMask(W, H, [{ x: 0, y: 0, w: W, h: H }]) : unionMask(unionMask(rectsMask(W, H, o.rects), o.brush, W * H), faces, W * H)
  if (!maskCovered(mask)) return null
  const eff = document.createElement('canvas')
  eff.width = W; eff.height = H
  const ectx = eff.getContext('2d', { willReadFrequently: true })!
  ectx.drawImage(src, 0, 0)
  applyEffect(ectx, { x: 0, y: 0, w: W, h: H }, o.method, 1, { block, radius: Math.max(4, Math.round(block / 2)) })
  const base = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H)
  const out = compositeByMask(base.data, ectx.getImageData(0, 0, W, H).data, mask)
  return new ImageData(out as Uint8ClampedArray<ArrayBuffer>, W, H)
}
