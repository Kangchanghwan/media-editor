import { h } from '../lib/dom'
import { maskSize, thresholdAlpha, maskCovered } from '../lib/mosaicMask'

/** 브러시로 칠한 영역(마스크). 저해상도 캔버스에 칠하고, 한 획이 끝날 때마다 되돌리기 스냅샷을 쌓는다 */
export class MaskLayer {
  readonly mask: HTMLCanvasElement
  /** 눈에 보이는 빨간 칠 (mask 는 입력만 받고 투명). 분할선 왼쪽(원본)에만 보이게 잘린다 */
  readonly shown: HTMLCanvasElement
  private shownCtx: CanvasRenderingContext2D
  private ctx: CanvasRenderingContext2D
  private undoStack: ImageData[] = []
  private redoStack: ImageData[] = []
  private listeners = new Set<() => void>()
  private ro: ResizeObserver
  private last: { x: number; y: number } | null = null
  private ms: { w: number; h: number; k: number }
  version = 0
  /** 지름(원본 픽셀). 고정값 */
  readonly diameter: number
  private cache: { v: number; m: Uint8Array } | null = null

  constructor(private preview: HTMLElement, private canvas: HTMLCanvasElement, private imgW: number, private imgH: number) {
    this.ms = maskSize(imgW, imgH)
    this.diameter = Math.max(8, Math.round(Math.max(imgW, imgH) * 0.04))
    this.mask = h('canvas', { class: 'mask-layer' }) as HTMLCanvasElement
    this.mask.width = this.ms.w; this.mask.height = this.ms.h
    this.ctx = this.mask.getContext('2d', { willReadFrequently: true })!
    this.mask.style.cssText = 'position:absolute;touch-action:none;opacity:0;pointer-events:none;cursor:crosshair'
    this.shown = h('canvas', { class: 'mask-shown' }) as HTMLCanvasElement
    this.shown.width = this.ms.w; this.shown.height = this.ms.h
    this.shownCtx = this.shown.getContext('2d')!
    preview.append(this.shown, this.mask)
    this.ro = new ResizeObserver(() => this.layout())
    this.ro.observe(preview); this.ro.observe(canvas)
    this.mask.addEventListener('pointerdown', (e) => this.down(e))
    this.mask.addEventListener('pointermove', (e) => this.move(e))
    this.mask.addEventListener('pointerup', () => this.up())
    this.mask.addEventListener('pointercancel', () => this.up())
    this.layout()
  }

  onChange(fn: () => void) { this.listeners.add(fn) }
  private emit() { this.version++; this.cache = null; this.listeners.forEach((f) => f()) }

  /** 브러시를 쓰는 중이면 입력을 받는다. 칠한 곳은 항상 반투명 빨강으로 보인다 */
  setActive(on: boolean) { this.mask.style.pointerEvents = on ? 'auto' : 'none' }
  setVisible(on: boolean) { this.mask.style.display = this.shown.style.display = on ? '' : 'none' }
  setClip(frac: number) { this.shown.style.clipPath = `inset(0 ${((1 - frac) * 100).toFixed(2)}% 0 0)` }
  private sync() { this.shownCtx.clearRect(0, 0, this.ms.w, this.ms.h); this.shownCtx.drawImage(this.mask, 0, 0) }

  layout() {
    const p = this.preview.getBoundingClientRect()
    const c = this.canvas.getBoundingClientRect()
    for (const el of [this.mask, this.shown]) Object.assign(el.style, { left: c.left - p.left + this.preview.scrollLeft + 'px', top: c.top - p.top + this.preview.scrollTop + 'px', width: c.width + 'px', height: c.height + 'px' })
  }

  private pos(e: PointerEvent) {
    const r = this.mask.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / (r.width || 1)) * this.ms.w, y: ((e.clientY - r.top) / (r.height || 1)) * this.ms.h }
  }
  private stroke(a: { x: number; y: number }, b: { x: number; y: number }) {
    const c = this.ctx
    c.save()
    c.strokeStyle = c.fillStyle = '#ff3b30'
    c.lineCap = c.lineJoin = 'round'
    c.lineWidth = Math.max(1, this.diameter * this.ms.k)
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x + 0.01, b.y); c.stroke()
    c.restore(); this.sync()
  }
  private down(e: PointerEvent) {
    e.preventDefault()
    this.mask.setPointerCapture(e.pointerId)
    this.undoStack.push(this.ctx.getImageData(0, 0, this.ms.w, this.ms.h))
    if (this.undoStack.length > 20) this.undoStack.shift()
    this.redoStack = []
    this.last = this.pos(e)
    this.stroke(this.last, this.last)
  }
  private move(e: PointerEvent) {
    if (!this.last) return
    const p = this.pos(e)
    this.stroke(this.last, p)
    this.last = p
  }
  private up() { if (!this.last) return; this.last = null; this.emit() }

  get canUndo() { return this.undoStack.length > 0 }
  get canRedo() { return this.redoStack.length > 0 }
  undo(): boolean {
    const s = this.undoStack.pop()
    if (!s) return false
    this.redoStack.push(this.ctx.getImageData(0, 0, this.ms.w, this.ms.h))
    this.ctx.putImageData(s, 0, 0); this.sync(); this.emit(); return true
  }
  redo(): boolean {
    const s = this.redoStack.pop()
    if (!s) return false
    this.undoStack.push(this.ctx.getImageData(0, 0, this.ms.w, this.ms.h))
    this.ctx.putImageData(s, 0, 0); this.sync(); this.emit(); return true
  }
  clear() { this.ctx.clearRect(0, 0, this.ms.w, this.ms.h); this.undoStack = []; this.redoStack = []; this.sync(); this.emit() }

  hasPaint(): boolean { return maskCovered(this.fullMask()) }
  /** 원본 크기 마스크 (0/255). 칠한 게 없으면 null */
  fullMask(): Uint8Array {
    if (this.cache) return this.cache.m
    const c = document.createElement('canvas')
    c.width = this.imgW; c.height = this.imgH
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.imageSmoothingQuality = 'high'
    x.drawImage(this.mask, 0, 0, this.imgW, this.imgH)
    const m = thresholdAlpha(x.getImageData(0, 0, this.imgW, this.imgH).data)
    this.cache = { v: this.version, m }
    return m
  }

  destroy() { this.ro.disconnect(); this.mask.remove() }
}
