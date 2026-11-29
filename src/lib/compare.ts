/** 전후 비교 슬라이더: 포인터 x 좌표를 0..1 비율로 바꾸고 결과 쪽 clip-path 를 만든다 */
export function splitFraction(clientX: number, left: number, width: number): number {
  if (!(width > 0)) return 0.5
  return Math.min(1, Math.max(0, (clientX - left) / width))
}
/** 왼쪽은 원본, 오른쪽은 결과: 결과 레이어는 분할선 오른쪽만 보인다 */
export function resultClip(fraction: number): string {
  return `inset(0 0 0 ${(Math.min(1, Math.max(0, fraction)) * 100).toFixed(2)}%)`
}
