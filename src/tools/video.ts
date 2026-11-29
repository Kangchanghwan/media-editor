import { BridgeError, type ExportResult } from '../lib/bridge'
import { h, fmtBytes } from '../lib/dom'
import { t } from '../lib/i18n'
import { clampTrim, computeVideoBitrate, fitSize, fmtTime, needsBitrateCap } from '../lib/videoMath'
import { targetBytes } from '../lib/fit'
import type { Tool, ToolFactory } from './types'

type Fmt = 'mp4' | 'webm'
type TabId = 'format' | 'trim' | 'shrink'

const factory: ToolFactory = (host) => {
  const { root, params } = host
  const note = (msg: string) => root.replaceChildren(h('div', { class: 'center' }, msg))

  if (params.device === 'phone') {
    note(t('phoneVideoBlocked'))
    return { async export() { throw new BridgeError('NOT_SUPPORTED', t('phoneVideoBlocked')) }, async open() { throw new BridgeError('NOT_SUPPORTED', t('phoneVideoBlocked')) }, isDirty: () => false, markSaved() {}, dispose() {} }
  }
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    note(t('vNoWebCodecs'))
    return { async export() { throw new BridgeError('NOT_SUPPORTED', t('vNoWebCodecs')) }, async open() { throw new BridgeError('NOT_SUPPORTED', t('vNoWebCodecs')) }, isDirty: () => false, markSaved() {}, dispose() {} }
  }

  let file: Blob | null = null
  let name = 'video'
  let url = ''
  let duration = 0
  let vw = 0, vh = 0
  let hasAudio = false
  let fmt: Fmt = 'mp4'
  let tab: TabId = 'format'
  let start = 0, end = 0
  let targetMB: number | null = null // null = 원본
  let customOn = false
  let maxShort: number | null = null
  let result: { bytes: ArrayBuffer; fmt: Fmt } | null = null
  let dirty = false
  let running: { cancel(): Promise<void> } | null = null
  let cancelled = false

  const video = h('video', { controls: true, style: 'max-width:100%;max-height:100%' }) as HTMLVideoElement
  const preview = h('div', { class: 'preview' }, video)
  const tabsEl = h('div', { class: 'tabs', role: 'tablist' })
  const panel = h('div', { class: 'panel' })
  const info = h('div', { class: 'info' })
  const bar = h('div', { class: 'progressbar', hidden: true }, h('i'))
  const status = h('div', { class: 'muted' })

  function markDirty() { dirty = true; host.notifyDirty(true); result = null }

  const TABS: [TabId, string][] = [['format', t('tabVideoFormat')], ['trim', t('tabVideoTrim')], ['shrink', t('tabVideoShrink')]]
  function renderTabs() {
    tabsEl.replaceChildren(...TABS.map(([id, l]) => h('button', { class: 'tab', role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; renderTabs(); renderPanel() } }, l)))
  }

  const chip = (label: string, on: boolean, fn: () => void) => h('button', { class: 'chip', 'aria-pressed': String(on), onclick: fn }, label)

  function renderPanel() {
    const body: Node[] = []
    if (tab === 'format') {
      body.push(h('div', { class: 'row' }, h('span', { class: 'muted' }, t('vFormat')), chip('MP4', fmt === 'mp4', () => { fmt = 'mp4'; markDirty(); renderPanel() }), chip('WebM', fmt === 'webm', () => { fmt = 'webm'; markDirty(); renderPanel() })))
    } else if (tab === 'trim') {
      const num = (v: number, on: (n: number) => void) => h('input', { type: 'number', step: '0.1', min: '0', max: String(duration), value: String(v), style: 'width:90px', onchange: (e: Event) => on(parseFloat((e.target as HTMLInputElement).value)) })
      const range = (v: number, on: (n: number) => void) => h('input', { type: 'range', min: '0', max: String(duration), step: '0.1', value: String(v), style: 'flex:1;min-width:120px', oninput: (e: Event) => on(parseFloat((e.target as HTMLInputElement).value)) })
      const set = (s: number, e: number, seek?: number) => { const c = clampTrim(s, e, duration); start = c.start; end = c.end; if (seek != null) video.currentTime = seek === 0 ? start : end; markDirty(); renderPanel() }
      body.push(
        h('div', { class: 'row' }, h('span', { class: 'muted' }, t('vStart')), range(start, (n) => set(n, end, 0)), num(start, (n) => set(n, end, 0)), t('vSeconds')),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, t('vEnd')), range(end, (n) => set(start, n, 1)), num(end, (n) => set(start, n, 1)), t('vSeconds')),
        h('div', { class: 'muted' }, `${fmtTime(start)} – ${fmtTime(end)} (${fmtTime(end - start)})`),
      )
    } else {
      const custom = h('input', { type: 'number', min: '1', step: '1', placeholder: 'MB', style: 'width:90px', hidden: !customOn, value: targetMB && customOn ? String(targetMB) : '', oninput: (e: Event) => { const v = parseFloat((e.target as HTMLInputElement).value); if (v > 0) { targetMB = v; markDirty() } } })
      body.push(
        h('div', { class: 'row' }, h('span', { class: 'muted' }, t('vTarget')),
          chip(t('vQualityOrig'), !customOn && targetMB == null, () => { customOn = false; targetMB = null; markDirty(); renderPanel() }),
          chip(t('chipMB', { n: 25 }), !customOn && targetMB === 25, () => { customOn = false; targetMB = 25; markDirty(); renderPanel() }),
          chip(t('chipMB', { n: 10 }), !customOn && targetMB === 10, () => { customOn = false; targetMB = 10; markDirty(); renderPanel() }),
          chip(t('chipCustom'), customOn, () => { customOn = true; renderPanel() }), custom),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, t('vQuality')),
          chip(t('vQualityOrig'), maxShort == null, () => { maxShort = null; markDirty(); renderPanel() }),
          chip('1080p', maxShort === 1080, () => { maxShort = 1080; markDirty(); renderPanel() }),
          chip('720p', maxShort === 720, () => { maxShort = 720; markDirty(); renderPanel() })),
      )
    }
    const run = h('button', { class: 'primary', disabled: !!running, onclick: () => void convert().catch(() => {}) }, t('vRun'))
    const cancel = h('button', { hidden: !running, onclick: () => { cancelled = true; void running?.cancel() } }, t('cancel'))
    panel.replaceChildren(...body, h('div', { class: 'row' }, run, cancel), bar, status)
    updateInfo()
  }

  function updateInfo() {
    info.replaceChildren(h('span', {}, `${t('original')} ${vw}×${vh} · ${fmtTime(duration)} · ${file ? fmtBytes(file.size) : ''}`), result ? h('span', {}, `${t('resultEstimate')}: ${fmtBytes(result.bytes.byteLength)}`) : '')
  }

  async function convert(): Promise<void> {
    if (!file) throw new BridgeError('NOT_OPENED', 'no video opened')
    if (running) throw new BridgeError('BUSY', 'already running')
    cancelled = false
    const mb = await import('mediabunny')
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
    const output = new mb.Output({ format: fmt === 'mp4' ? new mb.Mp4OutputFormat() : new mb.WebMOutputFormat(), target: new mb.BufferTarget() })
    try {
      const trimmed = end - start
      const trimOpt = start > 0 || end < duration ? { start, end } : undefined
      const sz = fitSize(vw, vh, maxShort)
      const resize = maxShort && Math.min(vw, vh) > maxShort ? { width: sz.width, height: sz.height } : {}
      const tb = targetMB != null ? targetBytes(targetMB) : null
      const bitrate = tb != null && needsBitrateCap(file.size, duration, trimmed, tb) ? computeVideoBitrate({ targetBytes: tb, durationSec: trimmed, hasAudio }) : undefined
      const conversion = await mb.Conversion.init({
        input, output,
        ...(trimOpt ? { trim: trimOpt } : {}),
        video: { ...resize, ...(bitrate ? { bitrate } : { quality: mb.QUALITY_HIGH }) },
        audio: { ...(tb != null && hasAudio ? { bitrate: 128_000 } : {}) },
        showWarnings: false,
      })
      if (!conversion.isValid || !conversion.utilizedTracks.some((tr: any) => tr.isVideoTrack?.() ?? true)) throw new BridgeError('UNSUPPORTED_CODEC', t('vCodecUnsupported'))
      running = conversion
      renderPanel()
      bar.hidden = false
      conversion.onProgress = (p: number) => {
        const pct = Math.round(p * 100)
        ;(bar.firstElementChild as HTMLElement).style.width = pct + '%'
        host.progress(pct, t('working'))
      }
      status.textContent = t('working')
      await conversion.execute()
      const buf = (output.target as any).buffer as ArrayBuffer | null
      if (!buf) throw new BridgeError('ENCODE_FAILED', 'no output')
      result = { bytes: buf, fmt }
      status.textContent = `${t('vDone')} · ${fmtBytes(buf.byteLength)}`
      host.toast(t('vDone'))
    } catch (e: any) {
      if (cancelled || e?.name === 'ConversionCanceledError') { status.textContent = t('cancelled'); throw new BridgeError('CANCELLED', t('cancelled')) }
      status.textContent = String(e?.message || e)
      throw e instanceof BridgeError ? e : new BridgeError('CONVERT_FAILED', String(e?.message || e))
    } finally {
      running = null
      bar.hidden = true
      host.progress(null, '')
      input.dispose()
      renderPanel()
    }
  }

  const tool: Tool = {
    async open(n, bytes) {
      name = n
      file = new Blob([bytes])
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(file)
      video.src = url
      const mb = await import('mediabunny')
      const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
      try {
        const vt = await input.getPrimaryVideoTrack()
        if (!vt) throw new BridgeError('UNSUPPORTED', t('vCodecUnsupported'))
        vw = await vt.getDisplayWidth()
        vh = await vt.getDisplayHeight()
        duration = await input.computeDuration()
        hasAudio = !!(await input.getPrimaryAudioTrack())
      } catch (e: any) {
        throw e instanceof BridgeError ? e : new BridgeError('DECODE_FAILED', t('decodeFailed'))
      } finally { input.dispose() }
      start = 0; end = +duration.toFixed(2)
      fmt = 'mp4'
      result = null; dirty = false
      root.replaceChildren(tabsEl, h('div', { class: 'stage' }, preview, panel, info))
      renderTabs(); renderPanel()
    },
    async export(): Promise<ExportResult> {
      if (!file) throw new BridgeError('NOT_OPENED', 'no video opened')
      if (!result) await convert()
      const r = result!
      const base = name.replace(/\.[^.]+$/, '') || 'video'
      return { bytes: r.bytes.slice(0), ext: r.fmt, mime: r.fmt === 'mp4' ? 'video/mp4' : 'video/webm', name: `${base}.${r.fmt}` }
    },
    isDirty: () => dirty,
    markSaved() { dirty = false },
    dispose() { if (url) URL.revokeObjectURL(url); void running?.cancel() },
  }
  return tool
}
export default factory
