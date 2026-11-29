import { describe, it, expect } from 'vitest'
import { trimBounds } from '../src/lib/trim'

function img(w: number, h: number, pts: [number, number, number?][]) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (const [x, y, a] of pts) d[(y * w + x) * 4 + 3] = a ?? 255
  return d
}
describe('사인 여백 자르기', () => {
  it('빈 캔버스는 null', () => { expect(trimBounds(img(10, 10, []), 10, 10, 2)).toBeNull() })
  it('획의 경계 + 여백', () => {
    const d = img(100, 50, [[20, 10], [60, 30]])
    expect(trimBounds(d, 100, 50, 0)).toEqual({ x: 20, y: 10, w: 41, h: 21 })
    expect(trimBounds(d, 100, 50, 5)).toEqual({ x: 15, y: 5, w: 51, h: 31 })
  })
  it('여백은 캔버스 밖으로 나가지 않는다', () => {
    const d = img(30, 30, [[1, 1], [28, 28]])
    expect(trimBounds(d, 30, 30, 10)).toEqual({ x: 0, y: 0, w: 30, h: 30 })
  })
  it('알파 0 픽셀은 무시', () => {
    const d = img(20, 20, [[5, 5], [15, 15, 0]])
    expect(trimBounds(d, 20, 20, 0)).toEqual({ x: 5, y: 5, w: 1, h: 1 })
  })
})
