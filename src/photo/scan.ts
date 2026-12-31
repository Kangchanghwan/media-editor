import jscanify from 'jscanify/client'
import { extremeCorners, pairsToPoints } from '../lib/corners'
import { clampQuad, fillsQuad, insideQuad, paperShaped, plausibleQuad, scaleQuad, warpSize, type Quad } from '../lib/pdfLayout'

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

/** 종이 모서리를 자동으로 찾는다. 못 찾으면 null (원본을 그대로 쓴다).
 *  1) 테두리 선으로 찾고, 2) 종이가 사진 끝에 걸려 선이 이어지지 않으면 밝은 종이 면으로 찾는다.
 *  틀린 모서리로 펴면 글이 잘려 빈 쪽이 되므로, 모양이 종이 같지 않거나 글이 밖에 남으면 쓰지 않는다.
 *  (jscanify 의 findPaperContour 는 contours.delete() 뒤에 윤곽 메모리를 돌려줘 멈출 수 있어, 같은 방식의 검출을 OpenCV 로 직접 한다) */
export async function detectCorners(src: HTMLCanvasElement): Promise<Quad | null> {
  const { cv } = await loadCv()
  const k = Math.min(1, DETECT_MAX / Math.max(src.width, src.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(src.width * k))
  small.height = Math.max(1, Math.round(src.height * k))
  small.getContext('2d')!.drawImage(src, 0, 0, small.width, small.height)
  const W = small.width, H = small.height
  const mats: any[] = []
  const keep = <T>(m: T): T => { mats.push(m); return m }
  /** 이진 그림에서 가장 넓은 윤곽의 네 모서리. 종이로 볼 수 없으면 null */
  const biggest = (bin: any, mode: number): Quad | null => {
    const contours = keep(new cv.MatVector())
    cv.findContours(bin, contours, keep(new cv.Mat()), mode, cv.CHAIN_APPROX_SIMPLE)
    let best = -1, area = 0
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i)
      const a = cv.contourArea(c)
      c.delete()
      if (a > area) { area = a; best = i }
    }
    if (best < 0) return null
    const c = contours.get(best)
    const pts = pairsToPoints(Array.from(c.data32S as Int32Array))
    c.delete()
    const q = extremeCorners(pts)
    return q && plausibleQuad(q, W, H) && fillsQuad(area, q) && paperShaped(q) ? q : null
  }
  try {
    const mat = keep(cv.imread(small))
    const edges = keep(new cv.Mat())
    cv.Canny(mat, edges, 50, 200)
    const blur = keep(new cv.Mat())
    cv.GaussianBlur(edges, blur, new cv.Size(3, 3), 0, 0, cv.BORDER_DEFAULT)
    const thr = keep(new cv.Mat())
    cv.threshold(blur, thr, 0, 255, cv.THRESH_OTSU)
    let q = biggest(thr, cv.RETR_CCOMP)
    if (!q) {
      const gray = keep(new cv.Mat())
      cv.cvtColor(mat, gray, cv.COLOR_RGBA2GRAY)
      cv.GaussianBlur(gray, gray, new cv.Size(7, 7), 0, 0, cv.BORDER_DEFAULT)
      const paper = keep(new cv.Mat())
      cv.threshold(gray, paper, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU)
      q = biggest(paper, cv.RETR_EXTERNAL)
      if (q && textOutside(edges.data as Uint8Array, W, H, q)) q = null
    }
    return q && clampQuad(scaleQuad(q, 1 / k), src.width, src.height)
  } catch {
    return null
  } finally {
    for (const m of mats) try { m.delete() } catch { /* ignore */ }
  }
}

/** 글·그림의 선이 사각형 밖에 꽤(8% 넘게) 남는지. 그늘진 반쪽만 종이로 잡은 경우를 거른다 */
function textOutside(edges: Uint8Array, w: number, h: number, q: Quad): boolean {
  let all = 0, out = 0
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (!edges[i]) continue
    all++
    if (!insideQuad(x, y, q, 6)) out++
  }
  return all > 0 && out / all > 0.08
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
