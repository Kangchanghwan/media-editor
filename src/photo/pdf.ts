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
