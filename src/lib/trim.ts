export interface Bounds { x: number; y: number; w: number; h: number }

/** RGBA 픽셀에서 알파가 0 이 아닌 영역의 경계 + 여백(margin). 비어 있으면 null */
export function trimBounds(data: Uint8ClampedArray | Uint8Array, w: number, h: number, margin = 0, alphaMin = 1): Bounds | null {
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    const row = y * w * 4
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] >= alphaMin) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  const x0 = Math.max(0, minX - margin), y0 = Math.max(0, minY - margin)
  const x1 = Math.min(w - 1, maxX + margin), y1 = Math.min(h - 1, maxY + margin)
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}
