export type Pt = [number, number]
export interface WordBox { x: number; y: number; w: number; h: number; text: string }

/** 글자 폭 가중치: 한글·한자 1, 공백 0.35, 좁은 라틴 문자 0.45, 그 밖의 라틴/숫자 0.6 */
export function charWeight(ch: string): number {
  if (ch === ' ' || ch === '\u3000') return 0.35
  const c = ch.codePointAt(0)!
  if (c >= 0x1100 && c <= 0xd7af) return 1
  if (c >= 0x2e80 && c <= 0x9fff) return 1
  if (c >= 0xff00 && c <= 0xffef) return 1
  if ('iljtfI1.,:;!\'|'.includes(ch)) return 0.45
  if ('mwMW'.includes(ch)) return 0.9
  return 0.6
}

function lerp(a: Pt, b: Pt, t: number): Pt { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }

function bbox(pts: Pt[]) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/**
 * 한 줄(poly: 좌상, 우상, 우하, 좌하)을 공백 기준 단어로 나눈다.
 * 글자 폭 가중치로 줄 길이를 비례 배분하므로 위치는 추정값이다. 기울어진 줄은 위·아래 변을 따라 보간한다.
 */
export function splitLineIntoWords(poly: Pt[], text: string): WordBox[] {
  const t = text.trim()
  if (poly.length < 4 || !t) return []
  const [tl, tr, br, bl] = poly
  const whole = bbox(poly)
  const words = [...t.matchAll(/\S+/g)]
  if (words.length <= 1) return [{ ...whole, text: t }]
  const chars = [...t]
  const prefix = [0]
  for (const ch of chars) prefix.push(prefix[prefix.length - 1] + charWeight(ch))
  const total = prefix[prefix.length - 1] || 1
  // matchAll 의 index 는 UTF-16 단위라 코드포인트 인덱스로 바꾼다
  const cpIndex = (u16: number) => [...t.slice(0, u16)].length
  const out: WordBox[] = []
  for (const m of words) {
    const s = cpIndex(m.index!)
    const e = s + [...m[0]].length
    const t0 = prefix[s] / total, t1 = prefix[e] / total
    const quad = [lerp(tl, tr, t0), lerp(tl, tr, t1), lerp(bl, br, t1), lerp(bl, br, t0)]
    out.push({ ...bbox(quad), text: m[0] })
  }
  return out
}

/** 선택된 글자 상자를 읽는 순서(위→아래, 왼→오)로 이어 붙인다. 같은 줄은 공백, 줄이 바뀌면 줄바꿈 */
export function joinReading(boxes: { x: number; y: number; w: number; h: number; text: string }[]): string {
  const sorted = [...boxes].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))
  const lines: typeof sorted[] = []
  for (const b of sorted) {
    const last = lines[lines.length - 1]
    if (last) {
      const ref = last[0]
      const cy = b.y + b.h / 2
      if (Math.abs(cy - (ref.y + ref.h / 2)) <= Math.min(ref.h, b.h) / 2) { last.push(b); continue }
    }
    lines.push([b])
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x).map((b) => b.text).join(' ')).join('\n')
}
