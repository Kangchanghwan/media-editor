import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { joinReading, splitLineIntoWords } from '../lib/ocrWords'
import { applyEffect, type Method } from '../photo/effects'
import { createLivePreview } from '../photo/livePreview'
import * as ocr from '../photo/ocr'
import { ocrDownloadMB, type OcrLang } from '../photo/ocrManifest'
import { RegionLayer } from '../photo/regions'
import type { TabCtx } from '../tools/photo'
import { chip, consentCard, primaryButton, progressBlock, section, segment, slider, textButton, toggle } from '../ui/widgets'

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

export function mount({ session, preview, panel, host, shell }: TabCtx) {
  const live = createLivePreview(shell, session, preview)
  const layer = new RegionLayer(preview, live.canvas, 'words')
  let lang: OcrLang = host.params.lang === 'en' ? 'en' : 'ko'
  let method: Method = 'fill'
  let strength = 1
  let alive = true
  let runId = 0
  let state: 'consent' | 'busy' | 'done' | 'error' = ocr.isLoaded(lang) ? 'busy' : 'consent'
  let errMsg = ''
  let lines: { group: number; text: string }[] = []
  let progUi = null as ReturnType<typeof progressBlock> | null

  const cur = () => progUi as ReturnType<typeof progressBlock> | null
  const langRow = h('div', { class: 'chips' })
  const stateEl = h('div', { class: 'sect' })
  const listEl = h('div', { class: 'sect' })
  const optsEl = h('div', { class: 'sect' })
  panel.append(section(null, langRow), stateEl, listEl, optsEl)

  // ---- 떠 있는 동작 막대
  const copyBtn = h('button', {}, t('ocrCopy'))
  const hideBtn = h('button', {}, t('ocrHide'))
  const bar = h('div', { class: 'float-bar', hidden: true }, copyBtn, hideBtn)
  preview.append(bar)

  const labelled = () => layer.selected.filter((b) => b.label)
  async function doCopy() {
    const sel = labelled().map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, text: b.label! }))
    if (!sel.length) return
    await copyText(joinReading(sel))
    host.toast(t('ocrCopied'))
  }
  function doHide() {
    const sel = layer.selected
    if (!sel.length) return
    session.edit((ctx) => { for (const b of sel) applyEffect(ctx, b, method, strength) })
    layer.clear(); lines = []
    live.update([], method, strength, true)
    renderAll()
  }
  copyBtn.addEventListener('click', () => void doCopy())
  hideBtn.addEventListener('click', doHide)
  bar.addEventListener('pointerdown', (e) => e.stopPropagation())

  function placeBar() {
    const sel = labelled()
    const r = layer.drawEnabled ? null : layer.contentRect(sel)
    bar.hidden = !r
    if (!r) return
    const bh = 38
    bar.style.left = Math.max(4, r.left) + 'px'
    bar.style.top = (r.top - bh - 6 < 0 ? r.top + r.height + 6 : r.top - bh - 6) + 'px'
  }

  function renderLang() {
    langRow.replaceChildren(...([['ko', '한국어'], ['en', 'English']] as [OcrLang, string][]).map(([l, n]) => chip(n, lang === l, () => { lang = l; renderLang(); void start() }, state === 'busy')))
  }

  function renderOpts() {
    optsEl.replaceChildren(
      section(null, segment<Method>([['blur', t('methodBlur')], ['mosaic', t('methodMosaic')], ['fill', t('methodFill')]], method, (m) => { method = m; renderOpts(); syncSel() })),
      ...(method === 'fill' ? [] : [section(t('strength'), slider(50, 200, Math.round(strength * 100), (v) => { strength = v / 100; syncSel() }, 10))]),
      h('div', { class: 'hint' }, t('safestHint')),
      toggle(t('drawArea'), layer.drawEnabled, (v) => { layer.drawEnabled = v; syncSel() }),
    )
  }

  function renderList() {
    if (!lines.length) { listEl.replaceChildren(); return }
    const rows = lines.map((ln) => {
      const mine = layer.boxes.filter((b) => b.group === ln.group)
      const on = mine.length > 0 && mine.every((b) => b.on)
      const cb = h('input', { type: 'checkbox', checked: on }) as HTMLInputElement
      const some = mine.some((b) => b.on)
      cb.indeterminate = some && !on
      cb.addEventListener('change', () => { layer.setLineOn(ln.group, cb.checked) })
      return h('label', { class: 'line-row' }, cb, h('span', {}, ln.text))
    })
    listEl.replaceChildren(h('div', { class: 'line-list' }, ...rows), h('div', { class: 'row' }, textButton(t('ocrCopyAll'), async () => {
      await copyText(joinReading(layer.boxes.filter((b) => b.label).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, text: b.label! }))))
      host.toast(t('ocrCopied'))
    })))
  }

  function renderState() {
    stateEl.replaceChildren()
    shell.setPrimary(null)
    if (state === 'consent') {
      stateEl.append(consentCard(t('ocrConsent', { mb: ocrDownloadMB(lang) }), () => void start()))
    } else if (state === 'busy') {
      progUi ??= progressBlock(() => { runId++; state = layer.boxes.length ? 'done' : 'consent'; shell.busy(false); renderAll() })
      stateEl.append(progUi.el)
    } else if (state === 'error') {
      stateEl.append(h('div', { class: 'warn' }, errMsg))
    } else if (!layer.boxes.length && !lines.length) {
      stateEl.append(h('div', { class: 'muted' }, t('ocrNone')))
    }
    if (state === 'done' || state === 'error') {
      const n = layer.selected.length
      shell.setPrimary(primaryButton(n ? `${t('ocrHide')} (${n})` : t('ocrHide'), doHide, n === 0))
    }
  }

  function syncSel() {
    live.update([], method, strength) // 원본만 그린다 (선택 표시는 오버레이가 담당, 효과 미리보기는 하지 않음)
    placeBar()
    if (state === 'done') {
      const n = layer.selected.length
      shell.setPrimary(primaryButton(n ? `${t('ocrHide')} (${n})` : t('ocrHide'), doHide, n === 0))
      renderList()
    }
  }
  layer.onChange(syncSel)
  function renderAll() { renderLang(); renderState(); renderList(); renderOpts(); placeBar() }

  async function start() {
    const my = ++runId
    state = 'busy'; progUi = null
    layer.clear(); lines = []
    renderAll()
    shell.busy(true)
    try {
      if (!ocr.isLoaded(lang)) {
        await ocr.loadOcr(lang, (frac) => { if (my === runId) cur()?.set(frac * 100) })
      }
      if (!alive || my !== runId) return
      cur()?.set(null, t('ocrFinding'))
      const found = await ocr.recognize(lang, session.canvas)
      if (!alive || my !== runId) return
      const words = found.flatMap((l, i) => splitLineIntoWords(l.poly, l.text).map((w) => ({ ...w, group: i })))
      lines = found.map((l, i) => ({ group: i, text: l.text }))
      state = 'done'
      layer.setBoxes(words.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, label: w.text, group: w.group })), false)
    } catch (e: any) {
      if (!alive || my !== runId) return
      state = 'error'; errMsg = String(e?.message || e)
    } finally {
      if (alive && my === runId) { shell.busy(false); renderAll() }
    }
  }

  renderAll()
  if (state === 'busy') void start()
  return () => { alive = false; runId++; layer.destroy(); live.destroy(); bar.remove(); shell.setPrimary(null); shell.busy(false) }
}
