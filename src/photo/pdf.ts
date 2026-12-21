import { PDFDocument } from 'pdf-lib'
import { a4Layout, pageSizeFor, type PageMode } from '../lib/pdfLayout'

/** canvas 들을 한 쪽씩 담은 PDF 바이트 */
export async function buildPdf(pages: HTMLCanvasElement[], jpegQuality = 0.88, mode: PageMode = 'fit'): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  for (const cv of pages) {
    const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', jpegQuality))
    const img = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()))
    if (mode === 'a4') {
      const l = a4Layout(cv.width, cv.height)
      const page = doc.addPage([l.page.width, l.page.height])
      page.drawImage(img, l.image)
      continue
    }
    const { width, height } = pageSizeFor(cv.width, cv.height)
    const page = doc.addPage([width, height])
    page.drawImage(img, { x: 0, y: 0, width, height })
  }
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

const PDF_MAX_SIDE = 14400

/** 이미지 한 장을 원본 해상도(1px = 1pt) 그대로 한 쪽 PDF 로. 너무 크면 A4 비율로 줄인다. EXIF 회전은 canvas 에 이미 반영돼 있다. */
export async function buildSinglePagePdf(cv: HTMLCanvasElement, kind: string): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  const jpeg = kind === 'jpeg' || kind === 'jpg'
  const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), jpeg ? 'image/jpeg' : 'image/png', 0.92))
  const data = new Uint8Array(await blob.arrayBuffer())
  const img = jpeg ? await doc.embedJpg(data) : await doc.embedPng(data)
  const size = Math.max(cv.width, cv.height) > PDF_MAX_SIDE ? pageSizeFor(cv.width, cv.height) : { width: cv.width, height: cv.height }
  const page = doc.addPage([size.width, size.height])
  page.drawImage(img, { x: 0, y: 0, width: size.width, height: size.height })
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
