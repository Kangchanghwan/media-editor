import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { applyEffect, expandRect, mergeBoxes, type Method, type Rect } from '../photo/effects'
import { RegionLayer } from '../photo/regions'
import { createLivePreview } from '../photo/livePreview'
import { icon } from '../ui/icons'
import { primaryButton, section, segment, slider, textButton } from '../ui/widgets'
import type { TabCtx } from '../tools/photo'

let detectorP: Promise<any> | null = null
async function getDetector() {
  detectorP ??= (async () => {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks('/models/mediapipe-wasm')
    return FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/face/blaze_face_short_range.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.5,
    })
  })()
  detectorP.catch(() => { detectorP = null })
  return detectorP
}

/** 짧은 거리용 모델이라 작은 얼굴은 전체 한 번 + 겹치는 타일로 다시 찾는다 */
async function detectFaces(canvas: HTMLCanvasElement): Promise<Rect[]> {
  const det = await getDetector()
  const out: Rect[] = []
  const run = (src: HTMLCanvasElement, ox: number, oy: number) => {
    const res = det.detect(src)
    for (const d of res.detections) {
      const b = d.boundingBox
      if (b) out.push({ x: b.originX + ox, y: b.originY + oy, w: b.width, h: b.height })
    }
  }
  const W = canvas.width, H = canvas.height
  // 단거리 모델은 입력이 작아서 큰 얼굴을 놓친다. 전체를 여러 배율로 줄여 각각 찾는다
  run(canvas, 0, 0)
  for (const side of [640, 320]) {
    const k = side / Math.max(W, H)
    if (k >= 1) continue
    const sc = document.createElement('canvas')
    sc.width = Math.max(1, Math.round(W * k)); sc.height = Math.max(1, Math.round(H * k))
    const sctx = sc.getContext('2d')!
    sctx.imageSmoothingQuality = 'high'
    sctx.drawImage(canvas, 0, 0, sc.width, sc.height)
    const n = out.length
    run(sc, 0, 0)
    for (let i = n; i < out.length; i++) { out[i] = { x: out[i].x / k, y: out[i].y / k, w: out[i].w / k, h: out[i].h / k } }
  }
  if (Math.max(W, H) >= 900) {
    const tw = Math.round(W * 0.6), th = Math.round(H * 0.6)
    for (const fx of [0, 1]) for (const fy of [0, 1]) {
      const ox = fx ? W - tw : 0, oy = fy ? H - th : 0
      const tile = document.createElement('canvas')
      tile.width = tw; tile.height = th
      tile.getContext('2d')!.drawImage(canvas, ox, oy, tw, th, 0, 0, tw, th)
      run(tile, ox, oy)
    }
  }
  return mergeBoxes(out).map((r) => expandRect(r, 0.2))
}

export function mount({ session, preview, panel, host, shell }: TabCtx) {
  const live = createLivePreview(shell, session, preview)
  const layer = new RegionLayer(preview, live.canvas, 'toggle')
  let method: Method = 'blur'
  let strength = 1
  let phase: 'detecting' | 'done' | 'error' = 'detecting'
  let detected = 0
  let errMsg = ''
  let alive = true
  const thumbs = new Map<number, HTMLCanvasElement>()

  function thumbFor(b: { id: number; x: number; y: number; w: number; h: number }) {
    let c = thumbs.get(b.id)
    if (c) return c
    c = document.createElement('canvas')
    c.width = c.height = 96
    const side = Math.max(b.w, b.h)
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2
    c.getContext('2d')!.drawImage(session.canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, 96, 96)
    thumbs.set(b.id, c)
    return c
  }

  const top = h('div', { class: 'sect' })
  const grid = h('div', { class: 'face-grid' })
  const opts = h('div', { class: 'sect' })
  panel.append(top, grid, opts)

  function renderOpts() {
    opts.replaceChildren(
      segment<Method>([['blur', t('methodBlur')], ['mosaic', t('methodMosaic')], ['fill', t('methodFill')]], method, (m) => { method = m; renderOpts(); sync() }),
      ...(method === 'fill' ? [] : [section(t('strength'), slider(50, 200, Math.round(strength * 100), (v) => { strength = v / 100; sync() }, 10))]),
    )
  }

  function sync() {
    const sel = layer.selected
    live.update(sel, method, strength)
    // 위쪽: 상태 줄 + 전체 선택/해제 + 직접 그리기
    const status = phase === 'detecting'
      ? h('div', { class: 'muted' }, t('faceDetecting') + '…')
      : phase === 'error' ? h('div', { class: 'warn' }, errMsg)
      : layer.boxes.length || detected ? h('div', { class: 'muted' }, t('faceFound', { n: layer.boxes.length }))
      : h('div', { class: 'muted' }, t('faceNoneDraw'))
    const allOn = layer.boxes.length > 0 && layer.boxes.every((b) => b.on)
    top.replaceChildren(
      status,
      h('div', { class: 'row' },
        layer.boxes.length ? textButton(allOn ? t('selectNone') : t('selectAll'), () => layer.setAllOn(!allOn)) : null as any,
        textButton(t('drawArea'), () => { layer.drawEnabled = !layer.drawEnabled; sync() }, layer.drawEnabled),
      ),
    )
    grid.replaceChildren(...layer.boxes.map((b) =>
      h('button', { class: 'face-cell', 'aria-pressed': String(b.on), 'aria-label': String(b.num), onclick: () => layer.toggle(b.id) },
        thumbFor(b), h('span', { class: 'badge' }, String(b.num)), h('span', { class: 'tick' }, icon('check', 12)))))
    shell.setPrimary(phase === 'detecting' ? null : primaryButton(t('applyN', { n: sel.length }), apply, sel.length === 0))
  }
  layer.onChange(sync)

  function apply() {
    const sel = layer.selected
    if (!sel.length) return
    session.edit((ctx) => { for (const b of sel) applyEffect(ctx, b, method, strength) })
    layer.clear()
    thumbs.clear()
    live.update([], method, strength, true)
    host.toast(t('apply'))
  }

  renderOpts()
  sync()
  shell.busy(true)
  void (async () => {
    try {
      const faces = await detectFaces(session.canvas)
      if (!alive) return
      detected = faces.length
      phase = 'done'
      layer.setBoxes(faces)
    } catch (e: any) {
      if (!alive) return
      phase = 'error'; errMsg = String(e?.message || e)
      sync()
    } finally { if (alive) { shell.busy(false); sync() } }
  })()
  const off = session.onChange(() => live.update(layer.selected, method, strength, true))
  return () => { alive = false; off(); layer.destroy(); live.destroy(); shell.setPrimary(null); shell.busy(false) }
}
