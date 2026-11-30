/** 의존성 없는 BMP / TIFF / ICO 쓰기 도구. 입력은 RGBA 픽셀. */
export interface Rgba { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

export function hasAlpha(img: Rgba): boolean {
  const d = img.data
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return true
  return false
}

/** 알파가 있으면 32비트(BITMAPV4HEADER, BGRA), 없으면 24비트. 아래에서 위로 저장. */
export function encodeBmp(img: Rgba): Uint8Array {
  const { width: w, height: h, data } = img
  const alpha = hasAlpha(img)
  const bpp = alpha ? 4 : 3
  const stride = alpha ? w * 4 : Math.ceil((w * 3) / 4) * 4
  const hdr = alpha ? 108 : 40
  const off = 14 + hdr
  const size = off + stride * h
  const out = new Uint8Array(size)
  const v = new DataView(out.buffer)
  out[0] = 0x42; out[1] = 0x4d
  v.setUint32(2, size, true)
  v.setUint32(10, off, true)
  v.setUint32(14, hdr, true)
  v.setInt32(18, w, true)
  v.setInt32(22, h, true)
  v.setUint16(26, 1, true)
  v.setUint16(28, alpha ? 32 : 24, true)
  v.setUint32(30, alpha ? 3 : 0, true) // BI_BITFIELDS / BI_RGB
  v.setUint32(34, stride * h, true)
  v.setInt32(38, 2835, true); v.setInt32(42, 2835, true)
  if (alpha) {
    v.setUint32(54, 0x00ff0000, true); v.setUint32(58, 0x0000ff00, true); v.setUint32(62, 0x000000ff, true); v.setUint32(66, 0xff000000, true)
    v.setUint32(70, 0x73524742, true) // 'sRGB'
  }
  for (let y = 0; y < h; y++) {
    let p = off + (h - 1 - y) * stride
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      out[p++] = data[i + 2]; out[p++] = data[i + 1]; out[p++] = data[i]
      if (bpp === 4) out[p++] = data[i + 3]
    }
  }
  return out
}

/** 압축 없는 RGBA 8비트 TIFF (little-endian, 스트립 1개, ExtraSamples=비연관 알파) */
export function encodeTiff(img: Rgba): Uint8Array {
  const { width: w, height: h, data } = img
  const tags: [number, number, number, number][] = [] // tag, type, count, value
  const ifdSize = 2 + 12 * 11 + 4
  const bpsOff = 8 + ifdSize
  const pixOff = bpsOff + 8
  const pixLen = w * h * 4
  tags.push([256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, bpsOff], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, pixOff],
    [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, pixLen], [284, 3, 1, 1], [338, 3, 1, 2])
  const out = new Uint8Array(pixOff + pixLen)
  const v = new DataView(out.buffer)
  out[0] = 0x49; out[1] = 0x49; v.setUint16(2, 42, true); v.setUint32(4, 8, true)
  v.setUint16(8, tags.length, true)
  tags.forEach(([tag, type, count, val], i) => {
    const p = 10 + i * 12
    v.setUint16(p, tag, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true)
    if (type === 3 && count === 1) v.setUint16(p + 8, val, true)
    else v.setUint32(p + 8, val, true)
  })
  v.setUint32(10 + tags.length * 12, 0, true)
  for (let i = 0; i < 4; i++) v.setUint16(bpsOff + i * 2, 8, true)
  out.set(data.subarray(0, pixLen), pixOff)
  return out
}

export const ICO_MAX = 256

/** PNG 를 그대로 담는 ICO (이미지 1장, 최대 256px) */
export function encodeIco(png: Uint8Array, width: number, height: number): Uint8Array {
  if (width > ICO_MAX || height > ICO_MAX) throw new Error('ICO max size is 256px')
  const out = new Uint8Array(22 + png.byteLength)
  const v = new DataView(out.buffer)
  v.setUint16(2, 1, true); v.setUint16(4, 1, true)
  out[6] = width === 256 ? 0 : width
  out[7] = height === 256 ? 0 : height
  v.setUint16(10, 1, true); v.setUint16(12, 32, true)
  v.setUint32(14, png.byteLength, true); v.setUint32(18, 22, true)
  out.set(png, 22)
  return out
}
