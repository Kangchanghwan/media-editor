import { h, fmtBytes } from '../lib/dom'
import { t } from '../lib/i18n'
import { formatsFor, isDefaultOutput, resolveFormat, type OutFormat } from '../photo/settings'
import type { TabCtx } from '../tools/photo'

export function mount({ session, panel, host }: TabCtx) {
  let alive = true
  let timer: number | undefined
  const est = h('div', { class: 'muted' })
  const warn = h('div', { class: 'muted', style: 'color:var(--danger)' })
  const sizeChips = h('div', { class: 'row' })
  const sideChips = h('div', { class: 'row' })
  const fmtRow = h('div', { class: 'row' })
  const custom = h('input', { type: 'number', min: '0.05', step: '0.1', placeholder: 'MB', style: 'width:90px', hidden: true }) as HTMLInputElement

  const SIZES: { label: string; mb: number | null | 'custom' }[] = [
    { label: t('chipOriginal'), mb: null },
    { label: t('chipMB', { n: 25 }), mb: 25 },
    { label: t('chipMB', { n: 10 }), mb: 10 },
    { label: t('chipCustom'), mb: 'custom' },
  ]
  let customOn = false
  const SIDES = [{ label: t('sideOriginal'), v: null }, { label: '2048px', v: 2048 }, { label: '1280px', v: 1280 }]

  function render() {
    const o = session.output
    sizeChips.replaceChildren(
      ...SIZES.map((s) => {
        const pressed = s.mb === 'custom' ? customOn : !customOn && o.targetMB === s.mb
        return h('button', {
          class: 'chip', 'aria-pressed': String(pressed),
          onclick: () => {
            if (s.mb === 'custom') { customOn = true; custom.hidden = false; custom.focus(); const v = parseFloat(custom.value); if (v > 0) session.setOutput({ targetMB: v }) }
            else { customOn = false; custom.hidden = true; session.setOutput({ targetMB: s.mb }) }
            render()
          },
        }, s.label)
      }),
      custom,
    )
    sideChips.replaceChildren(
      h('span', { class: 'muted' }, t('longSide')),
      ...SIDES.map((s) => h('button', { class: 'chip', 'aria-pressed': String(o.maxSide === s.v), onclick: () => { session.setOutput({ maxSide: s.v }); render() } }, s.label)),
    )
    const fmts = formatsFor(session.kind)
    fmtRow.replaceChildren()
    if (fmts.length > 1) {
      const cur = resolveFormat(session.kind, o)
      fmtRow.append(
        h('span', { class: 'muted' }, t('outFormat')),
        ...fmts.map((f: OutFormat) => h('button', { class: 'chip', 'aria-pressed': String(cur === f), onclick: () => { session.setOutput({ format: f }); render() } }, f.toUpperCase())),
      )
    }
  }
  custom.addEventListener('input', () => {
    const v = parseFloat(custom.value)
    if (v > 0) session.setOutput({ targetMB: v })
  })

  async function estimate() {
    if (isDefaultOutput(session.output) && !session.pixelsEdited) {
      est.textContent = `${t('resultEstimate')}: ${fmtBytes(session.bytes.byteLength)} (${t('original')})`
      warn.textContent = ''
      return
    }
    est.textContent = t('working')
    const key = session.version
    try {
      const enc = await session.encode()
      if (!alive || key !== session.version) return
      est.textContent = `${t('resultEstimate')}: ${enc.width}×${enc.height} · ${fmtBytes(enc.size)}`
      warn.textContent = enc.fits ? '' : t('tooBig')
    } catch (e: any) {
      est.textContent = String(e?.message || e)
    }
  }
  const off = session.onChange(() => { clearTimeout(timer); timer = window.setTimeout(estimate, 350) })
  render()
  void estimate()
  panel.append(sizeChips, sideChips, fmtRow, est, warn)
  void host
  return () => { alive = false; off(); clearTimeout(timer) }
}
