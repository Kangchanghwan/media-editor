export type ImgKind = 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'bmp' | 'tiff' | 'ico' | 'svg' | 'heic' | 'unknown'

export function sniffImage(b: Uint8Array): ImgKind {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  const s = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n))
  if (b.length > 12 && s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp'
  if (b.length > 6 && s(0, 3) === 'GIF') return 'gif'
  if (b.length > 2 && s(0, 2) === 'BM') return 'bmp'
  if (b.length > 12 && s(4, 4) === 'ftyp') {
    const brand = s(8, 4)
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)/.test(brand)) {
      // mif1 은 AVIF 도 쓴다. 호환 브랜드에 avif 가 있으면 AVIF
      const boxEnd = Math.min(b.length, 8 + 64)
      if (/avif|avis/.test(String.fromCharCode(...b.subarray(16, boxEnd)))) return 'avif'
      return 'heic'
    }
  }
  if (b.length > 8 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42))) return 'tiff'
  if (b.length > 22 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b[4] > 0 && b[5] === 0) return 'ico'
  if (b.length > 4) {
    let head = new TextDecoder().decode(b.subarray(0, Math.min(b.length, 2048)))
    head = head.replace(/^\uFEFF/, '')
    if (/^\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg'
  }
  return 'unknown'
}

export const MIME: Record<ImgKind, string> = {
  jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp',
  tiff: 'image/tiff', ico: 'image/x-icon', svg: 'image/svg+xml', heic: 'image/heic', unknown: 'application/octet-stream',
}
export const EXT: Record<ImgKind, string> = {
  jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif', gif: 'gif', bmp: 'bmp', tiff: 'tif', ico: 'ico', svg: 'svg', heic: 'heic', unknown: 'bin',
}
