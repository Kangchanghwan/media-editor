/** 목표 크기에 맞추는 품질 이진 탐색 + 필요하면 크기 축소 */

export interface Sized { size: number }
export interface FitResult<T> { result: T; quality: number; scale: number; fits: boolean; tries: number }

export const MIN_Q = 30
export const MAX_Q = 95

/** 목표 이하이면서 가장 높은 품질을 찾는다. min 품질도 못 맞추면 fits=false 와 min 품질 결과. */
export async function findBestQuality<T extends Sized>(
  encode: (quality: number) => Promise<T>,
  target: number,
  opts: { min?: number; max?: number; maxIter?: number } = {},
): Promise<{ result: T; quality: number; fits: boolean; tries: number }> {
  const min = opts.min ?? MIN_Q
  const max = opts.max ?? MAX_Q
  const maxIter = opts.maxIter ?? 7
  let tries = 0
  const hi = await encode(max); tries++
  if (hi.size <= target) return { result: hi, quality: max, fits: true, tries }
  const lo = await encode(min); tries++
  if (lo.size > target) return { result: lo, quality: min, fits: false, tries }
  let best = { result: lo, quality: min }
  let a = min, b = max
  for (let i = 0; i < maxIter && b - a > 1; i++) {
    const mid = Math.round((a + b) / 2)
    const r = await encode(mid); tries++
    if (r.size <= target) { best = { result: r, quality: mid }; a = mid } else b = mid
  }
  return { ...best, fits: true, tries }
}

export const SCALE_STEPS = [1, 0.85, 0.7, 0.55, 0.4, 0.3]

/** 품질로 못 맞추면 크기를 한 단계씩 줄인다. lossless(png)는 quality 를 무시하고 scale 만 줄인다. */
export async function fitToTarget<T extends Sized>(
  encodeAt: (quality: number, scale: number) => Promise<T>,
  target: number | null,
  opts: { lossless?: boolean; fixedQuality?: number } = {},
): Promise<FitResult<T>> {
  const fixed = opts.fixedQuality ?? 92
  if (target == null) {
    const r = await encodeAt(fixed, 1)
    return { result: r, quality: fixed, scale: 1, fits: true, tries: 1 }
  }
  let tries = 0
  let last: FitResult<T> | null = null
  for (const scale of SCALE_STEPS) {
    if (opts.lossless) {
      const r = await encodeAt(100, scale); tries++
      last = { result: r, quality: 100, scale, fits: r.size <= target, tries }
      if (last.fits) return last
      continue
    }
    const f = await findBestQuality((q) => encodeAt(q, scale), target)
    tries += f.tries
    last = { result: f.result, quality: f.quality, scale, fits: f.fits, tries }
    if (f.fits) return last
  }
  return last!
}

export function targetBytes(mb: number): number {
  return Math.floor(mb * 1024 * 1024)
}
