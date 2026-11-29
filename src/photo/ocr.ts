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

export async function recognize(lang: OcrLang, canvas: HTMLCanvasElement): Promise<OcrLine[]> {
  if (!current || current.lang !== lang) throw new Error('OCR not loaded')
  const [res] = await current.ocr.predict(canvas)
  return (res.items as OcrLine[]).filter((i) => i.text && i.text.trim())
}

export function isLoaded(lang: OcrLang) { return current?.lang === lang }
