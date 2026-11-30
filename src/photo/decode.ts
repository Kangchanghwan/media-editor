import type { ImgKind } from '../lib/sniff'
import { MIME } from '../lib/sniff'

function toCanvas(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  c.getContext('2d')!.drawImage(src, 0, 0, w, h)
  return c
}

async function viaBitmap(blob: Blob) {
  const bmp = await createImageBitmap(blob)
  const c = toCanvas(bmp, bmp.width, bmp.height)
  bmp.close?.()
  return c
}

async function viaImage(blob: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512
    // 벡터라서 너무 작게 정의된 SVG 는 읽기 좋은 크기로 키운다
    const k = Math.max(w, h) < 512 ? 512 / Math.max(w, h) : 1
    return toCanvas(img, Math.round(w * k), Math.round(h * k))
  } finally { URL.revokeObjectURL(url) }
}

/** 형식별로 알맞은 디코더(필요한 것만 지연 로드)로 canvas 를 만든다 */
export async function decodeToCanvas(bytes: Uint8Array, kind: ImgKind): Promise<HTMLCanvasElement> {
  if (kind === 'heic') {
    const { heicTo } = await import('heic-to')
    const png = await heicTo({ blob: new Blob([bytes as BlobPart]), type: 'image/png' })
    return viaBitmap(png)
  }
  if (kind === 'tiff') {
    const UTIF: any = (await import('utif2')).default ?? (await import('utif2'))
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const ifds = UTIF.decode(buf)
    if (!ifds.length) throw new Error('empty tiff')
    UTIF.decodeImage(buf, ifds[0])
    const rgba = UTIF.toRGBA8(ifds[0])
    const c = document.createElement('canvas')
    c.width = ifds[0].width; c.height = ifds[0].height
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), c.width, c.height), 0, 0)
    return c
  }
  const blob = new Blob([bytes as BlobPart], { type: MIME[kind] })
  if (kind === 'svg') return viaImage(blob)
  return viaBitmap(blob)
}
