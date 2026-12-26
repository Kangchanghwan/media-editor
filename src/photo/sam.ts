import type { Prompt } from './sam.worker'
export type { Prompt }

/** 물건 고르기 모델 창구. 계산은 모두 이 기기의 작업자(worker)에서 하고 사진은 밖으로 나가지 않는다 */
class Sam {
  private w = new Worker(new URL('./sam.worker.ts', import.meta.url), { type: 'module' })
  private seq = 0
  private wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>()
  private failAll(m: string) { for (const p of this.wait.values()) p.no(new Error(m)); this.wait.clear() }
  constructor(onProgress: (f: number) => void) {
    this.w.onmessage = ({ data }) => {
      if (data.progress != null) return onProgress(data.progress)
      const p = this.wait.get(data.id); this.wait.delete(data.id)
      if (data.error) p?.no(new Error(data.error)); else p?.ok(data.result)
    }
    this.w.onerror = (e) => this.failAll(e.message || 'worker failed')
  }
  private call<T>(type: string, arg?: unknown, transfer: Transferable[] = []): Promise<T> {
    const id = ++this.seq
    return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.w.postMessage({ id, type, arg }, transfer) })
  }
  load() { return this.call<void>('load') }
  async encode(c: HTMLCanvasElement) { const b = await createImageBitmap(c); return this.call<void>('encode', b, [b]) }
  decode(p: Prompt) { return this.call<{ logits: Float32Array; n: number }>('decode', p) }
  kill() { this.w.terminate(); this.failAll('cancelled') }
}

let ready: Promise<Sam> | null = null
let live: Sam | null = null
const SEEN = 'media-editor-sam'
/** 이 기기에서 한 번 받은 적이 있으면 다시 묻지 않고 바로 준비한다 (파일은 브라우저 캐시에서 나온다) */
export const samAgreed = () => { if (ready) return true; try { return localStorage.getItem(SEEN) === '1' } catch { return false } }

let report: (f: number) => void = () => {}
export function loadSam(onProgress: (f: number) => void): Promise<Sam> {
  report = onProgress
  ready ??= (async () => {
    const s = (live = new Sam((f) => report(f)))
    try { await s.load() } catch (e) { s.kill(); if (live === s) { live = null; ready = null } throw e }
    try { localStorage.setItem(SEEN, '1') } catch { /* 다음에 한 번 더 묻는다 */ }
    return s
  })()
  return ready
}
export function cancelSam() { live?.kill(); live = null; ready = null }
