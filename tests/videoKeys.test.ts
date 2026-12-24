import { describe, it, expect } from 'vitest'
import { videoKeyAction, stepFrame, nextPoint } from '../src/lib/videoMath'
import { frameFileName, frameIndexAt, stepFrameTimes } from '../src/lib/frame'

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

describe('장면(프레임) 저장', () => {
  it('F 와 한글 입력 상태의 F 자리', () => {
    expect(videoKeyAction({ key: 'f' })).toBe('saveFrame')
    expect(videoKeyAction({ key: 'ㄹ', code: 'KeyF' })).toBe('saveFrame')
    expect(videoKeyAction({ key: 'f', metaKey: true })).toBeNull()
  })
  it('파일 이름: 영상이름_분-초.밀리초.png', () => {
    expect(frameFileName('여행 영상.mp4', 12.4)).toBe('여행 영상_00-12.400.png')
    expect(frameFileName('a.b.mov', 59.9996)).toBe('a.b_01-00.000.png')
    expect(frameFileName('', 0)).toBe('video_00-00.000.png')
  })
  it('간격이 일정하지 않아도 한 장씩 옮기고 끝을 넘지 않는다', () => {
    const ts = [0, 0.033, 0.066, 0.2, 0.21, 0.5]
    let now = 0
    const seen = [frameIndexAt(ts, now)]
    for (let i = 0; i < 7; i++) { now = stepFrameTimes(ts, now, 1); seen.push(frameIndexAt(ts, now)) }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 5, 5])
    for (let i = 0; i < 6; i++) now = stepFrameTimes(ts, now, -1)
    expect(now).toBe(0)
  })
})
