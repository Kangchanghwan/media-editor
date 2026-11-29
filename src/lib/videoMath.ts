export const AUDIO_BPS = 128_000
export const MIN_VIDEO_BPS = 150_000
const MUX_OVERHEAD = 0.93 // 컨테이너/오차 여유

export interface BitrateInput { targetBytes: number; durationSec: number; hasAudio: boolean }

/** 목표 파일 크기와 길이로 영상 비트레이트(bps)를 계산한다 */
export function computeVideoBitrate({ targetBytes, durationSec, hasAudio }: BitrateInput): number {
  const dur = Math.max(0.1, durationSec)
  const total = (targetBytes * 8 * MUX_OVERHEAD) / dur
  return Math.max(MIN_VIDEO_BPS, Math.floor(total - (hasAudio ? AUDIO_BPS : 0)))
}

/** 원본이 이미 목표보다 작으면(자른 길이 비례) 비트레이트를 제한하지 않는다 */
export function needsBitrateCap(originalBytes: number, fullDuration: number, trimmedDuration: number, targetBytes: number): boolean {
  const est = originalBytes * Math.min(1, trimmedDuration / Math.max(0.1, fullDuration))
  return est > targetBytes
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/** 짧은 변이 maxShort 를 넘으면 비율을 유지해 줄인다 (짝수 크기). 원본이 더 작으면 그대로 */
export function fitSize(w: number, h: number, maxShort: number | null): { width: number; height: number } {
  if (!maxShort || Math.min(w, h) <= maxShort) return { width: even(w), height: even(h) }
  const k = maxShort / Math.min(w, h)
  return { width: even(w * k), height: even(h * k) }
}

export function clampTrim(start: number, end: number, duration: number): { start: number; end: number } {
  let s = Number.isFinite(start) ? Math.max(0, start) : 0
  let e = Number.isFinite(end) ? Math.min(duration, end) : duration
  if (s > duration) s = Math.max(0, duration - 0.1)
  if (e - s < 0.1) e = Math.min(duration, s + 0.1)
  if (e - s < 0.1) s = Math.max(0, e - 0.1)
  return { start: +s.toFixed(2), end: +e.toFixed(2) }
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`
}

export const timeToFrac = (time: number, duration: number) => (duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0)

/** 타임라인에서 트림 핸들을 끌었을 때의 새 구간 (최소 0.1초 간격) */
export function dragHandle(which: 'start' | 'end', time: number, start: number, end: number, duration: number): { start: number; end: number } {
  const tm = Math.min(duration, Math.max(0, time))
  return which === 'start' ? clampTrim(Math.min(tm, end - 0.1), end, duration) : clampTrim(start, Math.max(tm, start + 0.1), duration)
}

/** 결과 크기 어림: 자른 길이만큼 줄고, 목표 크기가 있으면 그 이하 */
export function estimateBytes(originalBytes: number, fullDuration: number, trimmed: number, targetBytes: number | null): number {
  const est = originalBytes * Math.min(1, trimmed / Math.max(0.1, fullDuration))
  return Math.round(targetBytes != null && est > targetBytes ? targetBytes : est)
}
