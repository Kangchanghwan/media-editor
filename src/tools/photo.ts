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
interface TabDef { id: string; label: Key; icon: IconName; pcOnly: boolean; load: () => Promise<TabModule> }

// 탭은 처음 열 때만 dynamic import 한다
const TABS: TabDef[] = []

export function registerTab(def: TabDef) { TABS.push(def) }

const factory: ToolFactory = (host) => {
  const { params, shell } = host
  let session: PhotoSession | null = null
  let unmountTab: (() => void) | void
  let currentTab = ''
  let tabExporter: (() => Promise<ExportResult>) | null = null
  let sessionHistory: HistoryCtl | null = null

  function updateFile() {
    if (!session) return
    shell.setFile(session.name, `${session.canvas.width}×${session.canvas.height} · ${fmtBytes(session.originalSize)}`)
    shell.refreshHistory()
  }

  async function selectTab(id: string) {
    if (!session) return
    currentTab = id
    shell.select(id)
    if (typeof unmountTab === 'function') unmountTab()
    unmountTab = undefined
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
    if (currentTab !== id) return
    unmountTab = mod.mount({ host, session, shell, preview: shell.stage, panel: shell.panel, refresh: updateFile, setExporter: (fn) => { tabExporter = fn } })
  }

  const tool: Tool = {
    async open(name, bytes) {
      session = await PhotoSession.load(name, (bytes as ArrayBuffer))
      const s = session
      shell.stage.replaceChildren(s.canvas)
      s.onChange(() => { updateFile(); host.notifyDirty(s.dirty) })
      sessionHistory = { get canUndo() { return s.canUndo }, get canRedo() { return s.canRedo }, undo: () => { s.undo() }, redo: () => { s.redo() } }
      shell.setHistory(sessionHistory)
      const tabs = TABS.filter((d) => !(params.device === 'phone' && d.pcOnly))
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
