import { describe, it, expect } from 'vitest'
import { blurRadius, mosaicBlock, clampRect, iou, mergeBoxes, expandRect } from '../src/photo/effects'

describe('가리기 효과 수치', () => {
  it('박스가 클수록 블러·모자이크가 강하다', () => {
    const s = { x: 0, y: 0, w: 40, h: 40 }, l = { x: 0, y: 0, w: 400, h: 400 }
    expect(blurRadius(l)).toBeGreaterThan(blurRadius(s))
    expect(mosaicBlock(l)).toBeGreaterThan(mosaicBlock(s))
    expect(blurRadius({ x: 0, y: 0, w: 1, h: 1 })).toBeGreaterThanOrEqual(4)
  })
  it('clampRect 는 이미지 안으로 자른다', () => {
    expect(clampRect({ x: -10, y: -5, w: 50, h: 30 }, 100, 100)).toEqual({ x: 0, y: 0, w: 40, h: 25 })
    expect(clampRect({ x: 90, y: 90, w: 50, h: 50 }, 100, 100)).toEqual({ x: 90, y: 90, w: 10, h: 10 })
  })
  it('iou / 병합', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 }
    expect(iou(a, a)).toBe(1)
    expect(iou(a, { x: 20, y: 20, w: 5, h: 5 })).toBe(0)
    expect(mergeBoxes([a, { x: 1, y: 1, w: 10, h: 10 }, { x: 50, y: 50, w: 10, h: 10 }])).toHaveLength(2)
  })
  it('expandRect', () => { expect(expandRect({ x: 10, y: 10, w: 10, h: 10 }, 0.2)).toEqual({ x: 8, y: 8, w: 14, h: 14 }) })
})

describe('강도 배율', () => {
  it('기본값 1 은 기존 값과 같고 키우면 강해진다', () => {
    const r = { x: 0, y: 0, w: 200, h: 200 }
    expect(blurRadius(r, 1)).toBe(blurRadius(r))
    expect(blurRadius(r, 2)).toBeGreaterThan(blurRadius(r))
    expect(mosaicBlock(r, 0.5)).toBeLessThan(mosaicBlock(r))
  })
})
