/** 바이트 수준 메타데이터 처리 (픽셀 재인코딩 없음). 순수 JS. */

export interface MetaInfo {
  hasMeta: boolean
  hasExif: boolean
  hasGps: boolean
  orientation: number // 1 = 정상
}

const EXIF_HEAD = [0x45, 0x78, 0x69, 0x66, 0, 0] // "Exif\0\0"

function startsWith(b: Uint8Array, off: number, sig: number[]) {
  for (let i = 0; i < sig.length; i++) if (b[off + i] !== sig[i]) return false
  return true
}

/** TIFF 블록(Exif 본문)에서 GPS IFD 포인터와 Orientation 을 읽는다 */
export function parseTiff(b: Uint8Array, start: number, end: number): { hasGps: boolean; orientation: number } {
  const out = { hasGps: false, orientation: 1 }
  if (end - start < 8) return out
  const le = b[start] === 0x49 && b[start + 1] === 0x49
  if (!le && !(b[start] === 0x4d && b[start + 1] === 0x4d)) return out
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const u16 = (o: number) => dv.getUint16(o, le)
  const u32 = (o: number) => dv.getUint32(o, le)
  if (u16(start + 2) !== 42) return out
  const ifd = start + u32(start + 4)
  if (ifd + 2 > end) return out
  const n = u16(ifd)
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12
    if (e + 12 > end) break
    const tag = u16(e)
    if (tag === 0x8825) out.hasGps = true
    else if (tag === 0x0112) out.orientation = u16(e + 8)
  }
  return out
}

interface Seg { marker: number; start: number; end: number } // [start,end) 는 마커 2바이트 포함 세그먼트 전체

function jpegSegments(b: Uint8Array): { segs: Seg[]; scanStart: number } | null {
  if (!(b[0] === 0xff && b[1] === 0xd8)) return null
  const segs: Seg[] = []
  let p = 2
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) return null
    let marker = b[p + 1]
    while (marker === 0xff && p + 2 < b.length) { p++; marker = b[p + 1] }
    if (marker === 0xda || marker === 0xd9) return { segs, scanStart: p } // SOS / EOI
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { p += 2; continue }
    const len = (b[p + 2] << 8) | b[p + 3]
    if (len < 2 || p + 2 + len > b.length) return null
    segs.push({ marker, start: p, end: p + 2 + len })
    p += 2 + len
  }
  return { segs, scanStart: p }
}

export function inspectJpeg(b: Uint8Array): MetaInfo {
  const info: MetaInfo = { hasMeta: false, hasExif: false, hasGps: false, orientation: 1 }
  const parsed = jpegSegments(b)
  if (!parsed) return info
  for (const s of parsed.segs) {
    if (s.marker !== 0xe1) continue
    info.hasMeta = true
    if (startsWith(b, s.start + 4, EXIF_HEAD)) {
      info.hasExif = true
      const t = parseTiff(b, s.start + 10, s.end)
      info.hasGps ||= t.hasGps
      if (t.orientation) info.orientation = t.orientation
    }
  }
  return info
}

function minimalOrientationApp1(orientation: number): Uint8Array {
  // Exif\0\0 + TIFF(MM) + IFD0 1 entry (Orientation)
  const body = [
    ...EXIF_HEAD,
    0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0, orientation & 0xff, 0, 0,
    0, 0, 0, 0,
  ]
  const len = body.length + 2
  return new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff, ...body])
}

/** APP1(EXIF/XMP) 세그먼트를 모두 제거한다. 방향(Orientation)이 정상이 아니면 방향만 담은 최소 EXIF 를 남긴다. */
export function stripJpegMeta(b: Uint8Array): Uint8Array {
  const parsed = jpegSegments(b)
  if (!parsed) return b
  const info = inspectJpeg(b)
  const drop = parsed.segs.filter((s) => s.marker === 0xe1)
  if (!drop.length) return b
  const parts: Uint8Array[] = []
  let pos = 0
  let inserted = false
  for (const s of drop) {
    parts.push(b.subarray(pos, s.start))
    if (!inserted && info.orientation > 1 && info.orientation <= 8) {
      parts.push(minimalOrientationApp1(info.orientation))
      inserted = true
    }
    pos = s.end
  }
  parts.push(b.subarray(pos))
  return concat(parts)
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

const PNG_META = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt'])

function pngChunks(b: Uint8Array): { type: string; start: number; end: number }[] | null {
  if (!(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)) return null
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: { type: string; start: number; end: number }[] = []
  let p = 8
  while (p + 12 <= b.length) {
    const len = dv.getUint32(p)
    const type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7])
    const end = p + 12 + len
    if (end > b.length) return null
    out.push({ type, start: p, end })
    p = end
    if (type === 'IEND') break
  }
  return out
}

export function inspectPng(b: Uint8Array): MetaInfo {
  const info: MetaInfo = { hasMeta: false, hasExif: false, hasGps: false, orientation: 1 }
  const chunks = pngChunks(b)
  if (!chunks) return info
  for (const c of chunks) {
    if (!PNG_META.has(c.type)) continue
    info.hasMeta = true
    if (c.type === 'eXIf') {
      info.hasExif = true
      info.hasGps ||= parseTiff(b, c.start + 8, c.end - 4).hasGps
    }
  }
  return info
}

export function stripPngMeta(b: Uint8Array): Uint8Array {
  const chunks = pngChunks(b)
  if (!chunks) return b
  const keep = chunks.filter((c) => !PNG_META.has(c.type))
  if (keep.length === chunks.length) return b
  return concat([b.subarray(0, 8), ...keep.map((c) => b.subarray(c.start, c.end))])
}

export function inspectMeta(b: Uint8Array, kind: string): MetaInfo | null {
  if (kind === 'jpeg') return inspectJpeg(b)
  if (kind === 'png') return inspectPng(b)
  return null
}
export function stripMeta(b: Uint8Array, kind: string): Uint8Array {
  if (kind === 'jpeg') return stripJpegMeta(b)
  if (kind === 'png') return stripPngMeta(b)
  return b
}
