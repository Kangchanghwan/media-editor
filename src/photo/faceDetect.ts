import { expandRect, mergeBoxes, type Rect } from './effects'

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
export async function detectFaces(canvas: HTMLCanvasElement): Promise<Rect[]> {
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

