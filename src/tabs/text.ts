import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { clampShareText, MAX_SHARE_TEXT } from '../lib/shareText'
import { joinReading, splitLineIntoWords } from '../lib/ocrWords'
import * as ocr from '../photo/ocr'
import { ocrDownloadMB, type OcrLang } from '../photo/ocrManifest'
import { RegionLayer } from '../photo/regions'
import type { TabCtx } from '../tools/photo'
import { checkbox, chip, consentCard, primaryButton, progressBlock, section, textButton } from '../ui/widgets'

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

/** OCR: 글자 인식과 복사만 한다. 사진은 바꾸지 않는다 */
export function mount({ session, preview, panel, host, shell }: TabCtx) {
  const layer = new RegionLayer(preview, session.canvas, 'words')
  let lang: OcrLang = host.params.lang === 'en' ? 'en' : 'ko'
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
  panel.append(section(null, langRow), stateEl, listEl)

  // ---- 떠 있는 동작 막대: 복사만
  const inRoom = !!host.bridge
  const copyBtn = h('button', {}, t('ocrCopy'))
  const sendBtn = inRoom ? h('button', {}, t('ocrSendRoom')) : null
  const bar = h('div', { class: 'float-bar', hidden: true }, copyBtn, ...(sendBtn ? [sendBtn] : []))
  preview.append(bar)

  const labelled = () => layer.selected.filter((b) => b.label)
  const asWords = (bs: ReturnType<typeof labelled>) => bs.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, text: b.label! }))
  async function doCopy() {
    const sel = asWords(labelled())
    if (!sel.length) return
    await copyText(joinReading(sel))
    host.toast(t('ocrCopied'))
  }
  async function sendToRoom(text: string) {
    if (!host.bridge) return
    const { text: out, cut } = clampShareText(text)
    if (!out) return
    const ok = await host.bridge.request('shareText', { text: out })
    if (!alive) return
    host.toast(ok ? (cut ? t('ocrTooLong', { n: MAX_SHARE_TEXT }) : t('ocrSent')) : t('ocrSendFail'))
  }
  const doSend = () => { const sel = asWords(labelled()); if (sel.length) void sendToRoom(joinReading(sel)) }
  copyBtn.addEventListener('click', () => void doCopy())
  sendBtn?.addEventListener('click', doSend)
  bar.addEventListener('pointerdown', (e) => e.stopPropagation())

  function placeBar() {
    const r = layer.contentRect(labelled())
    bar.hidden = !r
    if (!r) return
    const bh = 38
    bar.style.left = Math.max(4, r.left) + 'px'
    bar.style.top = (r.top - bh - 6 < 0 ? r.top + r.height + 6 : r.top - bh - 6) + 'px'
  }

  function renderLang() {
    langRow.replaceChildren(...([['ko', '한국어'], ['en', 'English']] as [OcrLang, string][]).map(([l, n]) => chip(n, lang === l, () => { lang = l; renderLang(); void start() }, state === 'busy')))
  }

  function renderList() {
    if (!lines.length) { listEl.replaceChildren(); return }
    const rows = lines.map((ln) => {
      const mine = layer.boxes.filter((b) => b.group === ln.group)
      const on = mine.length > 0 && mine.every((b) => b.on)
      const some = mine.some((b) => b.on)
      return h('div', { class: 'line-row' }, checkbox(ln.text, on, some && !on, (v) => layer.setLineOn(ln.group, v)))
    })
    listEl.replaceChildren(h('div', { class: 'line-list' }, ...rows), h('div', { class: 'row' }, textButton(t('ocrCopyAll'), async () => {
      await copyText(joinReading(asWords(layer.boxes.filter((b) => b.label))))
      host.toast(t('ocrCopied'))
    }), ...(inRoom ? [textButton(t('ocrSendAll'), () => void sendToRoom(joinReading(asWords(layer.boxes.filter((b) => b.label)))))] : [])))
  }

  /** 선택된 단어가 걸친 줄 수 */
  const selectedLines = () => new Set(labelled().map((b) => b.group)).size

  function renderPrimary() {
    if (state !== 'done') { shell.setPrimary(null); return }
    const n = selectedLines()
    if (inRoom) {
      shell.setPrimary(h('div', { class: 'row' }, primaryButton(n ? t('ocrSendLines', { n }) : t('ocrSendRoom'), doSend, n === 0), textButton(t('ocrCopyShort'), () => void doCopy())))
    } else {
      shell.setPrimary(primaryButton(n ? t('copyLines', { n }) : t('ocrCopy'), () => void doCopy(), n === 0))
    }
  }

  function renderState() {
    stateEl.replaceChildren()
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
    renderPrimary()
  }

  function syncSel() { placeBar(); renderPrimary(); if (state === 'done') renderList() }
  layer.onChange(syncSel)
  function renderAll() { renderLang(); renderState(); renderList(); placeBar() }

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
  return () => { alive = false; runId++; layer.destroy(); bar.remove(); shell.setPrimary(null); shell.busy(false) }
}
