export type ImgKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'bmp' | 'heic' | 'unknown'

export function sniffImage(b: Uint8Array): ImgKind {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  const s = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n))
  if (b.length > 12 && s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp'
  if (b.length > 6 && s(0, 3) === 'GIF') return 'gif'
  if (b.length > 2 && s(0, 2) === 'BM') return 'bmp'
  if (b.length > 12 && s(4, 4) === 'ftyp' && /^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)/.test(s(8, 4))) return 'heic'
  return 'unknown'
}

export const MIME: Record<ImgKind, string> = {
  jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', heic: 'image/heic', unknown: 'application/octet-stream',
}
export const EXT: Record<ImgKind, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', bmp: 'bmp', heic: 'heic', unknown: 'bin' }
