import SignaturePad from 'signature_pad'
import { BridgeError, type ExportResult } from '../lib/bridge'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { trimBounds } from '../lib/trim'
import type { Tool, ToolFactory } from './types'
import { section, textButton } from '../ui/widgets'

const PENS = [{ min: 0.8, max: 2.2 }, { min: 1.5, max: 3.6 }, { min: 2.5, max: 6 }]
const COLORS = [{ key: 'signBlack' as const, v: '#000000' }, { key: 'signBlue' as const, v: '#1a3fd1' }]

const factory: ToolFactory = (host) => {
  const { shell } = host
  let pen = 1
  let color = 0
  let dirty = false
  let redoStack: any[] = []
  const canvas = h('canvas', { 'aria-label': t('signHere') }) as HTMLCanvasElement
  const guide = h('div', { class: 'guide' }, t('signHere'))
  const card = h('div', { class: 'sign-card' }, h('div', { class: 'baseline' }), h('div', { class: 'x' }, '×'), canvas, guide)
  const tools = h('div', { class: 'sign-tools' })
  const wrap = h('div', { class: 'sign-wrap' }, card, tools)
  shell.stage.replaceChildren(wrap)
  shell.zoomEnabled(false)
  shell.setItems([], () => {})
  shell.setFile(t('signTitle'), '')
  shell.setTitle(t('signTitle'))
  shell.panelPhone(false)
  const previewBox = h('div', { class: 'checker' })
  shell.panel.replaceChildren(section(null, previewBox, h('div', { class: 'hint' }, t('signPreviewNote'))))

  const pad = new SignaturePad(canvas, { minWidth: PENS[pen].min, maxWidth: PENS[pen].max, penColor: COLORS[color].v, backgroundColor: 'rgba(0,0,0,0)' })
  const apply = () => {
    pad.minWidth = PENS[pen].min
    pad.maxWidth = PENS[pen].max
    pad.penColor = COLORS[color].v
  }
  const setDirty = (d: boolean) => { dirty = d; host.notifyDirty(d) }

  function undo() {
    const d = pad.toData()
    const last = d.pop()
    if (!last) return
    redoStack.push(last)
    pad.fromData(d)
    afterChange()
  }
  function redo() {
    const g = redoStack.pop()
    if (!g) return
    pad.fromData([...pad.toData(), g])
    afterChange()
  }
  function clear() { pad.clear(); redoStack = []; afterChange() }
  function afterChange() { setDirty(!pad.isEmpty()); guide.hidden = !pad.isEmpty(); renderTools(); shell.refreshHistory(); renderPreview() }
  shell.setHistory({ get canUndo() { return !pad.isEmpty() }, get canRedo() { return redoStack.length > 0 }, undo, redo })
  pad.addEventListener('endStroke', () => { redoStack = []; afterChange() })

  function renderTools() {
    tools.replaceChildren(
      h('div', { class: 'row' }, ...COLORS.map((c, i) => h('button', { class: 'swatch', 'aria-pressed': String(color === i), 'aria-label': t(c.key), title: t(c.key), style: `background:${c.v}`, onclick: () => { color = i; apply(); renderTools() } }))),
      h('div', { class: 'row' }, ...PENS.map((p, i) => h('button', { class: 'chip pen-btn', 'aria-pressed': String(pen === i), 'aria-label': `${t('signPen')} ${i + 1}`, onclick: () => { pen = i; apply(); renderTools() } }, h('i', { style: `width:${[3, 6, 10][i]}px;height:${[3, 6, 10][i]}px` })))),
      textButton(t('signClear'), clear),
    )
    ;(tools.lastElementChild as HTMLButtonElement).disabled = pad.isEmpty()
  }

  /** 화면 폭에 맞추고 devicePixelRatio 를 반영. 리사이즈 때 그린 내용은 비율대로 옮긴다 */
  let lastW = 0
  function resize() {
    const ratio = Math.max(window.devicePixelRatio || 1, 1)
    const w = canvas.clientWidth, hh = canvas.clientHeight
    if (!w || !hh) return
    const data = pad.toData()
    const k = lastW ? w / lastW : 1
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(hh * ratio)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(ratio, ratio)
    pad.clear()
    if (data.length) pad.fromData(data.map((g) => ({ ...g, points: g.points.map((p) => ({ ...p, x: p.x * k, y: p.y * k })) })))
    lastW = w
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  /** 여백을 자른 투명 PNG 용 캔버스 (내보내기와 미리보기가 같은 것을 쓴다) */
  function trimmed(): HTMLCanvasElement | null {
    const ctx = canvas.getContext('2d')!
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const ratio = Math.max(window.devicePixelRatio || 1, 1)
    const b = trimBounds(img.data, img.width, img.height, Math.round(4 * ratio))
    if (!b) return null
    const out = document.createElement('canvas')
    out.width = b.w
    out.height = b.h
    out.getContext('2d')!.drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h)
    return out
  }
  let pvTimer: number | undefined
  function renderPreview() {
    clearTimeout(pvTimer)
    pvTimer = window.setTimeout(() => {
      const c = pad.isEmpty() ? null : trimmed()
      previewBox.replaceChildren(...(c ? [c] : []))
    }, 120)
  }
  renderTools()
  requestAnimationFrame(resize)

  const tool: Tool = {
    async export(): Promise<ExportResult> {
      if (pad.isEmpty()) throw new BridgeError('EMPTY', t('empty'))
      const out = trimmed()
      if (!out) throw new BridgeError('EMPTY', t('empty'))
      const blob: Blob = await new Promise((res, rej) => out.toBlob((x) => (x ? res(x) : rej(new BridgeError('ENCODE_FAILED', 'png encode failed'))), 'image/png'))
      return { bytes: await blob.arrayBuffer(), ext: 'png', mime: 'image/png', name: 'signature.png' }
    },
    isDirty: () => dirty,
    markSaved() { dirty = false },
    dispose() { ro.disconnect(); pad.off(); clearTimeout(pvTimer) },
  }
  return tool
}
export default factory
