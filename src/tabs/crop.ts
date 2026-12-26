import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { fitRatio, fullFrame, HANDLES, isFull, moveFrame, resizeFrame, roundFrame, type Frame, type Handle } from '../lib/cropMath'
import { followCanvas } from '../photo/follow'
import type { TabCtx } from '../tools/photo'
import { icon } from '../ui/icons'
import { chips, primaryButton, section } from '../ui/widgets'

/** 자르기 + 90도 회전. 틀만 맞춰 두고 저장하거나 다른 탭으로 가도 틀대로 잘린다 */
export function mount({ session, preview, panel, shell, host, setExporter }: TabCtx) {
  const W = session.width, H = session.height
  // 세로 사진에는 세로 비율(3:4, 9:16)을 보여 준다
  const side = (a: number, b: number) => (H > W ? { label: `${b}:${a}`, value: b / a } : { label: `${a}:${b}`, value: a / b })
  const RATIOS: { label: string; value: number | null }[] = [{ label: t('cropFree'), value: null }, { label: t('cropOrig'), value: W / H }, { label: '1:1', value: 1 }, side(4, 3), side(16, 9)]
  let pick = 0
  let f: Frame = fullFrame(W, H)
  let k = 1 // 화면 px / 사진 px

  const box = h('div', { class: 'crop-box' }, h('i', { class: 'g v1' }), h('i', { class: 'g v2' }), h('i', { class: 'g h1' }), h('i', { class: 'g h2' }),
    ...HANDLES.map((d) => { const el = h('b', { class: 'crop-h ' + d }); el.dataset.h = d; return el }))
  const layer = h('div', { class: 'crop-layer' }, box)
  preview.append(layer)
  const unfollow = followCanvas(preview, session.canvas, layer, (w) => { k = w / W; paint() })

  const ratioEl = h('div', { class: 'sect' })
  const rot = (dir: 1 | -1) => h('button', { onclick: () => rotate(dir) }, icon(dir > 0 ? 'rotateR' : 'rotateL', 18), t(dir > 0 ? 'rotRight' : 'rotLeft'))
  panel.append(section(t('rotate'), h('div', { class: 'btn-pair rot-pair' }, rot(-1), rot(1))), ratioEl)

  function paint() {
    Object.assign(box.style, { left: f.x * k + 'px', top: f.y * k + 'px', width: f.w * k + 'px', height: f.h * k + 'px' })
    // 폰: 작은 틀은 손잡이를 바깥으로 빼서 겹치지 않게 한다. 사진 끝에 붙었으면 남은 만큼만
    const small = Math.min(f.w, f.h) * k < 150
    const out = (gap: number) => (small ? -Math.min(30, gap * k) : 0) + 'px'
    for (const [v, gap] of [['--l', f.x], ['--t', f.y], ['--r', W - f.x - f.w], ['--b', H - f.y - f.h]] as const) box.style.setProperty(v, out(gap))
    box.classList.toggle('small', small)
  }
  function sync() {
    const r = roundFrame(f, W, H, RATIOS[pick].value), full = isFull(f, W, H, RATIOS[pick].value)
    paint(); shell.refreshHistory()
    shell.setSummary(`${r.w} × ${r.h}`, full ? null : t('cropFrom', { w: W, h: H }))
    shell.setPrimary(primaryButton(t('cropApply'), apply, full))
    host.notifyDirty(session.dirty || !full)
  }
  function renderRatios() {
    ratioEl.replaceChildren(section(t('cropRatio'), chips(RATIOS.map((r, i) => ({ label: r.label, value: i })), (i) => i === pick, (i) => {
      pick = i; f = fitRatio(f, RATIOS[i].value, W, H); renderRatios(); sync()
    })))
  }

  /** 틀을 사진 전체로. 옮긴 적이 없으면 false */
  function clearFrame() {
    if (isFull(f, W, H, RATIOS[pick].value)) return false
    pick = 0; f = fullFrame(W, H); renderRatios(); sync()
    return true
  }
  // 되돌리기는 맞추던 틀부터 푼다. 틀을 남긴 채 사진을 되돌리면 옛 틀이 되돌린 사진에 적용된다
  shell.setHistory({
    get canUndo() { return !isFull(f, W, H, RATIOS[pick].value) || session.canUndo }, get canRedo() { return session.canRedo },
    undo: () => { if (!clearFrame()) session.undo() }, redo: () => { clearFrame(); session.redo() },
  })

  function apply() {
    if (isFull(f, W, H, RATIOS[pick].value)) return
    const r = roundFrame(f, W, H, RATIOS[pick].value)
    pick = 0; f = fullFrame(W, H) // 아래 edit 가 이 탭을 다시 그리므로 먼저 비운다
    session.edit((ctx) => {
      const img = ctx.getImageData(r.x, r.y, r.w, r.h)
      ctx.canvas.width = r.w; ctx.canvas.height = r.h
      ctx.putImageData(img, 0, 0)
    })
  }
  function rotate(dir: 1 | -1) {
    apply()
    session.edit((ctx) => {
      const c = ctx.canvas, tmp = document.createElement('canvas')
      tmp.width = c.width; tmp.height = c.height
      tmp.getContext('2d')!.drawImage(c, 0, 0)
      c.width = tmp.height; c.height = tmp.width
      ctx.translate(dir > 0 ? c.width : 0, dir > 0 ? 0 : c.height)
      ctx.rotate((dir * Math.PI) / 2)
      ctx.drawImage(tmp, 0, 0)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    })
  }

  // ---- 끌기
  let drag: { id: number; hd: Handle | null; x: number; y: number; f: Frame } | null = null
  box.addEventListener('pointerdown', (e) => {
    if (drag) return
    e.preventDefault()
    drag = { id: e.pointerId, hd: ((e.target as HTMLElement).dataset.h as Handle) || null, x: e.clientX, y: e.clientY, f }
    box.setPointerCapture(e.pointerId)
  })
  box.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k
    f = drag.hd ? resizeFrame(drag.f, drag.hd, dx, dy, RATIOS[pick].value, W, H, Math.max(8, 24 / k)) : moveFrame(drag.f, dx, dy, W, H)
    sync()
  })
  const end = () => { drag = null }
  box.addEventListener('pointerup', end)
  box.addEventListener('pointercancel', end)

  setExporter(async () => { apply(); return session.export() })
  renderRatios(); sync()
  return () => { apply(); unfollow(); layer.remove(); shell.setPrimary(null); setExporter(null); host.notifyDirty(session.dirty) }
}
