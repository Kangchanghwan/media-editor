import { describe, it, expect } from 'vitest'
import { inspectJpeg, stripJpegMeta, inspectPng, stripPngMeta } from '../src/lib/exif'

function segment(marker: number, body: number[]) {
  const len = body.length + 2
  return [0xff, marker, len >> 8, len & 0xff, ...body]
}
const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0]
/** GPS IFD 포인터(0x8825)와 선택적으로 Orientation 을 가진 little-endian TIFF */
function tiff(opts: { gps?: boolean; orientation?: number }) {
  const entries: number[][] = []
  if (opts.orientation) entries.push([0x12, 0x01, 3, 0, 1, 0, 0, 0, opts.orientation, 0, 0, 0])
  if (opts.gps) entries.push([0x25, 0x88, 4, 0, 1, 0, 0, 0, 0x40, 0, 0, 0])
  return [0x49, 0x49, 42, 0, 8, 0, 0, 0, entries.length, 0, ...entries.flat(), 0, 0, 0, 0]
}
function jpeg(opts: { gps?: boolean; orientation?: number; xmp?: boolean; icc?: boolean }) {
  const parts = [0xff, 0xd8, ...segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])]
  if (opts.gps || opts.orientation) parts.push(...segment(0xe1, [...EXIF, ...tiff(opts)]))
  if (opts.xmp) parts.push(...segment(0xe1, [...Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')]))
  if (opts.icc) parts.push(...segment(0xe2, [...Buffer.from('ICC_PROFILE\0'), 1, 2, 3]))
  parts.push(...segment(0xdb, new Array(65).fill(1)))
  parts.push(...segment(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9)
  return new Uint8Array(parts)
}
function hasApp1(b: Uint8Array) {
  for (let i = 0; i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xe1) return true
  return false
}

describe('JPEG 위치 정보 제거', () => {
  it('GPS 가 있는 합성 JPEG 를 감지하고 APP1 을 제거한다', () => {
    const src = jpeg({ gps: true })
    expect(hasApp1(src)).toBe(true)
    expect(inspectJpeg(src)).toMatchObject({ hasMeta: true, hasExif: true, hasGps: true })
    const out = stripJpegMeta(src)
    expect(hasApp1(out)).toBe(false)
    expect(inspectJpeg(out)).toMatchObject({ hasMeta: false, hasGps: false })
    expect(out.length).toBeLessThan(src.length)
  })
  it('나머지 바이트(JFIF, 압축 데이터)는 그대로 남는다', () => {
    const src = jpeg({ gps: true, icc: true })
    const out = stripJpegMeta(src)
    const tail = (b: Uint8Array) => Buffer.from(b.slice(-12)).toString('hex')
    expect(tail(out)).toBe(tail(src))
    expect(Buffer.from(out).includes(Buffer.from('ICC_PROFILE'))).toBe(true)
    expect(out[0]).toBe(0xff); expect(out[1]).toBe(0xd8)
  })
  it('XMP APP1 도 지운다', () => {
    const src = jpeg({ xmp: true })
    expect(inspectJpeg(src).hasMeta).toBe(true)
    expect(hasApp1(stripJpegMeta(src))).toBe(false)
  })
  it('방향이 정상이 아니면 방향만 담은 최소 EXIF 를 남기고 GPS 는 없앤다', () => {
    const src = jpeg({ gps: true, orientation: 6 })
    const out = stripJpegMeta(src)
    const info = inspectJpeg(out)
    expect(info.orientation).toBe(6)
    expect(info.hasGps).toBe(false)
  })
  it('위치 정보가 없으면 같은 바이트를 돌려준다', () => {
    const src = jpeg({})
    expect(stripJpegMeta(src)).toBe(src)
    expect(inspectJpeg(src).hasMeta).toBe(false)
  })
  it('JPEG 가 아니면 건드리지 않는다', () => {
    const junk = new Uint8Array([1, 2, 3, 4])
    expect(stripJpegMeta(junk)).toBe(junk)
  })
})

function crcless(type: string, data: number[]) {
  const len = data.length
  return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...Buffer.from(type), ...data, 0, 0, 0, 0]
}
describe('PNG 위치 정보 제거', () => {
  const png = (extra: number[][]) =>
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...crcless('IHDR', new Array(13).fill(0)), ...extra.flat(), ...crcless('IDAT', [1, 2, 3]), ...crcless('IEND', [])])
  it('eXIf, tEXt 청크를 지우고 나머지는 남긴다', () => {
    const src = png([crcless('eXIf', tiff({ gps: true })), crcless('tEXt', [...Buffer.from('Comment\0hi')]), crcless('pHYs', [0, 0, 0, 1, 0, 0, 0, 1, 1])])
    expect(inspectPng(src)).toMatchObject({ hasMeta: true, hasExif: true, hasGps: true })
    const out = stripPngMeta(src)
    const s = Buffer.from(out).toString('latin1')
    expect(s.includes('eXIf')).toBe(false)
    expect(s.includes('tEXt')).toBe(false)
    expect(s.includes('pHYs')).toBe(true)
    expect(s.includes('IDAT')).toBe(true)
    expect(inspectPng(out).hasMeta).toBe(false)
  })
  it('없으면 그대로', () => {
    const src = png([])
    expect(stripPngMeta(src)).toBe(src)
  })
})

import { listMetaRows } from '../src/lib/exif'
describe('listMetaRows', () => {
  it('JPEG 이 아닌 형식은 null', () => { expect(listMetaRows(new Uint8Array([1, 2, 3]), 'webp')).toBeNull() })
  it('메타가 없는 JPEG 는 모두 비어 있다', () => {
    const r = listMetaRows(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 'jpeg')
    expect(r).toEqual({ gps: false, device: false, date: false, other: 0 })
  })
})
