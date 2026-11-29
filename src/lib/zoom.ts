/** 확대/축소·맞춤 계산 */
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 8
export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
export const stepZoom = (z: number, dir: 1 | -1) => clampZoom(+(z * (dir > 0 ? 1.25 : 0.8)).toFixed(4))

/** 영역(availW×availH) 안에 (w×h) 를 꽉 채우는 배율(1을 넘지 않음) 에 zoom 을 곱한 화면 크기 */
export function displaySize(w: number, h: number, availW: number, availH: number, zoom: number) {
  if (w <= 0 || h <= 0 || availW <= 0 || availH <= 0) return { width: Math.max(0, w), height: Math.max(0, h) }
  const fit = Math.min(availW / w, availH / h)
  const k = fit * zoom
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}
