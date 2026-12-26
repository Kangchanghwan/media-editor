import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { cleanMask, cutPixels, insideMask, maskAlpha } from '../lib/maskMath'
import { followCanvas } from '../photo/follow'
import { cancelSam, loadSam, samAgreed, type Prompt } from '../photo/sam'
import { SAM_DOWNLOAD_MB } from '../photo/samManifest'
import type { TabCtx } from '../tools/photo'
import { actionButton, consentCard, primaryButton, progressBlock, textButton } from '../ui/widgets'

/** 물건에 네모를 그리면 테두리를 찾아 준다. 그 물건만 남기거나 그 물건만 지운다 */
export function mount({ session, preview, panel, shell, host }: TabCtx) {
  type Phase = 'consent' | 'loading' | 'preparing' | 'ready' | 'error'
  let phase: Phase = samAgreed() ? 'loading' : 'consent'
  let alive = true
  let err = ''
  let k = 1
  let prompt: Prompt = { box: null, points: [] }
  const undo: Prompt[] = [], redo: Prompt[] = []
  let mask: { logits: Float32Array; n: number } | null = null
  let encoded = -1 // 모델이 읽어 둔 사진 버전
  let asking = false, askAgain = false
  let prog = null as ReturnType<typeof progressBlock> | null

  const shown = h('canvas', { class: 'obj-mask' }), boxEl = h('div', { class: 'obj-box', hidden: true }), dots = h('div', { class: 'obj-dots' })
  const layer = h('div', { class: 'draw-layer' }, shown, boxEl, dots)
  layer.style.cursor = 'crosshair'
  const hint = h('div', { class: 'canvas-hint', hidden: true })
  preview.append(layer); shell.stage.parentElement!.append(hint)
  const body = h('div', { class: 'sect' })
  panel.append(body)
  const W = session.width, H = session.height
  const k0 = Math.min(1, 1024 / Math.max(W, H))
  shown.width = Math.max(1, Math.round(W * k0)); shown.height = Math.max(1, Math.round(H * k0))
  const unfollow = followCanvas(preview, session.canvas, layer, (w) => { k = w / W; paint() })
  const has = () => !!prompt.box || prompt.points.length > 0

  function paint() {
    const b = prompt.box
    boxEl.hidden = !b
    if (b) Object.assign(boxEl.style, { left: b[0] * W * k + 'px', top: b[1] * H * k + 'px', width: (b[2] - b[0]) * W * k + 'px', height: (b[3] - b[1]) * H * k + 'px' })
    dots.replaceChildren(...prompt.points.map((p) => h('i', { class: p.on ? 'on' : 'off', style: `left:${p.x * W * k}px;top:${p.y * H * k}px` })))
  }
  function paintMask() {
    const x = shown.getContext('2d')!, w = shown.width, hh = shown.height
    x.clearRect(0, 0, w, hh)
    if (!mask) return
    const a = maskAlpha(mask.logits, mask.n, w, hh), img = x.createImageData(w, hh), d = img.data
    const on = (i: number) => a[i] > 127
    for (let y = 0; y < hh; y++) for (let c = 0; c < w; c++) {
      const i = y * w + c
      if (!on(i)) continue
      const edge = c < 2 || y < 2 || c > w - 3 || y > hh - 3 || !on(i - 2) || !on(i + 2) || !on(i - 2 * w) || !on(i + 2 * w)
      d[i * 4] = edge ? 255 : 10; d[i * 4 + 1] = edge ? 255 : 132; d[i * 4 + 2] = 255; d[i * 4 + 3] = edge ? 255 : 105
    }
    x.putImageData(img, 0, 0)
  }

  function render() {
    if (!alive) return
    const working = asking || (phase === 'preparing' && has())
    hint.hidden = phase === 'consent' || phase === 'error'
    hint.textContent = working ? t('objFinding') : mask ? t('objFixHint') : t('objBoxHint')
    if (phase === 'consent') body.replaceChildren(consentCard(t('objConsent', { mb: SAM_DOWNLOAD_MB }), () => void start()))
    else if (phase === 'loading') body.replaceChildren((prog ??= progressBlock(() => { cancelSam() })).el)
    else if (phase === 'error') body.replaceChildren(h('div', { class: 'warn' }, err), actionButton(t('retry'), () => void start()))
    else if (phase === 'preparing') body.replaceChildren(h('div', { class: 'row muted' }, h('span', { class: 'spin' }), t('objReading')))
    else body.replaceChildren(h('div', { class: 'muted' }, t(mask ? 'objFixLong' : 'objBoxLong')), ...(has() ? [textButton(t('objAgain'), reset)] : []))
    shell.setPrimary(phase === 'consent' || phase === 'loading' || phase === 'error' ? null
      : h('div', { class: 'btn-pair' }, primaryButton(t('objKeep'), () => cut(true), !mask || working), primaryButton(t('objErase'), () => cut(false), !mask || working)))
  }

  // ---- 준비: 모델 받기 → 사진 읽기 (탭을 열면 바로 시작해 두어 네모를 그릴 때쯤 끝난다)
  async function start() {
    phase = 'loading'; prog = null; render()
    try {
      await loadSam((f) => prog?.set(f * 100, t('objGetting')))
      if (alive) await prepare()
    } catch (e: any) {
      if (!alive) return
      if (e?.message === 'cancelled') phase = 'consent'
      else { phase = 'error'; err = t('objFail'); console.warn('[object]', e) }
      render()
    }
  }
  async function prepare() {
    const v = session.version
    if (encoded === v) return
    phase = 'preparing'; render()
    const s = await loadSam(() => {})
    await s.encode(session.canvas)
    if (!alive) return
    if (session.version !== v) return prepare()
    encoded = v; phase = 'ready'; render()
    if (has()) void ask()
  }
  /** 지금 네모·점으로 다시 묻는다. 묻는 동안 바뀌면 끝난 뒤 최신 것으로 한 번 더 */
  async function ask() {
    if (phase !== 'ready') return
    if (asking) { askAgain = true; return }
    asking = true; render()
    try {
      do {
        askAgain = false
        const s = await loadSam(() => {})
        const r = has() ? await s.decode(prompt) : null
        if (!alive) return
        if (!askAgain) mask = has() && r ? { n: r.n, logits: cleanMask(r.logits, r.n, prompt.points) } : null
      } while (askAgain)
    } catch (e) { if (alive) { host.toast(t('objFail')); console.warn('[object]', e) } } finally { asking = false }
    if (alive) { paintMask(); render() }
  }
  function set(p: Prompt, keepMask: boolean) {
    undo.push(prompt); redo.length = 0; session.dropRedo(); prompt = p
    if (!keepMask) { mask = null; paintMask() }
    refresh()
  }
  function refresh() { paint(); shell.refreshHistory(); if (!has()) { mask = null; paintMask() } render(); void ask() }
  function reset() { set({ box: null, points: [] }, false) }

  function cut(keep: boolean) {
    if (!mask) return
    const a = maskAlpha(mask.logits, mask.n, W, H, keep ? 0 : 1) // 지울 때는 테두리가 남지 않게 조금 넓게
    prompt = { box: null, points: [] }; undo.length = redo.length = 0; mask = null
    session.edit((ctx) => {
      const img = ctx.getImageData(0, 0, W, H)
      cutPixels(img.data, a, keep)
      ctx.putImageData(img, 0, 0)
      session.cut = true
    })
    paint(); paintMask(); render()
  }

  // ---- 손짓: 끌면 네모, 톡 누르면 넣기·빼기
  const at = (e: PointerEvent) => { const r = layer.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  let g: { id: number; x: number; y: number; cx: number; cy: number; before: Prompt; drag: boolean } | null = null
  layer.addEventListener('pointerdown', (e) => {
    if (g || phase === 'consent' || phase === 'error' || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    g = { id: e.pointerId, ...at(e), cx: e.clientX, cy: e.clientY, before: prompt, drag: false }
    layer.setPointerCapture(e.pointerId)
  })
  layer.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return
    if (!g.drag && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 8) return
    if (!g.drag) { g.drag = true; shown.style.opacity = '0' }
    const p = at(e)
    prompt = { box: [Math.min(g.x, p.x), Math.min(g.y, p.y), Math.max(g.x, p.x), Math.max(g.y, p.y)], points: [] }
    paint()
  })
  const done = (cancel: boolean) => (e: PointerEvent) => {
    if (!g || e.pointerId !== g.id) return
    const { before, drag } = g
    g = null; shown.style.opacity = ''
    const next = prompt
    prompt = before
    if (cancel) return paint()
    if (drag) { const b = next.box!; if ((b[2] - b[0]) * W * k > 6 && (b[3] - b[1]) * H * k > 6) return set(next, false); return paint() }
    const p = at(e)
    set({ box: prompt.box, points: [...prompt.points, { ...p, on: !(mask && insideMask(mask.logits, mask.n, p.x * W, p.y * H, W, H)) }] }, true)
  }
  layer.addEventListener('pointerup', done(false))
  layer.addEventListener('pointercancel', done(true))
  shell.setHistory({
    get canUndo() { return undo.length > 0 || session.canUndo }, get canRedo() { return redo.length > 0 || session.canRedo },
    undo: () => { const p = undo.pop(); if (!p) return void session.undo(); redo.push(prompt); prompt = p; refresh() },
    redo: () => { const p = redo.pop(); if (!p) return void session.redo(); undo.push(prompt); prompt = p; refresh() },
  })
  const off = session.onChange(() => {
    shell.refreshHistory()
    if (encoded === session.version || phase === 'consent' || phase === 'loading' || phase === 'error') return
    prompt = { box: null, points: [] }; undo.length = redo.length = 0; mask = null
    paint(); paintMask()
    if (phase === 'ready') void prepare().catch(() => { phase = 'error'; err = t('objFail'); render() })
  })

  render()
  if (phase === 'loading') void start()
  return () => { alive = false; off(); unfollow(); layer.remove(); hint.remove(); shell.setPrimary(null) }
}
