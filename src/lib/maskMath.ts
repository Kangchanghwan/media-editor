/** 모델이 준 작은 점수판(n×n, 0 이상이면 물건)을 사진 크기의 불투명도(0~255)로 부드럽게 늘린다.
 *  bias 를 올리면 물건 영역이 살짝 넓어진다 */
export function maskAlpha(logits: Float32Array, n: number, W: number, H: number, bias = 0): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H)
  const xi = new Int32Array(W), xf = new Float32Array(W)
  for (let x = 0; x < W; x++) { const fx = Math.min(n - 1, Math.max(0, ((x + 0.5) * n) / W - 0.5)); xi[x] = Math.min(n - 2, fx | 0); xf[x] = fx - xi[x] }
  const row = new Float32Array(n)
  for (let y = 0; y < H; y++) {
    const fy = Math.min(n - 1, Math.max(0, ((y + 0.5) * n) / H - 0.5)), y0 = Math.min(n - 2, fy | 0), ty = fy - y0
    for (let i = 0, a = y0 * n, b = a + n; i < n; i++) row[i] = logits[a + i] * (1 - ty) + logits[b + i] * ty
    for (let x = 0, o = y * W; x < W; x++) { const i = xi[x]; out[o + x] = (row[i] + (row[i + 1] - row[i]) * xf[x] + bias + 0.5) * 255 }
  }
  return out
}

/** 사진 좌표 (x, y) 가 지금 고른 물건 안인가 */
export function insideMask(logits: Float32Array, n: number, x: number, y: number, W: number, H: number): boolean {
  const i = Math.min(n - 1, Math.max(0, Math.floor((x * n) / W))), j = Math.min(n - 1, Math.max(0, Math.floor((y * n) / H)))
  return logits[j * n + i] > 0
}

/** keep: 물건만 남기기, 아니면 물건만 지우기. 지운 곳은 투명 */
export function cutPixels(px: Uint8ClampedArray, alpha: Uint8ClampedArray, keep: boolean) {
  for (let i = 0, a = 3; i < alpha.length; i++, a += 4) px[a] = (px[a] * (keep ? alpha[i] : 255 - alpha[i]) + 127) / 255
}

/** 자잘한 섬과 구멍을 없앤다. 사용자가 직접 누른 칸(keep, 0~1 좌표)이 든 조각은 작아도 건드리지 않는다 */
export function cleanMask(logits: Float32Array, n: number, keep: { x: number; y: number }[] = []): Float32Array {
  const id = new Int32Array(n * n).fill(-1), sizes: number[] = [], stack: number[] = []
  let biggest = 0
  for (let s = 0; s < id.length; s++) {
    if (id[s] >= 0) continue
    const on = logits[s] > 0, me = sizes.length
    let count = 0
    id[s] = me; stack.push(s)
    while (stack.length) {
      const i = stack.pop()!, x = i % n
      count++
      for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < id.length && id[j] < 0 && logits[j] > 0 === on) { id[j] = me; stack.push(j) }
    }
    sizes.push(count)
    if (on) biggest = Math.max(biggest, count)
  }
  const small = Math.min(biggest - 1, Math.max(24, biggest * 0.002))
  const safe = new Set(keep.map((p) => id[Math.min(n - 1, Math.floor(p.y * n)) * n + Math.min(n - 1, Math.floor(p.x * n))]))
  return logits.map((v, i) => (sizes[id[i]] <= small && !safe.has(id[i]) ? (v > 0 ? -2 : 2) : v))
}
