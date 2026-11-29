import jscanify from 'jscanify/client'
import { extremeCorners, pairsToPoints } from '../lib/corners'
import { clampQuad, plausibleQuad, scaleQuad, warpSize, type Quad } from '../lib/pdfLayout'

let cvP: Promise<{ cv: any }> | null = null
/** OpenCV.js (이 사이트에 같이 호스팅된 번들) 를 처음 쓸 때만 읽는다 */
// 주의: opencv 모듈 객체는 then 이 있어서 그대로 resolve 하면 영원히 안 끝난다. 객체로 감싸서 돌려준다.
export function loadCv(): Promise<{ cv: any }> {
  cvP ??= (async () => {
    const mod: any = (await import('./cvModule')).holder.mod
    let holder: { cv: any }
    if (mod instanceof Promise) holder = { cv: await mod }
    else if (mod.Mat) holder = { cv: mod }
    else holder = await new Promise<{ cv: any }>((res) => { mod.onRuntimeInitialized = () => res({ cv: mod }) })
    ;(globalThis as any).cv = holder.cv // jscanify 가 전역 cv 를 쓴다
    return holder
  })()
  cvP.catch(() => { cvP = null })
  return cvP
}

const DETECT_MAX = 800

/** 종이 모서리를 자동으로 찾는다. 못 찾으면 null.
 *  (jscanify 의 findPaperContour 는 contours.delete() 뒤에 윤곽 메모리를 돌려줘 멈출 수 있어, 같은 방식의 검출을 OpenCV 로 직접 한다) */
export async function detectCorners(src: HTMLCanvasElement): Promise<Quad | null> {
  const { cv } = await loadCv()
  const k = Math.min(1, DETECT_MAX / Math.max(src.width, src.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(src.width * k))
  small.height = Math.max(1, Math.round(src.height * k))
  small.getContext('2d')!.drawImage(src, 0, 0, small.width, small.height)
  const mats: any[] = []
  const keep = <T>(m: T): T => { mats.push(m); return m }
  try {
    const mat = keep(cv.imread(small))
    const edges = keep(new cv.Mat())
    cv.Canny(mat, edges, 50, 200)
    const blur = keep(new cv.Mat())
    cv.GaussianBlur(edges, blur, new cv.Size(3, 3), 0, 0, cv.BORDER_DEFAULT)
    const thr = keep(new cv.Mat())
    cv.threshold(blur, thr, 0, 255, cv.THRESH_OTSU)
    const contours = keep(new cv.MatVector())
    const hier = keep(new cv.Mat())
    cv.findContours(thr, contours, hier, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE)
    let best = -1, bestArea = 0
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i)
      const area = cv.contourArea(c)
      c.delete()
      if (area > bestArea) { bestArea = area; best = i }
    }
    if (best < 0) return null
    const c = contours.get(best)
    const pts = pairsToPoints(Array.from(c.data32S as Int32Array))
    c.delete()
    const q = extremeCorners(pts)
    if (!q || !plausibleQuad(q, small.width, small.height)) return null
    return clampQuad(scaleQuad(q, 1 / k), src.width, src.height)
  } catch {
    return null
  } finally {
    for (const m of mats) try { m.delete() } catch { /* ignore */ }
  }
}

/** 네 모서리를 기준으로 반듯하게 편 canvas. 실패하면 null */
export async function flatten(src: HTMLCanvasElement, q: Quad): Promise<HTMLCanvasElement | null> {
  await loadCv()
  const { width, height } = warpSize(q)
  try {
    const sc = new jscanify()
    return sc.extractPaper(src, width, height, { topLeftCorner: q.tl, topRightCorner: q.tr, bottomLeftCorner: q.bl, bottomRightCorner: q.br })
  } catch {
    return null
  }
}
