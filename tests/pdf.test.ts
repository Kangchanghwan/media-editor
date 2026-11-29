import { describe, it, expect } from 'vitest'
import { a4Layout, remapIndex, pageSizeFor, moveItem, warpSize, quadArea, plausibleQuad, fullQuad, scaleQuad } from '../src/lib/pdfLayout'

describe('PDF 레이아웃', () => {
  it('세로 사진은 A4 세로 안에 비율 유지', () => {
    const s = pageSizeFor(3000, 4000)
    expect(s.width).toBeCloseTo(595.28, 1)
    expect(s.width / s.height).toBeCloseTo(0.75, 2)
    expect(pageSizeFor(1000, 3000).height).toBeCloseTo(841.89, 1)
  })
  it('가로 사진은 A4 가로', () => {
    const s = pageSizeFor(4000, 3000)
    expect(s.height).toBeCloseTo(595.28, 1)
    expect(s.width).toBeGreaterThan(s.height)
    expect(s.width / s.height).toBeCloseTo(4 / 3, 2)
  })
  it('moveItem', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2])
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3])
  })
  it('펴진 크기와 모서리 검증', () => {
    const q = { tl: { x: 10, y: 10 }, tr: { x: 210, y: 10 }, br: { x: 210, y: 310 }, bl: { x: 10, y: 310 } }
    expect(warpSize(q)).toEqual({ width: 200, height: 300 })
    expect(quadArea(q)).toBe(60000)
    expect(plausibleQuad(q, 300, 400)).toBe(true)
    expect(plausibleQuad({ ...q, br: { x: 20, y: 20 } }, 300, 400)).toBe(false)
    expect(plausibleQuad(fullQuad(10, 10), 1000, 1000)).toBe(false)
    expect(scaleQuad(q, 2).br).toEqual({ x: 420, y: 620 })
  })
})

import { extremeCorners, pairsToPoints } from '../src/lib/corners'
describe('모서리 극점', () => {
  it('기울어진 사각형의 네 모서리를 고른다', () => {
    const pts = pairsToPoints([160, 80, 400, 95, 640, 110, 620, 300, 600, 520, 365, 500, 130, 480, 145, 280])
    const q = extremeCorners(pts)!
    expect(q.tl).toEqual({ x: 160, y: 80 })
    expect(q.tr).toEqual({ x: 640, y: 110 })
    expect(q.br).toEqual({ x: 600, y: 520 })
    expect(q.bl).toEqual({ x: 130, y: 480 })
    expect(extremeCorners([{ x: 0, y: 0 }])).toBeNull()
  })
})

describe('쪽 띠', () => {
  it('A4 배치는 사진을 가운데 맞춘다', () => {
    const l = a4Layout(3000, 3000)
    expect(l.page.width).toBeCloseTo(595.28, 1)
    expect(l.image.width).toBeCloseTo(595.28, 1)
    expect(l.image.y).toBeGreaterThan(0)
    expect(l.image.y * 2 + l.image.height).toBeCloseTo(l.page.height, 1)
  })
  it('쪽을 옮겨도 보던 쪽을 따라간다', () => {
    expect(remapIndex(0, 0, 2)).toBe(2)
    expect(remapIndex(1, 0, 2)).toBe(0)
    expect(remapIndex(1, 2, 0)).toBe(2)
    expect(remapIndex(3, 0, 2)).toBe(3)
  })
})
