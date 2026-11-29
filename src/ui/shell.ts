import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { clampZoom, displaySize, stepZoom } from '../lib/zoom'
import { icon, type IconName } from './icons'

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
  setSummary(main: string | null, sub?: string | null, warn?: boolean): void
  setPrimary(node: Node | null): void
  resetPanel(): void
  setFile(name: string, size: string): void
  setHistory(ctl: HistoryCtl | null): void
  refreshHistory(): void
  setDownload(fn: (() => void) | null): void
  setZoomTarget(el: HTMLElement | null, w: number, h: number): void
  zoomEnabled(on: boolean): void
  busy(on: boolean): void
  /** 폰에서 패널을 숨길지 (사인) */
  panelPhone(visible: boolean): void
  showNote(text: string | null): void
  destroy(): void
}

export function createShell(root: HTMLElement, opts: { download: boolean } = { download: false }): Shell {
  const fname = h('span', { class: 'fname' })
  const fsize = h('span', { class: 'fsize muted' })
  const undoBtn = h('button', { class: 'icon-btn', 'aria-label': t('undo'), title: t('undo'), disabled: true }, icon('undo')) as HTMLButtonElement
  const redoBtn = h('button', { class: 'icon-btn', 'aria-label': t('redo'), title: t('redo'), disabled: true }, icon('redo')) as HTMLButtonElement
  const dlBtn = h('button', { class: 'primary', hidden: true }, t('download')) as HTMLButtonElement
  const topbar = h('div', { class: 'topbar' }, h('div', { class: 'tb-file' }, fname, fsize), h('div', { class: 'tb-actions' }, undoBtn, redoBtn, opts.download ? dlBtn : null))
  const note = h('div', { class: 'note', hidden: true })

  const rail = h('nav', { class: 'rail', role: 'tablist' })
  const stage = h('div', { class: 'preview' })
  const zoomLabel = h('span', { class: 'zoom-label' }, '100%')
  const zIn = h('button', { class: 'icon-btn', 'aria-label': t('zoomIn'), title: t('zoomIn') }, icon('plus', 18))
  const zOut = h('button', { class: 'icon-btn', 'aria-label': t('zoomOut'), title: t('zoomOut') }, icon('minus', 18))
  const zFit = h('button', { class: 'icon-btn', 'aria-label': t('zoomFit'), title: t('zoomFit') }, icon('fit', 18))
  const zoombar = h('div', { class: 'zoombar' }, zOut, zoomLabel, zIn, zFit)
  const stageWrap = h('div', { class: 'stagewrap' }, stage, zoombar)
  const strip = h('div', { class: 'strip' })
  const center = h('div', { class: 'center-col' }, stageWrap, strip)
  const title = h('div', { class: 'ptitle' })
  const pbody = h('div', { class: 'pbody' })
  const summary = h('div', { class: 'psummary', hidden: true })
  const foot = h('div', { class: 'pfoot' })
  const panel = h('aside', { class: 'panel' }, title, pbody, summary, foot)
  const body = h('div', { class: 'shell-body' }, rail, center, panel)
  const el = h('div', { class: 'shell' }, topbar, note, body)
  root.replaceChildren(el)

  // ---- 확대/축소
  let zoom = 1
  let target: { el: HTMLElement; w: number; h: number } | null = null
  function applyZoom() {
    zoomLabel.textContent = Math.round(zoom * 100) + '%'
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
  zIn.addEventListener('click', () => { zoom = stepZoom(zoom, 1); applyZoom() })
  zOut.addEventListener('click', () => { zoom = stepZoom(zoom, -1); applyZoom() })
  zFit.addEventListener('click', () => { zoom = 1; applyZoom() })
  stage.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    zoom = clampZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9)); applyZoom()
  }, { passive: false })

  let onSel: (id: string) => void = () => {}
  let history: HistoryCtl | null = null
  undoBtn.addEventListener('click', () => history?.undo())
  redoBtn.addEventListener('click', () => history?.redo())
  let dl: (() => void) | null = null
  dlBtn.addEventListener('click', () => dl?.())

  const shell: Shell = {
    el, stage, strip, panel: pbody,
    setItems(items, onSelect) {
      onSel = onSelect
      rail.hidden = items.length === 0
      el.classList.toggle('no-rail', items.length === 0)
      rail.replaceChildren(...items.map((i) => h('button', { class: 'rail-item', role: 'tab', 'data-id': i.id, 'aria-selected': 'false', onclick: () => onSel(i.id) }, icon(i.icon, 22), h('span', {}, i.label))))
    },
    select(id) {
      for (const b of rail.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.id === id))
      const cur = rail.querySelector(`[data-id="${id}"]`) as HTMLElement | null
      cur?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    },
    setTitle(s) { title.textContent = s },
    setSummary(main, sub, warn) {
      summary.hidden = main == null
      summary.replaceChildren()
      if (main == null) return
      summary.append(h('div', { class: 'big' + (warn ? ' warn' : '') }, main))
      if (sub) summary.append(h('div', { class: 'sub muted' }, sub))
    },
    setPrimary(node) { foot.replaceChildren(...(node ? [node] : [])) },
    resetPanel() { pbody.replaceChildren(); strip.replaceChildren(); strip.hidden = true; shell.setSummary(null); shell.setPrimary(null); shell.setTitle(''); shell.busy(false) },
    setFile(name, size) { fname.textContent = name; fname.title = name; fsize.textContent = size },
    setHistory(ctl) { history = ctl; shell.refreshHistory() },
    refreshHistory() { undoBtn.disabled = !history?.canUndo; redoBtn.disabled = !history?.canRedo },
    setDownload(fn) { dl = fn; dlBtn.hidden = !fn },
    setZoomTarget(elx, w, hh) {
      if (target && target.el !== elx) { target.el.style.width = ''; target.el.style.height = '' }
      target = elx ? { el: elx, w, h: hh } : null
      applyZoom()
    },
    zoomEnabled(on) { zoombar.hidden = !on },
    busy(on) { stage.classList.toggle('busy', on) },
    panelPhone(v) { el.classList.toggle('panel-desktop-only', !v) },
    showNote(text) { note.hidden = !text; note.textContent = text ?? '' },
    destroy() { ro.disconnect(); el.remove() },
  }
  strip.hidden = true
  return shell
}
