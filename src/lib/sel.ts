/** 선택 동기화·범위 선택 보조 (캔버스 박스 ↔ 목록) */
export interface Sel { id: number; on: boolean }

export function setAll<T extends Sel>(items: T[], on: boolean): T[] {
  return items.map((i) => ({ ...i, on }))
}
export function toggleOne<T extends Sel>(items: T[], id: number): T[] {
  return items.map((i) => (i.id === id ? { ...i, on: !i.on } : i))
}
/** Shift/⌘ 없이 누르면 그 항목만, 누르고 있으면 추가/해제 */
export function pick<T extends Sel>(items: T[], id: number, additive: boolean): T[] {
  return additive ? toggleOne(items, id) : items.map((i) => ({ ...i, on: i.id === id }))
}
/** 사각형 (x,y,w,h) 와 겹치는 항목을 선택. additive 면 기존 선택을 유지 */
export function selectInRect<T extends Sel & { x: number; y: number; w: number; h: number }>(items: T[], r: { x: number; y: number; w: number; h: number }, additive: boolean): T[] {
  return items.map((i) => {
    const hit = i.x < r.x + r.w && i.x + i.w > r.x && i.y < r.y + r.h && i.y + i.h > r.y
    return { ...i, on: hit ? true : additive ? i.on : false }
  })
}
