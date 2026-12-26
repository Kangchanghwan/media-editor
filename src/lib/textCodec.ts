/** 글 파일의 문자 인코딩. 한국 공공기관·엑셀이 만든 파일은 CP949 가 많아서, 고친 뒤에도 원래 인코딩으로 돌려준다 */
export type Enc = 'utf-8' | 'cp949' | 'utf-16le' | 'utf-16be' | 'latin1'
export interface Decoded { text: string; enc: Enc; bom: boolean }

export function decodeText(u: Uint8Array): Decoded {
  if (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(u), enc: 'utf-8', bom: true }
  if (u[0] === 0xff && u[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(u), enc: 'utf-16le', bom: true }
  if (u[0] === 0xfe && u[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(u), enc: 'utf-16be', bom: true }
  for (const enc of ['utf-8', 'cp949'] as const) {
    try { return { text: new TextDecoder(enc === 'cp949' ? 'euc-kr' : enc, { fatal: true }).decode(u), enc, bom: false } } catch { /* 다음 후보 */ }
  }
  // 알 수 없는 인코딩: 바이트를 그대로 글자로 옮겨 되돌릴 수 있게 한다
  let s = ''
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192))
  return { text: s, enc: 'latin1', bom: false }
}

let table: Map<string, number> | null = null
/** 브라우저에는 CP949 로 쓰는 기능이 없어 읽기 기능으로 글자표를 거꾸로 만든다 */
function cp949Table() {
  if (table) return table
  table = new Map()
  const dec = new TextDecoder('euc-kr'), b = new Uint8Array(2)
  for (let hi = 0x81; hi <= 0xfe; hi++) for (let lo = 0x41; lo <= 0xfe; lo++) {
    b[0] = hi; b[1] = lo
    const c = dec.decode(b)
    if (c.length === 1 && c !== '\uFFFD' && !table.has(c)) table.set(c, (hi << 8) | lo)
  }
  return table
}

/** 원래 인코딩으로 담을 수 없는 글자가 있으면 UTF-8(BOM 포함: 엑셀이 알아본다)로 바꿔 담고 changed 를 켠다 */
export function encodeText(text: string, enc: Enc, bom: boolean): { bytes: Uint8Array<ArrayBuffer>; changed: boolean } {
  const utf8 = (withBom: boolean) => new TextEncoder().encode((withBom ? '\uFEFF' : '') + text)
  if (enc === 'utf-8') return { bytes: utf8(bom), changed: false }
  if (enc === 'utf-16le' || enc === 'utf-16be') {
    const u = new Uint8Array((text.length + 1) * 2), v = new DataView(u.buffer), le = enc === 'utf-16le'
    v.setUint16(0, 0xfeff, le)
    for (let i = 0; i < text.length; i++) v.setUint16(i * 2 + 2, text.charCodeAt(i), le)
    return { bytes: u, changed: false }
  }
  const out = new Uint8Array(text.length * 2), map = enc === 'cp949' ? cp949Table() : null
  let n = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < (map ? 0x80 : 0x100)) { out[n++] = c; continue }
    const v = map?.get(text[i])
    if (v == null) return { bytes: utf8(true), changed: true }
    out[n++] = v >> 8; out[n++] = v & 255
  }
  return { bytes: out.slice(0, n), changed: false }
}

/** 가장 많이 쓰인 줄바꿈 */
export function eolOf(s: string): string {
  const crlf = s.split('\r\n').length - 1, lf = s.split('\n').length - 1 - crlf, cr = s.split('\r').length - 1 - crlf
  return crlf >= lf && crlf >= cr && crlf > 0 ? '\r\n' : cr > lf ? '\r' : '\n'
}

/** 편집기가 \n 으로 합친 글에 원래 줄바꿈을 되돌린다. 엑셀 CSV 는 줄 끝이 CRLF, 칸 안이 LF 로 섞여 있다. 새로 생긴 줄은 eol 을 쓴다 */
export function keepEols(base: string, edited: string, eol: string): string {
  const old = base.split(/(\r\n|\r|\n)/) // [글, 줄바꿈, 글, 줄바꿈, …, 글]
  const kinds = new Set(old.filter((_, i) => i % 2))
  if (kinds.size < 2) return edited.replaceAll('\n', kinds.size ? [...kinds][0] : eol)
  const a = old.filter((_, i) => i % 2 === 0), b = edited.split('\n')
  let p = 0, s = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++
  const same = a.length === b.length
  const at = (i: number) => (same || i < p ? i : i >= b.length - s ? i - b.length + a.length : -1)
  return b.map((line, i) => (i === b.length - 1 ? line : line + (old[at(i) * 2 + 1] ?? eol))).join('')
}
