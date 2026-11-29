/** 얼굴 영역을 사각형 대신 타원 마스크로 다룬다 */
export interface Ellipse { cx: number; cy: number; rx: number; ry: number; angle: number }
export interface Box { x: number; y: number; w: number; h: number }

export const FACE_SHAPE = {
  /** 타원 지름 / BlazeFace 박스 */
  widthScale: 1.05,
  heightScale: 1.3,
  /** 중심을 박스 높이의 이만큼 위로 (이마·머리선 포함) */
  shiftUp: 0.08,
  /** 가장자리 페더 폭 (타원 반지름 대비) */
  feather: 0.08,
  /** 눈 각도가 이보다 크면 잘못 찾은 것으로 보고 이 값으로 자른다 (rad) */
  maxTilt: (35 * Math.PI) / 180,
}

export function faceEllipse(box: Box, angle: number | null = null): Ellipse {
  const a = angle == null || !Number.isFinite(angle) ? 0 : Math.max(-FACE_SHAPE.maxTilt, Math.min(FACE_SHAPE.maxTilt, angle))
  return {
    cx: box.x + box.w / 2,
    cy: box.y + box.h / 2 - box.h * FACE_SHAPE.shiftUp,
    rx: (box.w * FACE_SHAPE.widthScale) / 2,
    ry: (box.h * FACE_SHAPE.heightScale) / 2,
    angle: a,
  }
}

/** 타원 중심 기준 정규화 거리 (1 이면 경계) */
export function ellipseDist(e: Ellipse, x: number, y: number): number {
  const dx = x - e.cx, dy = y - e.cy
  const c = Math.cos(e.angle), s = Math.sin(e.angle)
  const u = (dx * c + dy * s) / e.rx
  const v = (-dx * s + dy * c) / e.ry
  return Math.hypot(u, v)
}

/** 안쪽은 1, 경계 feather 폭에서 0 까지 부드럽게 (smoothstep) */
export function ellipseAlphaAt(e: Ellipse, x: number, y: number, feather = FACE_SHAPE.feather): number {
  const d = ellipseDist(e, x, y)
  if (d >= 1) return 0
  if (d <= 1 - feather) return 1
  const k = (1 - d) / feather
  return k * k * (3 - 2 * k)
}

/** 회전을 포함한 축 정렬 경계 상자 */
export function ellipseBounds(e: Ellipse): Box {
  const c = Math.cos(e.angle), s = Math.sin(e.angle)
  const hx = Math.hypot(e.rx * c, e.ry * s), hy = Math.hypot(e.rx * s, e.ry * c)
  return { x: e.cx - hx, y: e.cy - hy, w: hx * 2, h: hy * 2 }
}

/** 타원 위의 점 (매개각 t, 반지름 배율 k). 번호 배지와 × 위치용 */
export function ellipsePoint(e: Ellipse, t: number, k = 1): { x: number; y: number } {
  const lx = e.rx * k * Math.cos(t), ly = e.ry * k * Math.sin(t)
  const c = Math.cos(e.angle), s = Math.sin(e.angle)
  return { x: e.cx + lx * c - ly * s, y: e.cy + lx * s + ly * c }
}

/**
 * 타원들의 알파 마스크 (0..255, 겹치면 큰 값). block > 0 이면 블록 단위로 판정한다:
 * 블록 중심에서 잰 알파를 블록 전체에 쓴다. 모자이크 블록이 경계에서 계단처럼 잘리지 않고, 경계 블록만 감쇠된다.
 */
export function ellipsesMask(w: number, h: number, ells: Ellipse[], block = 0): Uint8Array {
  const m = new Uint8Array(w * h)
  for (const e of ells) {
    const b = ellipseBounds(e)
    const pad = Math.max(1, block)
    const x0 = Math.max(0, Math.floor(b.x - pad)), y0 = Math.max(0, Math.floor(b.y - pad))
    const x1 = Math.min(w, Math.ceil(b.x + b.w + pad)), y1 = Math.min(h, Math.ceil(b.y + b.h + pad))
    for (let y = y0; y < y1; y++) {
      const sy = block > 0 ? Math.floor(y / block) * block + block / 2 : y + 0.5
      for (let x = x0; x < x1; x++) {
        const sx = block > 0 ? Math.floor(x / block) * block + block / 2 : x + 0.5
        const a = Math.round(ellipseAlphaAt(e, sx, sy) * 255)
        if (a > m[y * w + x]) m[y * w + x] = a
      }
    }
  }
  return m
}
