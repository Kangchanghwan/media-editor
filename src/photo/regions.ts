import { h } from '../lib/dom'
import { pick, selectInRect, setAll, toggleOne } from '../lib/sel'
import { icon } from '../ui/icons'
import { ellipseBounds, ellipseDist, ellipsePoint, type Ellipse } from '../lib/faceShape'
import type { Rect } from './effects'

export interface Box extends Rect { id: number; on: boolean; label?: string; num?: number; group?: number; quiet?: boolean; ellipse?: Ellipse }
/** toggle: 얼굴처럼 누르면 선택/해제, words: 글자처럼 끌어서 범위 선택 */
export type LayerMode = 'toggle' | 'words'

/** 미리보기 canvas 위에 박스를 얹는다. 선택/해제, 범위 선택, 직접 영역 그리기를 처리한다 */
export class RegionLayer {
  boxes: Box[] = []
  private seq = 0
  private el = h('div', { class: 'overlay' })
  /** 선택 영역의 채움 색 (splitFill 일 때만). 분할선 왼쪽(원본)에만 보이게 잘린다 */
  private fill = h('div', { class: 'overlay fill-layer' })
  private ro: ResizeObserver
  private listeners = new Set<() => void>()
  private drag: { x0: number; y0: number; box: HTMLElement } | null = null
  private sweep: { mode: boolean } | null = null
  private marquee: { x0: number; y0: number; cx0: number; cy0: number; additive: boolean; base: Box[]; moved: boolean; box: HTMLElement } | null = null
  /** 새 박스를 직접 그리는 모드인지 */
  drawEnabled = false

  constructor(private preview: HTMLElement, private canvas: HTMLCanvasElement, private mode: LayerMode = 'toggle', private splitFill = false) {
    if (splitFill) { preview.append(this.fill); this.el.classList.add('outline-only') }
    preview.append(this.el)
    this.el.style.pointerEvents = 'auto'
    this.el.style.touchAction = 'none'
    this.ro = new ResizeObserver(() => this.layout())
    this.ro.observe(preview)
    this.ro.observe(canvas)
    this.el.addEventListener('pointerdown', (e) => this.onDown(e))
    this.el.addEventListener('pointermove', (e) => this.onMove(e))
    this.el.addEventListener('pointerup', (e) => this.onUp(e))
    this.el.addEventListener('pointercancel', () => { this.sweep = null; this.cancelDrag(); this.cancelMarquee() })
    this.layout()
  }

  onChange(fn: () => void) { this.listeners.add(fn) }
  private emit() { this.listeners.forEach((f) => f()) }

  setBoxes(rects: (Rect & { label?: string; group?: number })[], on = true) {
    this.boxes = rects.map((r, i) => ({ ...r, id: ++this.seq, on, num: i + 1 }))
    this.render(); this.emit()
  }
  add(r: Rect): Box {
    const b: Box = { ...r, id: ++this.seq, on: true, num: Math.max(0, ...this.boxes.map((x) => x.num ?? 0)) + 1 }
    this.boxes.push(b); this.render(); this.emit(); return b
  }
  remove(id: number) { this.boxes = this.boxes.filter((b) => b.id !== id); this.render(); this.emit() }
  clear() { this.boxes = []; this.render(); this.emit() }
  get selected(): Box[] { return this.boxes.filter((b) => b.on) }
  setOn(id: number, on: boolean) { this.boxes = this.boxes.map((b) => (b.id === id ? { ...b, on } : b)); this.render(); this.emit() }
  toggle(id: number) { this.boxes = toggleOne(this.boxes, id); this.render(); this.emit() }
  /** 같은 줄(group)의 박스를 한꺼번에 선택/해제 */
  setLineOn(group: number, on: boolean) { this.boxes = this.boxes.map((b) => (b.group === group ? { ...b, on } : b)); this.render(); this.emit() }
  /** 같은 묶음(group)의 박스를 새 결과로 바꾼다 (자동 감지 결과 추가용) */
  replaceGroup(group: number, rects: (Rect & { ellipse?: Ellipse })[], on = true, quiet = false) {
    this.boxes = this.boxes.filter((b) => b.group !== group)
    let n = Math.max(0, ...this.boxes.map((x) => x.num ?? 0))
    for (const r of rects) this.boxes.push({ ...r, id: ++this.seq, on, num: ++n, group, quiet })
    this.render(); this.emit()
  }
  setInteractive(on: boolean) { this.el.style.pointerEvents = on ? 'auto' : 'none' }
  setVisible(on: boolean) { this.el.style.display = on ? '' : 'none'; this.fill.style.display = on ? '' : 'none' }
  /** 채움을 분할선 왼쪽(0~frac)만 보이게 */
  setFillClip(frac: number) { this.fill.style.clipPath = `inset(0 ${((1 - frac) * 100).toFixed(2)}% 0 0)` }
  setAllOn(on: boolean) { this.boxes = setAll(this.boxes, on); this.render(); this.emit() }
  /** 선택 순서: 위→아래, 왼→오 */
  static reading(boxes: Box[]): Box[] {
    return [...boxes].sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x))
  }

  /** 박스들을 감싸는 영역을 스크롤 영역 안 좌표(px)로 돌려준다 (떠 있는 동작 막대 위치용) */
  contentRect(boxes: Box[]): { left: number; top: number; width: number; height: number } | null {
    if (!boxes.length) return null
    const { s } = this.scale()
    const x1 = Math.min(...boxes.map((b) => b.x)), y1 = Math.min(...boxes.map((b) => b.y))
    const x2 = Math.max(...boxes.map((b) => b.x + b.w)), y2 = Math.max(...boxes.map((b) => b.y + b.h))
    const ox = parseFloat(this.el.style.left) || 0, oy = parseFloat(this.el.style.top) || 0
    return { left: ox + x1 / s, top: oy + y1 / s, width: (x2 - x1) / s, height: (y2 - y1) / s }
  }

  private scale() {
    const r = this.canvas.getBoundingClientRect()
    return { r, s: this.canvas.width / (r.width || 1) }
  }

  layout() {
    const p = this.preview.getBoundingClientRect()
    const c = this.canvas.getBoundingClientRect()
    const pos = { left: c.left - p.left + this.preview.scrollLeft + 'px', top: c.top - p.top + this.preview.scrollTop + 'px', width: c.width + 'px', height: c.height + 'px', right: 'auto', bottom: 'auto' }
    Object.assign(this.el.style, pos); Object.assign(this.fill.style, pos)
    this.render()
    this.listeners.forEach((f) => f())
  }

  render() {
    const { s } = this.scale()
    const word = this.mode === 'words'
    if (this.splitFill) this.fill.replaceChildren(...this.boxes.filter((b) => b.on).map((b) => {
      if (b.ellipse) { const e = b.ellipse; return h('div', { class: 'fillbox', style: `left:${(e.cx - e.rx) / s}px;top:${(e.cy - e.ry) / s}px;width:${(2 * e.rx) / s}px;height:${(2 * e.ry) / s}px;border-radius:50%;transform:rotate(${e.angle}rad)` }) }
      return h('div', { class: 'fillbox', style: `left:${b.x / s}px;top:${b.y / s}px;width:${b.w / s}px;height:${b.h / s}px` })
    }))
    this.el.replaceChildren(
      ...this.boxes.map((b) => {
        if (b.ellipse) return this.renderEllipse(b, s)
        const el = h('div', { class: 'box' + (word && b.label ? ' word' : '') + (b.on ? ' on' : ' off'), 'data-id': b.id, style: `left:${b.x / s}px;top:${b.y / s}px;width:${b.w / s}px;height:${b.h / s}px;pointer-events:none` })
        if (!word && b.num != null && !b.quiet) el.append(h('span', { class: 'badge' }, String(b.num)))
        if (!word && b.on) {
          const del = h('button', { class: 'box-x', 'aria-label': 'delete', onpointerdown: (e: Event) => e.stopPropagation(), onclick: (e: Event) => { e.stopPropagation(); this.remove(b.id) } }, icon('x', 12))
          el.append(del)
        }
        return el
      }),
    )
  }

  /** 타원 얼굴 영역: 타원 테두리 + 타원 바깥 왼쪽 위 번호 + 바깥 오른쪽 위 × */
  private renderEllipse(b: Box, s: number): HTMLElement {
    const e = b.ellipse!
    const bb = ellipseBounds(e)
    const loc = (p: { x: number; y: number }) => ({ x: (p.x - bb.x) / s, y: (p.y - bb.y) / s })
    const wrap = h('div', { class: 'box-wrap', 'data-id': b.id, style: `left:${bb.x / s}px;top:${bb.y / s}px;width:${bb.w / s}px;height:${bb.h / s}px;pointer-events:none` })
    const l = loc({ x: e.cx - e.rx, y: e.cy - e.ry })
    wrap.append(h('div', { class: 'box ell' + (b.on ? ' on' : ' off'), style: `left:${l.x}px;top:${l.y}px;width:${(2 * e.rx) / s}px;height:${(2 * e.ry) / s}px;border-radius:50%;transform:rotate(${e.angle}rad);pointer-events:none` }))
    const at = (t: number) => loc(ellipsePoint(e, t, 1 + 10 * s / Math.min(e.rx, e.ry) * 0.5))
    if (b.num != null && !b.quiet) { const p = at(-Math.PI * 0.75); wrap.append(h('span', { class: 'badge badge-ell', style: `left:${p.x}px;top:${p.y}px` }, String(b.num))) }
    if (b.on) {
      const p = at(-Math.PI * 0.25)
      wrap.append(h('button', { class: 'box-x box-x-ell', 'aria-label': 'delete', style: `left:${p.x}px;top:${p.y}px`, onpointerdown: (ev: Event) => ev.stopPropagation(), onclick: (ev: Event) => { ev.stopPropagation(); this.remove(b.id) } }, icon('x', 12)))
    }
    return wrap
  }

  private pos(e: PointerEvent) {
    const { r, s } = this.scale()
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s, s }
  }
  private hit(x: number, y: number, list = this.boxes): Box | null {
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]
      if (b.ellipse) { if (ellipseDist(b.ellipse, x, y) <= 1) return b; continue }
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b
    }
    return null
  }
  private startDraw(p: { x: number; y: number }) {
    const box = h('div', { class: 'box', style: 'pointer-events:none' })
    this.el.append(box)
    this.drag = { x0: p.x, y0: p.y, box }
  }
  private onDown(e: PointerEvent) {
    if (e.target !== this.el) return
    const p = this.pos(e)
    this.el.setPointerCapture(e.pointerId)
    if (this.mode === 'toggle' && this.drawEnabled) {
      const h0 = this.hit(p.x, p.y)
      if (!h0) { this.startDraw(p); return }
    } else if (this.drawEnabled) { this.startDraw(p); return }
    if (this.mode === 'words') {
      const box = h('div', { class: 'box', style: 'pointer-events:none;display:none' })
      this.el.append(box)
      this.marquee = { x0: p.x, y0: p.y, cx0: e.clientX, cy0: e.clientY, additive: e.shiftKey || e.metaKey || e.ctrlKey, base: this.boxes.map((b) => ({ ...b })), moved: false, box }
      return
    }
    const hit = this.hit(p.x, p.y)
    if (hit) {
      // 누르면 토글, 누른 채 다른 박스 위로 끌면 같은 상태로 쓸어서 선택
      const on = !hit.on
      this.sweep = { mode: on }
      this.setOn(hit.id, on)
    }
  }
  private rectBetween(x0: number, y0: number, p: { x: number; y: number }): Rect {
    const x = Math.max(0, Math.min(x0, p.x)), y = Math.max(0, Math.min(y0, p.y))
    const x2 = Math.min(this.canvas.width, Math.max(x0, p.x)), y2 = Math.min(this.canvas.height, Math.max(y0, p.y))
    return { x, y, w: x2 - x, h: y2 - y }
  }
  private place(box: HTMLElement, r: Rect, s: number) {
    Object.assign(box.style, { display: '', left: r.x / s + 'px', top: r.y / s + 'px', width: r.w / s + 'px', height: r.h / s + 'px' })
  }
  private onMove(e: PointerEvent) {
    const p = this.pos(e)
    if (this.sweep) {
      const hit = this.hit(p.x, p.y)
      if (hit && hit.on !== this.sweep.mode) this.setOn(hit.id, this.sweep.mode)
      return
    }
    if (this.drag) { this.place(this.drag.box, this.rectBetween(this.drag.x0, this.drag.y0, p), p.s); return }
    const m = this.marquee
    if (m) {
      if (!m.moved && Math.hypot(e.clientX - m.cx0, e.clientY - m.cy0) < 4) return
      m.moved = true
      const r = this.rectBetween(m.x0, m.y0, p)
      this.place(m.box, r, p.s)
      this.boxes = selectInRect(m.base, r, m.additive)
      this.syncClasses(); this.emit()
    }
  }
  /** 범위 선택 중에는 요소를 다시 만들지 않고 클래스만 바꾼다 */
  private syncClasses() {
    for (const b of this.boxes) {
      const el = this.el.querySelector(`[data-id="${b.id}"]`)
      el?.classList.toggle('on', b.on); el?.classList.toggle('off', !b.on)
    }
  }
  private onUp(e: PointerEvent) {
    if (this.sweep) { this.sweep = null; return }
    if (this.drag) {
      const p = this.pos(e)
      const r = this.rectBetween(this.drag.x0, this.drag.y0, p)
      this.cancelDrag()
      if (r.w / p.s >= 8 && r.h / p.s >= 8) this.add(r)
      return
    }
    const m = this.marquee
    if (m) {
      this.cancelMarquee()
      if (!m.moved) {
        const p = this.pos(e)
        const hit = this.hit(p.x, p.y, m.base)
        this.boxes = hit ? pick(m.base, hit.id, m.additive) : m.additive ? m.base : setAll(m.base, false)
      }
      this.render(); this.emit()
    }
  }
  private cancelDrag() { this.drag?.box.remove(); this.drag = null }
  private cancelMarquee() { this.marquee?.box.remove(); this.marquee = null }

  destroy() { this.ro.disconnect(); this.el.remove(); this.fill.remove() }
}
