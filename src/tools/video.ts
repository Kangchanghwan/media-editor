import { BridgeError, type ExportResult } from '../lib/bridge'
import { h, fmtBytes, download } from '../lib/dom'
import { BlobSink } from '../lib/blobSink'
import { t } from '../lib/i18n'
import { clampTrim, computeVideoBitrate, dragHandle, estimateBytes, fitSize, fmtTime, lowerBitrate, needsBitrateCap, nextPoint, shrinkSteps, stepFrame, timeToFrac, videoKeyAction, willOverflow } from '../lib/videoMath'
import { frameFileName, grabFrame, readFrameTimes, stepFrameTimes, type GrabbedFrame } from '../lib/frame'
import { icon } from '../ui/icons'
import { chip, numberInput, primaryButton, progressBlock, section, segment } from '../ui/widgets'
import { targetBytes } from '../lib/fit'
import type { Tool, ToolFactory } from './types'

type Fmt = 'mp4' | 'webm'
type Out = Fmt | 'm4a'
type Sound = 'keep' | 'mute' | 'only'
/** 결과가 이보다 클 것 같으면 메모리에 모으지 않고 조각으로 쓴다 */
const BIG_OUTPUT = 200 * 1024 * 1024
const MIME: Record<Out, string> = { mp4: 'video/mp4', webm: 'video/webm', m4a: 'audio/mp4' }

const factory: ToolFactory = (host) => {
  const { root, params, shell } = host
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
  let sound: Sound = 'keep'
  let audioBytes = 0 // 소리만 뽑을 때 예상 크기 (초당 바이트)
  let start = 0, end = 0
  let targetMB: number | null = null // null = 원본
  let customOn = false
  let maxShort: number | null = null
  let result: { blob: Blob; fmt: Out; over?: boolean } | null = null // over = 고른 목표 크기를 넘긴 결과
  let dirty = false
  let running: { cancel(): Promise<void> } | null = null
  let cancelled = false
  let alive = true
  let prog: ReturnType<typeof progressBlock> | null = null
  let status = ''
  let fps = 30
  let frameTimes: number[] = [] // 실제 프레임 시각. 읽기 전에는 비어 있고 평균 fps 로 옮긴다
  const undoStack: { start: number; end: number }[] = []
  const redoStack: { start: number; end: number }[] = []
  function pushUndo() {
    const last = undoStack[undoStack.length - 1]
    if (last && last.start === start && last.end === end) return
    undoStack.push({ start, end }); if (undoStack.length > 100) undoStack.shift()
    redoStack.length = 0
  }

  // ---- 캔버스: 미리보기
  const video = h('video', { playsinline: true, preload: 'metadata' }) as HTMLVideoElement
  const playBtn = h('button', { class: 'vplay', 'aria-label': t('vPlay') }, icon('play', 26)) as HTMLButtonElement
  const timeEl = h('span', { class: 'vtime' }, '0:00.0 / 0:00.0')
  const vid = h('div', { class: 'vid' }, video, playBtn)
  function paintPlay() {
    const playing = !video.paused && !video.ended
    playBtn.replaceChildren(icon(playing ? 'pause' : 'play', 26))
    playBtn.setAttribute('aria-label', playing ? t('vPause') : t('vPlay'))
    playBtn.style.opacity = playing ? '0.0' : '1'
  }
  playBtn.addEventListener('click', () => {
    if (video.paused) { if (video.currentTime < start || video.currentTime >= end - 0.05) video.currentTime = start; void video.play() } else video.pause()
  })
  vid.addEventListener('click', (e) => { if (e.target === video) playBtn.click() })
  video.addEventListener('play', () => { paintPlay(); tick() })
  video.addEventListener('pause', paintPlay)

  // ---- 장면 저장 (보고 있는 프레임 한 장을 원본 크기 PNG 로)
  // 지금 화면에 실제로 그려진 프레임의 시각. currentTime 은 재생 중 화면보다 앞서갈 수 있다
  let shown: number | null = null
  let frameBusy = false
  let roomTakesFrames = false
  let cardTimer: ReturnType<typeof setTimeout> | undefined
  const frameCard = h('div', { class: 'frame-card', role: 'status', hidden: true })
  const saveFrameBtn = h('button', { class: 'frame-save', 'aria-keyshortcuts': 'F', onclick: () => void saveFrame() })
  const frameRow = h('div', { class: 'frame-row' },
    h('div', { class: 'frame-nav' },
      h('button', { 'aria-label': t('vPrevFrame'), title: t('vPrevFrame'), onclick: () => step(-1) }, icon('chevronLeft', 18)),
      timeEl,
      h('button', { 'aria-label': t('vNextFrame'), title: t('vNextFrame'), onclick: () => step(1) }, icon('chevron', 18))),
    saveFrameBtn)
  function paintSaveFrame() {
    saveFrameBtn.disabled = frameBusy || !!running
    saveFrameBtn.replaceChildren(icon('camera', 18), frameBusy ? t('vFrameBusy') : t('vFrame'), h('kbd', { 'aria-hidden': 'true' }, 'F'))
  }
  function watchShown() {
    if (!alive || !video.requestVideoFrameCallback) return
    video.requestVideoFrameCallback((_now, meta) => { shown = meta.mediaTime; watchShown() })
  }
  video.addEventListener('seeking', () => { shown = null })
  watchShown()
  function step(dir: 1 | -1) {
    const now = video.currentTime || 0
    seek(frameTimes.length ? stepFrameTimes(frameTimes, now, dir) : stepFrame(now, fps, dir, duration))
  }
  /** 멈춘 뒤 화면에 보이는 프레임의 시각 */
  async function shownTime(): Promise<number> {
    if (!video.paused) { video.pause(); await new Promise((r) => setTimeout(r, 60)) } // 멈추는 순간 그려지던 프레임까지 기다린다
    for (let i = 0; i < 25 && (video.seeking || shown == null); i++) await new Promise((r) => setTimeout(r, 20))
    return shown ?? video.currentTime
  }
  function hideCard() { clearTimeout(cardTimer); frameCard.hidden = true }
  function showCard(title: string, ok: boolean, f: GrabbedFrame | null, fname = '', retry = false) {
    clearTimeout(cardTimer)
    frameCard.classList.toggle('err', !ok)
    const parts: (HTMLElement | null)[] = [
      f?.canvas ?? null,
      h('div', { class: 'fc-text' },
        h('div', { class: 'fc-title' }, icon(ok ? 'check' : 'x', 16), title),
        f ? h('div', { title: fname }, fname) : null,
        f ? h('div', {}, `${f.width}×${f.height} · ${fmtBytes(f.blob.size)}`) : null,
        f?.hdr ? h('div', {}, t('vFrameHdr')) : null),
      retry && f ? h('button', { onclick: async () => { download(await f.blob.arrayBuffer(), fname, 'image/png'); hideCard() } }, t('download')) : null,
    ]
    frameCard.replaceChildren(...parts.filter((n) => n != null))
    frameCard.hidden = false
    if (!retry) cardTimer = setTimeout(hideCard, 5000)
  }
  /** 방 안(embed)이면 방에 새 파일로 올리고, 단독 화면이면 내려받는다. 자르기 구간과 변경 표시는 건드리지 않는다 */
  async function saveFrame() {
    if (!file || frameBusy || running) return
    saveFrameBtn.style.minWidth = saveFrameBtn.offsetWidth + 'px' // '저장하는 중…' 으로 바뀌어도 폭이 줄지 않게
    frameBusy = true
    hideCard(); paintSaveFrame()
    let f: GrabbedFrame | null = null
    let fname = ''
    try {
      f = await grabFrame(file, await shownTime())
      fname = frameFileName(name, f.time)
      // 배포 전부터 열려 있던 방 화면은 프레임을 받을 줄 모른다. 물어보고 답이 없으면 내려받는다
      if (host.bridge && !roomTakesFrames) roomTakesFrames = await host.bridge.request('canShareFrame', {}, 1500)
      if (host.bridge && roomTakesFrames) {
        const bytes = await f.blob.arrayBuffer()
        const ok = await host.bridge.request('shareFrame', { name: fname, bytes }, 180_000, [bytes])
        if (alive) showCard(t(ok ? 'vFrameRoom' : 'vFrameRoomFail'), ok, f, fname, !ok)
      } else {
        download(await f.blob.arrayBuffer(), fname, 'image/png')
        if (alive) showCard(t('vFrameDl'), true, f, fname)
      }
    } catch (e: any) {
      if (alive) showCard(t(e?.code === 'UNSUPPORTED_CODEC' ? 'vCodecUnsupported' : 'vFrameFail'), false, null)
    } finally {
      frameBusy = false
      paintSaveFrame()
    }
  }

  // ---- 타임라인
  const film = h('div', { class: 'film' })
  const dimL = h('div', { class: 'dim' })
  const dimR = h('div', { class: 'dim' })
  const hStart = h('div', { class: 'trim', role: 'slider', 'aria-label': t('vStart'), tabindex: '0' })
  const hEnd = h('div', { class: 'trim', role: 'slider', 'aria-label': t('vEnd'), tabindex: '0' })
  const head = h('div', { class: 'head' })
  const line = h('div', { class: 'timeline' }, film, dimL, dimR, hStart, hEnd, head)
  const timesEl = h('div', { class: 'times' })
  function paintTimeline() {
    const fs = timeToFrac(start, duration) * 100, fe = timeToFrac(end, duration) * 100
    hStart.style.left = fs + '%'; hEnd.style.left = fe + '%'
    dimL.style.left = '0'; dimL.style.width = fs + '%'
    dimR.style.left = fe + '%'; dimR.style.width = 100 - fe + '%'
    paintHead()
  }
  function paintHead() {
    head.style.left = timeToFrac(video.currentTime || 0, duration) * 100 + '%'
    timeEl.textContent = `${fmtTime(video.currentTime || 0)} / ${fmtTime(duration)}`
  }
  function tick() {
    paintHead()
    if (!video.paused && video.currentTime >= end) { video.pause(); video.currentTime = end; paintHead() }
    if (!video.paused && alive) requestAnimationFrame(tick)
  }
  video.addEventListener('timeupdate', paintHead)
  let dragWho: 'start' | 'end' | 'seek' | null = null
  const timeAt = (e: PointerEvent) => { const r = line.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1))) * duration }
  function setTrim(c: { start: number; end: number }, seekTo?: number) {
    start = c.start; end = c.end
    if (seekTo != null) video.currentTime = seekTo
    markDirty(); paintTimeline(); renderTimes(); renderPanel()
  }
  line.addEventListener('pointerdown', (e) => {
    line.setPointerCapture(e.pointerId)
    const target = e.target as HTMLElement
    dragWho = target === hStart ? 'start' : target === hEnd ? 'end' : 'seek'
    if (dragWho !== 'seek') pushUndo()
    if (dragWho === 'seek') { video.currentTime = timeAt(e); paintHead() }
  })
  line.addEventListener('pointermove', (e) => {
    if (!dragWho) return
    const tm = timeAt(e)
    if (dragWho === 'seek') { video.currentTime = tm; paintHead(); return }
    const c = dragHandle(dragWho, tm, start, end, duration)
    setTrim(c, dragWho === 'start' ? c.start : c.end)
  })
  const stopDrag = () => { dragWho = null }
  line.addEventListener('pointerup', stopDrag)
  line.addEventListener('pointercancel', stopDrag)
  for (const [el, who] of [[hStart, 'start'], [hEnd, 'end']] as const) {
    el.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 1 : 1 / fps
      const d = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      if (!d) return
      e.preventDefault(); e.stopPropagation()
      pushUndo()
      const c = dragHandle(who, (who === 'start' ? start : end) + d, start, end, duration)
      setTrim(c, who === 'start' ? c.start : c.end)
    })
  }
  function timeField(label: string, value: number, on: (n: number) => void) {
    const btn = h('button', { class: 'text-btn', 'aria-label': label, title: label, onclick: () => {
      const inp = h('input', { type: 'number', step: '0.1', min: '0', max: String(duration), value: value.toFixed(1), 'aria-label': label }) as HTMLInputElement
      const done = () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) { pushUndo(); on(v) } else renderTimes() }
      inp.addEventListener('change', done)
      inp.addEventListener('blur', done)
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur() })
      btn.replaceWith(inp); inp.focus(); inp.select()
    } }, fmtTime(value))
    return btn
  }
  function renderTimes() {
    timesEl.replaceChildren(
      timeField(t('vStart'), start, (n) => setTrim(clampTrim(n, end, duration), clampTrim(n, end, duration).start)),
      h('span', { class: 'muted' }, t('vSelected', { len: fmtTime(end - start) })),
      timeField(t('vEnd'), end, (n) => setTrim(clampTrim(start, n, duration), clampTrim(start, n, duration).end)),
    )
  }
  async function makeFilm() {
    film.replaceChildren()
    const N = 10
    const tv = h('video', { muted: true, preload: 'auto', src: url }) as HTMLVideoElement
    await new Promise<void>((res) => { tv.addEventListener('loadeddata', () => res(), { once: true }); tv.addEventListener('error', () => res(), { once: true }) })
    const w = 96, hh = Math.max(1, Math.round(w * (vh / (vw || 1))))
    for (let i = 0; i < N && alive; i++) {
      const c = document.createElement('canvas'); c.width = w; c.height = hh
      film.append(c)
      await new Promise<void>((res) => { tv.addEventListener('seeked', () => res(), { once: true }); tv.currentTime = ((i + 0.5) / N) * duration })
      try { c.getContext('2d')!.drawImage(tv, 0, 0, w, hh) } catch { /* 썸네일만 비운다 */ }
    }
    tv.removeAttribute('src'); tv.load()
  }

  function markDirty() { dirty = true; host.notifyDirty(true); result = null }

  // ---- 패널
  const SIZES: { label: string; mb: number | null | 'custom' }[] = [
    { label: t('vQualityOrig'), mb: null }, { label: t('chipMB', { n: 25 }), mb: 25 }, { label: t('chipMB', { n: 10 }), mb: 10 }, { label: t('chipCustom'), mb: 'custom' },
  ]
  function renderPanel() {
    if (!alive) return
    paintSaveFrame()
    const custom = numberInput(targetMB && customOn ? targetMB : null, (v) => { targetMB = v; markDirty(); renderSummary() }, { min: 1, step: 1, placeholder: 'MB' })
    const busyNow = !!running
    const only = sound === 'only'
    shell.panel.replaceChildren(
      section(t('vSound'), hasAudio
        ? segment<Sound>([['keep', t('vSoundKeep')], ['mute', t('vSoundMute')], ['only', t('vSoundOnly')]], sound, (v) => { if (running) return renderPanel(); sound = v; markDirty(); renderPanel() })
        : h('div', { class: 'muted' }, t('vNoSound')),
        only ? h('div', { class: 'muted' }, t('vSoundOnlyNote')) : null),
      // 소리만 만들 때는 화면 형식·크기·화질을 고를 일이 없다
      ...(only ? [] : [section(t('vFormat'), segment<Fmt>([['mp4', 'MP4'], ['webm', 'WebM']], fmt, (f) => { fmt = f; markDirty(); renderPanel() })),
      section(t('vTarget'),
        h('div', { class: 'chips' }, ...SIZES.map((s) => chip(s.label, s.mb === 'custom' ? customOn : !customOn && targetMB === s.mb, () => {
          if (s.mb === 'custom') { customOn = true; renderPanel(); return }
          customOn = false; targetMB = s.mb; markDirty(); renderPanel()
        }, busyNow))),
        customOn ? custom : null),
      section(t('vQuality'), h('div', { class: 'chips' },
        chip(t('vQualityOrig'), maxShort == null, () => { maxShort = null; markDirty(); renderPanel() }, busyNow),
        chip('1080p', maxShort === 1080, () => { maxShort = 1080; markDirty(); renderPanel() }, busyNow),
        chip('720p', maxShort === 720, () => { maxShort = 720; markDirty(); renderPanel() }, busyNow)))]),
      ...(status ? [h('div', { class: 'muted' }, status)] : []),
      h('div', { class: 'muted vkeys' }, t('vKeys')),
    )
    renderSummary()
    if (running) { prog ??= progressBlock(() => { cancelled = true; void running?.cancel() }); shell.setPrimary(prog.el) }
    else { prog = null; shell.setPrimary(primaryButton(t(host.bridge ? 'vMakeRoom' : 'vMakeDl'), () => void makeAndSave())) }
  }
  function renderSummary() {
    if (!file) return
    const len = fmtTime(end - start)
    if (result) shell.setSummary(t('vSummaryExact', { len, size: fmtBytes(result.blob.size) }), null)
    else shell.setSummary(t('vSummary', { len, size: fmtBytes(sound === 'only' ? audioBytes * (end - start) : estimateBytes(file.size, duration, end - start, targetMB != null ? targetBytes(targetMB) : null)) }), null)
  }

  /** AAC 로 만들 수 있으면 AAC(어디서나 재생), 없으면 원래 소리를 그대로 담는다 */
  async function audioCodec(mb: typeof import('mediabunny'), bitrate?: number) {
    return (await mb.canEncodeAudio('aac', { bitrate: bitrate ?? 128_000 }).catch(() => false)) ? { codec: 'aac' as const } : {}
  }

  async function convert(): Promise<void> {
    if (!file) throw new BridgeError('NOT_OPENED', 'no video opened')
    if (running) throw new BridgeError('BUSY', 'already running')
    cancelled = false
    try {
      const only = sound === 'only'
      const trimmed = end - start
      const tb = targetMB != null && !only ? targetBytes(targetMB) : null
      const audioOn = hasAudio && sound !== 'mute'
      const steps = tb != null ? shrinkSteps(vw, vh, maxShort) : [maxShort]
      let bitrate = tb != null && needsBitrateCap(file.size, duration, trimmed, tb) ? computeVideoBitrate({ targetBytes: tb, durationSec: trimmed, hasAudio: audioOn }) : undefined
      let best: Blob | null = null
      let used: number | null = null // 목표에 맞추려고 줄인 짧은 변
      status = ''
      // 브라우저의 영상 압축기는 비트레이트를 지키지 않을 때가 있다. 목표를 넘으면 화질을, 그래도 넘으면 화면 크기를 줄여 다시 만든다
      for (let i = 0, lowered = false; ;) {
        const last = i === steps.length - 1
        const r = await encodeOnce(steps[i], bitrate, tb, last)
        if (r.blob && (!best || r.blob.size < best.size)) { best = r.blob; used = i > 0 ? steps[i] : null }
        if (tb == null || (r.blob && r.blob.size <= tb)) break
        const full = computeVideoBitrate({ targetBytes: tb, durationSec: trimmed, hasAudio: audioOn })
        const low = lowered ? null : lowerBitrate(bitrate ?? full, r.estimate, tb)
        if (low) { bitrate = low; lowered = true }
        else if (!last) { i++; bitrate = full; lowered = false }
        else break
        status = t('vShrinking', { mb: targetMB!, size: low ? t('vShrinkMore') : t('vShrinkTo', { p: steps[i]! }) })
      }
      const out: Out = only ? 'm4a' : fmt
      const over = tb != null && best!.size > tb
      result = { blob: best!, fmt: out, ...(over ? { over } : {}) }
      status = over ? t('vOverTarget', { mb: targetMB!, size: fmtBytes(best!.size) }) : used ? t('vShrunk', { mb: targetMB!, p: used }) : t('vDone')
      host.toast(status)
    } catch (e: any) {
      if (cancelled || e?.name === 'ConversionCanceledError') { status = t('cancelled'); throw new BridgeError('CANCELLED', t('cancelled')) }
      status = String(e?.message || e)
      throw e instanceof BridgeError ? e : new BridgeError('CONVERT_FAILED', String(e?.message || e))
    } finally {
      running = null
      shell.busy(false)
      host.progress(null, '')
      renderPanel()
    }
  }

  /** 한 번 만든다. 목표(tb)를 넘을 것이 확실하면 끝까지 만들지 않고 blob 없이 예상 크기만 돌려준다 (마지막 시도는 끝까지 만든다) */
  async function encodeOnce(short: number | null, bitrate: number | undefined, tb: number | null, last: boolean): Promise<{ blob: Blob | null; estimate: number }> {
    const src = file!
    const mb = await import('mediabunny')
    const input = new mb.Input({ source: new mb.BlobSource(src), formats: mb.ALL_FORMATS })
    let sink: BlobSink | null = null
    let written = 0, done = 0, tooBig = false
    try {
      const trimmed = end - start
      const trimOpt = start > 0 || end < duration ? { start, end } : undefined
      const sz = fitSize(vw, vh, short)
      const resize = short && Math.min(vw, vh) > short ? { width: sz.width, height: sz.height, fit: 'contain' as const } : {}
      const only = sound === 'only'
      const big = !only && estimateBytes(src.size, duration, trimmed, tb) > BIG_OUTPUT
      if (big) sink = new BlobSink()
      // 큰 mp4 는 앞에 목차 자리를 비워 두고 나중에 채운다(reserve): 메모리를 쓰지 않으면서 받는 쪽에서 바로 재생된다.
      // 목표 크기가 있을 때도 reserve 로 써야 만드는 중에 얼마나 커졌는지 알 수 있다
      const output = new mb.Output({
        format: only || fmt === 'mp4' ? new mb.Mp4OutputFormat(big || tb != null ? { fastStart: 'reserve' } : {}) : new mb.WebMOutputFormat(),
        target: sink ? new mb.StreamTarget(sink.writable(), { chunked: true, chunkSize: 16 * 1024 * 1024 }) : new mb.BufferTarget(),
      })
      const conversion = await mb.Conversion.init({
        input, output,
        ...(trimOpt ? { trim: trimOpt } : {}),
        // 장면 중간에서 자르면 그대로 옮긴 파일에 잘라낸 앞부분(최대 몇 초)이 숨은 채 남는다. 가리려고 자른 장면일 수 있어 그때는 다시 압축한다.
        // 여유 0.025초는 소리 한 조각(약 0.023초) 때문이다
        copy: { boundaryTolerance: 0.025 },
        // 화질·크기를 바꾸지 않으면 quality 를 주지 않는다: 다시 압축하지 않고 그대로 옮겨 빠르고 화질이 같다
        video: only ? { discard: true } : { ...resize, ...(bitrate ? { bitrate } : resize.width ? { quality: mb.QUALITY_HIGH } : {}) },
        audio: sound === 'mute' ? { discard: true } : only ? await audioCodec(mb) : { ...(tb != null && hasAudio ? { bitrate: 128_000 } : {}) },
        showWarnings: false,
      })
      if (!conversion.isValid || !conversion.utilizedTracks.some((tr: any) => (only ? tr.isAudioTrack() : tr.isVideoTrack()))) throw new BridgeError('UNSUPPORTED_CODEC', t('vCodecUnsupported'))
      if (cancelled) throw new BridgeError('CANCELLED', t('cancelled'))
      running = conversion
      renderPanel()
      shell.busy(true)
      const check = () => {
        if (tb == null || last || tooBig || !willOverflow(written, done, tb)) return
        tooBig = true
        void conversion.cancel()
      }
      if (tb != null) output.target.on('write', ({ end: at }) => { written = Math.max(written, at); check() })
      conversion.onProgress = (p: number) => {
        done = p
        const pct = Math.round(p * 100)
        prog?.set(pct)
        host.progress(pct, status || t('working'))
        check()
      }
      try { await conversion.execute() } catch (e) {
        if (tooBig && !cancelled) return { blob: null, estimate: written / Math.max(0.01, done) }
        throw e
      }
      if (tooBig) return { blob: null, estimate: written / Math.max(0.01, done) }
      const buf = sink ? null : (output.target as any).buffer as ArrayBuffer | null
      const type = MIME[only ? 'm4a' : fmt]
      const blob = sink ? sink.toBlob(type) : buf && new Blob([buf], { type })
      if (!blob?.size) throw new BridgeError('ENCODE_FAILED', 'no output')
      // 디스크가 모자라면 Blob 은 만들 때가 아니라 읽을 때 실패한다. 저장했다고 알리기 전에 끝을 읽어 본다
      if (sink) await blob.slice(-1).arrayBuffer().catch(() => { throw new BridgeError('NO_SPACE', 'blob storage full') })
      return { blob, estimate: blob.size }
    } finally {
      sink?.clear()
      input.dispose()
    }
  }

  /** 만들기 = 변환 + 저장. 방 안(embed)이면 부모에게 '방에 새 파일로 올리기'를 요청하고, 단독 화면이면 내려받는다 */
  async function makeAndSave(via: 'button' | 'key' = 'button') {
    if (running) return
    try {
      if (!result) {
        await convert()
        // 고른 크기에 못 맞췄으면 말없이 올리지 않는다. 안내를 보고 한 번 더 누르면 그대로 쓴다
        if ((result as { over?: boolean } | null)?.over) return
      }
    } catch { return }
    const r = result
    if (!r) return
    const base = name.replace(/\.[^.]+$/, '') || 'video'
    if (host.bridge) {
      const ok = await host.bridge.request('saveRequest', { via }, 5000) // 부모는 방에 올리지 않은 영상이면 단축키 저장을 내려받기로 처리한다
      if (!ok) host.toast(t('vSaveFail'))
    } else {
      download(r.blob, `${base}.${r.fmt}`, MIME[r.fmt])
      dirty = false; host.notifyDirty(false)
    }
  }

  // ---- 단축키 (캡컷 PC 기준)
  function seek(tm: number) { video.pause(); video.currentTime = Math.min(duration, Math.max(0, tm)); paintHead() }
  function onKey(e: KeyboardEvent) {
    if (!file || e.defaultPrevented || e.isComposing) return
    const el = e.target as HTMLElement | null
    if (el && (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))) return
    const act = videoKeyAction(e)
    if (!act) return
    if ((act === 'prevFrame' || act === 'nextFrame' || act === 'back1s' || act === 'fwd1s') && (el === hStart || el === hEnd)) return
    if (running && act !== 'play') return
    e.preventDefault()
    const now = video.currentTime || 0
    switch (act) {
      case 'play': if (!running) playBtn.click(); break
      case 'prevFrame': step(-1); break
      case 'nextFrame': step(1); break
      case 'saveFrame': if (!e.repeat) void saveFrame(); break
      case 'back1s': seek(now - 1); break
      case 'fwd1s': seek(now + 1); break
      case 'prevPoint': seek(nextPoint(now, [0, start, end, duration], -1)); break
      case 'nextPoint': seek(nextPoint(now, [0, start, end, duration], 1)); break
      case 'trimLeft': { if (now >= end - 0.1) { host.toast(t('vTrimNo')); break } pushUndo(); setTrim(clampTrim(now, end, duration)); break }
      case 'trimRight': { if (now <= start + 0.1) { host.toast(t('vTrimNo')); break } pushUndo(); setTrim(clampTrim(start, now, duration)); break }
      case 'undo': { const p = undoStack.pop(); if (p) { redoStack.push({ start, end }); setTrim(p) } break }
      case 'redo': { const n = redoStack.pop(); if (n) { undoStack.push({ start, end }); setTrim(n) } break }
      case 'save': void makeAndSave('key'); break
    }
  }
  window.addEventListener('keydown', onKey)

  const tool: Tool = {
    takesBlob: true,
    async open(n, bytes) {
      name = n
      file = bytes instanceof Blob ? bytes.slice(0, bytes.size, '') : new Blob([bytes])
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
        const at = await input.getPrimaryAudioTrack()
        hasAudio = !!at
        try { audioBytes = at ? (await at.computePacketStats(200)).averageBitrate / 8 : 0 } catch { audioBytes = 16_000 }
        try { const st = await vt.computePacketStats(90); if (st.averagePacketRate > 1 && st.averagePacketRate < 241) fps = st.averagePacketRate } catch { fps = 30 }
      } catch (e: any) {
        throw e instanceof BridgeError ? e : new BridgeError('DECODE_FAILED', t('decodeFailed'))
      } finally { input.dispose() }
      start = 0; end = +duration.toFixed(2)
      fmt = 'mp4'; sound = 'keep'
      result = null; dirty = false
      undoStack.length = 0; redoStack.length = 0
      frameTimes = []; hideCard()
      const opened = file
      readFrameTimes(opened).then((ts) => { if (file === opened) frameTimes = ts }).catch(() => { /* 평균 fps 로 옮긴다 */ })
      shell.stage.replaceChildren(vid)
      shell.stage.parentElement!.append(frameCard)
      shell.setItems([], () => {})
      shell.setFile(name, `${vw}×${vh} · ${fmtTime(duration)} · ${fmtBytes(file.size)}`)
      shell.setTitle(t('videoTitle'))
      shell.setZoomTarget(vid, vw, vh)
      shell.zoomEnabled(false)
      shell.strip.hidden = false
      shell.strip.replaceChildren(frameRow, line, timesEl)
      paintTimeline(); renderTimes(); renderPanel(); paintPlay()
      void makeFilm()
    },
    async export(format?: string, asBlob = false): Promise<ExportResult> {
      if (format === 'pdf') throw new BridgeError('UNSUPPORTED', 'pdf export is not supported for video')
      if (!file) throw new BridgeError('NOT_OPENED', 'no video opened')
      if (!result) {
        await convert()
        if (result!.over) throw new BridgeError('OVER_TARGET', status)
      }
      const r = result!
      const base = name.replace(/\.[^.]+$/, '') || 'video'
      const meta = { ext: r.fmt, mime: MIME[r.fmt], name: `${base}.${r.fmt}` }
      return asBlob ? { bytes: new ArrayBuffer(0), blob: r.blob, ...meta } : { bytes: await r.blob.arrayBuffer(), ...meta }
    },
    isDirty: () => dirty,
    markSaved() { dirty = false },
    dispose() { alive = false; clearTimeout(cardTimer); frameCard.remove(); window.removeEventListener('keydown', onKey); video.pause(); if (url) URL.revokeObjectURL(url); void running?.cancel() },
  }
  return tool
}
export default factory
