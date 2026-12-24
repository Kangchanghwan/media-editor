/** 영상에서 보고 있는 프레임 한 장을 원본 크기 PNG 로 꺼낸다. */
import { BridgeError } from './bridge'

/** 프레임 시작 시각에 딱 맞추면 반올림 오차로 앞 프레임이 잡힌다. 1ms 안쪽으로 들어간다 (240fps 프레임도 4ms 이상) */
export const FRAME_EPS = 0.001

/** time 에 보이는 프레임의 번호. times 는 오름차순. 첫 프레임보다 앞이면 0 */
export function frameIndexAt(times: ArrayLike<number>, time: number): number {
  let lo = 0, hi = times.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (times[mid] <= time + 1e-4) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** 실제 프레임 시각 목록으로 한 프레임 옮긴 재생 위치. 프레임 간격이 일정하지 않은 폰 영상에서도 한 장씩 움직인다 */
export function stepFrameTimes(times: ArrayLike<number>, time: number, dir: 1 | -1): number {
  const i = Math.min(times.length - 1, Math.max(0, frameIndexAt(times, time) + dir))
  return i === 0 ? Math.max(0, times[0]) : times[i] + FRAME_EPS
}

/** `영상이름_분-초.밀리초.png` (예: 여행_00-12.400.png) */
export function frameFileName(videoName: string, time: number): string {
  const base = videoName.replace(/\.[^.]+$/, '') || 'video'
  const ms = Math.max(0, Math.round(time * 1000))
  const p = (n: number, w: number) => String(n).padStart(w, '0')
  return `${base}_${p(Math.floor(ms / 60000), 2)}-${p(Math.floor(ms / 1000) % 60, 2)}.${p(ms % 1000, 3)}.png`
}

/** 프레임 시각 목록(오름차순). 영상 내용은 읽지 않고 목차만 훑는다 */
export async function readFrameTimes(file: Blob): Promise<number[]> {
  const mb = await import('mediabunny')
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) return []
    const out: number[] = []
    for await (const p of new mb.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) out.push(p.timestamp)
    return out.sort((a, b) => a - b)
  } finally { input.dispose() }
}

export interface GrabbedFrame { blob: Blob; canvas: HTMLCanvasElement; width: number; height: number; time: number; hdr: boolean }

/** 원본 파일에서 time 에 보이는 프레임을 풀어 원본 해상도 PNG 로 만든다. 내보내기 화질 설정은 쓰지 않는다 */
export async function grabFrame(file: Blob, time: number): Promise<GrabbedFrame> {
  const mb = await import('mediabunny')
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new BridgeError('UNSUPPORTED_CODEC', 'cannot decode this video')
    const first = await track.getFirstTimestamp()
    const sample = await new mb.VideoSampleSink(track).getSample(Math.max(first, time) + FRAME_EPS)
    if (!sample) throw new BridgeError('DECODE_FAILED', 'no frame at this time')
    try {
      const canvas = document.createElement('canvas')
      canvas.width = sample.displayWidth
      canvas.height = sample.displayHeight
      sample.draw(canvas.getContext('2d')!, 0, 0) // 회전 정보(세로로 찍은 폰 영상)까지 적용된다
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
      if (!blob) throw new BridgeError('ENCODE_FAILED', 'png encode failed')
      return { blob, canvas, width: canvas.width, height: canvas.height, time: sample.timestamp, hdr: await track.hasHighDynamicRange().catch(() => false) }
    } finally { sample.close() }
  } finally { input.dispose() }
}
