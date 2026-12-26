/** 고친 줄만 다시 쓰는 CSV. 손대지 않은 줄은 원래 글자(따옴표, 앞자리 0, 공백)를 그대로 돌려준다 */
export interface Row { cells: string[]; /** 원래 줄 글자. 고치면 null */ raw: string | null; eol: string }
export interface Csv { rows: Row[]; delim: string; eol: string }

export function guessDelim(s: string): string {
  const count: Record<string, number> = { ',': 0, '\t': 0, ';': 0, '|': 0 }
  let q = false, lines = 0
  for (let i = 0; i < s.length && lines < 20; i++) {
    const c = s[i]
    if (c === '"') q = !q
    else if (!q && c === '\n') lines++
    else if (!q && c in count) count[c]++
  }
  return Object.entries(count).reduce((a, b) => (b[1] > a[1] ? b : a))[1] ? Object.entries(count).reduce((a, b) => (b[1] > a[1] ? b : a))[0] : ','
}

export function parseCsv(s: string, delim = guessDelim(s)): Csv {
  const rows: Row[] = []
  const n = s.length
  let i = 0, eol = ''
  while (i < n) {
    const start = i, cells: string[] = []
    for (;;) {
      let v = ''
      if (s[i] === '"') {
        i++
        for (;;) {
          const j = s.indexOf('"', i)
          if (j < 0) { v += s.slice(i); i = n; break }
          v += s.slice(i, j)
          if (s[j + 1] === '"') { v += '"'; i = j + 2 } else { i = j + 1; break }
        }
      }
      const from = i
      while (i < n && s[i] !== delim && s[i] !== '\n' && s[i] !== '\r') i++
      cells.push(v + s.slice(from, i))
      if (i < n && s[i] === delim) { i++; if (i === n) { cells.push(''); break } continue }
      break
    }
    const raw = s.slice(start, i)
    const e = s[i] === '\r' ? (s[i + 1] === '\n' ? '\r\n' : '\r') : s[i] === '\n' ? '\n' : ''
    i += e.length
    eol ||= e
    rows.push({ cells, raw, eol: e })
  }
  return { rows, delim, eol: eol || '\n' }
}

export const quote = (v: string, delim: string) => (v.includes(delim) || /["\r\n]|^\s|\s$/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)

export function writeCsv({ rows, delim, eol }: Csv): string {
  let out = ''
  rows.forEach((r, i) => { out += (r.raw ?? r.cells.map((c) => quote(c, delim)).join(delim)) + (i < rows.length - 1 ? r.eol || eol : r.eol) })
  return out
}

/** 0 → A, 26 → AA */
export const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
