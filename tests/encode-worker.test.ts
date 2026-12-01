import { describe, expect, it } from 'vitest'
import { runInWorker, encodeCanvas, type EncodeRequest } from '../src/photo/encode'

class FakeWorker {
  onmessage: ((e: any) => void) | null = null
  onerror: (() => void) | null = null
  terminated = false
  last: EncodeRequest | null = null
  constructor(private mode: 'ok' | 'err') {}
  postMessage(m: EncodeRequest) {
    this.last = m
    setTimeout(() => this.onmessage?.({ data: this.mode === 'ok' ? { id: m.id, ok: true, enc: { size: 3 } } : { id: m.id, ok: false, error: 'boom' } }), 0)
  }
  terminate() { this.terminated = true }
}
const img = { data: new Uint8ClampedArray(16), width: 2, height: 2 } as ImageData

describe('encode worker protocol', () => {
  it('posts pixels/kind/settings and resolves with the result, then terminates', async () => {
    const w = new FakeWorker('ok')
    const r = await runInWorker(() => w as any, img, 'jpeg', { format: 'auto' } as any, { capBytes: 5 })
    expect(r.size).toBe(3)
    expect(w.last).toMatchObject({ width: 2, height: 2, kind: 'jpeg', opts: { capBytes: 5 } })
    expect(w.terminated).toBe(true)
  })
  it('rejects on worker error response', async () => {
    const w = new FakeWorker('err')
    await expect(runInWorker(() => w as any, img, 'png', {} as any, {})).rejects.toThrow('boom')
    expect(w.terminated).toBe(true)
  })
  it('falls back to main thread when Worker is unavailable', async () => {
    expect(typeof Worker).toBe('undefined')
    const canvas = { width: 0, height: 0, getContext: () => ({ getImageData: () => { throw new Error('main path reached') } }) } as any
    await expect(encodeCanvas(canvas, 'jpeg', {} as any)).rejects.toThrow('main path reached')
  })
})
