import type { ImgKind } from '../lib/sniff'

export type OutFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'gif' | 'bmp' | 'tiff' | 'ico'
export const ALL_FORMATS: OutFormat[] = ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico']
export const FORMAT_LABEL: Record<OutFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WEBP', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', tiff: 'TIFF', ico: 'ICO' }
/** 품질 값이 의미 있는 형식 (나머지는 무손실이라 크기 줄이기만 가능) */
export const LOSSY: OutFormat[] = ['jpeg', 'webp', 'avif']
export const isLossless = (f: OutFormat) => !LOSSY.includes(f)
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

export function formatsFor(_kind: ImgKind): OutFormat[] {
  return [...ALL_FORMATS]
}
/** 자동일 때는 원본 형식(인코딩 가능하면), 아니면 JPG */
export function defaultFormat(kind: ImgKind): OutFormat {
  return (ALL_FORMATS as string[]).includes(kind) ? (kind as OutFormat) : 'jpeg'
}
export function resolveFormat(kind: ImgKind, o: OutputSettings): OutFormat {
  return o.format && ALL_FORMATS.includes(o.format) ? o.format : defaultFormat(kind)
}
