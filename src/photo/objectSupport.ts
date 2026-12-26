/** 배경 지우기는 그래픽 카드(WebGPU + 16비트 실수)가 있어야 쓸 만한 속도가 난다. 없으면 탭을 보이지 않는다 */
export async function canCutObject(): Promise<boolean> {
  try {
    const gpu = (navigator as any).gpu
    if (!gpu || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof DecompressionStream === 'undefined') return false
    const a = await Promise.race([gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 1500))]) as any
    return !!a && !a.info?.isFallbackAdapter && a.features.has('shader-f16')
  } catch { return false }
}
