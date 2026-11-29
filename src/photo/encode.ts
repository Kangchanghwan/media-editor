import encodeJpeg from '@jsquash/jpeg/encode'
import encodeWebp from '@jsquash/webp/encode'
import { optimise } from '@jsquash/oxipng'
import resize from '@jsquash/resize'
import { fitToTarget, targetBytes } from '../lib/fit'
import type { ImgKind } from '../lib/sniff'
import { resolveFormat, type OutFormat, type OutputSettings } from './settings'

export interface Encoded { bytes: ArrayBuffer; size: number; ext: string; mime: string; width: number; height: number; fits: boolean; quality: number }

const META: Record<OutFormat, { ext: string; mime: string }> = {
  jpeg: { ext: 'jpg', mime: 'image/jpeg' },
  png: { ext: 'png', mime: 'image/png' },
  webp: { ext: 'webp', mime: 'image/webp' },
}

/** 긴 변 제한과 배율을 합친 출력 크기 */
export function outputDims(w: number, h: number, maxSide: number | null, scale = 1) {
  let f = scale
  if (maxSide && Math.max(w, h) > maxSide) f *= maxSide / Math.max(w, h)
  return { width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(h * f)) }
}

function flattenOnWhite(img: ImageData) {
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a === 255) continue
    const k = a / 255
    d[i] = Math.round(d[i] * k + 255 * (1 - k))
    d[i + 1] = Math.round(d[i + 1] * k + 255 * (1 - k))
    d[i + 2] = Math.round(d[i + 2] * k + 255 * (1 - k))
    d[i + 3] = 255
  }
}

async function toPng(img: ImageData): Promise<ArrayBuffer> {
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d')!.putImageData(img, 0, 0)
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('png encode failed'))), 'image/png'))
  return optimise(await blob.arrayBuffer(), { level: 2 })
}

export async function encodeCanvas(canvas: HTMLCanvasElement, kind: ImgKind, o: OutputSettings): Promise<Encoded> {
  const fmt = resolveFormat(kind, o)
  const src = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)
  const cache = new Map<number, ImageData>()
  const imageAt = async (scale: number): Promise<ImageData> => {
    const hit = cache.get(scale)
    if (hit) return hit
    const d = outputDims(src.width, src.height, o.maxSide, scale)
    const img = d.width === src.width && d.height === src.height ? new ImageData(new Uint8ClampedArray(src.data), src.width, src.height) : await resize(src, d)
    if (fmt === 'jpeg') flattenOnWhite(img)
    cache.clear()
    cache.set(scale, img)
    return img
  }
  const encodeAt = async (q: number, scale: number) => {
    const img = await imageAt(scale)
    let bytes: ArrayBuffer
    if (fmt === 'jpeg') bytes = await encodeJpeg(img, { quality: q })
    else if (fmt === 'webp') bytes = await encodeWebp(img, { quality: q })
    else bytes = await toPng(img)
    return { size: bytes.byteLength, bytes, width: img.width, height: img.height }
  }
  const fit = await fitToTarget(encodeAt, o.targetMB == null ? null : targetBytes(o.targetMB), { lossless: fmt === 'png', ...(o.quality != null ? { fixedQuality: Math.min(100, Math.max(1, Math.round(o.quality))) } : {}) })
  const r = fit.result
  return { bytes: r.bytes, size: r.size, ext: META[fmt].ext, mime: META[fmt].mime, width: r.width, height: r.height, fits: fit.fits, quality: fit.quality }
}
