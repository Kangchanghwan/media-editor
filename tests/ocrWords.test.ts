import { describe, it, expect } from 'vitest'
import { splitLineIntoWords, joinReading, charWeight } from '../src/lib/ocrWords'
import { ocrDownloadMB } from '../src/photo/ocrManifest'

const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

describe('OCR 줄 → 단어 분할', () => {
  it('공백이 없으면 줄 전체 하나', () => {
    expect(splitLineIntoWords(rect(10, 20, 100, 20), '안녕하세요')).toEqual([{ x: 10, y: 20, w: 100, h: 20, text: '안녕하세요' }])
  })
  it('단어 수만큼 나누고 줄 안에서 왼→오 순서, 겹치지 않는다', () => {
    const w = splitLineIntoWords(rect(0, 0, 300, 30), '홍길동 010 1234 5678')
    expect(w.map((x) => x.text)).toEqual(['홍길동', '010', '1234', '5678'])
    for (let i = 1; i < w.length; i++) expect(w[i].x).toBeGreaterThanOrEqual(w[i - 1].x + w[i - 1].w - 0.001)
    expect(w[0].x).toBeCloseTo(0, 5)
    expect(w[3].x + w[3].w).toBeLessThanOrEqual(300.001)
    expect(w.every((x) => x.h === 30)).toBe(true)
    // 한글 3자는 숫자 3자보다 넓다
    expect(w[0].w).toBeGreaterThan(w[1].w)
  })
  it('기울어진 줄은 위·아래 변을 따라 보간한다', () => {
    const poly: [number, number][] = [[0, 0], [100, 20], [100, 40], [0, 20]]
    const [a, b] = splitLineIntoWords(poly, 'ab cd')
    expect(a.y).toBeLessThan(b.y)
  })
  it('빈 글자는 빈 배열, 이모지 등 서로게이트 쌍도 안전', () => {
    expect(splitLineIntoWords(rect(0, 0, 10, 10), '  ')).toEqual([])
    expect(splitLineIntoWords(rect(0, 0, 100, 10), '😀 ab').map((x) => x.text)).toEqual(['😀', 'ab'])
  })
  it('글자 폭 가중치', () => { expect(charWeight('가')).toBe(1); expect(charWeight(' ')).toBeLessThan(0.5); expect(charWeight('i')).toBeLessThan(charWeight('a')) })
})

describe('복사 순서', () => {
  it('위→아래, 왼→오, 줄바꿈', () => {
    const b = (x: number, y: number, text: string) => ({ x, y, w: 30, h: 20, text })
    expect(joinReading([b(100, 52, '둘째줄'), b(50, 0, '가'), b(10, 2, '나'), b(10, 50, '첫')])).toBe('나 가\n첫 둘째줄')
  })
})

describe('받기 용량', () => {
  it('언어별 합계', () => {
    expect(ocrDownloadMB('ko')).toBeGreaterThan(ocrDownloadMB('en'))
    expect(ocrDownloadMB('ko')).toBe(Math.round((4829696 + 13517312 + 14848852 + 10295048) / 1e6))
  })
})
