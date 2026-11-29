import type { Shell } from '../ui/shell'
import { applyEffect, type Method, type Rect } from './effects'
import type { PhotoSession } from './session'

/** 적용 전에 캔버스에 보여 주는 실시간 미리보기. 사진 캔버스 대신 복사본 위에 효과를 입혀 보여 준다 */
export function createLivePreview(shell: Shell, session: PhotoSession, preview: HTMLElement) {
  const pv = document.createElement('canvas')
  pv.width = session.canvas.width
  pv.height = session.canvas.height
  session.canvas.style.display = 'none'
  preview.append(pv)
  shell.setZoomTarget(pv, pv.width, pv.height)
  let timer: number | undefined
  let key = ''
  function draw(rects: Rect[], method: Method, strength: number) {
    if (pv.width !== session.canvas.width || pv.height !== session.canvas.height) { pv.width = session.canvas.width; pv.height = session.canvas.height }
    const ctx = pv.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(session.canvas, 0, 0)
    for (const r of rects) applyEffect(ctx, r, method, strength)
  }
  return {
    canvas: pv,
    /** 선택·방식·강도가 같으면 다시 그리지 않는다. force 는 사진이 바뀐 뒤 */
    update(rects: Rect[], method: Method, strength: number, force = false) {
      const k = JSON.stringify([rects, method, strength])
      if (!force && k === key) return
      key = k
      clearTimeout(timer)
      timer = window.setTimeout(() => draw(rects, method, strength), 40)
    },
    destroy() { clearTimeout(timer); pv.remove(); session.canvas.style.display = '' },
  }
}
