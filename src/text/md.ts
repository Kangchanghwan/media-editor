import { markdownLanguage } from '@codemirror/lang-markdown'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'

/**
 * 마크다운을 보기 전용 화면으로 그린다. 편집기 색칠에 쓰는 해석기를 그대로 써서 라이브러리를 더하지 않는다.
 * 안전: 요소는 여기 적힌 것만 만들고 내용은 모두 글자로 넣는다(innerHTML 없음). 문서 안 HTML 은 실행하지 않고 글자로 보여 주며, 그림은 불러오지 않는다.
 */
type N = ReturnType<typeof markdownLanguage.parser.parse>['topNode']
interface Ctx { s: string; refs: Map<string, string>; /** 본문에서 실제로 쓴 참조 이름 */ used: Set<string>; depth: number; inLink: boolean; inTable: boolean }
const MAX_DEPTH = 80

const kids = (n: N) => { const out: N[] = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out }
/** 항목이 수십만 개여도 넘치지 않게 하나씩 넣는다 (append(...목록) 은 호출 스택이 넘친다) */
const put = <T extends Node>(e: T, list: Node[]) => { for (const n of list) e.appendChild(n); return e }
/** 줄바꿈 없는 글이 수십만 자면 브라우저가 줄을 나누느라 길이의 제곱으로 느려진다(40만 자 2.6초): 덩어리로 끊어 그린다 */
const LONG = 20000
function pieces(s: string): Node[] {
  if (s.length <= LONG * 2) return [document.createTextNode(s)]
  const out: Node[] = []
  for (let i = 0; i < s.length;) {
    let j = Math.min(s.length, i + LONG)
    const sp = s.lastIndexOf(' ', j)
    if (j < s.length && sp > i + LONG / 2) j = sp + 1
    else if (/[\uD800-\uDBFF]/.test(s[j - 1])) j--
    out.push(h('span', { class: 'md-piece' }, s.slice(i, j))); i = j
  }
  return out
}
const refKey = (s: string) => s.replace(/^\[|\]$/g, '').trim().replace(/\s+/g, ' ').toLowerCase()
export const slug = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')

/** 눌러도 되는 주소만. 웹 주소, 메일, 문서 안 제목(#) 말고는 링크로 만들지 않는다 */
export function safeHref(u: string): string | null {
  const v = u.replace(/^<|>$/g, '').trim()
  if (/^#./.test(v)) return v
  if (/^www\./i.test(v)) return 'https://' + v
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(v)) return 'mailto:' + v
  if (!/^(https?:\/\/|mailto:)/i.test(v)) return null
  try { return new URL(v).href } catch { return null }
}

function link(u: string | null, body: (Node | string)[], x: Ctx): Node[] {
  const href = u && !x.inLink ? safeHref(u) : null
  if (!href) return body.map((b) => (typeof b === 'string' ? document.createTextNode(b) : b))
  const a = document.createElement('a')
  a.append(...body); a.setAttribute('href', href)
  if (href[0] !== '#') { a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = href }
  return [a]
}

/** from~to 사이를 글자와 인라인 서식으로 */
function inline(list: N[], from: number, to: number, x: Ctx): Node[] {
  const out: Node[] = []
  let pos = from, lead = true
  const text = (a: number, b: number) => {
    x.s.slice(a, b).split('\n').forEach((line, i) => {
      if (i) { out.push(document.createElement('br')); lead = true }
      const v = lead ? line.trimStart() : line
      if (v) { out.push(...pieces(v)); lead = false }
    })
  }
  for (const n of list) {
    if (n.from < pos || n.to > to) continue
    text(pos, n.from); pos = n.to
    const before = out.length
    out.push(...one(n, x))
    if (out.length > before) lead = n.name === 'HardBreak'
  }
  text(pos, to)
  while (out[0]?.nodeName === 'BR') out.shift()
  while (out.at(-1)?.nodeName === 'BR') out.pop()
  return out
}
const fill = <T extends HTMLElement>(e: T, n: N, x: Ctx) => put(e, inline(kids(n), n.from, n.to, x))
const wrap = (tag: string, n: N, x: Ctx) => [fill(document.createElement(tag), n, x)]
const entities = new Map<string, string>()
function entity(raw: string) {
  let v = entities.get(raw)
  if (v == null) { v = new DOMParser().parseFromString(raw, 'text/html').documentElement.textContent || raw; entities.set(raw, v) }
  return v
}

function one(n: N, x: Ctx): Node[] {
  const raw = x.s.slice(n.from, n.to), str = (s: string) => [document.createTextNode(s)]
  if (x.depth > MAX_DEPTH) return str(raw)
  x = { ...x, depth: x.depth + 1 }
  switch (n.name) {
    case 'HeaderMark': case 'QuoteMark': case 'EmphasisMark': case 'StrikethroughMark': case 'CodeMark': case 'LinkMark': case 'TaskMarker': case 'Comment': return []
    case 'StrongEmphasis': return wrap('strong', n, x)
    case 'Emphasis': return wrap('em', n, x)
    case 'Strikethrough': return wrap('del', n, x)
    case 'HardBreak': return [document.createElement('br')]
    case 'Escape': return str(raw.slice(1))
    case 'Entity': return str(entity(raw))
    case 'InlineCode': {
      const m = kids(n).filter((c) => c.name === 'CodeMark')
      let v = x.s.slice(m[0].to, m.at(-1)!.from).replace(/\n/g, ' ')
      if (x.inTable) v = v.replaceAll('\\|', '|')
      if (/^ .* $/.test(v) && v.trim()) v = v.slice(1, -1)
      return [h('code', {}, v)]
    }
    case 'ProcessingInstruction': case 'HTMLTag': return /^<br\s*\/?>$/i.test(raw) ? [document.createElement('br')] : [h('span', { class: 'md-html' }, raw)]
    case 'Autolink': case 'URL': { const v = raw.replace(/^<|>$/g, ''); return link(v, [v], x) }
    case 'Link': case 'Image': {
      const c = kids(n), marks = c.filter((k) => k.name === 'LinkMark'), open = marks[0], close = marks[1]
      if (!open || !close) return str(raw)
      const label = c.filter((k) => k.from >= open.to && k.to <= close.from)
      const url = c.find((k) => k.name === 'URL' && k.from >= close.to), lab = c.find((k) => k.name === 'LinkLabel')
      const dest = url ? x.s.slice(url.from, url.to) : x.s[close.to] === '(' ? '' : x.refs.get(refKey(lab && lab.to - lab.from > 2 ? x.s.slice(lab.from, lab.to) : x.s.slice(open.to, close.from)))
      // "[중요] 공지" 처럼 연결할 주소가 없는 대괄호는 그냥 글자다
      if (dest == null) return inline(c.filter((k) => k.name !== 'LinkMark' && k.name !== 'LinkLabel'), n.from, n.to, x)
      if (n.name === 'Link') return link(dest, inline(label, open.to, close.from, { ...x, inLink: true }), x)
      const alt = x.s.slice(open.to, close.from).trim() || dest.split(/[?#]/)[0].split('/').pop() || ''
      return [h('span', { class: 'md-img' }, ...link(/^#/.test(dest) ? null : dest, [[t('mdImage'), alt].filter(Boolean).join(': ')], x))]
    }
    default: return inline(kids(n), n.from, n.to, x) // 이모지 이름, 위·아래 첨자(3~5 같은 범위 표기)는 쓴 글자 그대로
  }
}

const codeText = (n: N, x: Ctx) => kids(n).filter((c) => c.name === 'CodeText').map((c) => x.s.slice(c.from, c.to)).join('')

function table(n: N, x: Ctx): HTMLElement {
  x = { ...x, inTable: true }
  const rowOf = (r: N, tag: string) => {
    const cells: (N | null)[] = []; let cur: N | null = null
    const c = kids(r)
    c.forEach((k, i) => { if (k.name === 'TableCell') cur = k; else if (k.name === 'TableDelimiter' && i > 0) { cells.push(cur); cur = null } })
    if (c.at(-1)?.name === 'TableCell') cells.push(cur)
    if (c[0]?.name === 'TableDelimiter' && c.length === 1) cells.push(null)
    return put(h('tr'), cells.map((k, i) => { const d = h(tag as 'td', { style: align[i] ? 'text-align:' + align[i] : '' }); return k ? fill(d, k, x) : d }))
  }
  const c = kids(n), sep = c.find((k) => k.name === 'TableDelimiter')
  const align = sep ? x.s.slice(sep.from, sep.to).trim().replace(/^\||\|$/g, '').split('|').map((v) => { const s = v.trim(), l = s.startsWith(':'), r = s.endsWith(':'); return l && r ? 'center' : r ? 'right' : '' }) : []
  const head = c.find((k) => k.name === 'TableHeader')
  return h('div', { class: 'md-scroll', tabindex: '0' }, h('table', {}, ...(head ? [h('thead', {}, rowOf(head, 'th'))] : []), put(h('tbody'), c.filter((k) => k.name === 'TableRow').map((r) => rowOf(r, 'td')))))
}

function block(n: N, x: Ctx): Node[] {
  const raw = x.s.slice(n.from, n.to)
  if (x.depth > MAX_DEPTH) return [h('p', {}, raw)]
  x = { ...x, depth: x.depth + 1 }
  const head = /^(?:ATX|Setext)Heading(\d)$/.exec(n.name)
  if (head) {
    const e = fill(document.createElement('h' + head[1]), n, x)
    e.dataset.slug = slug(e.textContent ?? '')
    return [e]
  }
  switch (n.name) {
    case 'Paragraph': return wrap('p', n, x)
    case 'Task': {
      const m = kids(n).find((c) => c.name === 'TaskMarker'), on = !!m && /x/i.test(x.s.slice(m.from, m.to))
      const p = wrap('p', n, x)[0]
      p.prepend(h('span', { class: on ? 'md-check on' : 'md-check', role: 'img', 'aria-label': t(on ? 'mdDone' : 'mdTodo') }))
      return [p]
    }
    case 'BulletList': case 'OrderedList': {
      const items = kids(n).filter((c) => c.name === 'ListItem')
      const e = put(h(n.name === 'BulletList' ? 'ul' : 'ol'), items.map((li) => {
        const c = kids(li)
        return put(h('li', { class: c.some((k) => k.name === 'Task') ? 'md-task' : null }), c.filter((k) => k.name !== 'ListMark').flatMap((k) => block(k, x)))
      }))
      const mark = items[0]?.firstChild, num = mark ? parseInt(x.s.slice(mark.from, mark.to), 10) : 1
      if (n.name === 'OrderedList' && num !== 1 && num >= 0) e.setAttribute('start', String(num))
      return [e]
    }
    case 'Blockquote': return [put(h('blockquote'), kids(n).filter((c) => c.name !== 'QuoteMark').flatMap((c) => block(c, x)))]
    case 'FencedCode': case 'CodeBlock': return [h('pre', { tabindex: '0' }, h('code', {}, codeText(n, x)))]
    case 'HorizontalRule': return [document.createElement('hr')]
    case 'Table': return [table(n, x)]
    // "[비고]: 없음" 도 문법으로는 링크 주소 정의다. 본문에서 링크로 쓴 것만 숨기고 나머지는 글자로 보여 준다
    case 'LinkReference': {
      const c = kids(n), l = c.find((k) => k.name === 'LinkLabel'), key = l ? refKey(x.s.slice(l.from, l.to)) : ''
      return x.used.has(key) && x.refs.has(key) ? [] : [put(h('p'), inline(c.filter((k) => k.name === 'URL' && safeHref(x.s.slice(k.from, k.to))), n.from, n.to, x))]
    }
    case 'HTMLBlock': case 'ProcessingInstructionBlock': return [h('pre', { class: 'md-html' }, raw)]
    case 'CommentBlock': case 'QuoteMark': return []
    default: return wrap('p', n, x)
  }
}

/** 맨 위 묶음마다 data-from(글자 위치)을 달아, 글자 화면과 보던 자리를 맞춘다 */
export function renderMd(src: string): HTMLElement {
  const s = src.replace(/\r\n?/g, '\n')
  const doc = h('div', { class: 'md-doc' })
  // 맨 앞 --- … --- 는 문서 정보(제목·태그)다. 그대로 해석하면 큰 제목으로 보인다
  const fm = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(s), start = fm && /^[\w-]+[ \t]*:/m.test(fm[1]) ? fm[0].length : 0
  if (start) { const p = h('pre', { class: 'md-meta' }, fm![1]); p.dataset.from = '0'; doc.append(p) }
  const body = s.slice(start), top = markdownLanguage.parser.parse(body).topNode
  const refs = new Map<string, string>(), used = new Set<string>()
  top.cursor().iterate((n) => {
    if (n.name === 'Link' || n.name === 'Image') { // 갈 수 있는 이름을 모두 적어 둔다: [글][이름], [이름][], [이름]
      for (const m of body.slice(n.from, n.to).matchAll(/\[([^[\]]*)\]/g)) used.add(refKey(m[1]))
      return
    }
    if (n.name !== 'LinkReference') return
    const c = kids(n.node), l = c.find((k) => k.name === 'LinkLabel'), u = c.find((k) => k.name === 'URL')
    if (l && u) { const key = refKey(body.slice(l.from, l.to)), to = body.slice(u.from, u.to); if (!refs.has(key) && safeHref(to)) refs.set(key, to) }
  })
  const x: Ctx = { s: body, refs, used, depth: 0, inLink: false, inTable: false }
  for (const n of kids(top)) for (const e of block(n, x)) { (e as HTMLElement).dataset.from = String(n.from + start); doc.append(e) }
  if (!doc.childNodes.length) doc.append(h('p', { class: 'muted' }, t('mdEmpty')))
  const el = h('div', { class: 'md-view', tabindex: '0', role: 'document', 'aria-label': t('mdFormat') }, doc)
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a'), href = a?.getAttribute('href')
    if (!href || href[0] !== '#') return
    e.preventDefault()
    let want = href.slice(1); try { want = decodeURIComponent(want) } catch { /* 쓴 그대로 */ }
    ;[...doc.querySelectorAll<HTMLElement>('[data-slug]')].find((k) => k.dataset.slug === want.toLowerCase())?.scrollIntoView({ block: 'start' })
  })
  return el
}
