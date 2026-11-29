import { h } from '../lib/dom'
import type { Rect } from './effects'

export interface Box extends Rect { id: number; on: boolean; label?: string }

/** 미리보기 canvas 위에 박스를 얹고, 눌러서 선택/해제, 빈 곳을 끌어서 새 박스 그리기를 처리한다 */
export class RegionLayer {
  boxes: Box[] = []
  private seq = 0
  private el = h('div', { class: 'overlay' })
  private ro: ResizeObserver
  private listeners = new Set<() => void>()
  private drag: { x0: number; y0: number; box: HTMLElement } | null = null
  private sweep: { mode: boolean; moved: boolean } | null = null
  /** 새 박스를 직접 그릴 수 있는지 */
  drawEnabled = true

  constructor(private preview: HTMLElement, private canvas: HTMLCanvasElement) {
    preview.append(this.el)
    this.el.style.pointerEvents = 'auto'
    this.el.style.touchAction = 'none'
    this.ro = new ResizeObserver(() => this.layout())
    this.ro.observe(preview)
    this.ro.observe(canvas)
    this.el.addEventListener('pointerdown', (e) => this.onDown(e))
    this.el.addEventListener('pointermove', (e) => this.onMove(e))
    this.el.addEventListener('pointerup', (e) => this.onUp(e))
    this.el.addEventListener('pointercancel', () => { this.sweep = null; this.cancelDrag() })
    this.layout()
  }

  onChange(fn: () => void) { this.listeners.add(fn) }
  private emit() { this.listeners.forEach((f) => f()) }

  setBoxes(rects: (Rect & { label?: string })[], on = true) {
    this.boxes = rects.map((r) => ({ ...r, id: ++this.seq, on }))
    this.render(); this.emit()
  }
  add(r: Rect): Box { const b = { ...r, id: ++this.seq, on: true }; this.boxes.push(b); this.render(); this.emit(); return b }
  remove(id: number) { this.boxes = this.boxes.filter((b) => b.id !== id); this.render(); this.emit() }
  clear() { this.boxes = []; this.render(); this.emit() }
  get selected(): Box[] { return this.boxes.filter((b) => b.on) }
  /** 선택 순서: 위→아래, 왼→오 */
  static reading(boxes: Box[]): Box[] {
    return [...boxes].sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x))
  }

  private scale() {
    const r = this.canvas.getBoundingClientRect()
    return { r, s: this.canvas.width / (r.width || 1) }
  }

  layout() {
    const p = this.preview.getBoundingClientRect()
    const c = this.canvas.getBoundingClientRect()
    Object.assign(this.el.style, { left: c.left - p.left + 'px', top: c.top - p.top + 'px', width: c.width + 'px', height: c.height + 'px', right: 'auto', bottom: 'auto', inset: 'auto' })
    this.render()
  }

  render() {
    const { s } = this.scale()
    this.el.replaceChildren(
      ...this.boxes.map((b) => {
        const del = h('button', { style: 'position:absolute;right:-1px;bottom:100%;min-height:0;padding:0 5px;line-height:16px;font-size:12px;border-radius:6px 6px 0 0', 'aria-label': 'delete', onpointerdown: (e: Event) => e.stopPropagation(), onclick: (e: Event) => { e.stopPropagation(); this.remove(b.id) } }, '×')
        const el = h('div', { class: 'box' + (b.on ? '' : ' off'), 'data-id': b.id, style: `left:${b.x / s}px;top:${b.y / s}px;width:${b.w / s}px;height:${b.h / s}px;pointer-events:none` }, b.label ? h('span', { style: 'position:absolute;left:0;bottom:100%;font-size:10px;background:var(--panel);padding:0 3px;display:none' }, b.label) : null, b.on ? del : null)
        del.style.pointerEvents = 'auto'
        return el
      }),
    )
  }

  private pos(e: PointerEvent) {
    const { r, s } = this.scale()
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s, s }
  }
  private hit(x: number, y: number): Box | null {
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i]
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b
    }
    return null
  }
  private onDown(e: PointerEvent) {
    if (e.target !== this.el) return
    const p = this.pos(e)
    this.el.setPointerCapture(e.pointerId)
    const hit = this.hit(p.x, p.y)
    if (hit) {
      // 누르면 토글, 누른 채 다른 박스 위로 끌면 같은 상태로 쓸어서 선택
      hit.on = !hit.on
      this.sweep = { mode: hit.on, moved: false }
      this.render(); this.emit()
      return
    }
    if (!this.drawEnabled) return
    const box = h('div', { class: 'box', style: 'pointer-events:none' })
    this.el.append(box)
    this.drag = { x0: p.x, y0: p.y, box }
  }
  private rectOf(e: PointerEvent): Rect {
    const p = this.pos(e)
    const d = this.drag!
    const x = Math.max(0, Math.min(d.x0, p.x)), y = Math.max(0, Math.min(d.y0, p.y))
    const x2 = Math.min(this.canvas.width, Math.max(d.x0, p.x)), y2 = Math.min(this.canvas.height, Math.max(d.y0, p.y))
    return { x, y, w: x2 - x, h: y2 - y }
  }
  private onMove(e: PointerEvent) {
    if (this.sweep) {
      const p = this.pos(e)
      const hit = this.hit(p.x, p.y)
      if (hit && hit.on !== this.sweep.mode) { hit.on = this.sweep.mode; this.render(); this.emit() }
      return
    }
    if (!this.drag) return
    const r = this.rectOf(e)
    const { s } = this.scale()
    Object.assign(this.drag.box.style, { left: r.x / s + 'px', top: r.y / s + 'px', width: r.w / s + 'px', height: r.h / s + 'px' })
  }
  private onUp(e: PointerEvent) {
    if (this.sweep) { this.sweep = null; return }
    if (!this.drag) return
    const r = this.rectOf(e)
    const { s } = this.scale()
    this.cancelDrag()
    if (r.w / s >= 8 && r.h / s >= 8) this.add(r)
  }
  private cancelDrag() { this.drag?.box.remove(); this.drag = null }

  destroy() { this.ro.disconnect(); this.el.remove() }
}
