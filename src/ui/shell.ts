import { createApp, reactive } from 'vue'
import { clampZoom, displaySize, stepZoom } from '../lib/zoom'
import type { IconName } from './icons'
import ShellView from './ShellView.vue'
import { releaseWidgets } from './vnodeHost'

export interface ShellItem { id: string; label: string; icon: IconName }
export interface HistoryCtl { canUndo: boolean; canRedo: boolean; undo(): void; redo(): void }

export interface Shell {
  el: HTMLElement
  /** 캔버스가 놓이는 영역(스크롤 가능). 오버레이는 여기에 얹는다 */
  stage: HTMLElement
  /** 캔버스 아래 띠 (쪽 띠, 타임라인, 서명 도구 한 줄) */
  strip: HTMLElement
  /** 현재 도구의 설정이 들어가는 곳 */
  panel: HTMLElement
  setItems(items: ShellItem[], onSelect: (id: string) => void): void
  select(id: string): void
  setTitle(s: string): void
  /** 결과 요약: 큰 숫자 하나 + 작은 글씨 */
  setSummary(main: string | null, sub?: string | null, warn?: boolean, loading?: boolean): void
  setPrimary(node: Node | null): void
  resetPanel(): void
  setFile(name: string, size: string): void
  setHistory(ctl: HistoryCtl | null): void
  refreshHistory(): void
  setDownload(fn: (() => void) | null): void
  setZoomTarget(el: HTMLElement | null, w: number, h: number): void
  zoomEnabled(on: boolean): void
  /** 처리 중 표시. label 이 있으면 미리보기 가운데에 회전 아이콘과 함께 보인다. 처리 중에는 내려받기를 막는다 */
  busy(on: boolean, label?: string): void
  /** 폰에서 패널을 숨길지 (사인) */
  panelPhone(visible: boolean): void
  showNote(text: string | null): void
  destroy(): void
}

export interface ShellState {
  name: string; size: string; canUndo: boolean; canRedo: boolean; hasDownload: boolean
  note: string; items: ShellItem[]; active: string; zoom: number; zoomOn: boolean; busy: boolean; busyLabel: string
  title: string; summary: { main: string; sub: string | null; warn: boolean; loading: boolean } | null; panelDesktopOnly: boolean
}

export function createShell(root: HTMLElement, opts: { download: boolean } = { download: false }): Shell {
  const state = reactive<ShellState>({
    name: '', size: '', canUndo: false, canRedo: false, hasDownload: false, note: '', items: [], active: '', zoom: 100, zoomOn: true,
    busy: false, busyLabel: '', title: '', summary: null, panelDesktopOnly: false,
  })
  let onSel: (id: string) => void = () => {}
  let history: HistoryCtl | null = null
  let dl: (() => void) | null = null
  let zoom = 1
  let target: { el: HTMLElement; w: number; h: number } | null = null
  const host = document.createElement('div')
  host.style.display = 'contents'
  root.replaceChildren(host)
  const app = createApp(ShellView, {
    state, showDownload: opts.download,
    onSelect: (id: string) => onSel(id),
    onUndo: () => history?.undo(),
    onRedo: () => history?.redo(),
    onDownload: () => dl?.(),
    onCloseNote: () => { state.note = '' },
    onZoom: (d: 'in' | 'out' | 'fit') => { zoom = d === 'fit' ? 1 : stepZoom(zoom, d === 'in' ? 1 : -1); applyZoom() },
  })
  app.mount(host)
  const el = host.firstElementChild as HTMLElement
  const slot = (n: string) => el.querySelector(`[data-slot="${n}"]`) as HTMLElement
  const stage = slot('stage'), strip = slot('strip'), pbody = slot('pbody'), foot = slot('pfoot')

  function applyZoom() {
    state.zoom = Math.round(zoom * 100)
    if (!target) return
    const cs = getComputedStyle(stage)
    const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
    const d = displaySize(target.w, target.h, aw, ah, zoom)
    target.el.style.width = d.width + 'px'
    target.el.style.height = d.height + 'px'
  }
  const ro = new ResizeObserver(applyZoom)
  ro.observe(stage)
  stage.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    zoom = clampZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9)); applyZoom()
  }, { passive: false })

  const shell: Shell = {
    el, stage, strip, panel: pbody,
    setItems(items, onSelect) { onSel = onSelect; state.items = items },
    select(id) { state.active = id },
    setTitle(s) { state.title = s },
    setSummary(main, sub, warn, loading) { state.summary = main == null ? null : { main, sub: sub ?? null, warn: !!warn, loading: !!loading } },
    setPrimary(node) { releaseWidgets(foot); foot.replaceChildren(...(node ? [node] : [])) },
    resetPanel() { if (pbody.parentElement) pbody.parentElement.scrollTop = 0; releaseWidgets(pbody); releaseWidgets(strip); releaseWidgets(foot); pbody.replaceChildren(); strip.replaceChildren(); strip.hidden = true; shell.setSummary(null); shell.setPrimary(null); shell.setTitle(''); shell.busy(false) },
    setFile(name, size) { state.name = name; state.size = size },
    setHistory(ctl) { history = ctl; shell.refreshHistory() },
    refreshHistory() { state.canUndo = !!history?.canUndo; state.canRedo = !!history?.canRedo },
    setDownload(fn) { dl = fn; state.hasDownload = !!fn },
    setZoomTarget(elx, w, hh) {
      if (target && target.el !== elx) { target.el.style.width = ''; target.el.style.height = '' }
      target = elx ? { el: elx, w, h: hh } : null
      applyZoom()
    },
    zoomEnabled(on) { state.zoomOn = on },
    busy(on, label) { state.busy = on; state.busyLabel = on ? label ?? '' : '' },
    panelPhone(v) { state.panelDesktopOnly = !v },
    showNote(text) { state.note = text ?? '' },
    destroy() { releaseWidgets(el); ro.disconnect(); app.unmount(); host.remove() },
  }
  return shell
}
