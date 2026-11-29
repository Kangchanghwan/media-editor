// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import ShellView from '../src/ui/ShellView.vue'
import { checkbox, primaryButton, progressBlock, segment } from '../src/ui/widgets'

const mkState = () => reactive({
  name: 'a.jpg', size: '10×10', canUndo: false, canRedo: true, hasDownload: true, note: '', items: [{ id: 'x', label: '크기 줄이기', icon: 'resize' as const }, { id: 'y', label: '위치 정보', icon: 'pin' as const }],
  active: 'x', zoom: 100, zoomOn: true, busy: false, title: '제목', summary: { main: '53 KB → 21 KB', sub: '-60%', warn: false }, panelDesktopOnly: false,
})

describe('ShellView (Element Plus)', () => {
  it('레일 항목, 파일 이름, 결과 요약을 그린다', () => {
    const w = mount(ShellView, { props: { state: mkState() as any, showDownload: true } })
    expect(w.findAll('.rail .el-menu-item')).toHaveLength(2)
    expect(w.find('.fname').text()).toBe('a.jpg')
    expect(w.find('.psummary .big').text()).toBe('53 KB → 21 KB')
    expect(w.find('.psummary .sub').text()).toBe('-60%')
  })
  it('되돌리기는 비활성, 다시하기는 활성이고 내려받기 이벤트를 낸다', async () => {
    const w = mount(ShellView, { props: { state: mkState() as any, showDownload: true } })
    const btns = w.findAll('.tb-actions button')
    expect(btns[0].attributes('disabled')).toBeDefined()
    expect(btns[1].attributes('disabled')).toBeUndefined()
    await btns[2].trigger('click')
    expect(w.emitted('download')).toHaveLength(1)
  })
  it('embed 에서는 내려받기 버튼이 없다', () => {
    const w = mount(ShellView, { props: { state: mkState() as any, showDownload: false } })
    expect(w.findAll('.tb-actions button')).toHaveLength(2)
  })
  it('레일 선택은 select 이벤트로 나간다', async () => {
    const w = mount(ShellView, { props: { state: mkState() as any, showDownload: false } })
    await w.findAll('.rail .el-menu-item')[1].trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['y'])
  })
})

describe('위젯', () => {
  it('주 버튼 클릭', () => {
    const fn = vi.fn()
    const el = primaryButton('적용', fn)
    document.body.append(el)
    ;(el.querySelector('button') as HTMLButtonElement).click()
    expect(fn).toHaveBeenCalled()
  })
  it('세그먼트는 선택지를 모두 그린다', () => {
    const el = segment([['blur', '블러'], ['fill', '칠하기']], 'blur', () => {})
    expect(el.textContent).toContain('블러')
    expect(el.textContent).toContain('칠하기')
  })
  it('체크박스는 indeterminate 를 지원한다', () => {
    const el = checkbox('줄', false, true, () => {})
    expect(el.querySelector('.is-indeterminate')).not.toBeNull()
  })
  it('진행 막대 문구', async () => {
    const p = progressBlock()
    p.set(42)
    await Promise.resolve(); await new Promise((r) => setTimeout(r, 0))
    expect(p.el.textContent).toContain('처리 중 42%')
  })
})

import { liveWidgetCount, releaseWidgets, sweepWidgets } from '../src/ui/vnodeHost'
describe('위젯 해제', () => {
  it('화면에서 빠진 위젯은 sweep 으로 unmount 된다', () => {
    const host = document.createElement('div'); document.body.append(host)
    const el = primaryButton('x', () => {})
    host.append(el)
    expect(el.querySelector('button')).not.toBeNull()
    host.replaceChildren()
    sweepWidgets(true)
    expect(el.childElementCount).toBe(0)
  })
  it('releaseWidgets 는 지정한 영역 안의 위젯을 해제한다', () => {
    const host = document.createElement('div'); document.body.append(host)
    const el = segment([['a', 'A']], 'a', () => {})
    host.append(el)
    const before = liveWidgetCount()
    releaseWidgets(host)
    expect(el.childElementCount).toBe(0)
    expect(liveWidgetCount()).toBe(before - 1)
  })
})
