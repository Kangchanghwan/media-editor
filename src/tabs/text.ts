import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { joinReading, splitLineIntoWords } from '../lib/ocrWords'
import { applyEffect, type Method } from '../photo/effects'
import { RegionLayer } from '../photo/regions'
import { ocrDownloadMB, type OcrLang } from '../photo/ocrManifest'
import type { TabCtx } from '../tools/photo'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = h('textarea', { value: text, style: 'position:fixed;left:-999px;top:0' }) as HTMLTextAreaElement
    document.body.append(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

export function mount({ session, preview, panel, host }: TabCtx) {
  const layer = new RegionLayer(preview, session.canvas)
  let lang: OcrLang = host.params.lang === 'en' ? 'en' : 'ko'
  let method: Method = 'fill'
  const msg = h('div', { class: 'muted' })
  const bar = h('div', { class: 'progressbar', hidden: true }, h('i'))
  const langRow = h('div', { class: 'row' })
  const main = h('div', { class: 'row' })
  const methodRow = h('div', { class: 'row' })
  const copyBtn = h('button', { disabled: true }, t('ocrCopy')) as HTMLButtonElement
  const hideBtn = h('button', { class: 'primary', disabled: true }, t('ocrHide')) as HTMLButtonElement
  let busy = false

  const LANGS: [OcrLang, string][] = [['ko', '한국어'], ['en', 'English']]
  function renderLang() {
    langRow.replaceChildren(h('span', { class: 'muted' }, t('ocrLang')), ...LANGS.map(([l, n]) => h('button', { class: 'chip', disabled: busy, 'aria-pressed': String(lang === l), onclick: () => { lang = l; renderLang(); renderMain() } }, n)))
  }
  function renderMain() {
    main.replaceChildren(h('button', { class: 'primary', disabled: busy, onclick: run }, `${t('ocrNeedModel', { mb: ocrDownloadMB(lang) })}`))
  }
  const METHODS: [Method, string][] = [['blur', t('methodBlur')], ['mosaic', t('methodMosaic')], ['fill', t('methodFill')]]
  function renderMethods() {
    methodRow.replaceChildren(...METHODS.map(([m, l]) => h('button', { class: 'chip', 'aria-pressed': String(method === m), onclick: () => { method = m; renderMethods() } }, l)))
  }
  const sync = () => { const n = layer.selected.length; copyBtn.disabled = !layer.selected.some((b) => b.label); hideBtn.disabled = n === 0 }
  layer.onChange(sync)

  function progress(frac: number, label: string) {
    bar.hidden = false
    ;(bar.firstElementChild as HTMLElement).style.width = Math.round(frac * 100) + '%'
    host.progress(Math.round(frac * 100), label)
  }

  async function run() {
    busy = true; renderLang(); renderMain()
    try {
      msg.textContent = t('working')
      const ocr = await import('../photo/ocr')
      await ocr.loadOcr(lang, progress)
      bar.hidden = true
      msg.textContent = t('working')
      const lines = await ocr.recognize(lang, session.canvas)
      const words = lines.flatMap((l) => splitLineIntoWords(l.poly, l.text))
      layer.setBoxes(words.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, label: w.text })), false)
      msg.textContent = words.length ? `${words.length} · ${t('faceHint')}` : t('ocrNone')
      main.replaceChildren(h('button', { class: 'primary', onclick: run }, t('ocrRun')))
      host.progress(null, '')
    } catch (e: any) {
      bar.hidden = true
      msg.textContent = String(e?.message || e)
    } finally {
      busy = false; renderLang()
      if (!layer.boxes.length) renderMain()
    }
  }

  copyBtn.addEventListener('click', async () => {
    const sel = layer.selected.filter((b) => b.label).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, text: b.label! }))
    if (!sel.length) return
    await copyText(joinReading(sel))
    host.toast(t('ocrCopied'))
  })
  hideBtn.addEventListener('click', () => {
    const sel = layer.selected
    if (!sel.length) return
    session.edit((ctx) => { for (const b of sel) applyEffect(ctx, b, method) })
    layer.clear()
    msg.textContent = ''
    main.replaceChildren(h('button', { class: 'primary', onclick: run }, t('ocrRun')))
  })

  renderLang(); renderMain(); renderMethods()
  panel.append(langRow, main, bar, msg, methodRow, h('div', { class: 'muted' }, t('safestHint')), h('div', { class: 'row' }, copyBtn, hideBtn))
  return () => layer.destroy()
}
