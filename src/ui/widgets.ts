import { h } from '../lib/dom'
import { t } from '../lib/i18n'

export function section(label: string | null, ...children: (Node | null | false)[]) {
  return h('div', { class: 'sect' }, label ? h('div', { class: 'sect-label' }, label) : null, ...children)
}

export function chip(label: string, on: boolean, fn: () => void, disabled = false) {
  return h('button', { class: 'chip', 'aria-pressed': String(on), disabled, onclick: fn }, label)
}

export function chips<T>(items: { label: string; value: T }[], isOn: (v: T) => boolean, pick: (v: T) => void) {
  return h('div', { class: 'chips' }, ...items.map((i) => chip(i.label, isOn(i.value), () => pick(i.value))))
}

/** 세그먼트 컨트롤 (방식 고르기 등) */
export function segment<T extends string>(items: [T, string][], cur: T, pick: (v: T) => void) {
  return h('div', { class: 'segment', role: 'group' }, ...items.map(([v, l]) => h('button', { 'aria-pressed': String(cur === v), onclick: () => pick(v) }, l)))
}

export function toggle(label: string, on: boolean, fn: (v: boolean) => void) {
  const cb = h('input', { type: 'checkbox', checked: on }) as HTMLInputElement
  cb.addEventListener('change', () => fn(cb.checked))
  return h('label', { class: 'toggle' }, cb, h('span', { class: 'track' }), h('span', {}, label))
}

export function textButton(label: string, fn: () => void, pressed?: boolean) {
  return h('button', { class: 'text-btn', 'aria-pressed': pressed == null ? undefined : String(pressed), onclick: fn }, label)
}

export function primaryButton(label: string, fn: () => void, disabled = false) {
  return h('button', { class: 'primary block', disabled, onclick: fn }, label)
}

export interface ProgressUi { el: HTMLElement; set(pct: number | null, label?: string): void }
/** 패널 주 버튼 자리에 들어가는 진행 막대 + "처리 중 42%" + 취소 */
export function progressBlock(onCancel?: () => void): ProgressUi {
  const bar = h('i')
  const lab = h('span', {}, t('working'))
  const el = h('div', { class: 'progress-block' },
    h('div', { class: 'progressbar' }, bar),
    h('div', { class: 'pb-row' }, lab, onCancel ? h('button', { class: 'text-btn', onclick: onCancel }, t('cancel')) : null))
  return {
    el,
    set(pct, label) {
      const base = label ?? t('workingShort')
      if (pct == null) { bar.style.width = '30%'; lab.textContent = base; return }
      bar.style.width = Math.round(pct) + '%'
      lab.textContent = `${base} ${Math.round(pct)}%`
    },
  }
}

/** 무거운 도구 받기 동의 카드 */
export function consentCard(title: string, onGet: () => void) {
  return h('div', { class: 'card' }, h('div', { class: 'card-title' }, title), h('button', { class: 'primary block', onclick: onGet }, t('get')))
}

export function slider(min: number, max: number, value: number, on: (v: number) => void, step = 1) {
  const s = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), class: 'range' }) as HTMLInputElement
  s.addEventListener('input', () => on(parseFloat(s.value)))
  return s
}
