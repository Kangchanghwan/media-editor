import type { ImgKind } from '../lib/sniff'

export type OutFormat = 'jpeg' | 'png' | 'webp'
export interface OutputSettings {
  targetMB: number | null // null = 원본 품질
  maxSide: number | null // null = 원본
  format: OutFormat | null // null = 자동(원본 형식, 그 외 jpeg)
  quality?: number | null // 직접 고른 품질(0-100). 목표 크기가 없을 때만 쓴다. 비어 있으면 기존 동작
}
export const DEFAULT_OUTPUT: OutputSettings = { targetMB: null, maxSide: null, format: null }

export function isDefaultOutput(o: OutputSettings) {
  return o.targetMB == null && o.maxSide == null && o.format == null && o.quality == null
}

export function formatsFor(kind: ImgKind): OutFormat[] {
  if (kind === 'png') return ['png', 'jpeg']
  if (kind === 'webp') return ['webp', 'jpeg']
  return ['jpeg']
}
export function resolveFormat(kind: ImgKind, o: OutputSettings): OutFormat {
  const opts = formatsFor(kind)
  return o.format && opts.includes(o.format) ? o.format : opts[0]
}

