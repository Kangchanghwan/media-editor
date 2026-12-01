import { defineComponent, h as vh, reactive } from 'vue'
import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { ElButton } from './epCore'
import { vnodeEl } from './vnodeHost'
import { ElCard, ElCheckbox, ElCollapse, ElCollapseItem, ElEmpty, ElInputNumber, ElProgress, ElResult, ElSegmented, ElSlider, ElSwitch } from './epWidgets'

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

export function actionButton(label: string, fn: () => void, disabled = false) {
  return vnodeEl(vh(ElButton, { plain: true, disabled, onClick: fn }, () => label))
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

export type SliderEl = HTMLElement & { setValue(v: number): void }
/** 값을 스스로 들고 있는 슬라이더. modelValue 를 고정값으로 넘기면 끌기가 끝날 때 처음 값으로 되돌아간다. */
export function slider(min: number, max: number, value: number, on: (v: number) => void, step = 1, onDone?: (v: number) => void): SliderEl {
  const st = reactive({ v: value })
  const comp = defineComponent({
    setup: () => () => vh(ElSlider, {
      min, max, step, modelValue: st.v,
      'onUpdate:modelValue': (v: any) => { const n = Number(v); if (n === st.v) return; st.v = n; on(n) },
      onChange: (v: any) => onDone?.(Number(v)),
    }),
  })
  const el = vnodeEl(vh(comp)) as SliderEl
  el.setValue = (v: number) => { st.v = v }
  return el
}

/** MB 같은 숫자 입력 */
export function numberInput(value: number | null, on: (v: number) => void, opts: { min: number; step: number; placeholder?: string }) {
  // 값을 스스로 들고 있어야 입력 뒤 처음 값으로 되돌아가지 않는다
  const st = reactive({ v: value ?? undefined as number | undefined })
  const comp = defineComponent({
    setup: () => () => vh(ElInputNumber, { modelValue: st.v, min: opts.min, step: opts.step, placeholder: opts.placeholder, controlsPosition: 'right', 'onUpdate:modelValue': (v: any) => { st.v = typeof v === 'number' ? v : undefined; if (typeof v === 'number' && v > 0) on(v) } }),
  })
  return vnodeEl(vh(comp))
}

/** 접었다 펴는 영역 (고급) */
export function collapse(title: string, body: HTMLElement[], open = false, onToggle?: (open: boolean) => void) {
  const holder = h('div', {}, ...body)
  const st = reactive({ v: open ? ['a'] : [] as string[] })
  const comp = defineComponent({
    setup: () => () => vh(ElCollapse, { modelValue: st.v, 'onUpdate:modelValue': (v: any) => { st.v = Array.isArray(v) ? v : [v]; onToggle?.(st.v.includes('a')) } },
      () => vh(ElCollapseItem, { title, name: 'a' }, () => vh('div', { ref: (r: any) => { if (r && !r.contains(holder)) r.append(holder) } }))),
  })
  return vnodeEl(vh(comp))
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
export { vnodeEl }
