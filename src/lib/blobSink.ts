/**
 * 위치를 지정해 쓰는 결과물을 Blob 조각으로 모은다. ArrayBuffer 하나로 모으면 수 GB 에서 메모리가 모자라거나 한도에 걸린다.
 * 조각은 쓰는 즉시 Blob 이 되고, 브라우저가 필요하면 디스크로 내린다. 이미 쓴 자리를 다시 쓰면 그 부분만 바뀐다.
 */
interface Seg { pos: number; blob: Blob }

export class BlobSink {
  private segs: Seg[] = [] // pos 오름차순, 서로 겹치지 않는다

  write(data: Uint8Array<ArrayBuffer>, pos: number) {
    if (!data.byteLength) return
    const end = pos + data.byteLength
    const seg: Seg = { pos, blob: new Blob([data]) }
    const last = this.segs[this.segs.length - 1]
    if (!last || last.pos + last.blob.size <= pos) { this.segs.push(seg); return } // 이어 쓰기 (대부분)
    const next: Seg[] = []
    for (const s of this.segs) {
      const sEnd = s.pos + s.blob.size
      if (sEnd <= pos || s.pos >= end) { next.push(s); continue }
      if (s.pos < pos) next.push({ pos: s.pos, blob: s.blob.slice(0, pos - s.pos) })
      if (sEnd > end) next.push({ pos: end, blob: s.blob.slice(end - s.pos) })
    }
    next.push(seg)
    this.segs = next.sort((a, b) => a.pos - b.pos)
  }

  toBlob(type: string): Blob {
    const parts: BlobPart[] = []
    let at = 0
    for (const s of this.segs) {
      if (s.pos > at) parts.push(new Uint8Array(s.pos - at)) // 건너뛴 자리는 0
      parts.push(s.blob)
      at = s.pos + s.blob.size
    }
    return new Blob(parts, { type })
  }

  writable(): WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }> {
    return new WritableStream({ write: (c) => { this.write(c.data, c.position) } })
  }

  clear() { this.segs = [] }
}
