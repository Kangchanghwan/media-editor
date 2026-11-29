import { resultClip, splitFraction } from '../lib/compare'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'

/** 전후 비교 슬라이더: 왼쪽 원본, 오른쪽 결과, 세로 핸들 드래그(마우스·펜·터치). 크기 줄이기와 모자이크가 같이 쓴다 */
export class CompareView {
  readonly el: HTMLElement
  private line = h('div', { class: 'split', hidden: true })
  private lblL = h('span', { class: 'lbl l', hidden: true }, t('cmpOriginal'))
  private lblR = h('span', { class: 'lbl r', hidden: true }, t('cmpResult'))
  private split = 0.5
  private dragging = false

  constructor(private orig: HTMLElement, private res: HTMLElement, resultVisible = false) {
    this.el = h('div', { class: 'cmp' }, orig, res, this.line, this.lblL, this.lblR)
    const move = (e: PointerEvent) => { const r = this.el.getBoundingClientRect(); this.split = splitFraction(e.clientX, r.left, r.width); this.paint() }
    this.el.addEventListener('pointerdown', (e) => { if (this.res.hidden) return; this.dragging = true; this.el.setPointerCapture(e.pointerId); move(e) })
    this.el.addEventListener('pointermove', (e) => { if (this.dragging) move(e) })
    const end = () => { this.dragging = false }
    this.el.addEventListener('pointerup', end)
    this.el.addEventListener('pointercancel', end)
    this.setResultVisible(resultVisible)
    this.paint()
  }

  paint() {
    this.res.style.clipPath = resultClip(this.split)
    this.line.style.left = this.split * 100 + '%'
  }

  /** 결과가 아직 없으면 분할선과 라벨을 숨긴다 */
  setResultVisible(on: boolean) {
    this.res.hidden = this.line.hidden = this.lblL.hidden = this.lblR.hidden = !on
  }
}
