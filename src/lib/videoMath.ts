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
  return { start: +s.toFixed(3), end: +e.toFixed(3) }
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

/** 목표 크기를 못 맞췄을 때 차례로 시도할 짧은 변 (첫 칸은 고른 크기 그대로) */
export function shrinkSteps(w: number, h: number, maxShort: number | null): (number | null)[] {
  const now = Math.min(w, h, maxShort ?? Infinity)
  return [maxShort, ...[1080, 720, 480].filter((s) => s < now)]
}

/** 만드는 중에 이미 목표를 넘었거나, 넘을 것이 확실하면 true (끝까지 만들지 않고 바로 줄인다) */
export function willOverflow(written: number, progress: number, target: number): boolean {
  return written > target || (progress >= 0.25 && written / progress > target * 2)
}

/** 조금 넘쳤으면 같은 화면 크기에서 쓸 더 낮은 비트레이트, 많이 넘쳤으면 null (화면 크기를 줄인다) */
export function lowerBitrate(bitrate: number, estimated: number, target: number): number | null {
  const over = estimated / target
  if (over > 1.6) return null
  const next = Math.floor((bitrate / over) * 0.9)
  return next < MIN_VIDEO_BPS ? null : next
}

/** 캡컷(CapCut PC) 단축키를 따라 만든 영상 편집 동작 */
export type VideoKeyAction =
  | 'play' | 'prevFrame' | 'nextFrame' | 'back1s' | 'fwd1s'
  | 'prevPoint' | 'nextPoint' | 'trimLeft' | 'trimRight' | 'undo' | 'redo' | 'save' | 'saveFrame'

export interface KeyLike { key: string; code?: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }

/**
 * Space 재생/정지, ←/→ 한 프레임, Shift+←/→ 1초, ↑/↓ 이전/다음 편집점(시작·끝),
 * F 보고 있는 장면을 사진으로 저장, Q 재생 위치 왼쪽 잘라내기(시작점), W 오른쪽 잘라내기(끝점),
 * Ctrl/Cmd+Z 되돌리기, Ctrl/Cmd+Shift+Z·Ctrl+Y 다시하기, Ctrl/Cmd+S 만들어서 저장.
 * F/Q/W 는 한글 입력 상태에서도 되도록 code(KeyF/KeyQ/KeyW)로도 본다.
 */
export function videoKeyAction(e: KeyLike): VideoKeyAction | null {
  if (e.altKey) return null
  const mod = !!(e.ctrlKey || e.metaKey)
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
  const code = e.code || ''
  if (mod) {
    if (k === 's' || code === 'KeyS') return 'save'
    if (k === 'z' || code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo'
    if (k === 'y' || code === 'KeyY') return 'redo'
    return null
  }
  if (k === ' ' || code === 'Space') return 'play'
  if (k === 'ArrowLeft') return e.shiftKey ? 'back1s' : 'prevFrame'
  if (k === 'ArrowRight') return e.shiftKey ? 'fwd1s' : 'nextFrame'
  if (k === 'ArrowUp') return 'prevPoint'
  if (k === 'ArrowDown') return 'nextPoint'
  if (e.shiftKey) return null
  if (k === 'f' || code === 'KeyF') return 'saveFrame'
  if (k === 'q' || code === 'KeyQ') return 'trimLeft'
  if (k === 'w' || code === 'KeyW') return 'trimRight'
  return null
}

/** 한 프레임 이동 뒤 시간. 프레임 경계에 맞춘다 */
export function stepFrame(time: number, fps: number, dir: 1 | -1, duration: number): number {
  const f = fps > 0 && Number.isFinite(fps) ? fps : 30
  const idx = Math.round(time * f) + dir
  return Math.min(duration, Math.max(0, idx / f))
}

/** 재생 위치 기준 이전/다음 편집점(0, 시작, 끝, 길이) */
export function nextPoint(time: number, points: number[], dir: 1 | -1): number {
  const ps = [...new Set(points)].sort((a, b) => a - b)
  if (dir > 0) return ps.find((p) => p > time + 0.001) ?? ps[ps.length - 1]
  return [...ps].reverse().find((p) => p < time - 0.001) ?? ps[0]
}
