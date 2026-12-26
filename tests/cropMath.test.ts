import { describe, expect, it } from 'vitest'
import { fitRatio, fullFrame, HANDLES, isFull, moveFrame, resizeFrame, roundFrame } from '../src/lib/cropMath'
const W = 4000, H = 3000
describe('자르기 틀', () => {
  it.each([1, 4 / 3, 3 / 4, 16 / 9, 9 / 16])('비율 %s: 사진 안에 들어가고 오차 1px 이하', (r) => {
    const f = roundFrame(fitRatio(fullFrame(W, H), r, W, H), W, H)
    expect(Math.abs(f.w / r - f.h)).toBeLessThanOrEqual(1)
    expect(f.x + f.w).toBeLessThanOrEqual(W); expect(f.y + f.h).toBeLessThanOrEqual(H)
  })
  it('여러 사진 크기에서도 비율 오차 1px 이하', () => {
    for (let w = 100; w < 2000; w += 37) for (let h = 100; h < 2000; h += 53) for (const r of [1, 4 / 3, 3 / 4, 16 / 9, 9 / 16]) {
      const f = roundFrame(fitRatio(fullFrame(w, h), r, w, h), w, h, r)
      expect(Math.abs(f.w - f.h * r)).toBeLessThanOrEqual(1); expect(Math.abs(f.w / r - f.h)).toBeLessThanOrEqual(1)
      expect(f.x + f.w).toBeLessThanOrEqual(w); expect(f.y + f.h).toBeLessThanOrEqual(h)
    }
  })
  it('어느 손잡이를 어디로 끌어도 사진 안이고 비율을 지킨다', () => {
    for (const r of [null, 1, 16 / 9, 9 / 16]) for (const hd of HANDLES) for (const dx of [-9000, -700, 33, 9000]) for (const dy of [-9000, -90, 500, 9000]) {
      const s = fitRatio({ x: 900, y: 700, w: 1500, h: 1200 }, r, W, H)
      const small = r ? { x: 1200, y: 900, w: 900, h: 900 / r } : s
      const f = resizeFrame(small, hd, dx, dy, r, W, H, 24)
      expect(f.x).toBeGreaterThanOrEqual(-1e-6); expect(f.y).toBeGreaterThanOrEqual(-1e-6)
      expect(f.x + f.w).toBeLessThanOrEqual(W + 1e-6); expect(f.y + f.h).toBeLessThanOrEqual(H + 1e-6)
      expect(Math.min(f.w, f.h)).toBeGreaterThan(20)
      if (r) expect(f.w / f.h).toBeCloseTo(r, 6)
    }
  })
  it('오른쪽 아래를 끌면 왼쪽 위는 그대로', () => {
    const f = resizeFrame({ x: 100, y: 200, w: 500, h: 400 }, 'se', 50, -30, null, W, H, 24)
    expect(f).toEqual({ x: 100, y: 200, w: 550, h: 370 })
  })
  it('옮기기는 크기를 바꾸지 않고 가장자리에서 멈춘다', () => {
    expect(moveFrame({ x: 10, y: 10, w: 100, h: 100 }, -999, 99999, W, H)).toEqual({ x: 0, y: H - 100, w: 100, h: 100 })
    expect(isFull(fullFrame(W, H), W, H)).toBe(true)
  })
})
