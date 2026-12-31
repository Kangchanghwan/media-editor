import { describe, it, expect } from 'vitest'
import { shrinkSteps, willOverflow, lowerBitrate, computeVideoBitrate, needsBitrateCap, fitSize, clampTrim, fmtTime, AUDIO_BPS, MIN_VIDEO_BPS } from '../src/lib/videoMath'

describe('영상 비트레이트 계산', () => {
  it('목표 크기 × 8 ÷ 길이에서 오디오와 여유를 뺀다', () => {
    const target = 10 * 1024 * 1024
    const v = computeVideoBitrate({ targetBytes: target, durationSec: 60, hasAudio: true })
    const expected = Math.floor((target * 8 * 0.93) / 60 - AUDIO_BPS)
    expect(v).toBe(expected)
    // 결과 크기 추정이 목표 이하
    expect(((v + AUDIO_BPS) * 60) / 8).toBeLessThanOrEqual(target)
  })
  it('오디오가 없으면 전부 영상', () => {
    const a = computeVideoBitrate({ targetBytes: 5_000_000, durationSec: 30, hasAudio: false })
    const b = computeVideoBitrate({ targetBytes: 5_000_000, durationSec: 30, hasAudio: true })
    expect(a - b).toBe(AUDIO_BPS)
  })
  it('너무 길어 목표가 작으면 하한 유지', () => {
    expect(computeVideoBitrate({ targetBytes: 1_000_000, durationSec: 7200, hasAudio: true })).toBe(MIN_VIDEO_BPS)
  })
  it('길수록 낮아진다', () => {
    const f = (d: number) => computeVideoBitrate({ targetBytes: 25 * 1048576, durationSec: d, hasAudio: true })
    expect(f(30)).toBeGreaterThan(f(120))
  })
  it('원본이 이미 작으면 상한을 걸지 않는다 (자른 길이 비례)', () => {
    expect(needsBitrateCap(50e6, 100, 100, 25e6)).toBe(true)
    expect(needsBitrateCap(50e6, 100, 40, 25e6)).toBe(false)
    expect(needsBitrateCap(5e6, 100, 100, 25e6)).toBe(false)
  })
})

describe('영상 크기·자르기', () => {
  it('짧은 변 기준으로 줄이고 짝수로 맞춘다', () => {
    expect(fitSize(1920, 1080, 720)).toEqual({ width: 1280, height: 720 })
    expect(fitSize(1080, 1920, 720)).toEqual({ width: 720, height: 1280 })
    expect(fitSize(1280, 720, 1080)).toEqual({ width: 1280, height: 720 })
    expect(fitSize(1281, 721, null)).toEqual({ width: 1282, height: 722 })
    const s = fitSize(1919, 1079, 720)
    expect(s.width % 2).toBe(0); expect(s.height % 2).toBe(0)
  })
  it('clampTrim', () => {
    expect(clampTrim(-3, 99, 10)).toEqual({ start: 0, end: 10 })
    expect(clampTrim(5, 5, 10)).toEqual({ start: 5, end: 5.1 })
    expect(clampTrim(9.99, 10, 10).end - clampTrim(9.99, 10, 10).start).toBeGreaterThanOrEqual(0.09)
    expect(clampTrim(NaN, NaN, 8)).toEqual({ start: 0, end: 8 })
  })
  it('fmtTime', () => { expect(fmtTime(75.34)).toBe('1:15.3'); expect(fmtTime(5)).toBe('0:05.0') })
})

import { dragHandle, estimateBytes, timeToFrac } from '../src/lib/videoMath'
describe('타임라인 계산', () => {
  it('핸들은 서로 0.1초 안으로 들어오지 못한다', () => {
    expect(dragHandle('start', 9.99, 2, 10, 20)).toEqual({ start: 9.9, end: 10 })
    expect(dragHandle('end', 1, 2, 10, 20).end).toBeCloseTo(2.1, 5)
    expect(dragHandle('end', 99, 2, 10, 20).end).toBe(20)
  })
  it('시간을 0..1 로', () => { expect(timeToFrac(5, 20)).toBe(0.25); expect(timeToFrac(5, 0)).toBe(0) })
  it('크기 어림', () => {
    expect(estimateBytes(100, 10, 5, null)).toBe(50)
    expect(estimateBytes(100, 10, 5, 30)).toBe(30)
    expect(estimateBytes(100, 10, 5, 80)).toBe(50)
  })
})

describe('목표 크기를 넘었을 때', () => {
  it('고른 크기부터 1080p → 720p → 480p 로 줄인다', () => {
    expect(shrinkSteps(3840, 2160, null)).toEqual([null, 1080, 720, 480])
    expect(shrinkSteps(1080, 1920, null)).toEqual([null, 720, 480])
    expect(shrinkSteps(1920, 1080, 720)).toEqual([720, 480])
    expect(shrinkSteps(640, 360, null)).toEqual([null])
  })
  it('목표를 넘었거나 두 배 넘게 갈 것이 보이면 멈춘다', () => {
    expect(willOverflow(11, 0.1, 10)).toBe(true)
    expect(willOverflow(6, 0.25, 10)).toBe(true)
    expect(willOverflow(6, 0.1, 10)).toBe(false) // 앞부분만 보고 판단하지 않는다
    expect(willOverflow(9, 0.9, 10)).toBe(false)
  })
  it('조금 넘치면 화질만 낮추고, 많이 넘치면 화면을 줄이게 한다', () => {
    expect(lowerBitrate(1_200_000, 12, 10)).toBe(900_000)
    expect(lowerBitrate(1_200_000, 100, 10)).toBeNull()
    expect(lowerBitrate(MIN_VIDEO_BPS, 12, 10)).toBeNull()
  })
})
