import { h } from '../lib/dom'
import { boundsOf, drawItem, edgeOf, fontOf, hitItem, LINE, moveItem, sizeFor, type Item, type Pt, type Txt } from '../lib/drawMath'
import { t } from '../lib/i18n'
import { followCanvas } from '../photo/follow'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { section, segment } from '../ui/widgets'

type Tool = Item['kind']
const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#111111', '#ffffff']
/** 다음에 열어도 이어서 쓰는 설정 (이 화면이 열려 있는 동안만) */
const last = { tool: 'arrow' as Tool, step: 1, color: { arrow: '#ff3b30', text: '#ff3b30', mark: '#ffcc00' } as Record<Tool, string> }

/** 사진 위에 화살표·글자·형광펜. 다 그린 뒤 저장하거나 탭을 옮기면 사진에 합쳐진다 */
export function mount({ session, preview, panel, shell, host, setExporter }: TabCtx) {
  let items: Item[] = []
  const undo: Item[][] = [], redo: Item[][] = []
  let sel: number | null = null
  let seq = 0
  let k = 1
  let edit: { it: Txt; isNew: boolean; ta: HTMLTextAreaElement } | null = null

  const cv = h('canvas', { class: 'draw-canvas' })
  const frame = h('div', { class: 'draw-sel', hidden: true })
  const del = h('button', { class: 'draw-del', 'aria-label': t('drawDelete'), title: t('drawDelete') }, icon('x', 14))
  const endA = h('b', { class: 'draw-end' }), endB = h('b', { class: 'draw-end' })
  const layer = h('div', { class: 'draw-layer', tabindex: '-1' }, cv, frame, endA, endB, del)
  preview.append(layer)
  const hint = h('div', { class: 'canvas-hint' })
  shell.stage.parentElement!.append(hint)
  const mctx = document.createElement('canvas').getContext('2d')!
  const measure = (s: string, px: number) => { mctx.font = fontOf(px); return mctx.measureText(s).width }
  const cur = () => items.find((i) => i.id === sel) ?? null
  const side = () => Math.max(session.width, session.height)

  const unfollow = followCanvas(preview, session.canvas, layer, (w, hh) => {
    k = w / session.width
    const d = Math.min(3, window.devicePixelRatio || 1)
    cv.width = Math.max(1, Math.round(w * d)); cv.height = Math.max(1, Math.round(hh * d))
    paint(); placeEditor()
  })

  function paint() {
    const x = cv.getContext('2d')!
    const s = cv.width / session.width
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.setTransform(s, 0, 0, s, 0, 0)
    for (const it of items) if (it.id !== edit?.it.id) drawItem(x, it)
    const it = edit ? null : cur()
    frame.hidden = del.hidden = !it
    endA.hidden = endB.hidden = it?.kind !== 'arrow'
    if (!it) return
    const b = boundsOf(it, measure)
    const px = (el: HTMLElement, l: number, tp: number) => { el.style.left = l + 'px'; el.style.top = tp + 'px' }
    px(frame, b.x * k, b.y * k); frame.style.width = b.w * k + 'px'; frame.style.height = b.h * k + 'px'
    const lw = session.width * k
    px(del, Math.min(lw - 14, Math.max(14, (b.x + b.w) * k + 8)), Math.max(14, b.y * k - 8))
    if (it.kind === 'arrow') { px(endA, it.a[0] * k, it.a[1] * k); px(endB, it.b[0] * k, it.b[1] * k) }
  }

  // ---- 바꾸기·되돌리기
  function commit(next: Item[]) { undo.push(items); redo.length = 0; session.dropRedo(); items = next; changed() }
  function changed() {
    if (sel != null && !cur()) sel = null
    host.notifyDirty(session.dirty || items.length > 0)
    shell.refreshHistory(); hint.hidden = items.length > 0; paint(); renderPanel()
  }
  const replace = (it: Item) => items.map((i) => (i.id === it.id ? it : i))
  function remove() { if (sel == null) return; const id = sel; sel = null; commit(items.filter((i) => i.id !== id)) }
  shell.setHistory({
    get canUndo() { return undo.length > 0 || session.canUndo }, get canRedo() { return redo.length > 0 || session.canRedo },
    undo: () => { if (edit) return finishText(); const p = undo.pop(); if (!p) return void session.undo(); redo.push(items); items = p; changed() },
    redo: () => { const n = redo.pop(); if (!n) return void session.redo(); undo.push(items); items = n; changed() },
  })
  /** 그린 것을 사진에 합친다 */
  function bake() {
    finishText()
    if (!items.length) return
    const list = items
    items = []; undo.length = redo.length = 0; sel = null
    session.edit((ctx) => { for (const it of list) drawItem(ctx, it) })
    changed()
  }

  // ---- 글자 입력: 사진 위에서 바로 쓴다
  function openText(it: Txt, isNew: boolean) {
    const ta = h('textarea', { class: 'draw-text', rows: 1, spellcheck: false, 'aria-label': t('drawText'), value: it.text }) as HTMLTextAreaElement
    edit = { it, isNew, ta }
    layer.append(ta)
    ta.addEventListener('input', placeEditor)
    ta.addEventListener('blur', () => { if (edit?.ta === ta) finishText() })
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.isComposing || e.keyCode === 229) return // 한글 조합 중 Enter 는 글자 확정일 뿐이다
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && host.params.device !== 'phone')) { e.preventDefault(); finishText() }
    })
    placeEditor(); paint()
    ta.focus()
  }
  function placeEditor() {
    if (!edit) return
    const { it, ta } = edit, fs = it.size * k
    const ls = ta.value.split('\n')
    Object.assign(ta.style, {
      left: it.at[0] * k + 'px', top: it.at[1] * k + 'px', font: fontOf(fs), lineHeight: String(LINE), color: it.color, caretColor: it.color,
      textShadow: `0 0 2px ${edgeOf(it.color)}, 0 0 2px ${edgeOf(it.color)}`,
      width: Math.max(fs * 1.2, ...ls.map((s) => measure(s, fs))) + fs * 0.6 + 'px', height: ls.length * fs * LINE + 'px',
    })
  }
  function finishText() {
    if (!edit) return
    const { it, isNew, ta } = edit
    edit = null
    const text = ta.value.replace(/\s+$/, '')
    ta.remove()
    if (!text) { if (isNew) { sel = null; paint(); renderPanel() } else { sel = it.id; remove() } return }
    const next = { ...it, text }
    if (isNew) { sel = next.id; commit([...items, next]) } else if (text !== it.text) commit(replace(next)); else paint()
  }

  // ---- 손짓: 새로 그리기, 고른 것 옮기기, 톡 눌러 고르기
  const at = (e: PointerEvent): Pt => { const r = layer.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k] }
  let g: { id: number; p0: Pt; mode: 'move' | 'a' | 'b' | 'new'; from: Item | null; before: Item[]; moved: boolean; hit: Item | null; was: boolean } | null = null
  layer.addEventListener('pointerdown', (e) => {
    if (edit) { if (e.target !== edit.ta) { e.preventDefault(); finishText() } return }
    if (g || (e.pointerType === 'mouse' && e.button !== 0) || del.contains(e.target as Node)) return
    e.preventDefault()
    layer.focus({ preventScroll: true })
    const p = at(e), slop = (e.pointerType === 'touch' ? 14 : 6) / k
    const near = (q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) * k <= (e.pointerType === 'touch' ? 24 : 12)
    const s = cur(), hit = hitItem(items, p, slop, measure)
    const grab = s && hit?.id === s.id ? s : hit?.kind === 'text' && last.tool !== 'mark' ? hit : null
    const mode = s?.kind === 'arrow' && near(s.b) ? 'b' : s?.kind === 'arrow' && near(s.a) ? 'a' : grab ? 'move' : 'new'
    g = { id: e.pointerId, p0: p, mode, from: mode === 'new' ? null : mode === 'move' ? grab : s, before: items, moved: false, hit, was: !!s && hit?.id === s.id }
    layer.setPointerCapture(e.pointerId)
  })
  layer.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return
    const p = at(e), dx = p[0] - g.p0[0], dy = p[1] - g.p0[1]
    if (!g.moved) {
      if (Math.hypot(dx, dy) * k < 5) return
      g.moved = true
      if (g.mode === 'new') {
        if (last.tool === 'text') return
        const base = { id: ++seq, color: last.color[last.tool], size: sizeFor(last.tool, last.step, side()) }
        g.from = last.tool === 'arrow' ? { ...base, kind: 'arrow', a: g.p0, b: p } : { ...base, kind: 'mark', pts: [g.p0] }
        items = [...items, g.from]; sel = null
      } else sel = g.from!.id
    }
    const f = g.from
    if (!f) return
    let next: Item
    if (g.mode === 'move') next = moveItem(f, dx, dy)
    else if (f.kind === 'arrow') next = g.mode === 'a' ? { ...f, a: snap(f.b, p, e.shiftKey) } : { ...f, b: snap(f.a, p, e.shiftKey) }
    else if (f.kind === 'mark') {
      const prev = items.find((i) => i.id === f.id) as typeof f
      next = { ...f, pts: e.shiftKey ? [f.pts[0], snap(f.pts[0], p, true)] : [...prev.pts, p] }
    } else return
    items = replace(next); hint.hidden = true; paint()
  })
  /** Shift: 45도 단위 */
  function snap(o: Pt, p: Pt, on: boolean): Pt {
    if (!on) return p
    const d = Math.hypot(p[0] - o[0], p[1] - o[1]), a = Math.round(Math.atan2(p[1] - o[1], p[0] - o[0]) / (Math.PI / 4)) * (Math.PI / 4)
    return [o[0] + Math.cos(a) * d, o[1] + Math.sin(a) * d]
  }
  const finish = (cancel: boolean) => (e: PointerEvent) => {
    if (!g || e.pointerId !== g.id) return
    const { before, moved, hit, was, mode, from } = g
    g = null
    if (cancel) { items = before; changed(); return }
    if (moved && from) { // 옮기거나 새로 그린 결과를 한 번의 되돌리기로
      const now = items; items = before
      sel = last.tool === 'mark' && mode === 'new' ? null : from.id
      commit(now)
    } else if (hit) { // 톡 누름: 고르기, 고른 글자를 한 번 더 누르면 고쳐 쓰기
      if (was && hit.kind === 'text') openText(hit, false)
      else { sel = hit.id; paint(); renderPanel() }
    } else if (last.tool === 'text') {
      const size = sizeFor('text', last.step, side()), p = at(e)
      sel = null
      openText({ id: ++seq, kind: 'text', color: last.color.text, size, at: [p[0], p[1] - (size * LINE) / 2], text: '' }, true)
    } else { sel = null; paint(); renderPanel() }
  }
  layer.addEventListener('pointerup', finish(false))
  layer.addEventListener('pointercancel', finish(true))
  del.addEventListener('click', remove)
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement
    if (el.closest?.('input, textarea')) return
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel != null) { e.preventDefault(); remove() }
    else if (e.key === 'Escape' && sel != null) { sel = null; paint(); renderPanel() }
  }
  window.addEventListener('keydown', onKey)

  // ---- 패널
  const toolEl = h('div', { class: 'sect' }), colorEl = h('div', { class: 'sect' }), sizeEl = h('div', { class: 'sect' })
  panel.append(toolEl, colorEl, sizeEl)
  const active = (): { kind: Tool; color: string } => { const s = cur(); return s ? { kind: s.kind, color: s.color } : { kind: last.tool, color: last.color[last.tool] } }
  let step = last.step
  function renderPanel() {
    const a = active(), s = cur()
    step = s ? [0, 1, 2].reduce((m, i) => (Math.abs(sizeFor(s.kind, i, side()) - s.size) < Math.abs(sizeFor(s.kind, m, side()) - s.size) ? i : m), 0) : last.step
    toolEl.replaceChildren(segment<Tool>([['arrow', t('drawArrow')], ['text', t('drawText')], ['mark', t('drawMark')]], last.tool, (v) => { finishText(); last.tool = v; sel = null; paint(); renderHint(); renderPanel() }))
    colorEl.replaceChildren(section(t('drawColor'), h('div', { class: 'chips' }, ...COLORS.map((c, i) => h('button', {
      class: 'swatch', style: `background:${c}`, 'aria-label': t(('color' + i) as 'color0'), 'aria-pressed': String(a.color === c), onpointerdown: (e: Event) => e.preventDefault(),
      onclick: () => {
        last.color[a.kind] = c
        if (edit) { edit.it = { ...edit.it, color: c }; placeEditor(); renderPanel(); return }
        if (s) commit(replace({ ...s, color: c })); else renderPanel()
      },
    })))))
    sizeEl.replaceChildren(section(t('drawSize'), segment<string>([['0', t('sizeS')], ['1', t('sizeM')], ['2', t('sizeL')]], String(step), (v) => {
      last.step = Number(v)
      if (s) commit(replace({ ...s, size: sizeFor(s.kind, last.step, side()) })); else renderPanel()
    })))
  }
  function renderHint() { hint.textContent = t(last.tool === 'arrow' ? 'drawHintArrow' : last.tool === 'text' ? 'drawHintText' : 'drawHintMark'); layer.style.cursor = last.tool === 'text' ? 'text' : 'crosshair' }

  setExporter(async () => { bake(); return session.export() })
  const off = session.onChange(() => shell.refreshHistory())
  renderHint(); renderPanel(); paint()
  return () => {
    bake(); off(); unfollow(); layer.remove(); hint.remove(); window.removeEventListener('keydown', onKey)
    setExporter(null); host.notifyDirty(session.dirty)
  }
}
