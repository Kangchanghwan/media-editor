import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { applyEffect, expandRect, mergeBoxes, type Method, type Rect } from '../photo/effects'
import { RegionLayer } from '../photo/regions'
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
  run(canvas, 0, 0)
  const W = canvas.width, H = canvas.height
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

export function mount({ session, preview, panel, host }: TabCtx) {
  const layer = new RegionLayer(preview, session.canvas)
  let method: Method = 'blur'
  const msg = h('div', { class: 'muted' }, t('faceHint'))
  const findBtn = h('button', { class: 'primary' }, t('faceDetect')) as HTMLButtonElement
  const applyBtn = h('button', { class: 'primary', disabled: true }, t('apply')) as HTMLButtonElement
  const chips = h('div', { class: 'row' })
  const METHODS: [Method, string][] = [['blur', t('methodBlur')], ['mosaic', t('methodMosaic')], ['fill', t('methodFill')]]
  const renderChips = () => chips.replaceChildren(...METHODS.map(([m, l]) => h('button', { class: 'chip', 'aria-pressed': String(method === m), onclick: () => { method = m; renderChips() } }, l)))
  renderChips()
  const sync = () => { applyBtn.disabled = layer.selected.length === 0 }
  layer.onChange(sync)

  findBtn.addEventListener('click', async () => {
    findBtn.disabled = true
    msg.textContent = t('working')
    try {
      const faces = await detectFaces(session.canvas)
      layer.setBoxes(faces)
      msg.textContent = faces.length ? `${t('faceFound', { n: faces.length })} · ${t('faceHint')}` : t('faceNone')
    } catch (e: any) {
      msg.textContent = String(e?.message || e)
    } finally { findBtn.disabled = false }
  })
  applyBtn.addEventListener('click', () => {
    const sel = layer.selected
    if (!sel.length) return
    session.edit((ctx) => { for (const b of sel) applyEffect(ctx, b, method) })
    layer.clear()
    host.toast(t('apply'))
  })
  panel.append(h('div', { class: 'row' }, findBtn), msg, chips, h('div', { class: 'muted' }, t('safestHint')), h('div', { class: 'row' }, applyBtn))
  return () => layer.destroy()
}
