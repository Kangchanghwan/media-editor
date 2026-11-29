import { render, type VNode } from 'vue'

const live = new Map<HTMLElement, number>()

/** Vue vnode(렌더 함수)를 DOM 요소로 만든다. 만든 컨테이너는 기록해 두었다가 화면에서 빠지면 해제한다 */
export function vnodeEl(vnode: VNode): HTMLElement {
  const d = document.createElement('div')
  d.style.display = 'contents'
  render(vnode, d)
  live.set(d, performance.now())
  scheduleSweep()
  return d
}

function unmount(el: HTMLElement) { render(null, el); live.delete(el) }

/** root 안에 있는 위젯을 모두 해제 (패널을 비우기 전, dispose 때) */
export function releaseWidgets(root: ParentNode) {
  for (const el of [...live.keys()]) if (root.contains(el)) unmount(el)
}

/** 화면에서 떨어진 위젯을 해제한다. force 가 아니면 만든 지 50ms 안의 것(아직 붙이기 전)은 둔다 */
export function sweepWidgets(force = false) {
  const now = performance.now()
  for (const [el, born] of [...live]) if (!el.isConnected && (force || now - born > 50)) unmount(el)
}
export const liveWidgetCount = () => live.size

let timer: number | undefined
function scheduleSweep() {
  if (timer != null) return
  timer = window.setTimeout(() => { timer = undefined; sweepWidgets(); if (live.size) scheduleSweep() }, 200)
}
