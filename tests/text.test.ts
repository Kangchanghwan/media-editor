import { describe, expect, it } from 'vitest'
import { colName, guessDelim, parseCsv, writeCsv } from '../src/lib/csv'
import { decodeText, encodeText, eolOf, keepEols } from '../src/lib/textCodec'
const b = (...n: number[]) => new Uint8Array(n)
describe('글 인코딩', () => {
  const cp = b(0xc7, 0xd1, 0xb1, 0xdb, 0x2c, 0xb0, 0xa1, 0x0d, 0x0a) // "한글,가"
  it('CP949 를 알아보고 같은 바이트로 되돌린다', () => {
    const d = decodeText(cp)
    expect(d.text).toBe('한글,가\r\n'); expect(d.enc).toBe('cp949')
    expect(encodeText(d.text, d.enc, d.bom)).toEqual({ bytes: cp, changed: false })
  })
  // 확장 영역(똠, 힣 …)은 브라우저에서만 읽힌다: Node 의 euc-kr 은 기본 한글 2350자만 안다. 브라우저 확인은 PR 설명에 적었다
  it('기본 한글 2350자가 모두 왕복한다', () => {
    let s = ''; for (let hi = 0xb0; hi <= 0xc8; hi++) for (let lo = 0xa1; lo <= 0xfe; lo++) s += new TextDecoder('euc-kr').decode(b(hi, lo))
    expect(s).toHaveLength(2350)
    const e = encodeText(s, 'cp949', false)
    expect(e.changed).toBe(false); expect(decodeText(e.bytes).text).toBe(s)
  })
  it('담을 수 없는 글자는 UTF-8(BOM)로 바꾸고 알린다', () => {
    const e = encodeText('한글😀', 'cp949', false)
    expect(e.changed).toBe(true); expect([...e.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); expect(decodeText(e.bytes).text).toBe('한글😀')
  })
  it('BOM 과 UTF-16 을 지킨다', () => {
    for (const enc of ['utf-8', 'utf-16le', 'utf-16be'] as const) {
      const e = encodeText('가\r\nb', enc, true).bytes, d = decodeText(e)
      expect([d.text, d.enc, d.bom]).toEqual(['가\r\nb', enc, true]); expect(encodeText(d.text, d.enc, d.bom).bytes).toEqual(e)
    }
  })
  it('모르는 인코딩도 잃지 않는다', () => { const x = b(0xff, 0x41, 0x80, 0x0a); const d = decodeText(x); expect(encodeText(d.text, d.enc, d.bom).bytes).toEqual(x) })
  it('줄바꿈이 섞인 글은 고치지 않은 줄을 그대로 둔다', () => {
    const s = 'a\r\n"x\ny"\r\nc\r\n'
    expect(keepEols(s, 'a\n"x\ny"\nC\n', '\r\n')).toBe('a\r\n"x\ny"\r\nC\r\n')
    expect(keepEols(s, 'a\nnew\n"x\ny"\nc\n', '\r\n')).toBe('a\r\nnew\r\n"x\ny"\r\nc\r\n')
    expect(keepEols(s, 'a\nc\n', '\r\n')).toBe('a\r\nc\r\n')
    expect(keepEols(s, s.replaceAll('\r\n', '\n'), '\r\n')).toBe(s)
    expect(keepEols('a\nb', 'a\nb\nc', '\n')).toBe('a\nb\nc'); expect(keepEols('a', 'a\nb', '\r\n')).toBe('a\r\nb')
  })
  it('줄바꿈', () => { expect(eolOf('a\r\nb')).toBe('\r\n'); expect(eolOf('a\nb')).toBe('\n'); expect(eolOf('a')).toBe('\n') })
})
describe('CSV', () => {
  const s = '이름,전화,메모\r\n"김 철수",010-1234-5678,"쉼표, 있음"\r\n 이영희 ,0012,"여러\n줄 ""따옴표"""\r\n\r\n끝,,'
  it.each([s, s + '\r\n', '', 'a', 'a,b\n', '"a', '"a""', 'x;y;z\n1;2;3', 'a,"b"c,d\n', '\n\n', 'a\rb\r'])('안 고치면 글자 그대로 (%j)', (x) => expect(writeCsv(parseCsv(x))).toBe(x))
  it('칸을 바르게 나눈다', () => {
    const c = parseCsv(s)
    expect(c.rows.map((r) => r.cells)).toEqual([['이름', '전화', '메모'], ['김 철수', '010-1234-5678', '쉼표, 있음'], [' 이영희 ', '0012', '여러\n줄 "따옴표"'], [''], ['끝', '', '']])
  })
  it('고친 줄만 바뀐다', () => {
    const c = parseCsv(s), r = c.rows[1]
    c.rows[1] = { ...r, raw: null, cells: [r.cells[0], '010-9999-0000', '새 "값", 끝'] }
    const a = s.split('\r\n'), z = writeCsv(c).split('\r\n')
    expect(z[1]).toBe('김 철수,010-9999-0000,"새 ""값"", 끝"')
    expect(z.filter((l, i) => l !== a[i])).toHaveLength(1)
  })
  it('구분 문자와 열 이름', () => {
    expect(guessDelim('a\tb\tc\n1,5\t2\t3')).toBe('\t'); expect(guessDelim('"a,b,c,d";2;3')).toBe(';'); expect(guessDelim('abc')).toBe(',')
    expect([0, 25, 26, 701, 702].map(colName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
  })
  it('5만 줄도 금방 읽는다', () => {
    const big = Array.from({ length: 50000 }, (_, i) => `${i},이름${i},010-0000-${i},"서울, ${i}"`).join('\n')
    const t0 = performance.now(); expect(parseCsv(big).rows).toHaveLength(50000); expect(performance.now() - t0).toBeLessThan(1500)
  })
})
