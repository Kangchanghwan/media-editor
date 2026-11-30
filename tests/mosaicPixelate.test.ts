import { describe, it, expect } from 'vitest'
import { pixelate, renderMosaicData, clampBlock } from '../src/photo/mosaicRender'
import { clampRect, iou, mergeBoxes, expandRect } from '../src/photo/effects'

/** 가로 세로 변하는 w×h RGBA 테스트 그림 (모든 픽셀이 다르다) */
function img(w: number, h: number) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) { d[i * 4] = (i * 7) % 256; d[i * 4 + 1] = (i * 13 + 50) % 256; d[i * 4 + 2] = (i * 29 + 100) % 256; d[i * 4 + 3] = 255 }
  return d
}
const px = (d: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(d.slice((y * w + x) * 4, (y * w + x) * 4 + 4))
const O = { scopeAll: true, rects: [], brush: null, block: 4, gray: false }

describe('모자이크(픽셀화)', () => {
  it('기본(전체)은 모든 픽셀을 칸 평균으로 바꾼다', () => {
    const W = 16, H = 8, s = img(W, H)
    const out = renderMosaicData(s, W, H, O)!
    for (let by = 0; by < H; by += 4) for (let bx = 0; bx < W; bx += 4) {
      const first = px(out, W, bx, by)
      for (let y = by; y < by + 4; y++) for (let x = bx; x < bx + 4; x++) expect(px(out, W, x, y)).toEqual(first)
    }
    expect(Array.from(out)).not.toEqual(Array.from(s))
  })
  it('칸 크기가 지켜진다: 칸 안은 같고 칸 경계에서 달라진다', () => {
    const W = 20, H = 20, s = img(W, H)
    const out = renderMosaicData(s, W, H, { ...O, block: 5 })!
    expect(px(out, W, 0, 0)).toEqual(px(out, W, 4, 4))
    expect(px(out, W, 4, 0)).not.toEqual(px(out, W, 5, 0))
    expect(px(out, W, 0, 4)).not.toEqual(px(out, W, 0, 5))
    const blockSizeAvg = pixelate(new Uint8ClampedArray([0, 0, 0, 255, 100, 100, 100, 255]), 2, 1, 2, null, false)
    expect(px(blockSizeAvg, 2, 0, 0)).toEqual([50, 50, 50, 255])
  })
  it('칸 크기는 2~100 으로 제한된다', () => { expect(clampBlock(1)).toBe(2); expect(clampBlock(500)).toBe(100); expect(clampBlock(12)).toBe(12) })
  it('선택 영역 모드: 선택 밖 픽셀은 원본과 완전히 같다', () => {
    const W = 16, H = 16, s = img(W, H)
    const r = { x: 4, y: 4, w: 8, h: 8 }
    const out = renderMosaicData(s, W, H, { ...O, scopeAll: false, rects: [r] })!
    let changed = 0
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const inside = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h
      if (!inside) expect(px(out, W, x, y)).toEqual(px(s, W, x, y))
      else if (px(out, W, x, y).join() !== px(s, W, x, y).join()) changed++
    }
    expect(changed).toBeGreaterThan(40)
  })
  it('선택이 비었으면 null', () => { expect(renderMosaicData(img(8, 8), 8, 8, { ...O, scopeAll: false })).toBeNull() })
  it('흑백: 처리된 픽셀은 R=G=B, 선택 밖은 색을 그대로 둔다', () => {
    const W = 16, H = 16, s = img(W, H)
    const all = renderMosaicData(s, W, H, { ...O, gray: true })!
    for (let i = 0; i < W * H; i++) { expect(all[i * 4]).toBe(all[i * 4 + 1]); expect(all[i * 4 + 1]).toBe(all[i * 4 + 2]) }
    const r = { x: 0, y: 0, w: 8, h: 8 }
    const part = renderMosaicData(s, W, H, { ...O, scopeAll: false, rects: [r], gray: true })!
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const p = px(part, W, x, y); expect(p[0]).toBe(p[1]); expect(p[1]).toBe(p[2]) }
    expect(px(part, W, 12, 12)).toEqual(px(s, W, 12, 12))
  })
})

describe('영역 계산 (얼굴 감지용)', () => {
  it('clampRect / iou / 병합 / expandRect', () => {
    expect(clampRect({ x: -10, y: -5, w: 50, h: 30 }, 100, 100)).toEqual({ x: 0, y: 0, w: 40, h: 25 })
    const a = { x: 0, y: 0, w: 10, h: 10 }
    expect(iou(a, a)).toBe(1)
    expect(mergeBoxes([a, { x: 1, y: 1, w: 10, h: 10 }, { x: 50, y: 50, w: 10, h: 10 }])).toHaveLength(2)
    expect(expandRect({ x: 10, y: 10, w: 10, h: 10 }, 0.2)).toEqual({ x: 8, y: 8, w: 14, h: 14 })
  })
})
