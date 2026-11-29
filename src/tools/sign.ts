import SignaturePad from 'signature_pad'
import { BridgeError, type ExportResult } from '../lib/bridge'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { trimBounds } from '../lib/trim'
import type { Tool, ToolFactory } from './types'

const PENS = [{ min: 0.8, max: 2.2 }, { min: 1.5, max: 3.6 }, { min: 2.5, max: 6 }]
const COLORS = [{ key: 'signBlack' as const, v: '#000000' }, { key: 'signBlue' as const, v: '#1a3fd1' }]

const factory: ToolFactory = (host) => {
  let pen = 1
  let color = 0
  let dirty = false
  const canvas = h('canvas', { style: 'width:100%;height:100%;background:#fff;border-radius:8px;touch-action:none;display:block' })
  const wrap = h('div', { style: 'flex:1;min-height:0;padding:10px;position:relative;touch-action:none' }, canvas)
  const bar = h('div', { class: 'row', style: 'padding:8px 10px;border-bottom:1px solid var(--border);flex:none' })
  host.root.replaceChildren(bar, wrap)

  const pad = new SignaturePad(canvas, { minWidth: PENS[pen].min, maxWidth: PENS[pen].max, penColor: COLORS[color].v, backgroundColor: 'rgba(0,0,0,0)' })
  const apply = () => {
    pad.minWidth = PENS[pen].min
    pad.maxWidth = PENS[pen].max
    pad.penColor = COLORS[color].v
  }
  const setDirty = (d: boolean) => { dirty = d; host.notifyDirty(d) }
  pad.addEventListener('endStroke', () => { setDirty(true); renderBar() })

  function renderBar() {
    bar.replaceChildren(
      h('span', { class: 'muted' }, t('signPen')),
      ...PENS.map((p, i) => h('button', { class: 'chip', 'aria-pressed': String(pen === i), 'aria-label': `${t('signPen')} ${i + 1}`, onclick: () => { pen = i; apply(); renderBar() } }, h('span', { style: `display:inline-block;width:22px;height:${p.max}px;background:currentColor;border-radius:4px;vertical-align:middle` }))),
      h('span', { class: 'muted' }, t('signColor')),
      ...COLORS.map((c, i) => h('button', { class: 'chip', 'aria-pressed': String(color === i), onclick: () => { color = i; apply(); renderBar() } }, h('span', { style: `display:inline-block;width:12px;height:12px;border-radius:50%;background:${c.v};margin-right:6px;vertical-align:middle` }), t(c.key))),
      h('button', { disabled: pad.isEmpty(), onclick: () => { const d = pad.toData(); d.pop(); pad.fromData(d); setDirty(!pad.isEmpty()); renderBar() } }, t('signUndo')),
      h('button', { disabled: pad.isEmpty(), onclick: () => { pad.clear(); setDirty(false); renderBar() } }, t('signClear')),
    )
  }

  /** 화면 폭에 맞추고 devicePixelRatio 를 반영. 리사이즈 때 그린 내용은 비율대로 옮긴다 */
  let lastW = 0
  function resize() {
    const ratio = Math.max(window.devicePixelRatio || 1, 1)
    const w = canvas.clientWidth, hh = canvas.clientHeight
    if (!w || !hh) return
    const data = pad.toData()
    const k = lastW ? w / lastW : 1
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(hh * ratio)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(ratio, ratio)
    pad.clear()
    if (data.length) pad.fromData(data.map((g) => ({ ...g, points: g.points.map((p) => ({ ...p, x: p.x * k, y: p.y * k })) })))
    lastW = w
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  renderBar()
  requestAnimationFrame(resize)

  const tool: Tool = {
    async export(): Promise<ExportResult> {
      if (pad.isEmpty()) throw new BridgeError('EMPTY', t('empty'))
      const ctx = canvas.getContext('2d')!
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const ratio = Math.max(window.devicePixelRatio || 1, 1)
      const b = trimBounds(img.data, img.width, img.height, Math.round(4 * ratio))
      if (!b) throw new BridgeError('EMPTY', t('empty'))
      const out = document.createElement('canvas')
      out.width = b.w
      out.height = b.h
      out.getContext('2d')!.drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h)
      const blob: Blob = await new Promise((res, rej) => out.toBlob((x) => (x ? res(x) : rej(new BridgeError('ENCODE_FAILED', 'png encode failed'))), 'image/png'))
      return { bytes: await blob.arrayBuffer(), ext: 'png', mime: 'image/png', name: 'signature.png' }
    },
    isDirty: () => dirty,
    markSaved() { dirty = false },
    dispose() { ro.disconnect(); pad.off() },
  }
  return tool
}
export default factory
