import { BridgeError } from '../lib/bridge'
import { h, fmtBytes } from '../lib/dom'
import { t } from '../lib/i18n'
import { fullQuad, moveItem, remapIndex, type PageMode, type Quad } from '../lib/pdfLayout'
import { sniffImage, MIME } from '../lib/sniff'
import type { PhotoSession } from '../photo/session'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { segment, toggle } from '../ui/widgets'

interface Page { id: number; name: string; src: HTMLCanvasElement; flat: HTMLCanvasElement | null; quad: Quad | null }
interface PdfState { pages: Page[]; baseVersion: number; seq: number; selected: number; auto: boolean; mode: PageMode }
const states = new WeakMap<PhotoSession, PdfState>()

function clone(c: HTMLCanvasElement) {
  const o = document.createElement('canvas')
  o.width = c.width; o.height = c.height
  o.getContext('2d')!.drawImage(c, 0, 0)
  return o
}

function stateFor(session: PhotoSession): PdfState {
  let st = states.get(session)
  if (!st) {
    st = { pages: [{ id: 1, name: session.name, src: clone(session.canvas), flat: null, quad: null }], baseVersion: session.version, seq: 1, selected: 0, auto: true, mode: 'fit' }
    states.set(session, st)
  } else if (st.baseVersion !== session.version) {
    // 앞 탭에서 사진이 바뀌었으면 1쪽을 새로 가져온다 (펴기 결과와 모서리는 버린다)
    const first = st.pages.find((p) => p.id === 1)
    if (first) { first.src = clone(session.canvas); first.flat = null; first.quad = null }
    st.baseVersion = session.version
  }
  return st
}

export function mount({ session, preview, panel, host, setExporter, refresh, shell }: TabCtx) {
  const st = stateFor(session)
  const shown = (p: Page) => (st.auto && p.flat ? p.flat : p.src)
  const view = h('canvas') as HTMLCanvasElement
  const overlay = h('div', { class: 'overlay', style: 'pointer-events:none' })
  session.canvas.style.display = 'none'
  preview.style.padding = '30px'
  shell.zoomEnabled(false)
  preview.append(view, overlay)
  const pagesEl = h('div', { class: 'pages' })
  shell.strip.hidden = false
  shell.strip.append(pagesEl)
  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true }) as HTMLInputElement
  const optsEl = h('div', { class: 'sect' })
  panel.append(optsEl, fileInput)
  let alive = true
  let est: number | undefined
  let working = 0
  let size: number | null = null

  const cur = () => st.pages[st.selected]
  function busy(d: number) { working += d; shell.busy(working > 0) }

  // ---- 모서리 보정
  async function ensureQuad(p: Page) {
    if (p.quad) return
    const scan = await import('../photo/scan')
    const q = await scan.detectCorners(p.src)
    if (!q && alive) host.toast(t('pdfFailedUseOriginal'))
    p.quad = q ?? fullQuad(p.src.width, p.src.height)
  }
  async function flatten(p: Page) {
    if (!st.auto) return
    busy(1)
    try {
      await ensureQuad(p)
      if (alive && cur() === p) layoutOverlay()
      const scan = await import('../photo/scan')
      p.flat = await scan.flatten(p.src, p.quad!)
    } finally { busy(-1) }
    if (!alive) return
    renderPages(); drawView(); changed()
  }

  function drawView() {
    const p = cur()
    if (!p) return
    const c = p.src
    view.width = c.width; view.height = c.height
    view.getContext('2d')!.drawImage(c, 0, 0)
    shell.setZoomTarget(view, c.width, c.height)
    layoutOverlay()
  }
  function layoutOverlay() {
    const pr = preview.getBoundingClientRect(), vr = view.getBoundingClientRect()
    Object.assign(overlay.style, { left: vr.left - pr.left + preview.scrollLeft + 'px', top: vr.top - pr.top + preview.scrollTop + 'px', width: vr.width + 'px', height: vr.height + 'px', right: 'auto', bottom: 'auto' })
    overlay.replaceChildren()
    const p = cur()
    if (!p || !st.auto || !p.quad) return
    const s = view.width / (vr.width || 1)
    const q = p.quad
    const pts: (keyof Quad)[] = ['tl', 'tr', 'br', 'bl']
    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('width', String(vr.width)); svg.setAttribute('height', String(vr.height))
    svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'
    const poly = document.createElementNS(svgNS, 'polygon')
    poly.setAttribute('points', pts.map((k) => `${q[k].x / s},${q[k].y / s}`).join(' '))
    poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4c8dff'); poly.setAttribute('stroke-width', '2')
    svg.append(poly)
    overlay.append(svg)
    for (const k of pts) {
      const handle = h('div', { class: 'handle', style: `left:${q[k].x / s - 14}px;top:${q[k].y / s - 14}px` })
      handle.addEventListener('pointerdown', (e) => { handle.setPointerCapture(e.pointerId) })
      handle.addEventListener('pointermove', (e) => {
        if (!handle.hasPointerCapture(e.pointerId)) return
        const r = view.getBoundingClientRect()
        q[k] = { x: Math.min(view.width, Math.max(0, (e.clientX - r.left) * s)), y: Math.min(view.height, Math.max(0, (e.clientY - r.top) * s)) }
        layoutOverlay()
      })
      handle.addEventListener('pointerup', () => { void flatten(p) })
      overlay.append(handle)
    }
  }
  const ro = new ResizeObserver(layoutOverlay)
  ro.observe(preview); ro.observe(view)

  // ---- 쪽 띠
  let dragFrom = -1
  function thumb(p: Page) {
    const c = shown(p)
    const k = 72 / Math.max(1, c.height)
    const tc = document.createElement('canvas')
    tc.width = Math.max(1, Math.round(c.width * k)); tc.height = 72
    tc.getContext('2d')!.drawImage(c, 0, 0, tc.width, tc.height)
    return tc
  }
  function select(i: number) {
    st.selected = i
    drawView(); renderPages()
    const p = cur()
    if (st.auto && p && !p.quad) void flatten(p)
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= st.pages.length) return
    st.pages = moveItem(st.pages, from, to)
    st.selected = remapIndex(st.selected, from, to)
    renderPages(); changed()
  }
  function renderPages() {
    pagesEl.replaceChildren(
      ...st.pages.map((p, i) => {
        const tile = h('div', { class: 'page-tile', draggable: true, 'aria-current': String(i === st.selected), onclick: () => select(i) },
          thumb(p), h('span', { class: 'no' }, String(i + 1)),
          st.pages.length > 1 ? h('button', { class: 'del', 'aria-label': t('pdfRemove'), title: t('pdfRemove'), onclick: (e: Event) => { e.stopPropagation(); st.pages.splice(i, 1); st.selected = Math.min(st.selected, st.pages.length - 1); drawView(); renderPages(); changed() } }, icon('x', 12)) : null)
        tile.addEventListener('dragstart', (e) => { dragFrom = i; e.dataTransfer?.setData('text/plain', String(i)) })
        tile.addEventListener('dragover', (e) => { e.preventDefault(); tile.classList.add('drag-over') })
        tile.addEventListener('dragleave', () => tile.classList.remove('drag-over'))
        tile.addEventListener('drop', (e) => { e.preventDefault(); tile.classList.remove('drag-over'); if (dragFrom >= 0) move(dragFrom, i); dragFrom = -1 })
        return tile
      }),
      h('button', { class: 'page-add', onclick: () => fileInput.click() }, icon('plus', 18), t('pdfAddTile')),
    )
  }

  async function addFiles(files: FileList) {
    const added: Page[] = []
    for (const f of [...files]) {
      const buf = new Uint8Array(await f.arrayBuffer())
      const kind = sniffImage(buf)
      if (kind === 'heic' || kind === 'unknown') { host.toast(`${f.name}: ${t('unsupportedFormat')}`); continue }
      try {
        const bmp = await createImageBitmap(new Blob([buf], { type: MIME[kind] }))
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
        c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close?.()
        const p: Page = { id: ++st.seq, name: f.name, src: c, flat: null, quad: null }
        st.pages.push(p); added.push(p)
      } catch { host.toast(`${f.name}: ${t('decodeFailed')}`) }
    }
    if (!added.length) return
    st.selected = st.pages.length - 1
    drawView(); renderPages(); changed()
    if (st.auto) for (const p of added) await flatten(p)
  }
  fileInput.addEventListener('change', () => { if (fileInput.files?.length) void addFiles(fileInput.files); fileInput.value = '' })

  // ---- 패널·요약
  function renderOpts() {
    optsEl.replaceChildren(
      toggle(t('pdfAuto'), st.auto, (v) => { st.auto = v; drawView(); renderPages(); changed(); if (v && cur() && !cur().flat) void flatten(cur()) }),
      h('div', { class: 'sect' }, h('div', { class: 'sect-label' }, t('pdfPageSize')),
        segment<PageMode>([['fit', t('pdfSizeOriginal')], ['a4', t('pdfSizeA4')]], st.mode, (m) => { st.mode = m; renderOpts(); changed() })),
    )
  }
  function renderSummary() {
    shell.setSummary(t('pdfSummary', { n: st.pages.length, size: size == null ? '…' : fmtBytes(size) }))
  }
  function changed() {
    session.pdfDirty = st.pages.length > 1 || (st.auto && st.pages.some((p) => p.flat))
    session.changed(); refresh()
    size = null; renderSummary()
    clearTimeout(est)
    est = window.setTimeout(async () => {
      try {
        const { buildPdf } = await import('../photo/pdf')
        const bytes = await buildPdf(st.pages.map(shown), 0.88, st.mode)
        if (alive) { size = bytes.byteLength; renderSummary() }
      } catch { /* 요약만 비운다 */ }
    }, 600)
  }

  setExporter(async () => {
    if (!st.pages.length) throw new BridgeError('EMPTY', t('empty'))
    if (st.auto) for (const p of st.pages) if (!p.flat) await flatten(p)
    const { buildPdf } = await import('../photo/pdf')
    const bytes = await buildPdf(st.pages.map(shown), 0.88, st.mode)
    const base = session.name.replace(/\.[^.]+$/, '') || 'document'
    return { bytes, ext: 'pdf', mime: 'application/pdf', name: `${base}.pdf` }
  })

  drawView(); renderPages(); renderOpts(); changed()
  if (st.auto && cur() && !cur().flat) void flatten(cur())
  return () => {
    alive = false
    clearTimeout(est)
    ro.disconnect()
    setExporter(null)
    view.remove(); overlay.remove()
    preview.style.padding = ''
    shell.zoomEnabled(true)
    session.canvas.style.display = ''
  }
}
