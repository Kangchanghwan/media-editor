import { describe, it, expect } from 'vitest'
import { compositeByMask, maskCount, maskSize, pctToPx, rectsMask, thresholdAlpha, unionMask, maskCovered } from '../src/lib/mosaicMask'

describe('모자이크 마스크 합성', () => {
  it('박스는 사진 안으로 잘라 마스크가 된다', () => {
    const m = rectsMask(10, 10, [{ x: -5, y: 2, w: 10, h: 3 }])
    expect(maskCount(m)).toBe(5 * 3)
    expect(m[2 * 10 + 0]).toBe(255)
    expect(m[2 * 10 + 5]).toBe(0)
  })
  it('브러시 마스크와 박스의 합집합', () => {
    const box = rectsMask(4, 4, [{ x: 0, y: 0, w: 2, h: 2 }])
    const brush = new Uint8Array(16); brush[15] = 255; brush[0] = 255
    const u = unionMask(box, brush, 16)
    expect(maskCount(u)).toBe(5)
    expect(u[15]).toBe(255)
    expect(maskCount(unionMask(null, null, 16))).toBe(0)
  })
  it('마스크 안은 효과 픽셀, 밖은 원본 픽셀', () => {
    const src = new Uint8ClampedArray([1, 1, 1, 255, 2, 2, 2, 255, 3, 3, 3, 255])
    const eff = new Uint8ClampedArray([9, 9, 9, 255, 8, 8, 8, 255, 7, 7, 7, 255])
    const out = compositeByMask(src, eff, new Uint8Array([0, 255, 0]))
    expect(Array.from(out)).toEqual([1, 1, 1, 255, 8, 8, 8, 255, 3, 3, 3, 255])
    expect(src[4]).toBe(2) // 원본은 건드리지 않는다
  })
  it('알파 임계값으로 마스크를 만든다', () => {
    const m = thresholdAlpha(new Uint8ClampedArray([0, 0, 0, 10, 0, 0, 0, 200]))
    expect(Array.from(m)).toEqual([0, 255])
    expect(maskCovered(m)).toBe(true)
    expect(maskCovered(new Uint8Array(3))).toBe(false)
  })
  it('블록 크기와 마스크 해상도', () => {
    expect(pctToPx(2, 1500, 800)).toBe(30)
    expect(pctToPx(0.1, 100, 100)).toBe(4)
    expect(maskSize(4000, 2000).w).toBe(768)
    expect(maskSize(400, 200)).toEqual({ w: 400, h: 200, k: 1 })
  })
})
