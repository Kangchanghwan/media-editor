import type { Pt, Quad } from './pdfLayout'

/** 점들의 외곽(볼록 껍질)에서 네 극점으로 모서리를 고른다: tl=x+y 최소, br=x+y 최대, tr=x−y 최대, bl=x−y 최소 */
export function extremeCorners(points: Pt[]): Quad | null {
  if (points.length < 4) return null
  let tl = points[0], br = points[0], tr = points[0], bl = points[0]
  for (const p of points) {
    if (p.x + p.y < tl.x + tl.y) tl = p
    if (p.x + p.y > br.x + br.y) br = p
    if (p.x - p.y > tr.x - tr.y) tr = p
    if (p.x - p.y < bl.x - bl.y) bl = p
  }
  return { tl, tr, br, bl }
}

/** flat [x0,y0,x1,y1,...] → 점 배열 */
export function pairsToPoints(flat: ArrayLike<number>): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push({ x: flat[i], y: flat[i + 1] })
  return out
}
