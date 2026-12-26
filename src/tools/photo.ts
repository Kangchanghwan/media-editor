import { BridgeError, type ExportResult } from '../lib/bridge'
import { fmtBytes } from '../lib/dom'
import { t, type Key } from '../lib/i18n'
import { PhotoSession } from '../photo/session'
import type { IconName } from '../ui/icons'
import type { HistoryCtl, Shell } from '../ui/shell'
import type { Tool, ToolFactory, ToolHost } from './types'

export interface TabCtx {
  host: ToolHost
  session: PhotoSession
  shell: Shell
  /** 캔버스가 놓이는 영역과 오른쪽(폰은 아래) 속성 패널 */
  preview: HTMLElement
  panel: HTMLElement
  refresh(): void
  /** 이 탭에서 export 하면 현재 탭의 결과를 내보내게 한다 (null 이면 기본 사진 내보내기) */
  setExporter(fn: (() => Promise<ExportResult>) | null): void
}
export interface TabModule {
  mount(ctx: TabCtx): void | (() => void)
}
interface TabDef { id: string; label: Key; icon: IconName; pcOnly: boolean; available?: () => boolean | Promise<boolean>; load: () => Promise<TabModule> }

// 탭은 처음 열 때만 dynamic import 한다
const TABS: TabDef[] = []

export function registerTab(def: TabDef) { TABS.push(def) }

const factory: ToolFactory = (host) => {
  const { params, shell } = host
  let session: PhotoSession | null = null
  let unmountTab: (() => void) | void
  let currentTab = ''
  let tabExporter: (() => Promise<ExportResult>) | null = null
  let switching = false
  let tabSeq = 0
  let shownSize = ''
  let sessionHistory: HistoryCtl | null = null

  function updateFile() {
    if (!session) return
    shell.setFile(session.name, `${session.canvas.width}×${session.canvas.height} · ${fmtBytes(session.originalSize)}`)
    session.canvas.classList.toggle('see-through', session.cut)
    shell.refreshHistory()
  }

  async function selectTab(id: string) {
    if (!session) return
    const my = ++tabSeq
    currentTab = id
    shell.select(id)
    // 자르기·그리기 탭은 닫힐 때 하던 것을 사진에 적용한다. 그때의 크기 변화로 탭을 다시 열지 않는다
    switching = true
    try { if (typeof unmountTab === 'function') unmountTab() } finally { switching = false }
    unmountTab = undefined
    shownSize = `${session.width}x${session.height}`
    tabExporter = null
    session.canvas.style.display = ''
    for (const el of [...shell.stage.children]) if (el !== session.canvas) el.remove()
    shell.resetPanel()
    shell.setHistory(sessionHistory)
    shell.setZoomTarget(session.canvas, session.canvas.width, session.canvas.height)
    shell.zoomEnabled(true)
    const def = TABS.find((x) => x.id === id)
    if (!def) return
    shell.setTitle(t(def.label))
    const mod = await def.load()
    if (my !== tabSeq) return
    unmountTab = mod.mount({ host, session, shell, preview: shell.stage, panel: shell.panel, refresh: updateFile, setExporter: (fn) => { tabExporter = fn } })
  }

  const tool: Tool = {
    async open(name, bytes) {
      session = await PhotoSession.load(name, (bytes as ArrayBuffer))
      const s = session
      shell.stage.replaceChildren(s.canvas)
      s.onChange(() => {
        updateFile(); host.notifyDirty(s.dirty)
        // 자르기·회전(되돌리기 포함)으로 사진 크기가 바뀌면 지금 탭의 겹침 화면을 새 크기로 다시 연다
        if (!switching && currentTab && shownSize !== `${s.width}x${s.height}`) void selectTab(currentTab)
      })
      sessionHistory = { get canUndo() { return s.canUndo }, get canRedo() { return s.canRedo }, undo: () => { s.undo() }, redo: () => { s.redo() } }
      shell.setHistory(sessionHistory)
      const usable = await Promise.all(TABS.map(async (d) => !(params.device === 'phone' && d.pcOnly) && (await d.available?.()) !== false))
      const tabs = TABS.filter((_, i) => usable[i])
      shell.setItems(tabs.map((d) => ({ id: d.id, label: t(d.label), icon: d.icon })), (id) => void selectTab(id))
      updateFile()
      if (tabs[0]) await selectTab(tabs[0].id)
    },
    async export(format?: string): Promise<ExportResult> {
      if (!session) throw new BridgeError('NOT_OPENED', 'no photo opened')
      if (format === 'pdf') return session.exportPdf()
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
