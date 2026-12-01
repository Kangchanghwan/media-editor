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
  /** 지름(원본 픽셀) */
  diameter: number
  /** 지우개 모드: 칠한 곳을 지운다 */
  erase = false
  /** 사진 위에서 브러시 크기를 보여 주는 원 */
  private cursor: HTMLElement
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
    this.cursor = h('div', { class: 'brush-cursor', hidden: true })
    preview.append(this.shown, this.mask, this.cursor)
    this.mask.addEventListener('pointerenter', (e) => this.moveCursor(e))
    this.mask.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.cursor.hidden = true })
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
    if (this.erase) c.globalCompositeOperation = 'destination-out'
    c.strokeStyle = c.fillStyle = '#ff3b30'
    c.lineCap = c.lineJoin = 'round'
    c.lineWidth = Math.max(1, this.diameter * this.ms.k)
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x + 0.01, b.y); c.stroke()
    c.restore(); this.sync()
  }
  private down(e: PointerEvent) {
    e.preventDefault()
    this.moveCursor(e)
    this.paintStart?.()
    this.mask.setPointerCapture(e.pointerId)
    this.undoStack.push(this.ctx.getImageData(0, 0, this.ms.w, this.ms.h))
    if (this.undoStack.length > 20) this.undoStack.shift()
    this.redoStack = []
    this.last = this.pos(e)
    this.stroke(this.last, this.last)
  }
  /** 원본 기준 지름의 최소·최대(사진 긴 변의 1%~15%) */
  get sizeRange() { const L = Math.max(this.imgW, this.imgH); return { min: Math.max(4, Math.round(L * 0.01)), max: Math.max(16, Math.round(L * 0.15)) } }
  setDiameter(px: number) { this.diameter = px }
  setErase(on: boolean) { this.erase = on; this.mask.style.cursor = on ? 'cell' : 'crosshair' }
  /** 화면에 보이는 지름(px) */
  private shownDiameter() { const r = this.mask.getBoundingClientRect(); return (this.diameter / this.imgW) * (r.width || 1) }
  private moveCursor(e: PointerEvent) {
    const r = this.mask.getBoundingClientRect(), p = this.preview.getBoundingClientRect()
    const d = this.shownDiameter()
    Object.assign(this.cursor.style, { width: d + 'px', height: d + 'px', left: e.clientX - p.left + this.preview.scrollLeft - d / 2 + 'px', top: e.clientY - p.top + this.preview.scrollTop - d / 2 + 'px' })
    this.cursor.classList.toggle('erase', this.erase)
    this.cursor.hidden = !(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)
  }
  /** 크기를 바꿀 때 사진 가운데에 잠깐 원을 보여 준다 */
  previewSize() {
    const r = this.mask.getBoundingClientRect(), p = this.preview.getBoundingClientRect()
    const d = this.shownDiameter()
    Object.assign(this.cursor.style, { width: d + 'px', height: d + 'px', left: r.left - p.left + this.preview.scrollLeft + r.width / 2 - d / 2 + 'px', top: r.top - p.top + this.preview.scrollTop + r.height / 2 - d / 2 + 'px' })
    this.cursor.classList.toggle('erase', this.erase)
    this.cursor.hidden = false
    clearTimeout(this.cursorTimer); this.cursorTimer = window.setTimeout(() => { this.cursor.hidden = true }, 900)
  }
  private cursorTimer: number | undefined
  private move(e: PointerEvent) {
    this.moveCursor(e)
    if (!this.last) return
    const p = this.pos(e)
    this.stroke(this.last, p)
    this.last = p
  }
  private up() { if (!this.last) return; this.last = null; this.emit() }
  /** 칠하기를 시작할 때 (안내 문구 숨김용) */
  paintStart: (() => void) | null = null
  /** 칠한 것을 모두 지운다. 되돌리기로 되살릴 수 있다 */
  clearAll() {
    if (!this.hasPaint()) return
    this.undoStack.push(this.ctx.getImageData(0, 0, this.ms.w, this.ms.h))
    if (this.undoStack.length > 20) this.undoStack.shift()
    this.redoStack = []
    this.ctx.clearRect(0, 0, this.ms.w, this.ms.h); this.sync(); this.emit()
  }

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

  destroy() { this.ro.disconnect(); clearTimeout(this.cursorTimer); this.mask.remove(); this.shown.remove(); this.cursor.remove() }
}
