import { BridgeError, type ExportResult } from '../lib/bridge'
import { parseCsv, writeCsv } from '../lib/csv'
import { fmtBytes, h } from '../lib/dom'
import { t } from '../lib/i18n'
import { decodeText, encodeText, eolOf, keepEols, type Decoded } from '../lib/textCodec'
import { createCode } from '../text/code'
import { createGrid, type Grid } from '../text/grid'
import { renderMd } from '../text/md'
import { icon } from '../ui/icons'
import { actionButton, segment } from '../ui/widgets'
import type { Tool, ToolFactory } from './types'

const MIME: Record<string, string> = { csv: 'text/csv', md: 'text/markdown', txt: 'text/plain' }

/** txt·md·csv 고치기. 고치지 않은 부분, 인코딩, 줄바꿈은 원래대로 돌려준다 */
const factory: ToolFactory = (host) => {
  const { shell } = host
  let orig: Uint8Array<ArrayBuffer> | null = null
  let name = '', ext = 'txt'
  let src: Decoded = { text: '', enc: 'utf-8', bom: false }
  let eol = '\n'
  let code: ReturnType<typeof createCode> | null = null
  let grid: Grid | null = null
  /** md 서식 보기(보기 전용). 떠 있는 동안에도 글자 편집기와 되돌리기 기록은 그대로 있다 */
  let fmt: HTMLElement | null = null
  let dirty = false
  /** 고칠 때마다 1 증가. 내보낸 뒤 더 고쳤는지 본다 */
  let rev = 0, sentRev = 0
  /** 글자 편집기를 열 때의 글: 줄바꿈이 섞인 파일에서 고치지 않은 줄을 원래대로 되돌린다 */
  let base = ''
  /** 바뀐 적이 없으면 원래 바이트를 그대로 준다 */
  let touched = false
  const bar = h('div', { class: 'text-bar' }), area = h('div', { class: 'text-area' })

  const changed = () => { touched = true; rev++; if (!dirty) { dirty = true; host.notifyDirty(true) } shell.refreshHistory() }
  const cur = () => grid ?? code
  function text(): string { if (!touched) return src.text; grid?.flush(); return grid ? writeCsv(grid.csv) : keepEols(base, code!.text(), eol) }

  function show(asGrid: boolean) {
    const s = cur() ? text() : src.text
    grid?.destroy(); code?.destroy(); grid = null; code = null; fmt = null; base = s
    if (asGrid) grid = createGrid(parseCsv(s), changed)
    else code = createCode(s, { md: ext === 'md', mono: ext === 'csv', dark: document.documentElement.classList.contains('dark'), onChange: changed })
    area.replaceChildren(cur()!.el)
    useHistory()
    renderBar()
    if (host.params.device !== 'phone') cur()!.focus()
  }
  function useHistory() {
    shell.setHistory({ get canUndo() { return !!cur()?.canUndo() }, get canRedo() { return !!cur()?.canRedo() }, undo: () => cur()?.undo(), redo: () => cur()?.redo() })
  }
  function showFmt(on: boolean) {
    if (!code || on === !!fmt) return
    if (on) {
      const pos = code.topPos()
      fmt = renderMd(code.text())
      area.replaceChildren(fmt)
      const blocks = [...fmt.firstElementChild!.children] as HTMLElement[]
      const at = pos > 0 ? blocks.filter((b) => Number(b.dataset.from) <= pos).at(-1) : null, go = () => at?.isConnected && at.scrollIntoView({ block: 'start' })
      go(); requestAnimationFrame(() => { go(); requestAnimationFrame(go) }) // 안 보이던 묶음은 그려지면서 높이가 바뀌므로 다시 맞춘다
      shell.setHistory(null) // 보기 전용이라 안 보이는 글을 되돌리지 않게 한다
      fmt.focus({ preventScroll: true })
    } else {
      const top = fmt!.getBoundingClientRect().top, first = ([...fmt!.firstElementChild!.children] as HTMLElement[]).find((b) => b.getBoundingClientRect().bottom > top + 24)
      const pos = fmt!.scrollTop < 8 ? 0 : Number(first?.dataset.from ?? 0)
      fmt = null
      area.replaceChildren(code.el)
      code.showPos(pos); useHistory()
      if (host.params.device !== 'phone') code.focus()
    }
    renderBar()
  }
  function renderBar() {
    const isCsv = ext === 'csv', find = h('button', { class: 'icon-text', onclick: () => code?.find() }, icon('search', 16), t('cmFind'))
    bar.replaceChildren(
      ...(isCsv ? [h('div', { class: 'text-mode-pick' }, segment<string>([['grid', t('csvTable')], ['text', t('csvText')]], grid ? 'grid' : 'text', (v) => show(v === 'grid')))] : []),
      ...(ext === 'md' ? [h('div', { class: 'text-mode-pick' }, segment<string>([['text', t('csvText')], ['fmt', t('mdFormat')]], fmt ? 'fmt' : 'text', (v) => showFmt(v === 'fmt')))] : []),
      ...(fmt ? [] : grid ? (['rowAdd', 'rowDel', 'colAdd', 'colDel'] as const).map((a) => actionButton(t(a), () => grid?.act(a))) : [find]),
    )
  }
  function onKey(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === 's') { e.preventDefault(); if (!e.repeat) void host.bridge?.request('saveRequest', { via: 'key' }, 5000) }
    else if (grid && (key === 'z' || key === 'y')) { e.preventDefault(); if (key === 'y' || e.shiftKey) grid.redo(); else grid.undo() }
  }
  window.addEventListener('keydown', onKey, true)

  const tool: Tool = {
    async open(n, bytes) {
      name = n; orig = new Uint8Array(bytes as ArrayBuffer)
      ext = /\.([^.]+)$/.exec(n)?.[1].toLowerCase() ?? 'txt'
      src = decodeText(orig)
      if (src.enc === 'latin1' && orig.includes(0)) throw new BridgeError('UNSUPPORTED', t('unsupportedFormat'))
      eol = eolOf(src.text); touched = false; dirty = false
      grid?.destroy(); code?.destroy(); grid = null; code = null
      shell.el.classList.add('text-shell')
      shell.setItems([], () => {}); shell.zoomEnabled(false); shell.setZoomTarget(null, 0, 0)
      shell.setFile(name, fmtBytes(orig.byteLength))
      shell.stage.replaceChildren(h('div', { class: 'text-wrap' }, bar, area))
      show(ext === 'csv')
    },
    async export(format?: string): Promise<ExportResult> {
      if (format && format !== ext) throw new BridgeError('UNSUPPORTED', `${format} export is not supported for text`)
      if (!orig) throw new BridgeError('NOT_OPENED', 'no text opened')
      const meta = { ext, mime: MIME[ext] ?? 'text/plain', name }
      const s = text()
      sentRev = rev
      if (!touched || s === src.text) return { bytes: orig.slice().buffer, ...meta }
      const out = encodeText(s, src.enc, src.bom)
      if (out.changed) host.toast(t('textUtf8'))
      return { bytes: out.bytes.buffer, ...meta }
    },
    isDirty: () => dirty,
    markSaved() { dirty = rev !== sentRev },
    dispose() { window.removeEventListener('keydown', onKey, true); grid?.destroy(); code?.destroy() },
  }
  return tool
}
export default factory
