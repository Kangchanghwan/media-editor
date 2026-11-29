import { describe, it, expect } from 'vitest'
import { splitFraction, resultClip } from '../src/lib/compare'
import { clampZoom, displaySize, stepZoom } from '../src/lib/zoom'
import { pick, selectInRect, setAll, toggleOne } from '../src/lib/sel'

describe('비교 슬라이더', () => {
  it('포인터 위치를 0..1 로 자른다', () => {
    expect(splitFraction(150, 100, 200)).toBe(0.25)
    expect(splitFraction(50, 100, 200)).toBe(0)
    expect(splitFraction(999, 100, 200)).toBe(1)
    expect(splitFraction(10, 0, 0)).toBe(0.5)
  })
  it('결과 쪽 clip-path 는 분할선 오른쪽만 보인다', () => {
    expect(resultClip(0.5)).toBe('inset(0 0 0 50.00%)')
    expect(resultClip(-1)).toBe('inset(0 0 0 0.00%)')
  })
})
describe('확대/축소', () => {
  it('맞춤 크기에 배율을 곱한다', () => {
    expect(displaySize(1000, 500, 500, 500, 1)).toEqual({ width: 500, height: 250 })
    expect(displaySize(1000, 500, 500, 500, 2)).toEqual({ width: 1000, height: 500 })
  })
  it('배율은 범위 안에 머문다', () => {
    expect(clampZoom(100)).toBe(8)
    expect(clampZoom(0)).toBe(0.25)
    expect(stepZoom(1, 1)).toBe(1.25)
  })
})
describe('선택 동기화', () => {
  const base = [{ id: 1, on: false, x: 0, y: 0, w: 10, h: 10 }, { id: 2, on: true, x: 20, y: 0, w: 10, h: 10 }]
  it('토글/전체', () => {
    expect(toggleOne(base, 1)[0].on).toBe(true)
    expect(setAll(base, false).every((i) => !i.on)).toBe(true)
  })
  it('그냥 누르면 하나만, 추가 모드면 토글', () => {
    expect(pick(base, 1, false).map((i) => i.on)).toEqual([true, false])
    expect(pick(base, 1, true).map((i) => i.on)).toEqual([true, true])
  })
  it('드래그 범위와 겹치는 단어를 고른다', () => {
    expect(selectInRect(base, { x: 5, y: 0, w: 10, h: 5 }, false).map((i) => i.on)).toEqual([true, false])
    expect(selectInRect(base, { x: 5, y: 0, w: 10, h: 5 }, true).map((i) => i.on)).toEqual([true, true])
  })
})
