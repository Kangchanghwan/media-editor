import { describe, it, expect } from 'vitest'
import { findBestQuality, fitToTarget, targetBytes } from '../src/lib/fit'

// 품질 q, 배율 s 일 때 크기 = 1000*q*s^2 바이트인 가짜 인코더
const enc = (q: number, s = 1) => Promise.resolve({ size: Math.round(1000 * q * s * s), q, s })

describe('목표 크기 이진 탐색', () => {
  it('최고 품질이 이미 목표 이하면 그대로 쓴다', async () => {
    const r = await findBestQuality((q) => enc(q), 200000)
    expect(r.quality).toBe(95); expect(r.fits).toBe(true); expect(r.tries).toBe(1)
  })
  it('목표에 맞는 가장 높은 품질을 찾는다', async () => {
    const r = await findBestQuality((q) => enc(q), 60500)
    expect(r.fits).toBe(true)
    expect(r.quality).toBe(60)
    expect(r.result.size).toBeLessThanOrEqual(60500)
    expect((await enc(61)).size).toBeGreaterThan(60500)
  })
  it('시도 횟수가 적다', async () => {
    const r = await findBestQuality((q) => enc(q), 50000)
    expect(r.tries).toBeLessThanOrEqual(10)
  })
  it('최저 품질로도 못 맞추면 fits=false', async () => {
    const r = await findBestQuality((q) => enc(q), 10000)
    expect(r.fits).toBe(false); expect(r.quality).toBe(30)
  })
  it('목표 없으면 고정 품질 1회', async () => {
    const r = await fitToTarget((q, s) => enc(q, s), null)
    expect(r.tries).toBe(1); expect(r.quality).toBe(92); expect(r.scale).toBe(1)
  })
  it('품질로 안 되면 크기를 줄여서 맞춘다', async () => {
    const r = await fitToTarget((q, s) => enc(q, s), 20000)
    expect(r.fits).toBe(true)
    expect(r.scale).toBeLessThan(1)
    expect(r.result.size).toBeLessThanOrEqual(20000)
  })
  it('lossless 는 scale 만 줄인다', async () => {
    const r = await fitToTarget((q, s) => enc(100, s), 50000, { lossless: true })
    expect(r.fits).toBe(true); expect(r.scale).toBe(0.7)
  })
  it('MB 변환', () => { expect(targetBytes(10)).toBe(10485760); expect(targetBytes(0.5)).toBe(524288) })
})
