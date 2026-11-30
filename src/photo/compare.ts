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
  /** 분할선 위치(0~1)가 바뀔 때마다 불린다 */
  onPaint: ((frac: number) => void) | null = null

  /** handleOnly: 둥근 손잡이로만 끈다(그 위에 선택 영역을 그릴 때). labels 로 라벨 글자를 바꾼다 */
  constructor(private orig: HTMLElement, private res: HTMLElement, resultVisible = false, opts: { handleOnly?: boolean; labels?: [string, string] } = {}) {
    if (opts.labels) { this.lblL.textContent = opts.labels[0]; this.lblR.textContent = opts.labels[1] }
    if (opts.handleOnly) {
      this.line.classList.add('grab'); this.line.setAttribute('aria-label', t('dragDivider'))
      this.line.append(h('span', { class: 'knob' }, '‹›'))
    }
    this.el = h('div', { class: 'cmp' }, orig, res, this.line, this.lblL, this.lblR)
    const drag = opts.handleOnly ? this.line : this.el
    const move = (e: PointerEvent) => { const r = this.el.getBoundingClientRect(); this.split = splitFraction(e.clientX, r.left, r.width); this.paint() }
    drag.addEventListener('pointerdown', (e) => { if (this.res.hidden) return; e.stopPropagation(); this.dragging = true; drag.setPointerCapture(e.pointerId); move(e) })
    drag.addEventListener('pointermove', (e) => { if (this.dragging) move(e) })
    const end = () => { this.dragging = false }
    drag.addEventListener('pointerup', end)
    drag.addEventListener('pointercancel', end)
    this.setResultVisible(resultVisible)
    this.paint()
  }

  paint() {
    this.res.style.clipPath = resultClip(this.split)
    this.line.style.left = this.split * 100 + '%'
    this.onPaint?.(this.split)
  }

  /** 결과가 아직 없으면 분할선과 라벨을 숨긴다 */
  setResultVisible(on: boolean) {
    this.res.hidden = this.line.hidden = this.lblL.hidden = this.lblR.hidden = !on
  }
}
