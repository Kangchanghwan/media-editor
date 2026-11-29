import { BridgeError, type ExportResult } from '../lib/bridge'
import { h, fmtBytes } from '../lib/dom'
import { t, type Key } from '../lib/i18n'
import { PhotoSession } from '../photo/session'
import type { Tool, ToolFactory, ToolHost } from './types'

export interface TabCtx {
  host: ToolHost
  session: PhotoSession
  /** 탭이 미리보기 위에 얹을 레이어와 아래 패널 */
  preview: HTMLElement
  panel: HTMLElement
  refresh(): void
  /** 이 탭에서 export 하면 현재 탭의 결과를 내보내게 한다 (null 이면 기본 사진 내보내기) */
  setExporter(fn: (() => Promise<ExportResult>) | null): void
}
export interface TabModule {
  mount(ctx: TabCtx): void | (() => void)
}
interface TabDef { id: string; label: Key; pcOnly: boolean; load: () => Promise<TabModule> }

// 탭은 처음 열 때만 dynamic import 한다
const TABS: TabDef[] = []

export function registerTab(def: TabDef) { TABS.push(def) }

const factory: ToolFactory = (host) => {
  const { root, params } = host
  let session: PhotoSession | null = null
  let unmountTab: (() => void) | void
  let currentTab = ''
  let tabExporter: (() => Promise<ExportResult>) | null = null

  const tabsEl = h('div', { class: 'tabs', role: 'tablist' })
  const preview = h('div', { class: 'preview' })
  const panel = h('div', { class: 'panel' })
  const info = h('div', { class: 'info' })
  const stage = h('div', { class: 'stage' }, preview, panel, info)
  const empty = h('div', { class: 'center muted' }, t('openPhoto'))
  root.replaceChildren(tabsEl, empty)

  function updateInfo() {
    if (!session) return
    info.replaceChildren(
      h('span', {}, `${t('original')} ${session.canvas.width}×${session.canvas.height} · ${fmtBytes(session.originalSize)}`),
    )
    const undo = h('button', { disabled: !session.canUndo, onclick: () => session!.undo() }, t('undo'))
    info.append(undo)
  }

  async function selectTab(id: string) {
    if (!session) return
    currentTab = id
    for (const b of tabsEl.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.id === id))
    if (typeof unmountTab === 'function') unmountTab()
    unmountTab = undefined
    tabExporter = null
    session.canvas.style.display = ''
    for (const el of [...preview.children]) if (el !== session.canvas) el.remove()
    panel.replaceChildren()
    const def = TABS.find((x) => x.id === id)
    if (!def) return
    const mod = await def.load()
    if (currentTab !== id) return
    unmountTab = mod.mount({ host, session, preview, panel, refresh: updateInfo, setExporter: (fn) => { tabExporter = fn } })
  }

  const tool: Tool = {
    async open(name, bytes) {
      session = await PhotoSession.load(name, bytes)
      preview.replaceChildren(session.canvas)
      session.onChange(() => { updateInfo(); host.notifyDirty(session!.dirty) })
      const tabs = TABS.filter((d) => !(params.device === 'phone' && d.pcOnly))
      tabsEl.replaceChildren(
        ...tabs.map((d) => h('button', { class: 'tab', role: 'tab', 'data-id': d.id, onclick: () => selectTab(d.id) }, t(d.label))),
      )
      root.replaceChildren(tabsEl, stage)
      updateInfo()
      if (tabs[0]) await selectTab(tabs[0].id)
    },
    async export(): Promise<ExportResult> {
      if (!session) throw new BridgeError('NOT_OPENED', 'no photo opened')
      if (tabExporter) return tabExporter()
      return session.export()
    },
    isDirty: () => !!session?.dirty,
    markSaved() { if (session) { session.pixelsEdited = session.pixelsEdited; session.bytesChanged = false } },
    dispose() { if (typeof unmountTab === 'function') unmountTab() },
  }
  return tool
}
export default factory
