import { describe, it, expect } from 'vitest'
import { videoKeyAction, stepFrame, nextPoint } from '../src/lib/videoMath'

describe('캡컷 단축키', () => {
  it('키 매핑', () => {
    expect(videoKeyAction({ key: ' ' })).toBe('play')
    expect(videoKeyAction({ key: 'ArrowLeft' })).toBe('prevFrame')
    expect(videoKeyAction({ key: 'ArrowRight' })).toBe('nextFrame')
    expect(videoKeyAction({ key: 'ArrowRight', shiftKey: true })).toBe('fwd1s')
    expect(videoKeyAction({ key: 'ArrowUp' })).toBe('prevPoint')
    expect(videoKeyAction({ key: 'q' })).toBe('trimLeft')
    expect(videoKeyAction({ key: 'ㅂ', code: 'KeyQ' })).toBe('trimLeft')
    expect(videoKeyAction({ key: 'ㅈ', code: 'KeyW' })).toBe('trimRight')
    expect(videoKeyAction({ key: 'z', metaKey: true })).toBe('undo')
    expect(videoKeyAction({ key: 'Z', ctrlKey: true, shiftKey: true })).toBe('redo')
    expect(videoKeyAction({ key: 's', ctrlKey: true })).toBe('save')
    expect(videoKeyAction({ key: 'q', altKey: true })).toBeNull()
    expect(videoKeyAction({ key: 'x' })).toBeNull()
  })
  it('프레임 이동은 프레임 경계에 맞고 범위를 넘지 않는다', () => {
    expect(stepFrame(1, 30, 1, 10)).toBeCloseTo(31 / 30)
    expect(stepFrame(1.01, 30, -1, 10)).toBeCloseTo(29 / 30)
    expect(stepFrame(0, 30, -1, 10)).toBe(0)
    expect(stepFrame(10, 30, 1, 10)).toBe(10)
  })
  it('편집점 이동', () => {
    expect(nextPoint(3, [0, 2, 5, 10], 1)).toBe(5)
    expect(nextPoint(3, [0, 2, 5, 10], -1)).toBe(2)
    expect(nextPoint(10, [0, 2, 5, 10], 1)).toBe(10)
  })
})
