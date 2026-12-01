import { OCR_FILES, type OcrLang } from './ocrManifest'

export interface OcrLine { poly: [number, number][]; text: string; score: number }

async function fetchBlobUrl(url: string, onBytes: (n: number) => void): Promise<string> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`download failed: ${url} (${res.status})`)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    onBytes(value.byteLength)
  }
  return URL.createObjectURL(new Blob(chunks as BlobPart[], { type: 'application/x-tar' }))
}

let current: { lang: OcrLang; ocr: any } | null = null

/** 모델을 받고 엔진을 만든다. onProgress(0..1) */
export async function loadOcr(lang: OcrLang, onProgress: (frac: number, label: string) => void) {
  if (current?.lang === lang) return current.ocr
  const rec = OCR_FILES.rec[lang]
  const total = OCR_FILES.det.bytes + rec.bytes
  let got = 0
  const bump = (n: number) => { got += n; onProgress(Math.min(0.9, (got / total) * 0.9), 'download') }
  const [detUrl, recUrl] = await Promise.all([fetchBlobUrl(OCR_FILES.det.url, bump), fetchBlobUrl(rec.url, bump)])
  onProgress(0.92, 'init')
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
  const ocr = await PaddleOCR.create({
    textDetectionModelName: OCR_FILES.det.name,
    textDetectionModelAsset: { url: detUrl },
    textRecognitionModelName: rec.name,
    textRecognitionModelAsset: { url: recUrl },
    ortOptions: { backend: 'wasm', numThreads: 1, simd: true, proxy: true },
  } as any)
  if (current) await current.ocr.dispose?.()
  current = { lang, ocr }
  onProgress(1, 'ready')
  return ocr
}

/** 인식에 넘길 긴 변 상한. 이보다 크면 줄여서 읽고 좌표는 원본 크기로 되돌린다 */
export const OCR_MAX_SIDE = 2000

export async function recognize(lang: OcrLang, canvas: HTMLCanvasElement): Promise<OcrLine[]> {
  if (!current || current.lang !== lang) throw new Error('OCR not loaded')
  const long = Math.max(canvas.width, canvas.height)
  const k = long > OCR_MAX_SIDE ? OCR_MAX_SIDE / long : 1
  let src: HTMLCanvasElement = canvas
  if (k < 1) {
    src = document.createElement('canvas')
    src.width = Math.round(canvas.width * k); src.height = Math.round(canvas.height * k)
    const x = src.getContext('2d')!
    x.imageSmoothingQuality = 'high'
    x.drawImage(canvas, 0, 0, src.width, src.height)
  }
  const [res] = await current.ocr.predict(src)
  const items = (res.items as OcrLine[]).filter((i) => i.text && i.text.trim())
  return k < 1 ? items.map((i) => ({ ...i, poly: i.poly.map(([x, y]) => [x / k, y / k] as [number, number]) })) : items
}

export function isLoaded(lang: OcrLang) { return current?.lang === lang }
