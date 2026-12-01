import { encodeImageData, type EncodeRequest, type EncodeResponse } from './encode'

self.onmessage = async (e: MessageEvent<EncodeRequest>) => {
  const { id, pixels, width, height, kind, o, opts } = e.data
  let out: EncodeResponse
  try {
    const enc = await encodeImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), kind, o, opts)
    out = { id, ok: true, enc }
  } catch (err) {
    out = { id, ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  ;(self as unknown as Worker).postMessage(out, out.ok ? [out.enc.bytes] : [])
}
