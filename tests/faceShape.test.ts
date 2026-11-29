import { describe, it, expect } from 'vitest'
import { FACE_SHAPE, ellipseAlphaAt, ellipseBounds, ellipseDist, ellipsesMask, faceEllipse } from '../src/lib/faceShape'
import { compositeByMask, unionMask } from '../src/lib/mosaicMask'

const box = { x: 100, y: 100, w: 100, h: 120 }

describe('얼굴 타원', () => {
  it('세로가 긴 타원이고 중심이 박스 중심보다 위다', () => {
    const e = faceEllipse(box)
    expect(e.ry).toBeGreaterThan(e.rx)
    expect(e.rx).toBeCloseTo((100 * FACE_SHAPE.widthScale) / 2)
    expect(e.cy).toBeLessThan(box.y + box.h / 2)
    expect(e.cx).toBe(150)
  })
  it('눈 기울기는 한계 안으로 자른다', () => {
    expect(faceEllipse(box, 0.1).angle).toBeCloseTo(0.1)
    expect(faceEllipse(box, 2).angle).toBeCloseTo(FACE_SHAPE.maxTilt)
    expect(faceEllipse(box, null).angle).toBe(0)
    expect(faceEllipse(box, NaN).angle).toBe(0)
  })
  it('회전하면 경계 상자가 달라지고 거리 판정도 회전을 따른다', () => {
    const a = faceEllipse(box, 0), b = faceEllipse(box, 0.5)
    expect(ellipseBounds(b).w).toBeGreaterThan(ellipseBounds(a).w)
    expect(ellipseDist(a, a.cx, a.cy)).toBe(0)
    expect(ellipseDist(a, a.cx + a.rx, a.cy)).toBeCloseTo(1)
  })
  it('안쪽 1, 바깥 0, 경계는 부드럽게 감소', () => {
    const e = faceEllipse(box)
    expect(ellipseAlphaAt(e, e.cx, e.cy)).toBe(1)
    expect(ellipseAlphaAt(e, e.cx + e.rx * 1.01, e.cy)).toBe(0)
    const mid = ellipseAlphaAt(e, e.cx + e.rx * (1 - FACE_SHAPE.feather / 2), e.cy)
    expect(mid).toBeGreaterThan(0.2)
    expect(mid).toBeLessThan(0.8)
    expect(ellipseAlphaAt(e, e.cx + e.rx * 0.97, e.cy)).toBeLessThan(ellipseAlphaAt(e, e.cx + e.rx * 0.9, e.cy))
  })
})

describe('타원 마스크', () => {
  it('사각형 모서리는 제외하고 중심은 포함', () => {
    const e = faceEllipse({ x: 20, y: 20, w: 60, h: 60 })
    const m = ellipsesMask(120, 120, [e])
    expect(m[Math.round(e.cy) * 120 + Math.round(e.cx)]).toBe(255)
    expect(m[20 * 120 + 20]).toBe(0)
  })
  it('블록 단위로 판정하면 한 블록 안의 값이 모두 같다', () => {
    const e = faceEllipse({ x: 20, y: 20, w: 60, h: 60 })
    const B = 10
    const m = ellipsesMask(120, 120, [e], B)
    for (let by = 0; by < 12; by++) for (let bx = 0; bx < 12; bx++) {
      const v = m[by * B * 120 + bx * B]
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) expect(m[(by * B + y) * 120 + bx * B + x]).toBe(v)
    }
    expect(m.some((v) => v > 0 && v < 255)).toBe(true)
  })
  it('경계 픽셀은 알파 합성으로 섞이고 사각형과의 합집합은 큰 값', () => {
    const src = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255])
    const eff = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255])
    const out = compositeByMask(src, eff, new Uint8Array([128, 255]))
    expect(out[0]).toBe(100)
    expect(out[4]).toBe(200)
    expect(Array.from(unionMask(new Uint8Array([100, 0]), new Uint8Array([50, 255]), 2))).toEqual([100, 255])
  })
})
