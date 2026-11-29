// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { CompareView } from '../src/photo/compare'

describe('CompareView (전후 비교)', () => {
  it('결과가 없으면 분할선과 라벨이 숨고, 있으면 보인다', () => {
    const v = new CompareView(document.createElement('canvas'), document.createElement('canvas'))
    expect(v.el.querySelector('.split')!.hasAttribute('hidden')).toBe(true)
    expect(v.el.querySelector('.lbl.l')!.textContent).toBe('원본')
    expect(v.el.querySelector('.lbl.r')!.textContent).toBe('결과')
    v.setResultVisible(true)
    expect(v.el.querySelector('.split')!.hasAttribute('hidden')).toBe(false)
  })
  it('결과 레이어는 분할선 오른쪽만 보이게 잘린다', () => {
    const res = document.createElement('canvas')
    const v = new CompareView(document.createElement('canvas'), res, true)
    expect(res.style.clipPath).toContain('inset(0 0 0 50.00%)')
    ;(v.el.querySelector('.split') as HTMLElement).style.left = ''
    v.paint()
    expect((v.el.querySelector('.split') as HTMLElement).style.left).toBe('50%')
  })
})
