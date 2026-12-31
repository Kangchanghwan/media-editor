import { CompareView } from '../photo/compare'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { ellipseBounds, faceEllipse } from '../lib/faceShape'
import type { Rect } from '../photo/effects'
import { detectFaces } from '../photo/faceDetect'
import { MaskLayer } from '../photo/maskLayer'
import { autoBlock, maxBlockFor, MIN_BLOCK, renderMosaic } from '../photo/mosaicRender'
import { RegionLayer } from '../photo/regions'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { actionButton, checkbox, chip, emptyState, primaryButton, section, segment, slider, textButton, type SliderEl } from '../ui/widgets'

const FACE = 1

/** 모자이크(픽셀화): 기본은 사진 전체, "선택 영역만 처리"를 켜면 사각형·브러시·얼굴로 고른 곳만 */
export function mount({ session, preview, panel, host, shell, setExporter }: TabCtx) {
  let selOnly = false
  let tool: 'rect' | 'brush' = 'rect'
  let block = autoBlock(session.width, session.height)
  /** 강도를 손으로 바꿨다: 그 뒤로는 영역이 달라져도 자동으로 바꾸지 않는다 */
  let manual = false
  let strengthMax = 0
  let strengthSlider: SliderEl | null = null
  let strengthVal: HTMLElement | null = null
  let gray = false
  let alive = true
  let timer: number | undefined
  let faceBusy = false
  let faceDone: number | null = null
  let base: ImageData | null = null
  const thumbs = new Map<number, HTMLCanvasElement>()

  // ---- 원본 | 처리 후 한 화면 (가운데 손잡이로 나눔). 선택은 이 화면 위에 그린다
  const orig = document.createElement('canvas')
  const res = document.createElement('canvas')
  const cmp = new CompareView(orig, res, true, { handleOnly: true, labels: [t('cmpOriginal'), t('cmpAfter')] })
  session.canvas.style.display = 'none'
  preview.append(cmp.el)
  shell.setZoomTarget(cmp.el, session.width, session.height)
  const layer = new RegionLayer(preview, res, 'toggle', true)
  const brush = new MaskLayer(preview, res, session.width, session.height)
  cmp.onPaint = (f) => { layer.setFillClip(f); brush.setClip(f) }
  cmp.paint()
  const hintEl = h('div', { class: 'canvas-hint', hidden: true })
  shell.stage.parentElement!.append(hintEl)

  const toggleEl = h('div', { class: 'sect' })
  const regionBox = h('div', { class: 'sect-group' })
  const toolEl = h('div', { class: 'sect' })
  const brushEl = h('div', { class: 'sect-group' })
  const brushBtns = h('div', { class: 'row brush-btns' })
  let hintGone = false
  const detectEl = h('div', { class: 'sect' })
  const statusEl = h('div', { class: 'sect' })
  const grid = h('div', { class: 'face-grid' })
  const strengthEl = h('div', { class: 'sect' })
  const grayEl = h('div', { class: 'sect' })
  // 강도는 얼굴 감지보다 위에 둔다: 휴대폰에서 아래로 밀려 잘리지 않게
  const faceBox = h('div', { class: 'sect-group' })
  regionBox.append(toolEl, brushEl)
  faceBox.append(detectEl, statusEl, grid)
  panel.append(toggleEl, regionBox, strengthEl, faceBox, grayEl)

  // ---- 미리보기
  function rects(): Rect[] { return layer.selected.filter((b) => !b.ellipse).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })) }
  function ellipses() { return layer.selected.flatMap((b) => (b.ellipse ? [b.ellipse] : [])) }
  const brushOn = () => selOnly && brush.canUndo && brush.hasPaint()
  function opts() { return { scopeAll: !selOnly, rects: rects(), ellipses: ellipses(), brush: brushOn() ? brush.fullMask() : null, block, gray } }
  function redraw() {
    if (!alive) return
    const W = session.width, H = session.height
    if (!base || base.width !== W || base.height !== H) {
      for (const c of [orig, res]) { c.width = W; c.height = H }
      orig.getContext('2d')!.drawImage(session.canvas, 0, 0)
      base = session.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H)
    }
    const out = renderMosaic(session.canvas, opts(), base)
    const ctx = res.getContext('2d')!
    if (out) ctx.putImageData(out, 0, 0)
    else ctx.drawImage(session.canvas, 0, 0)
  }
  /** 고른 영역 크기에 맞춰 강도를 자동으로 맞춘다 */
  function syncBlock() {
    if (strengthMax !== maxBlockFor(session.width, session.height)) renderStrength()
    if (manual) return
    const boxes = selOnly ? layer.selected : []
    block = autoBlock(session.width, session.height, { rects: boxes.filter((b) => !b.ellipse), faces: boxes.filter((b) => b.ellipse), brush: brushOn() ? brush.diameter : 0 })
    strengthSlider?.setValue(block)
    if (strengthVal) strengthVal.textContent = strengthLabel()
  }
  const strengthLabel = () => (manual ? block + 'px' : t('pxAuto', { n: block }))
  function schedule() { syncBlock(); clearTimeout(timer); timer = window.setTimeout(() => { redraw(); renderApply() }, 30) }
  function invalidate() { base = null; thumbs.clear() }

  // ---- 적용 (되돌리기/다시 실행은 앱 공통)
  function renderApply() {
    const empty = selOnly && layer.selected.length === 0 && !brushOn()
    shell.setPrimary(primaryButton(t('apply'), () => apply(), empty))
  }
  function apply(silent = false) {
    const out = renderMosaic(session.canvas, opts(), base ?? undefined)
    if (!out) return
    session.edit((ctx) => { ctx.putImageData(out, 0, 0) })
    layer.clear(); brush.clear(); invalidate(); faceDone = null
    renderStatus(); redraw(); renderApply(); shell.refreshHistory()
    if (!silent) host.toast(t('apply'))
  }
  // 적용을 누르지 않고 내려받기·방에 올리기를 해도 화면의 '처리 후' 결과가 나가게 한다
  setExporter(async () => {
    const empty = selOnly && layer.selected.length === 0 && !brushOn()
    if (!empty) apply(true)
    return session.export()
  })

  // ---- 패널
  function renderToggle() {
    toggleEl.replaceChildren(chip(t('selOnly'), selOnly, () => { selOnly = !selOnly; renderToggle(); applyMode(); schedule() }))
  }
  function renderTool() {
    toolEl.replaceChildren(segment<'rect' | 'brush'>([['rect', t('toolRect')], ['brush', t('toolBrush')]], tool, (v) => { tool = v; renderTool(); applyMode() }))
  }
  /** 브러시를 골랐을 때만: 칠하기/지우기, 굵기, 되돌리기·다시하기·전체 지우기 */
  function renderBrush() {
    brushEl.hidden = tool !== 'brush'
    if (tool !== 'brush') return
    const { min, max } = brush.sizeRange
    const val = h('span', { class: 'muted' }, String(brush.diameter) + 'px')
    brushEl.replaceChildren(
      segment<'paint' | 'erase'>([['paint', t('brushPaint')], ['erase', t('brushErase')]], brush.erase ? 'erase' : 'paint', (v) => { brush.setErase(v === 'erase'); renderBrush() }),
      h('div', { class: 'sect' }, h('div', { class: 'row' }, h('div', { class: 'sect-label' }, t('brushSize')), val),
        slider(min, max, Math.min(max, Math.max(min, brush.diameter)), (v) => { brush.setDiameter(v); val.textContent = v + 'px'; brush.previewSize() }, 1)),
      brushBtns,
    )
    renderBrushBtns()
  }
  function renderBrushBtns() {
    brushBtns.replaceChildren(
      actionButton(t('undo'), () => { brush.undo() }, !brush.canUndo),
      actionButton(t('redo'), () => { brush.redo() }, !brush.canRedo),
      actionButton(t('brushClear'), () => { brush.clearAll() }, !brush.hasPaint()),
    )
  }
  function applyMode() {
    layer.setVisible(selOnly); brush.setVisible(selOnly)
    layer.drawEnabled = selOnly && tool === 'rect'
    layer.setInteractive(selOnly && tool === 'rect')
    brush.setActive(selOnly && tool === 'brush')
    regionBox.hidden = faceBox.hidden = !selOnly
    hintEl.hidden = !selOnly || hintGone
    renderBrush()
    hintEl.textContent = tool === 'rect' ? t('hintRect') : t('hintBrush')
  }
  function renderStrength() {
    strengthMax = maxBlockFor(session.width, session.height)
    block = Math.min(block, strengthMax)
    const val = strengthVal = h('span', { class: 'muted' }, strengthLabel())
    strengthSlider = slider(MIN_BLOCK, strengthMax, block, (v) => { manual = true; block = v; val.textContent = strengthLabel(); schedule() }, 1)
    strengthEl.replaceChildren(
      h('div', { class: 'row' }, h('div', { class: 'sect-label' }, t('pxStrength')), val),
      strengthSlider,
    )
    renderGray()
  }
  /** 체크 상태가 바뀌면 컴포넌트를 새 값으로 다시 만들어 화면과 맞춘다 */
  function renderGray() {
    grayEl.replaceChildren(checkbox(t('grayscale'), gray, false, (v) => { gray = v; renderGray(); schedule() }))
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
    const lines: Node[] = []
    if (faceDone != null) lines.push(faces.length ? h('div', { class: 'muted' }, t('detectedFaces', { n: faces.length })) : emptyState(t('detectNone')))
    if (faces.length) lines.push(h('div', { class: 'row' }, textButton(faces.every((b) => b.on) ? t('selectNone') : t('selectAll'), () => { const on = !faces.every((b) => b.on); for (const b of faces) layer.setOn(b.id, on) })))
    statusEl.replaceChildren(...lines)
    grid.replaceChildren(...faces.map((b) => h('button', { class: 'face-cell', 'aria-pressed': String(b.on), 'aria-label': String(b.num), onclick: () => layer.toggle(b.id) },
      thumbFor(b), h('span', { class: 'badge' }, String(b.num)), h('span', { class: 'tick' }, icon('check', 12)))))
  }
  function renderDetect() { detectEl.replaceChildren(actionButton(t('detectFace'), () => void runFace(), faceBusy)) }

  async function runFace() {
    faceBusy = true; renderDetect(); shell.busy(true)
    try {
      const faces = await detectFaces(session.canvas)
      if (!alive) return
      layer.replaceGroup(FACE, faces.map((f) => { const e = faceEllipse(f, f.angle); return { ...ellipseBounds(e), ellipse: e } }))
      faceDone = faces.length
    } catch (e: any) { host.toast(String(e?.message || e)) } finally { if (alive) { faceBusy = false; shell.busy(false); renderDetect(); renderStatus() } }
  }

  layer.onChange(() => { renderStatus(); schedule() })
  brush.onChange(() => { shell.refreshHistory(); renderBrushBtns(); schedule() })
  // 칠하거나 고르기 시작하면 안내 문구를 치운다
  const dismissHint = () => { if (!hintGone) { hintGone = true; hintEl.hidden = true } }
  brush.paintStart = dismissHint
  preview.addEventListener('pointerdown', dismissHint, { capture: true })
  shell.setHistory({
    get canUndo() { return brush.canUndo || session.canUndo }, get canRedo() { return brush.canRedo || session.canRedo },
    undo: () => { if (!brush.undo()) session.undo() }, redo: () => { if (!brush.redo()) session.redo() },
  })
  const off = session.onChange(() => { invalidate(); schedule(); shell.refreshHistory() })

  renderToggle(); renderTool(); renderDetect(); renderStrength(); renderStatus(); applyMode(); redraw(); renderApply()
  return () => {
    alive = false; hintEl.remove(); preview.removeEventListener('pointerdown', dismissHint, { capture: true }); cmp.el.remove(); off(); clearTimeout(timer)
    layer.destroy(); brush.destroy(); session.canvas.style.display = ''
    shell.setPrimary(null); shell.busy(false); setExporter(null)
  }
}
