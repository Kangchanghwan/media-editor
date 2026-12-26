/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/webgpu'
import { SAM, samParts, ORT_WASM_BYTES } from './samManifest'

const S = 1024
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]
type Part = { url: string; bytes: number }
export interface Prompt { box: [number, number, number, number] | null; points: { x: number; y: number; on: boolean }[] }

let enc: ort.InferenceSession, dec: ort.InferenceSession
let emb: Record<string, ort.Tensor> | null = null
let types: Record<string, string> = {}

async function get(p: Part, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(p.url)
  if (!res.ok || !res.body) throw new Error(`download failed ${res.status}`)
  const out: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  const rd = res.body.getReader()
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value as Uint8Array<ArrayBuffer>); size += value.byteLength; onBytes(value.byteLength) }
  return join(out, size)
}
function join(parts: Uint8Array<ArrayBuffer>[], size = parts.reduce((a, p) => a + p.byteLength, 0)) {
  if (parts.length === 1) return parts[0]
  const u = new Uint8Array(size)
  let o = 0
  for (const p of parts) { u.set(p, o); o += p.byteLength }
  return u
}

const toHalf = (() => {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer)
  return (v: number) => { f[0] = v; const x = u[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112, m = x & 0x7fffff; return e <= 0 ? (e < -10 ? s : s | ((m | 0x800000) >> (14 - e))) : e >= 31 ? s | 0x7c00 : s | (e << 10) | (m >> 13) }
})()
const F16: any = (globalThis as any).Float16Array
function tensor(name: string, arr: number[], dims: number[]) {
  if (!types[name]?.includes('float16')) return new ort.Tensor('float32', Float32Array.from(arr), dims)
  return new ort.Tensor('float16', F16 ? F16.from(arr) : Uint16Array.from(arr, toHalf), dims)
}

async function load(post: (frac: number) => void) {
  const total = samParts.reduce((a, p) => a + p.bytes, 0) + ORT_WASM_BYTES
  let got = 0
  const bump = (n: number) => { got += n; post(Math.min(0.94, (got / total) * 0.94)) }
  const [eg, dg, dd, gz, ...ed] = await Promise.all([
    get(SAM.encoder.graph, bump), get(SAM.decoder.graph, bump), get(SAM.decoder.data[0], bump), get({ url: __ORT_WASM__, bytes: ORT_WASM_BYTES }, bump), ...SAM.encoder.data.map((p) => get(p, bump)),
  ])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  ort.env.logLevel = 'error'
  const make = (g: Uint8Array, path: string, data: Uint8Array) => ort.InferenceSession.create(g, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all', externalData: [{ path, data }] })
  enc = await make(eg, SAM.encoder.dataName, join(ed))
  post(0.97)
  dec = await make(dg, SAM.decoder.dataName, dd)
  types = Object.fromEntries([...(enc.inputMetadata as any[]), ...(dec.inputMetadata as any[])].map((m) => [m.name, m.type ?? '']))
  post(1)
}

async function encode(img: ImageBitmap) {
  const c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true })!
  x.imageSmoothingQuality = 'high'
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, S)
  x.drawImage(img, 0, 0, S, S)
  img.close()
  const d = x.getImageData(0, 0, S, S).data, N = S * S
  const half = types.pixel_values?.includes('float16')
  // 채널마다 값이 256가지뿐이라 표를 만들어 바로 옮긴다
  const a: Float32Array | Uint16Array = half ? new Uint16Array(3 * N) : new Float32Array(3 * N)
  for (let k = 0; k < 3; k++) {
    const lut = Array.from({ length: 256 }, (_, v) => { const f = (v / 255 - MEAN[k]) / STD[k]; return half ? toHalf(f) : f })
    for (let j = 0, i = k, o = k * N; j < N; j++, i += 4) a[o + j] = lut[d[i]]
  }
  if (emb) for (const t of Object.values(emb)) t.dispose()
  emb = null
  const data: any = half && F16 ? new F16(a.buffer) : a
  emb = (await enc.run({ pixel_values: new ort.Tensor(half ? 'float16' : 'float32', data, [1, 3, S, S]) })) as Record<string, ort.Tensor>
  await decode({ box: null, points: [{ x: 0.5, y: 0.5, on: true }] }) // 처음 누를 때 기다리지 않도록 미리 한 번 돌려 둔다
}

/** 좌표는 0~1. 가장 그럴듯한 마스크 하나의 점수판을 돌려준다 */
async function decode(p: Prompt): Promise<{ logits: Float32Array<ArrayBuffer>; n: number }> {
  if (!emb) throw new Error('not prepared')
  const pts = p.points.length ? p.points.map((q) => ({ x: q.x, y: q.y, l: q.on ? 1n : 0n })) : [{ x: 0, y: 0, l: -10n }]
  const feeds: Record<string, ort.Tensor> = {}
  for (const k of dec.inputNames) {
    if (k === 'input_points') feeds[k] = tensor(k, pts.flatMap((q) => [q.x * S, q.y * S]), [1, 1, pts.length, 2])
    else if (k === 'input_labels') feeds[k] = new ort.Tensor('int64', BigInt64Array.from(pts, (q) => q.l), [1, 1, pts.length])
    else if (k === 'input_boxes') feeds[k] = tensor(k, p.box ? p.box.map((v) => v * S) : [], [1, p.box ? 1 : 0, 4])
    else feeds[k] = emb[k]
  }
  const r = await dec.run(feeds)
  const scores = Array.from((await r.iou_scores.getData()) as ArrayLike<number>, Number)
  const raw = (await r.pred_masks.getData()) as ArrayLike<number>
  const n = r.pred_masks.dims.at(-1)!, best = scores.indexOf(Math.max(...scores))
  const logits = new Float32Array(n * n)
  for (let i = 0, o = best * n * n; i < logits.length; i++) logits[i] = Number(raw[o + i])
  for (const t of Object.values(r)) t.dispose()
  return { logits, n }
}

let chain: Promise<unknown> = Promise.resolve()
self.onmessage = (e: MessageEvent) => {
  const { id, type, arg } = e.data
  chain = chain.then(async () => {
    try {
      if (type === 'load') { await load((frac) => self.postMessage({ progress: frac })); self.postMessage({ id }) }
      else if (type === 'encode') { await encode(arg); self.postMessage({ id }) }
      else { const r = await decode(arg); self.postMessage({ id, result: r }, [r.logits.buffer]) }
    } catch (err: any) { self.postMessage({ id, error: String(err?.message || err).slice(0, 300) }) }
  })
}
