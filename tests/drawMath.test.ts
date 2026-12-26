import { describe, expect, it } from 'vitest'
import { arrowHead, boundsOf, edgeOf, hitItem, moveItem, sizeFor, type Item } from '../src/lib/drawMath'
const m = (s: string, px: number) => s.length * px
const arrow: Item = { id: 1, kind: 'arrow', color: '#ff3b30', size: 10, a: [100, 100], b: [500, 100] }
const text: Item = { id: 2, kind: 'text', color: '#111111', size: 40, at: [100, 80], text: '여기\n보세요' }
describe('그리기', () => {
  it('몸통 가까이를 누르면 화살표가 잡히고 먼 곳은 안 잡힌다', () => {
    expect(hitItem([arrow], [300, 108], 6, m)?.id).toBe(1)
    expect(hitItem([arrow], [300, 160], 6, m)).toBeNull()
  })
  it('겹치면 나중에 그린 것이 잡힌다', () => expect(hitItem([arrow, text], [120, 100], 6, m)?.id).toBe(2))
  it('여러 줄 글자의 크기', () => expect(boundsOf(text, m)).toEqual({ x: 100, y: 80, w: 120, h: 100 }))
  it('옮겨도 모양은 그대로', () => {
    const r = moveItem(arrow, 5, -7) as any
    expect([r.a, r.b]).toEqual([[105, 93], [505, 93]])
  })
  it('화살촉 끝은 끝점이고 짧은 화살표에서는 작아진다', () => {
    expect(arrowHead([0, 0], [400, 0], 10).tip).toEqual([400, 0])
    expect(arrowHead([0, 0], [12, 0], 10).l[0]).toBeGreaterThan(0)
  })
  it('밝은 색은 어두운 테두리, 어두운 색은 흰 테두리', () => { expect(edgeOf('#ffcc00')).toBe('#1b1b1b'); expect(edgeOf('#ff3b30')).toBe('#ffffff') })
  it('크기는 사진 크기에 비례한다', () => expect(sizeFor('text', 1, 4000)).toBeCloseTo(4 * sizeFor('text', 1, 1000)))
})
