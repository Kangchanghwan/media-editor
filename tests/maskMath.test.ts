import { describe, expect, it } from 'vitest'
import { cleanMask, cutPixels, insideMask, maskAlpha } from '../src/lib/maskMath'
import { SAM } from '../src/photo/samManifest'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
const n = 8, L = new Float32Array(64).map((_, i) => (i % 8 < 4 ? 6 : -6)) // 왼쪽 절반이 물건
describe('물건 마스크', () => {
  it('왼쪽은 불투명, 오른쪽은 투명, 경계는 가운데', () => {
    const a = maskAlpha(L, n, 80, 40)
    expect(a[20 * 80 + 5]).toBe(255); expect(a[20 * 80 + 75]).toBe(0)
    expect(a.subarray(20 * 80, 21 * 80).findIndex((v) => v < 128)).toBeGreaterThanOrEqual(39)
    expect(a.subarray(20 * 80, 21 * 80).findIndex((v) => v < 128)).toBeLessThanOrEqual(41)
  })
  it('남기기와 지우기는 서로 반대이고 색은 건드리지 않는다', () => {
    const a = new Uint8ClampedArray([255, 0, 128]), px = () => new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255])
    const k = px(), e = px(); cutPixels(k, a, true); cutPixels(e, a, false)
    expect([k[3], k[7], k[11]]).toEqual([255, 0, 128]); expect([e[3], e[7], e[11]]).toEqual([0, 255, 127])
    expect([...k].filter((_, i) => i % 4 < 3)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
  it('안팎 판정', () => { expect(insideMask(L, n, 10, 10, 80, 40)).toBe(true); expect(insideMask(L, n, 70, 10, 80, 40)).toBe(false) })
  it('자잘한 섬·구멍은 없애고, 사용자가 누른 조각은 남긴다', () => {
    const N = 64, l = new Float32Array(N * N).fill(-5)
    for (let y = 10; y < 50; y++) for (let x = 10; x < 50; x++) l[y * N + x] = 5
    l[30 * N + 30] = -5; l[2 * N + 2] = 5; l[60 * N + 60] = 5
    const c = cleanMask(l, N, [{ x: 60.5 / N, y: 60.5 / N }])
    expect(c[30 * N + 30]).toBeGreaterThan(0); expect(c[2 * N + 2]).toBeLessThan(0); expect(c[60 * N + 60]).toBeGreaterThan(0)
    expect(cleanMask(new Float32Array(4).fill(-1), 2)).toEqual(new Float32Array(4).fill(-1))
  })
  it('나눠 담은 모델 파일의 크기가 목록과 같고, 이어 붙이면 원본이다', () => {
    for (const p of [SAM.encoder.graph, ...SAM.encoder.data, SAM.decoder.graph, ...SAM.decoder.data]) expect(statSync('public' + p.url).size).toBe(p.bytes)
    const hash = createHash('sha256')
    for (const p of SAM.encoder.data) hash.update(readFileSync('public' + p.url))
    expect(hash.digest('hex')).toBe('48c3dc2795f70c855fc35061b9f49431d50762c00af8c644380781f2a20eb187')
  })
})
