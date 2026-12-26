import { describe, it, expect } from 'vitest'
import { BlobSink } from '../src/lib/blobSink'

const read = async (b: Blob) => new Uint8Array(await b.arrayBuffer())

describe('BlobSink', () => {
  it('이어 쓰고, 앞자리를 고쳐 쓰고, 건너뛴 자리는 0', async () => {
    const s = new BlobSink()
    s.write(new Uint8Array([1, 2, 3, 4]), 0)
    s.write(new Uint8Array([5, 6]), 4)
    s.write(new Uint8Array([9, 9]), 3) // 두 조각에 걸쳐 고침
    s.write(new Uint8Array([7]), 8)
    const b = s.toBlob('video/mp4')
    expect([...(await read(b))]).toEqual([1, 2, 3, 9, 9, 6, 0, 0, 7])
    expect(b.type).toBe('video/mp4')
  })
  it('무작위 쓰기도 배열에 쓴 것과 같다', async () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n
    const ref = new Uint8Array(500); let len = 0
    const s = new BlobSink()
    for (let i = 0; i < 300; i++) {
      const pos = rnd(450), d = new Uint8Array(1 + rnd(50)).map(() => rnd(256))
      ref.set(d, pos); len = Math.max(len, pos + d.length); s.write(d, pos)
    }
    expect(await read(s.toBlob(''))).toEqual(ref.slice(0, len))
  })
})
