import { resultClip, splitFraction } from '../lib/compare'
import { h, fmtBytes } from '../lib/dom'
import { t } from '../lib/i18n'
import { formatsFor, isDefaultOutput, resolveFormat, type OutFormat } from '../photo/settings'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { chip, section, slider } from '../ui/widgets'

export function mount({ session, shell, preview }: TabCtx) {
  let alive = true
  let timer: number | undefined
  let customOn = false
  let lastQuality = 92
  let split = 0.5
  let url = ''

  // ---- 캔버스: 전후 비교
  const orig = document.createElement('canvas')
  orig.width = session.canvas.width; orig.height = session.canvas.height
  orig.getContext('2d')!.drawImage(session.canvas, 0, 0)
  const resImg = h('img', { alt: '', draggable: false, hidden: true }) as HTMLImageElement
  const line = h('div', { class: 'split', hidden: true })
  const lblL = h('span', { class: 'lbl l', hidden: true }, t('cmpOriginal'))
  const lblR = h('span', { class: 'lbl r', hidden: true }, t('cmpResult'))
  const cmp = h('div', { class: 'cmp' }, orig, resImg, line, lblL, lblR)
  session.canvas.style.display = 'none'
  preview.append(cmp)
  shell.setZoomTarget(cmp, session.canvas.width, session.canvas.height)
  function paintSplit() {
    resImg.style.clipPath = resultClip(split)
    line.style.left = split * 100 + '%'
  }
  let dragging = false
  const move = (e: PointerEvent) => { const r = cmp.getBoundingClientRect(); split = splitFraction(e.clientX, r.left, r.width); paintSplit() }
  cmp.addEventListener('pointerdown', (e) => { if (resImg.hidden) return; dragging = true; cmp.setPointerCapture(e.pointerId); move(e) })
  cmp.addEventListener('pointermove', (e) => { if (dragging) move(e) })
  const end = () => { dragging = false }
  cmp.addEventListener('pointerup', end)
  cmp.addEventListener('pointercancel', end)
  paintSplit()

  function showResult(blob: Blob | null) {
    if (url) URL.revokeObjectURL(url)
    url = ''
    const on = !!blob
    resImg.hidden = line.hidden = lblL.hidden = lblR.hidden = !on
    if (blob) { url = URL.createObjectURL(blob); resImg.src = url }
  }

  // ---- 패널
  const body = section(null)
  shell.panel.append(body)
  const SIZES: { label: string; mb: number | null | 'custom' }[] = [
    { label: t('chipOriginal'), mb: null },
    { label: t('chipMB', { n: 25 }), mb: 25 },
    { label: t('chipMB', { n: 10 }), mb: 10 },
    { label: t('chipCustom'), mb: 'custom' },
  ]
  const SIDES = [{ label: t('sideOriginal'), v: null }, { label: '2048px', v: 2048 }, { label: '1280px', v: 1280 }]
  const custom = h('input', { type: 'number', min: '0.05', step: '0.1', placeholder: 'MB', style: 'width:100px' }) as HTMLInputElement
  custom.addEventListener('input', () => { const v = parseFloat(custom.value); if (v > 0) session.setOutput({ targetMB: v, quality: null }) })

  function render() {
    const o = session.output
    const manual = o.quality != null
    const fmts = formatsFor(session.kind)
    const cur = resolveFormat(session.kind, o)
    const sizeRow = h('div', { class: 'chips' },
      ...SIZES.map((s) => {
        const pressed = !manual && (s.mb === 'custom' ? customOn : !customOn && o.targetMB === s.mb)
        return chip(s.label, pressed, () => {
          if (s.mb === 'custom') { customOn = true; const v = parseFloat(custom.value); session.setOutput({ targetMB: v > 0 ? v : o.targetMB, quality: null }); render(); custom.focus(); return }
          customOn = false
          session.setOutput({ targetMB: s.mb, quality: null })
          render()
        })
      }),
    )
    const q = slider(0, 100, manual ? o.quality! : lastQuality, (v) => { customOn = false; session.setOutput({ targetMB: null, quality: v }); qLabel.textContent = `${t('quality')} ${Math.round(v)} · ${t('qualityManual')}` }, 1)
    const qLabel = h('div', { class: 'hint' }, `${t('quality')} ${Math.round(manual ? o.quality! : lastQuality)} · ${manual ? t('qualityManual') : t('qualityAuto')}`)
    body.replaceChildren(...([
      section(t('targetSize'), sizeRow, customOn ? custom : null),
      section(t('longSide'), h('div', { class: 'chips' }, ...SIDES.map((s) => chip(s.label, o.maxSide === s.v, () => { session.setOutput({ maxSide: s.v }); render() })))),
      fmts.length > 1 ? section(t('outFormat'), h('div', { class: 'chips' }, ...fmts.map((f: OutFormat) => chip(f.toUpperCase(), cur === f, () => { session.setOutput({ format: f }); render() })))) : null,
      cur === 'png' ? null : h('details', { class: 'adv' }, h('summary', {}, h('span', {}, t('advanced')), icon('chevron', 16)), section(null, qLabel, q)),
    ] as (Node | null)[]).filter(Boolean) as Node[])
  }

  async function estimate() {
    const orig0 = session.bytes.byteLength
    if (isDefaultOutput(session.output) && !session.pixelsEdited) {
      showResult(null)
      shell.setSummary(fmtBytes(orig0), t('original'))
      shell.busy(false)
      return
    }
    shell.busy(true)
    const key = session.version
    try {
      const enc = await session.encode()
      if (!alive || key !== session.version) return
      lastQuality = enc.quality
      showResult(new Blob([enc.bytes.slice(0)], { type: enc.mime }))
      const pct = Math.round((enc.size / orig0 - 1) * 100)
      shell.setSummary(`${fmtBytes(orig0)} → ${fmtBytes(enc.size)}`, `${pct > 0 ? '+' : pct < 0 ? '-' : ''}${Math.abs(pct)}%${enc.fits ? '' : ' · ' + t('tooBig')}`, !enc.fits)
    } catch (e: any) {
      shell.setSummary(String(e?.message || e), null, true)
    } finally { if (alive) shell.busy(false) }
  }
  const off = session.onChange(() => { clearTimeout(timer); timer = window.setTimeout(estimate, 300) })
  render()
  void estimate()
  return () => {
    alive = false; off(); clearTimeout(timer)
    if (url) URL.revokeObjectURL(url)
    cmp.remove()
    session.canvas.style.display = ''
  }
}
