import { BridgeError } from '../lib/bridge'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { fullQuad, moveItem, type Quad } from '../lib/pdfLayout'
import { sniffImage, MIME } from '../lib/sniff'
import type { PhotoSession } from '../photo/session'
import type { TabCtx } from '../tools/photo'

interface Page { id: number; name: string; src: HTMLCanvasElement; flat: HTMLCanvasElement | null }
interface PdfState { pages: Page[]; baseVersion: number; seq: number; selected: number }
const states = new WeakMap<PhotoSession, PdfState>()

function clone(c: HTMLCanvasElement) {
  const o = document.createElement('canvas')
  o.width = c.width; o.height = c.height
  o.getContext('2d')!.drawImage(c, 0, 0)
  return o
}
const shown = (p: Page) => p.flat ?? p.src

function stateFor(session: PhotoSession): PdfState {
  let st = states.get(session)
  if (!st) {
    st = { pages: [{ id: 1, name: session.name, src: clone(session.canvas), flat: null }], baseVersion: session.version, seq: 1, selected: 0 }
    states.set(session, st)
  } else if (st.baseVersion !== session.version) {
    // 앞 탭에서 사진이 바뀌었으면 1쪽을 새로 가져온다 (펴기 결과는 버린다)
    const first = st.pages.find((p) => p.id === 1)
    if (first) { first.src = clone(session.canvas); first.flat = null }
    st.baseVersion = session.version
  }
  return st
}

export function mount({ session, preview, panel, host, setExporter, refresh }: TabCtx) {
  const st = stateFor(session)
  const view = h('canvas', { style: 'max-width:100%;max-height:100%' }) as HTMLCanvasElement
  const overlay = h('div', { class: 'overlay', style: 'pointer-events:none' })
  session.canvas.style.display = 'none'
  preview.append(view, overlay)
  const list = h('div', { class: 'row', style: 'overflow-x:auto;flex-wrap:nowrap;align-items:stretch' })
  const msg = h('div', { class: 'muted' })
  const actions = h('div', { class: 'row' })
  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true }) as HTMLInputElement
  let editing: { quad: Quad } | null = null
  let alive = true

  const cur = () => st.pages[st.selected]

  function drawView() {
    const p = cur()
    if (!p) return
    const c = shown(p)
    view.width = c.width; view.height = c.height
    view.getContext('2d')!.drawImage(c, 0, 0)
    layoutOverlay()
  }

  // ---- 모서리 편집 (끌어서 조정)
  function layoutOverlay() {
    const pr = preview.getBoundingClientRect(), vr = view.getBoundingClientRect()
    Object.assign(overlay.style, { left: vr.left - pr.left + 'px', top: vr.top - pr.top + 'px', width: vr.width + 'px', height: vr.height + 'px', inset: 'auto', right: 'auto', bottom: 'auto' })
    overlay.replaceChildren()
    if (!editing) return
    const s = view.width / (vr.width || 1)
    const q = editing.quad
    const pts: (keyof Quad)[] = ['tl', 'tr', 'br', 'bl']
    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('width', String(vr.width)); svg.setAttribute('height', String(vr.height))
    svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'
    const poly = document.createElementNS(svgNS, 'polygon')
    poly.setAttribute('points', pts.map((k) => `${q[k].x / s},${q[k].y / s}`).join(' '))
    poly.setAttribute('fill', 'rgba(76,141,255,.15)'); poly.setAttribute('stroke', '#4c8dff'); poly.setAttribute('stroke-width', '2')
    svg.append(poly)
    overlay.append(svg)
    for (const k of pts) {
      const handle = h('div', { style: `position:absolute;left:${q[k].x / s - 14}px;top:${q[k].y / s - 14}px;width:28px;height:28px;border-radius:50%;background:rgba(76,141,255,.5);border:2px solid #fff;pointer-events:auto;touch-action:none;cursor:grab` })
      handle.addEventListener('pointerdown', (e) => { handle.setPointerCapture(e.pointerId) })
      handle.addEventListener('pointermove', (e) => {
        if (!handle.hasPointerCapture(e.pointerId)) return
        const r = view.getBoundingClientRect()
        q[k] = { x: Math.min(view.width, Math.max(0, (e.clientX - r.left) * s)), y: Math.min(view.height, Math.max(0, (e.clientY - r.top) * s)) }
        layoutOverlay()
      })
      overlay.append(handle)
    }
  }
  const ro = new ResizeObserver(layoutOverlay)
  ro.observe(preview)

  // ---- 동작
  async function startFlatten() {
    const p = cur()
    if (!p) return
    msg.textContent = t('working')
    const scan = await import('../photo/scan')
    const q = await scan.detectCorners(p.src)
    if (!alive) return
    if (!q) host.toast(t('pdfFailedUseOriginal'))
    editing = { quad: q ?? fullQuad(p.src.width, p.src.height) }
    // 모서리 편집은 원본 위에서 한다
    p.flat = null
    drawView(); renderActions()
    msg.textContent = t('pdfCornersHint')
  }
  async function applyCorners() {
    const p = cur()
    if (!p || !editing) return
    const scan = await import('../photo/scan')
    const out = await scan.flatten(p.src, editing.quad)
    editing = null
    if (out) p.flat = out
    else host.toast(t('pdfFailedUseOriginal'))
    msg.textContent = ''
    drawView(); renderList(); renderActions(); changed()
  }
  async function flattenAll() {
    msg.textContent = t('working')
    const scan = await import('../photo/scan')
    for (const p of st.pages) {
      const q = await scan.detectCorners(p.src)
      const out = q ? await scan.flatten(p.src, q) : null
      p.flat = out
    }
    msg.textContent = ''
    drawView(); renderList(); changed()
  }
  async function addFiles(files: FileList) {
    for (const f of [...files]) {
      const buf = new Uint8Array(await f.arrayBuffer())
      const kind = sniffImage(buf)
      if (kind === 'heic' || kind === 'unknown') { host.toast(`${f.name}: ${t('unsupportedFormat')}`); continue }
      try {
        const bmp = await createImageBitmap(new Blob([buf], { type: MIME[kind] }))
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
        c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close?.()
        st.pages.push({ id: ++st.seq, name: f.name, src: c, flat: null })
      } catch { host.toast(`${f.name}: ${t('decodeFailed')}`) }
    }
    st.selected = st.pages.length - 1
    editing = null
    drawView(); renderList(); renderActions(); changed()
  }
  function changed() {
    session.pdfDirty = st.pages.length > 1 || st.pages.some((p) => p.flat)
    session.changed(); refresh()
  }

  function thumb(p: Page) {
    const c = shown(p)
    const k = 72 / Math.max(c.width, c.height)
    const tc = document.createElement('canvas')
    tc.width = Math.max(1, Math.round(c.width * k)); tc.height = Math.max(1, Math.round(c.height * k))
    tc.getContext('2d')!.drawImage(c, 0, 0, tc.width, tc.height)
    return tc
  }
  function renderList() {
    list.replaceChildren(
      ...st.pages.map((p, i) =>
        h('div', { style: `flex:none;display:flex;flex-direction:column;gap:4px;align-items:center;padding:6px;border:2px solid ${i === st.selected ? 'var(--accent)' : 'var(--border)'};border-radius:8px` },
          h('div', { style: 'height:72px;display:flex;align-items:center;cursor:pointer', onclick: () => { st.selected = i; editing = null; drawView(); renderList(); renderActions() } }, thumb(p)),
          h('div', { class: 'muted', style: 'font-size:11px' }, `${i + 1}`),
          h('div', { class: 'row', style: 'gap:2px;flex-wrap:nowrap' },
            h('button', { style: 'padding:0 6px;min-height:26px', disabled: i === 0, 'aria-label': t('pdfUp'), onclick: () => { st.pages = moveItem(st.pages, i, i - 1); if (st.selected === i) st.selected = i - 1; renderList(); changed() } }, '◀'),
            h('button', { style: 'padding:0 6px;min-height:26px', disabled: i === st.pages.length - 1, 'aria-label': t('pdfDown'), onclick: () => { st.pages = moveItem(st.pages, i, i + 1); if (st.selected === i) st.selected = i + 1; renderList(); changed() } }, '▶'),
            h('button', { style: 'padding:0 6px;min-height:26px', disabled: st.pages.length === 1, 'aria-label': t('pdfRemove'), title: t('pdfRemove'), onclick: () => { st.pages.splice(i, 1); st.selected = Math.min(st.selected, st.pages.length - 1); editing = null; drawView(); renderList(); renderActions(); changed() } }, '×'),
          ),
        ),
      ),
    )
  }
  function renderActions() {
    actions.replaceChildren(
      h('button', { onclick: () => fileInput.click() }, t('pdfAdd')),
      editing
        ? h('button', { class: 'primary', onclick: applyCorners }, t('pdfApplyCorners'))
        : h('button', { onclick: startFlatten }, t('pdfFlatten')),
      h('button', { onclick: flattenAll, disabled: !!editing }, t('pdfFlattenAll')),
      h('span', { class: 'muted' }, t('pdfPages', { n: st.pages.length })),
    )
  }
  fileInput.addEventListener('change', () => { if (fileInput.files?.length) void addFiles(fileInput.files); fileInput.value = '' })

  setExporter(async () => {
    if (editing) await applyCorners()
    const { buildPdf } = await import('../photo/pdf')
    if (!st.pages.length) throw new BridgeError('EMPTY', t('empty'))
    const bytes = await buildPdf(st.pages.map(shown))
    const base = session.name.replace(/\.[^.]+$/, '') || 'document'
    return { bytes, ext: 'pdf', mime: 'application/pdf', name: `${base}.pdf` }
  })

  drawView(); renderList(); renderActions()
  panel.append(list, actions, msg, fileInput)
  return () => {
    alive = false
    ro.disconnect()
    setExporter(null)
    view.remove(); overlay.remove()
    session.canvas.style.display = ''
  }
}
