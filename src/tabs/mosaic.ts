import { CompareView } from '../photo/compare'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { ellipseBounds, faceEllipse } from '../lib/faceShape'
import { pctToPx } from '../lib/mosaicMask'
import type { Method, Rect } from '../photo/effects'
import { detectFaces } from '../photo/faceDetect'
import { createLivePreview } from '../photo/livePreview'
import { MaskLayer } from '../photo/maskLayer'
import { renderMosaic } from '../photo/mosaicRender'
import * as ocr from '../photo/ocr'
import { ocrDownloadMB, type OcrLang } from '../photo/ocrManifest'
import { RegionLayer } from '../photo/regions'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { actionButton, consentCard, emptyState, primaryButton, progressBlock, section, segment, slider, textButton } from '../ui/widgets'

const FACE = 1, TEXT = 2

export function mount({ session, preview, panel, host, shell }: TabCtx) {
  const live = createLivePreview(shell, session, preview)
  const layer = new RegionLayer(preview, live.canvas, 'toggle')
  const brush = new MaskLayer(preview, live.canvas, session.width, session.height)
  const phone = host.params.device === 'phone'
  const lang: OcrLang = host.params.lang === 'en' ? 'en' : 'ko'
  type ViewMode = 'after' | 'compare' | 'before'
  let viewMode: ViewMode = 'after'
  let scope: 'region' | 'all' = 'region'
  let tool: 'rect' | 'brush' | 'erase' = 'rect'
  let method: Method = 'mosaic'
  let percent = 2
  let brushPct = 4
  let alive = true
  let timer: number | undefined
  let faceBusy = false, textBusy = false, textNeedsModel = false
  let faceDone: number | null = null, textDone: number | null = null
  let prog: ReturnType<typeof progressBlock> | null = null
  const thumbs = new Map<number, HTMLCanvasElement>()

  const scopeEl = h('div', { class: 'sect' })
  const regionBox = h('div', { class: 'sect-group' })
  const toolEl = h('div', { class: 'sect' })
  const brushSizeEl = h('div', { class: 'sect' })
  const detectEl = h('div', { class: 'sect' })
  const statusEl = h('div', { class: 'sect' })
  const grid = h('div', { class: 'face-grid' })
  const methodEl = h('div', { class: 'sect' })
  regionBox.append(toolEl, brushSizeEl, detectEl, statusEl, grid)
  panel.append(scopeEl, regionBox, methodEl)

  // ---- 미리보기
  /** 수동·글자 영역은 사각형, 얼굴은 타원으로 나눈다 */
  function rects(): Rect[] { return layer.selected.filter((b) => !b.ellipse).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })) }
  function ellipses() { return layer.selected.flatMap((b) => (b.ellipse ? [b.ellipse] : [])) }
  function redraw() {
    if (!alive) return
    const ctx = live.canvas.getContext('2d', { willReadFrequently: true })!
    if (live.canvas.width !== session.width || live.canvas.height !== session.height) { live.canvas.width = session.width; live.canvas.height = session.height }
    const res = renderMosaic(session.canvas, { scopeAll: scope === 'all', rects: rects(), ellipses: ellipses(), brush: brushOn() ? brush.fullMask() : null, method, percent })
    if (res && viewMode !== 'before') ctx.putImageData(res, 0, 0)
    else ctx.drawImage(session.canvas, 0, 0)
    if (viewMode === 'compare') fillCompare()
  }

  // ---- 처리 전/후 보기: 처리 후 | 비교(슬라이더) | 원본
  const origCopy = document.createElement('canvas')
  const resCopy = document.createElement('canvas')
  let cmpView: CompareView | null = null
  function fillCompare() {
    for (const c of [origCopy, resCopy]) { c.width = session.width; c.height = session.height }
    origCopy.getContext('2d')!.drawImage(session.canvas, 0, 0)
    resCopy.getContext('2d')!.drawImage(live.canvas, 0, 0)
  }
  function setView(m: ViewMode) {
    viewMode = m
    const wasCompare = !!cmpView
    if (m === 'compare') {
      if (!cmpView) {
        cmpView = new CompareView(origCopy, resCopy, true)
        preview.append(cmpView.el)
        live.canvas.style.display = 'none'
      }
      shell.setZoomTarget(cmpView.el, session.width, session.height)
    } else if (wasCompare) {
      cmpView!.el.remove(); cmpView = null
      live.canvas.style.display = ''
      shell.setZoomTarget(live.canvas, session.width, session.height)
    }
    applyMode()
    redraw()
  }
  const viewEl = h('div', { class: 'view-toggle' })
  function renderViewToggle() {
    viewEl.replaceChildren(segment<ViewMode>([['after', t('cmpAfter')], ['compare', t('cmpCompare')], ['before', t('cmpBefore')]], viewMode, (v) => { setView(v); renderViewToggle() }))
  }
  shell.stage.parentElement!.append(viewEl)
  const brushOn = () => scope === 'region' && brush.canUndo
  function schedule() { clearTimeout(timer); timer = window.setTimeout(() => { redraw(); renderApply() }, 50) }

  // ---- 적용
  function count(): number { return scope === 'all' ? 1 : layer.selected.length + (brushOn() && brush.hasPaint() ? 1 : 0) }
  function renderApply() {
    const n = count()
    shell.setPrimary(primaryButton(scope === 'all' ? t('applyWhole') : t('applyRegions', { n }), apply, n === 0))
  }
  function apply() {
    const res = renderMosaic(session.canvas, { scopeAll: scope === 'all', rects: rects(), ellipses: ellipses(), brush: brushOn() ? brush.fullMask() : null, method, percent })
    if (!res) return
    session.edit((ctx) => { ctx.putImageData(res, 0, 0) })
    layer.clear(); brush.clear(); thumbs.clear(); faceDone = textDone = null
    renderStatus(); redraw(); renderApply(); shell.refreshHistory()
    host.toast(t('apply'))
  }

  // ---- 패널 조각
  function renderScope() {
    scopeEl.replaceChildren(section(t('scope'), segment<'region' | 'all'>([['region', t('scopeRegion')], ['all', t('scopeAll')]], scope, (v) => { scope = v; renderScope(); applyMode(); schedule() })))
  }
  function renderTool() {
    toolEl.replaceChildren(section(t('pickTool'), segment<'rect' | 'brush' | 'erase'>([['rect', t('toolRect')], ['brush', t('toolBrush')], ['erase', t('toolErase')]], tool, (v) => { tool = v; renderTool(); applyMode() })))
    brushSizeEl.replaceChildren(...(tool === 'rect' ? [] : [section(t('brushSize'), slider(1, 20, brushPct, (v) => { brushPct = v; brush.diameter = pctToPx(v, session.width, session.height, 2) }))]))
  }
  function applyMode() {
    const region = scope === 'region'
    const editing = viewMode === 'after'
    regionBox.hidden = !region
    layer.setVisible(region && editing); brush.setVisible(region && editing)
    layer.drawEnabled = region && editing && tool === 'rect'
    layer.setInteractive(region && editing && tool === 'rect')
    brush.tool = tool === 'erase' ? 'erase' : 'brush'
    brush.diameter = pctToPx(brushPct, session.width, session.height, 2)
    brush.setActive(region && editing && tool !== 'rect')
  }
  function renderMethod() {
    methodEl.replaceChildren(
      section(t('method'), segment<Method>([['mosaic', t('methodMosaic')], ['blur', t('methodBlur')], ['fill', t('methodFill')]], method, (m) => { method = m; renderMethod(); schedule() })),
      ...(method === 'fill' ? [] : [section(method === 'mosaic' ? t('blockSize') : t('strength'), slider(1, 10, percent, (v) => { percent = v; schedule() }))]),
      h('div', { class: 'hint' }, t('safestHint')),
    )
  }

  function thumbFor(b: { id: number; x: number; y: number; w: number; h: number }) {
    let c = thumbs.get(b.id)
    if (c) return c
    c = document.createElement('canvas'); c.width = c.height = 96
    const side = Math.max(b.w, b.h), cx = b.x + b.w / 2, cy = b.y + b.h / 2
    c.getContext('2d')!.drawImage(session.canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, 96, 96)
    thumbs.set(b.id, c); return c
  }
  function renderStatus() {
    const faces = layer.boxes.filter((b) => b.group === FACE)
    const texts = layer.boxes.filter((b) => b.group === TEXT)
    const lines: Node[] = []
    if (faceDone != null) lines.push(faces.length ? h('div', { class: 'muted' }, t('detectedFaces', { n: faces.length })) : emptyState(t('detectNone')))
    if (textDone != null && texts.length) {
      const on = texts.every((b) => b.on)
      lines.push(h('div', { class: 'row' }, h('span', { class: 'muted' }, t('detectedTexts', { n: texts.length })), textButton(on ? t('selectNone') : t('selectAll'), () => { for (const b of texts) layer.setOn(b.id, !on) })))
    } else if (textDone != null) lines.push(emptyState(t('detectNone')))
    if (faces.length) lines.push(h('div', { class: 'row' }, textButton(faces.every((b) => b.on) ? t('selectNone') : t('selectAll'), () => { const on = !faces.every((b) => b.on); for (const b of faces) layer.setOn(b.id, on) })))
    statusEl.replaceChildren(...lines)
    grid.replaceChildren(...faces.map((b) => h('button', { class: 'face-cell', 'aria-pressed': String(b.on), 'aria-label': String(b.num), onclick: () => layer.toggle(b.id) },
      thumbFor(b), h('span', { class: 'badge' }, String(b.num)), h('span', { class: 'tick' }, icon('check', 12)))))
  }
  function renderDetect() {
    if (textBusy && prog) { detectEl.replaceChildren(prog.el); return }
    if (textNeedsModel) { detectEl.replaceChildren(consentCard(t('ocrConsent', { mb: ocrDownloadMB(lang) }), () => void runText())); return }
    detectEl.replaceChildren(section(t('autoDetect'), h('div', { class: 'row' },
      actionButton(t('detectFace'), () => void runFace(), faceBusy),
      ...(phone ? [] : [actionButton(t('detectText'), detectText, textBusy)]))))
  }

  async function runFace() {
    faceBusy = true; renderDetect(); shell.busy(true)
    try {
      const faces = await detectFaces(session.canvas)
      if (!alive) return
      layer.replaceGroup(FACE, faces.map((f) => { const e = faceEllipse(f, f.angle); return { ...ellipseBounds(e), ellipse: e } }))
      faceDone = faces.length
    } catch (e: any) { host.toast(String(e?.message || e)) } finally { if (alive) { faceBusy = false; shell.busy(false); renderDetect(); renderStatus() } }
  }
  function detectText() {
    if (!ocr.isLoaded(lang)) { textNeedsModel = true; renderDetect(); return }
    void runText()
  }
  async function runText() {
    if (!ocr.isLoaded(lang)) {
      textNeedsModel = false; textBusy = true; prog = progressBlock(); renderDetect()
    } else { textBusy = true; renderDetect() }
    shell.busy(true)
    try {
      if (!ocr.isLoaded(lang)) await ocr.loadOcr(lang, (f) => prog?.set(f * 100))
      if (!alive) return
      prog?.set(null, t('ocrFinding'))
      const lines = await ocr.recognize(lang, session.canvas)
      if (!alive) return
      const pad = 4
      const rs: Rect[] = lines.map((l) => {
        const xs = l.poly.map((p) => p[0]), ys = l.poly.map((p) => p[1])
        const x = Math.max(0, Math.min(...xs) - pad), y = Math.max(0, Math.min(...ys) - pad)
        return { x, y, w: Math.min(session.width, Math.max(...xs) + pad) - x, h: Math.min(session.height, Math.max(...ys) + pad) - y }
      })
      layer.replaceGroup(TEXT, rs, true, true)
      textDone = rs.length
    } catch (e: any) { host.toast(String(e?.message || e)); textNeedsModel = !ocr.isLoaded(lang) } finally {
      if (alive) { textBusy = false; prog = null; shell.busy(false); renderDetect(); renderStatus() }
    }
  }

  layer.onChange(() => { renderStatus(); schedule() })
  brush.onChange(() => { shell.refreshHistory(); schedule() })
  shell.setHistory({
    get canUndo() { return brush.canUndo || session.canUndo }, get canRedo() { return brush.canRedo || session.canRedo },
    undo: () => { if (!brush.undo()) session.undo() }, redo: () => { if (!brush.redo()) session.redo() },
  })
  const off = session.onChange(() => { schedule(); shell.refreshHistory() })

  renderViewToggle(); renderScope(); renderTool(); renderDetect(); renderMethod(); renderStatus(); applyMode(); redraw(); renderApply()
  return () => { alive = false; viewEl.remove(); cmpView?.el.remove(); off(); clearTimeout(timer); layer.destroy(); brush.destroy(); live.destroy(); shell.setPrimary(null); shell.busy(false) }
}
