import { defineComponent, h as vh, reactive, render, type VNode } from 'vue'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { ElButton, ElIcon } from './epCore'
import { EP_ICONS } from './epIcons'
import { ElCard, ElCheckbox, ElCollapse, ElCollapseItem, ElEmpty, ElInputNumber, ElProgress, ElResult, ElSegmented, ElSlider, ElSwitch } from './epWidgets'

/** Vue vnode(렌더 함수, 런타임 템플릿 컴파일 없음)를 DOM 요소로 만든다 */
export function vnodeEl(vnode: VNode): HTMLElement {
  const d = document.createElement('div')
  d.style.display = 'contents'
  render(vnode, d)
  return d
}

export function section(label: string | null, ...children: (Node | null | false)[]) {
  return h('div', { class: 'sect' }, label ? h('div', { class: 'sect-label' }, label) : null, ...children)
}

export function chip(label: string, on: boolean, fn: () => void, disabled = false) {
  return vnodeEl(vh(ElButton, { class: 'chip', round: true, type: on ? 'primary' : 'default', plain: !on, disabled, 'aria-pressed': String(on), onClick: fn }, () => label))
}

export function chips<T>(items: { label: string; value: T }[], isOn: (v: T) => boolean, pick: (v: T) => void) {
  return h('div', { class: 'chips' }, ...items.map((i) => chip(i.label, isOn(i.value), () => pick(i.value))))
}

/** 세그먼트 컨트롤 (방식 고르기 등) */
export function segment<T extends string>(items: [T, string][], cur: T, pick: (v: T) => void) {
  return vnodeEl(vh(ElSegmented, { modelValue: cur, block: true, options: items.map(([value, label]) => ({ value, label })), 'onUpdate:modelValue': (v: string) => pick(v as T) }))
}

export function toggle(label: string, on: boolean, fn: (v: boolean) => void) {
  return h('label', { class: 'toggle' }, vnodeEl(vh(ElSwitch, { modelValue: on, 'onUpdate:modelValue': (v: any) => fn(!!v) })), h('span', {}, label))
}

export function textButton(label: string, fn: () => void, pressed?: boolean) {
  return vnodeEl(vh(ElButton, { link: true, type: 'primary', 'aria-pressed': pressed == null ? undefined : String(pressed), class: pressed ? 'is-pressed' : '', onClick: fn }, () => label))
}

export function primaryButton(label: string, fn: () => void, disabled = false) {
  return vnodeEl(vh(ElButton, { type: 'primary', size: 'large', class: 'block', disabled, onClick: fn }, () => label))
}

export interface ProgressUi { el: HTMLElement; set(pct: number | null, label?: string): void }
/** 패널 주 버튼 자리에 들어가는 진행 막대 + "처리 중 42%" + 취소 */
export function progressBlock(onCancel?: () => void): ProgressUi {
  const st = reactive({ pct: 0, label: t('working'), indeterminate: false })
  const comp = defineComponent({
    setup: () => () => vh('div', { class: 'progress-block' }, [
      vh(ElProgress, { percentage: st.indeterminate ? 30 : st.pct, showText: false, strokeWidth: 6 }),
      vh('div', { class: 'pb-row' }, [vh('span', {}, st.label), onCancel ? vh(ElButton, { link: true, type: 'primary', onClick: onCancel }, () => t('cancel')) : null]),
    ]),
  })
  return {
    el: vnodeEl(vh(comp)),
    set(pct, label) {
      const base = label ?? t('workingShort')
      if (pct == null) { st.indeterminate = true; st.label = base; return }
      st.indeterminate = false
      st.pct = Math.round(pct)
      st.label = `${base} ${Math.round(pct)}%`
    },
  }
}

/** 무거운 도구 받기 동의 카드 */
export function consentCard(title: string, onGet: () => void) {
  return vnodeEl(vh(ElCard, { shadow: 'never' }, () => [
    vh('div', { class: 'card-title' }, title),
    vh(ElButton, { type: 'primary', class: 'block', style: 'margin-top:10px', onClick: onGet }, () => t('get')),
  ]))
}

export function slider(min: number, max: number, value: number, on: (v: number) => void, step = 1) {
  return vnodeEl(vh(ElSlider, { min, max, step, modelValue: value, 'onUpdate:modelValue': (v: any) => on(Number(v)) }))
}

/** MB 같은 숫자 입력 */
export function numberInput(value: number | null, on: (v: number) => void, opts: { min: number; step: number; placeholder?: string }) {
  return vnodeEl(vh(ElInputNumber, { modelValue: value ?? undefined, min: opts.min, step: opts.step, placeholder: opts.placeholder, controlsPosition: 'right', 'onUpdate:modelValue': (v: any) => { if (typeof v === 'number' && v > 0) on(v) } }))
}

/** 접었다 펴는 영역 (고급) */
export function collapse(title: string, body: HTMLElement[]) {
  const holder = h('div', {}, ...body)
  return vnodeEl(vh(ElCollapse, {}, () => vh(ElCollapseItem, { title, name: 'a' }, () => vh('div', { ref: (r: any) => { if (r && !r.contains(holder)) r.append(holder) } }))))
}

export function checkbox(label: string, checked: boolean, indeterminate: boolean, on: (v: boolean) => void) {
  return vnodeEl(vh(ElCheckbox, { modelValue: checked, indeterminate, 'onUpdate:modelValue': (v: any) => on(!!v) }, () => label))
}

/** 상태 표시 (위치 정보 없음, 얼굴 없음 등) */
export function stateOk(text: string) {
  return vnodeEl(vh(ElResult, { icon: 'success', title: text, class: 'state-result' }))
}
export function emptyState(text: string) {
  return vnodeEl(vh(ElEmpty, { description: text, imageSize: 64 }))
}
export { EP_ICONS, ElIcon }
