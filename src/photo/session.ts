import { BridgeError, type ExportResult } from '../lib/bridge'
import { t } from '../lib/i18n'
import { EXT, MIME, sniffImage, type ImgKind } from '../lib/sniff'
import type { Encoded } from './encode'
import { DEFAULT_OUTPUT, defaultFormat, isDefaultOutput, type OutputSettings } from './settings'

const MAX_UNDO = 4
const KEEPS_ALPHA: string[] = ['png', 'webp', 'avif', 'gif', 'ico', 'tiff']

/** 열린 사진 한 장의 편집 상태. 픽셀 편집은 canvas 에 누적하고 ImageData 스냅샷으로 되돌린다. */
export class PhotoSession {
  name: string
  kind: ImgKind
  /** 바이트 수준에서 가공한 최신 파일 (위치 정보 지우기 등). 픽셀을 건드리기 전까지 이것이 결과다 */
  bytes: Uint8Array
  readonly originalSize: number
  canvas: HTMLCanvasElement
  pixelsEdited = false
  private history: { img: ImageData; cut: boolean }[] = []
  private redoStack: { img: ImageData; cut: boolean }[] = []
  /** 배경이나 물건을 지워 투명한 곳이 생겼다. 자동 형식이면 투명을 담을 수 있는 PNG 로 내보낸다 */
  cut = false
  /** 되돌리기 한도를 넘어 버린 편집이 있다: 끝까지 되돌려도 원본이 아니다 */
  private dropped = false
  private listeners = new Set<() => void>()

  private constructor(name: string, bytes: Uint8Array, kind: ImgKind, canvas: HTMLCanvasElement) {
    this.name = name
    this.bytes = bytes
    this.kind = kind
    this.originalSize = bytes.byteLength
    this.canvas = canvas
  }

  static async load(name: string, buf: ArrayBuffer): Promise<PhotoSession> {
    const bytes = new Uint8Array(buf)
    const kind = sniffImage(bytes)
    if (kind === 'unknown') throw new BridgeError('UNSUPPORTED', t('unsupportedFormat'))
    let canvas: HTMLCanvasElement
    try {
      const { decodeToCanvas } = await import('./decode')
      canvas = await decodeToCanvas(bytes, kind)
    } catch {
      throw new BridgeError('DECODE_FAILED', t('decodeFailed'))
    }
    return new PhotoSession(name, bytes, kind, canvas)
  }

  get width() { return this.canvas.width }
  get height() { return this.canvas.height }
  get ctx() { return this.canvas.getContext('2d', { willReadFrequently: true })! }
  /** 자동 출력 형식을 정할 때 기준이 되는 형식 */
  get outKind(): ImgKind { return this.cut && !KEEPS_ALPHA.includes(defaultFormat(this.kind)) ? 'png' : this.kind }
  get canUndo() { return this.history.length > 0 }
  get canRedo() { return this.redoStack.length > 0 }
  pdfDirty = false
  private stamp() { return JSON.stringify([this.version, this.output]) }
  /** 마지막으로 내보낸 상태와 저장이 끝난 상태. 저장한 그대로면 '변경됨'이 아니다 */
  private exported = ''
  private saved = ''
  markSaved() { this.saved = this.exported; this.bytesChanged = false; this.pdfDirty = false }
  get dirty() { return this.bytesChanged || this.pdfDirty || ((this.pixelsEdited || !isDefaultOutput(this.output)) && this.saved !== this.stamp()) }
  bytesChanged = false
  output: OutputSettings = { ...DEFAULT_OUTPUT }
  /** 편집 버전: 픽셀이 바뀔 때마다 증가 (추정 캐시 무효화용) */
  version = 0
  private cache: { key: string; enc: Encoded } | null = null

  setOutput(patch: Partial<OutputSettings>) { this.output = { ...this.output, ...patch }; this.changed() }

  /** 현재 설정으로 인코딩한 결과 (같은 상태면 캐시) */
  async encode(): Promise<Encoded> {
    const key = JSON.stringify([this.version, this.output])
    if (this.cache?.key === key) return this.cache.enc
    const { encodeCanvas } = await import('./encode')
    const enc = await encodeCanvas(this.canvas, this.outKind, this.output, this.pixelsEdited ? {} : { capBytes: this.originalSize })
    this.cache = { key, enc }
    return enc
  }

  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  changed() { this.listeners.forEach((f) => f()) }

  private grab() { return { img: this.ctx.getImageData(0, 0, this.width, this.height), cut: this.cut } }

  /** 픽셀을 바꾸기 직전에 부른다 */
  snapshot() {
    this.history.push(this.grab())
    if (this.history.length > MAX_UNDO) { this.history.shift(); this.dropped = true }
  }

  /** 편집 하나를 적용: 스냅샷 → fn 이 canvas 를 바꿈 */
  edit(fn: (ctx: CanvasRenderingContext2D) => void) {
    this.snapshot()
    this.redoStack = []
    fn(this.ctx)
    this.pixelsEdited = true
    this.version++
    this.changed()
  }

  /** 되돌린 뒤 새로 고치기 시작하면 다시하기는 버린다 */
  dropRedo() { this.redoStack = [] }

  undo(): boolean {
    const s = this.history.pop()
    if (!s) return false
    this.redoStack.push(this.grab())
    this.restore(s)
    if (this.history.length === 0 && !this.dropped) this.pixelsEdited = false
    this.changed()
    return true
  }

  redo(): boolean {
    const s = this.redoStack.pop()
    if (!s) return false
    this.history.push(this.grab())
    this.restore(s)
    this.pixelsEdited = true
    this.changed()
    return true
  }

  private restore({ img, cut }: { img: ImageData; cut: boolean }) {
    this.cut = cut
    if (img.width !== this.canvas.width || img.height !== this.canvas.height) {
      this.canvas.width = img.width
      this.canvas.height = img.height
    }
    this.ctx.putImageData(img, 0, 0)
    this.version++
  }

  /** 현재 캔버스를 원본 해상도 한 쪽 PDF 로 */
  async exportPdf(): Promise<ExportResult> {
    this.exported = this.stamp()
    const base = this.name.replace(/\.[^.]+$/, '') || 'photo'
    const { buildSinglePagePdf } = await import('./pdf')
    const bytes = await buildSinglePagePdf(this.canvas, this.kind)
    return { bytes, ext: 'pdf', mime: 'application/pdf', name: `${base}.pdf` }
  }

  /** 아직 아무 처리도 안 했으면 원본(또는 바이트 수준 가공본) 그대로, 아니면 canvas 를 인코딩해서 돌려준다 */
  async export(): Promise<ExportResult> {
    this.exported = this.stamp()
    const base = this.name.replace(/\.[^.]+$/, '') || 'photo'
    if (!this.pixelsEdited && isDefaultOutput(this.output)) {
      const copy = this.bytes.slice().buffer
      return { bytes: copy, ext: EXT[this.kind], mime: MIME[this.kind], name: `${base}.${EXT[this.kind]}` }
    }
    const enc = await this.encode()
    return { bytes: enc.bytes.slice(0), ext: enc.ext, mime: enc.mime, name: `${base}.${enc.ext}` }
  }
}
