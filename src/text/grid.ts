import { colName, parseCsv, type Csv, type Row } from '../lib/csv'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'

const RH = 32, HEAD = 30, NUM = 52
type Change = { undo(): void; redo(): void; at: [number, number] }
export interface Grid { el: HTMLElement; csv: Csv; canUndo(): boolean; canRedo(): boolean; undo(): void; redo(): void; flush(): void; focus(): void; act(a: 'rowAdd' | 'rowDel' | 'colAdd' | 'colDel'): void; destroy(): void }

/** CSV 표. 보이는 줄만 그려 수만 줄도 가볍다. 입력칸 하나가 고른 칸 위를 따라다녀 바로 타자를 치면 써진다 */
export function createGrid(csv: Csv, onChange: () => void): Grid {
  const { rows } = csv
  if (!rows.length) rows.push({ cells: [''], raw: null, eol: '' })
  let cols = 1
  for (const r of rows) cols = Math.max(cols, r.cells.length)
  const widths: number[] = []
  const ruler = document.createElement('canvas').getContext('2d')!
  function measure() {
    widths.length = 0
    const m = ruler
    m.font = `${matchMedia('(max-width: 767px)').matches ? 16 : 14}px system-ui, sans-serif` // style.css 의 .grid 글자 크기와 같게
    for (let c = 0; c < cols; c++) {
      let w = 64
      for (let r = 0; r < Math.min(rows.length, 200); r++) { const v = rows[r].cells[c]; if (v) w = Math.max(w, m.measureText(v.length > 60 ? v.slice(0, 60) : v).width + 24) }
      widths.push(Math.min(320, Math.ceil(w)))
    }
  }
  measure()
  let r = 0, c = 0, typing = false
  const done: Change[] = [], undone: Change[] = []

  const inner = h('div', { class: 'grid-inner' })
  const head = h('div', { class: 'grid-head' })
  const win = h('div', { class: 'grid-win' })
  const input = h('textarea', { class: 'grid-input', rows: 1, spellcheck: false, 'aria-label': t('csvCell') }) as HTMLTextAreaElement
  inner.append(head, win, input)
  input.value = rows[0].cells[0] ?? ''
  const el = h('div', { class: 'grid', tabindex: '-1' }, inner)
  const left = (i: number) => { let x = NUM; for (let k = 0; k < i; k++) x += widths[k]; return x }

  let from = -1, colsShown = ''
  function draw(force = false) {
    const total = left(cols)
    inner.style.width = total + 'px'; inner.style.height = HEAD + rows.length * RH + 'px'
    const vis = Math.ceil((el.clientHeight || 800) / RH) + 12
    const f = Math.max(0, Math.min(rows.length - vis, Math.floor(el.scrollTop / RH) - 6))
    // 열이 아주 많으면 보이는 열만 그린다
    let c0 = 0, c1 = cols
    if (cols > 40) {
      let x = NUM
      while (c0 < cols - 1 && x + widths[c0] < el.scrollLeft) x += widths[c0++]
      c1 = c0; while (c1 < cols && x < el.scrollLeft + (el.clientWidth || 1200)) x += widths[c1++]
      c1 = Math.min(cols, c1 + 1)
    }
    const key = `${c0}-${c1}`
    if (!force && f === from && key === colsShown) return
    from = f; colsShown = key
    const pad = left(c0) - NUM
    const cell = (cls: string, w: number, txt: string) => { const d = document.createElement('div'); d.className = cls; d.style.width = w + 'px'; d.textContent = txt; return d }
    const spacer = () => cell('gs', pad, '')
    head.replaceChildren(cell('gn', NUM, ''), spacer(), ...range(c0, c1).map((i) => { const d = cell('gh', widths[i], colName(i)); if (i === c) d.classList.add('on'); return d }))
    win.style.top = HEAD + f * RH + 'px'
    win.replaceChildren(...range(f, Math.min(rows.length, f + vis)).map((i) => {
      const line = document.createElement('div')
      line.className = 'gr'; line.dataset.r = String(i)
      const num = cell('gn', NUM, String(i + 1)); if (i === r) num.classList.add('on')
      line.append(num, spacer(), ...range(c0, c1).map((k) => { const d = cell('gc', widths[k], (rows[i].cells[k] ?? '').replace(/\r?\n/g, ' ⏎ ')); d.dataset.c = String(k); return d }))
      return line
    }))
  }
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)

  function place(scroll = true) {
    const x = left(c), y = HEAD + r * RH
    Object.assign(input.style, { left: x + 'px', top: y + 'px', width: widths[c] + 'px', height: RH + 'px' })
    if (scroll) {
      if (y - HEAD < el.scrollTop) el.scrollTop = y - HEAD
      else if (y + RH > el.scrollTop + el.clientHeight) el.scrollTop = y + RH - el.clientHeight + 2
      if (x - NUM < el.scrollLeft) el.scrollLeft = x - NUM
      else if (x + widths[c] > el.scrollLeft + el.clientWidth) el.scrollLeft = x + widths[c] - el.clientWidth + 2
    }
  }
  function grow() { // 긴 글·여러 줄이면 입력칸을 넓힌다
    ruler.font = getComputedStyle(input).font
    const need = Math.max(...input.value.split('\n').map((s) => ruler.measureText(s).width)) + 24
    input.style.width = Math.max(widths[c], Math.min(420, need)) + 'px'; input.style.height = RH + 'px'
    if (input.scrollHeight > RH) input.style.height = Math.min(200, input.scrollHeight + 4) + 'px'
  }
  function go(nr: number, nc: number) {
    flush()
    r = Math.max(0, Math.min(rows.length - 1, nr)); c = Math.max(0, Math.min(cols - 1, nc))
    typing = false; input.value = rows[r].cells[c] ?? ''
    place(); draw(true); input.classList.remove('typing')
    input.focus({ preventScroll: true }); input.select()
  }
  function edit() { typing = true; input.classList.add('typing'); grow(); const n = input.value.length; input.setSelectionRange(n, n) }

  function push(ch: Change) { ch.redo(); done.push(ch); undone.length = 0; after(ch) }
  function after(ch: Change) { typing = false; cols = Math.max(1, cols); r = ch.at[0]; c = ch.at[1]; go(r, c); onChange() }
  /** 줄을 통째로 바꿔 끼우면 되돌릴 때 원래 글자(raw)까지 돌아온다 */
  function setCells(list: { r: number; c: number; v: string }[], at: [number, number]) {
    const byRow = new Map<number, Row>()
    for (const { r: i, c: k, v } of list) {
      if ((rows[i].cells[k] ?? '') === v) continue
      const row = byRow.get(i) ?? { cells: [...rows[i].cells], raw: null, eol: rows[i].eol }
      while (row.cells.length <= k) row.cells.push('')
      row.cells[k] = v; byRow.set(i, row)
    }
    if (!byRow.size) return
    const old = new Map([...byRow.keys()].map((i) => [i, rows[i]]))
    push({ at, redo: () => byRow.forEach((v, i) => { rows[i] = v }), undo: () => old.forEach((v, i) => { rows[i] = v }) })
  }
  function flush() {
    const v = input.value
    if (!typing) return // 사람이 친 것만 옮긴다
    typing = false
    const was = rows[r].cells[c] ?? ''
    if (v !== was.replace(/\r\n?/g, '\n')) { // 입력칸은 줄바꿈을 \n 으로 바꿔 준다
      const at: [number, number] = [r, c], old = rows[r], nw: Row = { cells: [...old.cells], raw: null, eol: old.eol }
      while (nw.cells.length <= c) nw.cells.push('')
      nw.cells[c] = was.includes('\r\n') ? v.replaceAll('\n', '\r\n') : v
      rows[r] = nw
      done.push({ at, redo: () => { rows[at[0]] = nw }, undo: () => { rows[at[0]] = old } }); undone.length = 0
      onChange()
    }
  }

  input.addEventListener('input', () => { if (!typing) { typing = true; input.classList.add('typing') } grow(); onChange() })
  input.addEventListener('dblclick', edit)
  input.addEventListener('pointerdown', () => { if (document.activeElement === input && !typing) setTimeout(edit) })
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return // 한글 조합이 끝난 뒤에 움직인다
    const mv = (dr: number, dc: number) => { e.preventDefault(); go(r + dr, c + dc) }
    if (e.key === 'Enter') { if (e.altKey) { e.preventDefault(); typing = true; input.setRangeText('\n', input.selectionStart, input.selectionEnd, 'end'); grow(); return } return mv(e.shiftKey ? -1 : 1, 0) }
    if (e.key === 'Tab') return mv(0, e.shiftKey ? -1 : 1)
    if (e.key === 'F2') { e.preventDefault(); return edit() }
    if (e.key === 'Escape' && typing) { e.preventDefault(); e.stopPropagation(); typing = false; input.value = rows[r].cells[c] ?? ''; go(r, c); return }
    if (typing) return
    if (e.key === 'ArrowUp') mv(-1, 0)
    else if (e.key === 'ArrowDown') mv(1, 0)
    else if (e.key === 'ArrowLeft') mv(0, -1)
    else if (e.key === 'ArrowRight') mv(0, 1)
    else if (e.key === 'PageDown') mv(Math.floor(el.clientHeight / RH) - 1, 0)
    else if (e.key === 'PageUp') mv(1 - Math.floor(el.clientHeight / RH), 0)
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setCells([{ r, c, v: '' }], [r, c]) }
  })
  // 엑셀·구글 시트에서 복사한 여러 칸은 여러 칸에 나눠 붙인다
  input.addEventListener('paste', (e) => {
    const s = e.clipboardData?.getData('text/plain') ?? ''
    if (typing || !/[\t\n]/.test(s.replace(/\r?\n$/, ''))) return
    e.preventDefault()
    const grid = parseCsv(s, '\t').rows.map((x) => x.cells)
    const needR = r + grid.length - rows.length, w = c + Math.max(...grid.map((g) => g.length)), oldCols = cols, at: [number, number] = [r, c]
    const cells = grid.flatMap((g, i) => g.map((v, k) => ({ r: at[0] + i, c: at[1] + k, v })))
    const before = [...rows]
    const next = [...rows]
    if (needR > 0) { fixTail(next); for (let i = 0; i < needR; i++) next.push(blank()) }
    for (const x of cells) { const o = next[x.r]; const n = o === before[x.r] || !o ? { cells: [...(o?.cells ?? [])], raw: null, eol: o?.eol ?? '' } : o; while (n.cells.length <= x.c) n.cells.push(''); n.cells[x.c] = x.v; next[x.r] = n }
    push({ at, redo: () => { swap(next); cols = Math.max(cols, w); measure() }, undo: () => { swap(before); cols = oldCols; measure() } })
  })
  const swap = (list: Row[]) => { rows.length = 0; for (const x of list) rows.push(x) }
  const blank = (): Row => ({ cells: Array(cols).fill(''), raw: null, eol: csv.eol })
  /** 파일 끝에 줄바꿈이 없던 마지막 줄 뒤에 줄을 더할 때 */
  const fixTail = (list: Row[]) => { const e = list.at(-1); if (e && !e.eol) list[list.length - 1] = { ...e, eol: csv.eol } }

  el.addEventListener('pointerdown', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.gc')
    if (!cell) return
    if (e.pointerType === 'touch') return // 손가락은 밀어서 볼 수도 있으니 떼었을 때(click) 고른다
    e.preventDefault()
    go(Number(cell.parentElement!.dataset.r), Number(cell.dataset.c))
  })
  el.addEventListener('click', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.gc')
    if (cell && (e as PointerEvent).pointerType === 'touch') go(Number(cell.parentElement!.dataset.r), Number(cell.dataset.c))
  })
  let raf = 0
  el.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw()) }, { passive: true })
  const ro = new ResizeObserver(() => draw(true))
  ro.observe(el)

  function act(a: 'rowAdd' | 'rowDel' | 'colAdd' | 'colDel') {
    flush()
    const before = [...rows], oldCols = cols
    if (a === 'rowAdd') {
      const next = [...rows], keepTail = !rows.at(-1)!.eol && r === rows.length - 1
      if (keepTail) fixTail(next)
      next.splice(r + 1, 0, { ...blank(), eol: keepTail ? '' : csv.eol })
      push({ at: [r + 1, c], redo: () => swap(next), undo: () => swap(before) })
    } else if (a === 'rowDel') {
      const next = rows.length > 1 ? rows.filter((_, i) => i !== r) : [{ ...blank(), raw: '', eol: '' }]
      push({ at: [Math.min(r, next.length - 1), c], redo: () => swap(next), undo: () => swap(before) })
    } else {
      const add = a === 'colAdd'
      if (!add && cols <= 1) return
      const next = rows.map((x) => { if (x.raw === '' || x.cells.length <= c) return x; const cells = [...x.cells]; add ? cells.splice(c + 1, 0, '') : cells.splice(c, 1); return { cells, raw: null, eol: x.eol } })
      push({ at: [r, add ? c + 1 : Math.min(c, cols - 2)], redo: () => { swap(next); cols = oldCols + (add ? 1 : -1); measure() }, undo: () => { swap(before); cols = oldCols; measure() } })
    }
  }
  requestAnimationFrame(() => { draw(true); place(false) })
  return {
    el, csv, act, flush,
    canUndo: () => done.length > 0, canRedo: () => undone.length > 0,
    undo() { flush(); const x = done.pop(); if (!x) return; x.undo(); undone.push(x); input.value = rows[Math.min(x.at[0], rows.length - 1)]?.cells[x.at[1]] ?? ''; r = Math.min(x.at[0], rows.length - 1); c = Math.min(x.at[1], cols - 1); after({ ...x, at: [r, c] }) },
    redo() { const x = undone.pop(); if (!x) return; x.redo(); done.push(x); r = Math.min(x.at[0], rows.length - 1); c = Math.min(x.at[1], cols - 1); input.value = rows[r].cells[c] ?? ''; after({ ...x, at: [r, c] }) },
    focus: () => go(r, c),
    destroy: () => ro.disconnect(),
  }
}
