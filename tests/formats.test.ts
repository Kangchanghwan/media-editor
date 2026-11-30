import { describe, it, expect } from 'vitest'
import { sniffImage, type ImgKind } from '../src/lib/sniff'
import { encodeBmp, encodeTiff, encodeIco } from '../src/lib/imgwriters'
import { formatsFor, resolveFormat, isLossless } from '../src/photo/settings'

const bytes = (...a: number[]) => new Uint8Array([...a, ...new Array(30).fill(0)])
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const ftyp = (brand: string, compat = '') => new Uint8Array([0, 0, 0, 24, ...ascii('ftyp'), ...ascii(brand), 0, 0, 0, 0, ...ascii(compat.padEnd(8, ' '))])
const px = (w: number, h: number, a = 255) => ({ width: w, height: h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? a : i % 251)) })

describe('sniffImage', () => {
  it('detects each kind', () => {
    const cases: [ImgKind, Uint8Array][] = [
      ['jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
      ['png', bytes(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)],
      ['gif', new Uint8Array([...ascii('GIF89a'), ...new Array(30).fill(0)])],
      ['bmp', bytes(0x42, 0x4d)],
      ['avif', ftyp('avif')], ['avif', ftyp('avis')], ['avif', ftyp('mif1', 'avif')],
      ['heic', ftyp('heic')], ['heic', ftyp('mif1', 'heic')],
      ['tiff', bytes(0x49, 0x49, 42, 0, 8, 0, 0, 0, 0)], ['tiff', bytes(0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0)],
      ['ico', bytes(0, 0, 1, 0, 2, 0)],
      ['svg', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')],
      ['svg', new TextEncoder().encode('<?xml version="1.0"?>\n<!-- c -->\n<svg viewBox="0 0 1 1"></svg>')],
      ['unknown', new TextEncoder().encode('hello world, plain text')],
    ]
    for (const [k, b] of cases) expect(sniffImage(b)).toBe(k)
    expect(sniffImage(new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), 0]))).toBe('webp')
  })
})

describe('writers', () => {
  it('BMP 24-bit', () => {
    const b = encodeBmp(px(3, 2)); const v = new DataView(b.buffer)
    expect([b[0], b[1]]).toEqual([0x42, 0x4d])
    expect(v.getUint32(2, true)).toBe(b.length)
    expect(v.getUint16(28, true)).toBe(24)
    expect(v.getInt32(18, true)).toBe(3); expect(v.getInt32(22, true)).toBe(2)
    expect(b.length).toBe(54 + 12 * 2) // 행당 9바이트 → 12로 패딩
  })
  it('BMP 32-bit when alpha', () => {
    const b = encodeBmp(px(3, 2, 128)); const v = new DataView(b.buffer)
    expect(v.getUint16(28, true)).toBe(32)
    expect(b.length).toBe(14 + 108 + 3 * 2 * 4)
    expect(v.getUint32(10, true)).toBe(122)
  })
  it('TIFF header and size', () => {
    const t = encodeTiff(px(4, 3)); const v = new DataView(t.buffer)
    expect([t[0], t[1]]).toEqual([0x49, 0x49]); expect(v.getUint16(2, true)).toBe(42)
    const n = v.getUint16(8, true); expect(n).toBe(11)
    const tag = (id: number) => { for (let i = 0; i < n; i++) if (v.getUint16(10 + i * 12, true) === id) return 10 + i * 12; throw new Error('no tag') }
    expect(v.getUint32(tag(256) + 8, true)).toBe(4); expect(v.getUint32(tag(257) + 8, true)).toBe(3)
    expect(v.getUint32(tag(279) + 8, true)).toBe(48)
    expect(v.getUint32(tag(273) + 8, true) + 48).toBe(t.length)
  })
  it('ICO wraps PNG', () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47)
    const i = encodeIco(png, 256, 100); const v = new DataView(i.buffer)
    expect(v.getUint16(2, true)).toBe(1); expect(v.getUint16(4, true)).toBe(1)
    expect(i[6]).toBe(0); expect(i[7]).toBe(100)
    expect(v.getUint32(14, true)).toBe(png.length); expect(v.getUint32(18, true)).toBe(22)
    expect(i.length).toBe(22 + png.length)
    expect(() => encodeIco(png, 300, 10)).toThrow()
  })
})

describe('formatsFor', () => {
  const kinds: ImgKind[] = ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico', 'svg', 'heic']
  it('offers 8 formats for every kind', () => {
    for (const k of kinds) expect(formatsFor(k)).toHaveLength(8)
  })
  it('default is source format when encodable, else jpeg', () => {
    for (const k of ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico'] as ImgKind[]) expect(resolveFormat(k, { targetMB: null, maxSide: null, format: null })).toBe(k)
    expect(resolveFormat('heic', { targetMB: null, maxSide: null, format: null })).toBe('jpeg')
    expect(resolveFormat('svg', { targetMB: null, maxSide: null, format: 'avif' })).toBe('avif')
    expect(isLossless('bmp')).toBe(true); expect(isLossless('avif')).toBe(false)
  })
})
