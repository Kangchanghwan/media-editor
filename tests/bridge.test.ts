import { describe, it, expect } from 'vitest'
import { createBridge, isAllowedOrigin, BridgeError } from '../src/lib/bridge'
import { PDFDocument } from 'pdf-lib'
import { buildSinglePagePdf } from '../src/photo/pdf'
import { parseParams } from '../src/lib/params'

function setup(over: any = {}) {
  const listeners: ((ev: any) => void)[] = []
  const win = { addEventListener: (_: string, f: any) => listeners.push(f), removeEventListener: (_: string, f: any) => listeners.splice(listeners.indexOf(f), 1) }
  const sent: { msg: any; origin: string; transfer: any[] }[] = []
  const parent = { postMessage: (msg: any, origin: string, transfer: any[] = []) => sent.push({ msg, origin, transfer }) }
  const calls: string[] = []
  const handlers = {
    open: async (a: any) => { calls.push('open:' + a.name + ':' + a.bytes.byteLength) },
    export: async () => ({ bytes: new Uint8Array([1, 2, 3]).buffer, ext: 'png', mime: 'image/png', name: 's.png' }),
    markSaved: async () => { calls.push('markSaved') },
    state: () => ({ dirty: true, tool: 'photo' as const }),
    setTheme: async (a: any) => { calls.push('theme:' + a.theme) },
    ...over,
  }
  const bridge = createBridge({ win, parent, tool: 'photo', handlers })
  const send = async (origin: string, data: any, source: any = parent) => {
    for (const l of [...listeners]) await l({ origin, data, source })
    await new Promise((r) => setTimeout(r, 0))
  }
  return { bridge, sent, send, calls, listeners, parent }
}

describe('origin 허용 목록', () => {
  it.each([
    ['https://clipboardapp.org', true],
    ['https://www.clipboardapp.org', true],
    ['https://foo-bar.vercel.app', true],
    ['https://a.b.vercel.app', true],
    ['http://localhost:5173', true],
    ['http://localhost', true],
    ['http://127.0.0.1:8080', true],
    ['https://evil.com', false],
    ['https://clipboardapp.org.evil.com', false],
    ['https://vercel.app', false],
    ['http://clipboardapp.org', false],
    ['https://evilvercel.app', false],
    ['http://localhost.evil.com', false],
    ['null', false],
  ])('%s -> %s', (o, ok) => expect(isAllowedOrigin(o)).toBe(ok))
})

describe('cbEdit 브리지', () => {
  it('허용되지 않은 origin 은 무시한다', async () => {
    const s = setup()
    await s.send('https://evil.com', { cbEdit: 1, id: '1', method: 'state', args: {} })
    expect(s.sent).toHaveLength(0)
  })
  it('cbEdit 형식이 아닌 메시지는 무시한다', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { hello: 1 })
    await s.send('https://clipboardapp.org', null)
    expect(s.sent).toHaveLength(0)
  })
  it('다른 창에서 온 메시지는 무시한다', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: '1', method: 'state' }, {})
    expect(s.sent).toHaveLength(0)
  })
  it('state 에 요청 origin 으로 응답한다', async () => {
    const s = setup()
    await s.send('http://localhost:3000', { cbEdit: 1, id: 'a', method: 'state', args: {} })
    expect(s.sent[0].origin).toBe('http://localhost:3000')
    expect(s.sent[0].msg).toEqual({ cbEdit: 1, id: 'a', ok: true, result: { dirty: true, tool: 'photo' } })
  })
  it('blob 으로 열고 내보내면 바이트를 읽거나 옮기지 않는다', async () => {
    const file = new Blob(['video']), out = new Blob(['result'])
    let opened: any, asked: any
    const s = setup({ open: async (a: any) => { opened = a.bytes }, export: async (a: any) => { asked = a.blob; return { bytes: new ArrayBuffer(0), blob: out, ext: 'mp4', mime: 'video/mp4', name: 'v.mp4' } } })
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'o', method: 'open', args: { name: 'v.mp4', blob: file } })
    expect(opened).toBe(file)
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'e', method: 'export', args: { blob: true } })
    expect(asked).toBe(true)
    expect(s.sent[1].msg.result.blob).toBe(out)
    expect(s.sent[1].transfer).toEqual([])
  })
  it('open 은 bytes 를 핸들러에 넘기고 {ok:true} 로 답한다', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'o', method: 'open', args: { name: 'a.jpg', bytes: new ArrayBuffer(5) } })
    expect(s.calls).toEqual(['open:a.jpg:5'])
    expect(s.sent[0].msg.result).toEqual({ ok: true })
  })
  it('open 에 bytes 가 없으면 BAD_ARGS', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'o', method: 'open', args: { name: 'a.jpg' } })
    expect(s.sent[0].msg.ok).toBe(false)
    expect(s.sent[0].msg.error.code).toBe('BAD_ARGS')
  })
  it('export 결과 bytes 는 transfer 목록으로 넘긴다', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'e', method: 'export', args: {} })
    const r = s.sent[0]
    expect(r.msg.result.ext).toBe('png')
    expect(r.transfer).toHaveLength(1)
    expect(r.transfer[0]).toBe(r.msg.result.bytes)
  })
  it('핸들러가 던진 BridgeError 코드가 그대로 전달된다 (EMPTY)', async () => {
    const s = setup({ export: async () => { throw new BridgeError('EMPTY', 'empty') } })
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'e', method: 'export', args: {} })
    expect(s.sent[0].msg).toEqual({ cbEdit: 1, id: 'e', ok: false, error: { code: 'EMPTY', message: 'empty' } })
  })
  it('알 수 없는 메서드 / 잘못된 theme', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'x', method: 'nope' })
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'y', method: 'setTheme', args: { theme: 'red' } })
    expect(s.sent[0].msg.error.code).toBe('UNKNOWN_METHOD')
    expect(s.sent[1].msg.error.code).toBe('BAD_ARGS')
  })
  it('markSaved / setTheme', async () => {
    const s = setup()
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'm', method: 'markSaved' })
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 't', method: 'setTheme', args: { theme: 'light' } })
    expect(s.calls).toEqual(['markSaved', 'theme:light'])
  })
  it('ready 는 부모 origin 을 모르면 * 로, 요청을 받은 뒤 이벤트는 그 origin 으로', async () => {
    const s = setup()
    s.bridge.ready({ bg: '#000', fg: '#fff', border: '#333' })
    expect(s.sent[0].origin).toBe('*')
    expect(s.sent[0].msg).toMatchObject({ cbEdit: 1, event: 'ready', version: 1, tool: 'photo', chrome: { bg: '#000' } })
    s.bridge.dirty(true) // 아직 모르는 동안 dirty 는 보내지 않는다
    expect(s.sent).toHaveLength(1)
    await s.send('https://www.clipboardapp.org', { cbEdit: 1, id: '1', method: 'state' })
    s.bridge.dirty(true)
    s.bridge.progress(null, 'x')
    s.bridge.error('E', 'm')
    const ev = s.sent.slice(2)
    expect(ev.map((e) => e.msg.event)).toEqual(['dirty', 'progress', 'error'])
    expect(ev.every((e) => e.origin === 'https://www.clipboardapp.org')).toBe(true)
  })
  it('알려진 부모 origin 이 있으면 ready 도 그 origin 으로', () => {
    const listeners: any[] = []
    const sent: any[] = []
    const b = createBridge({
      win: { addEventListener: (_: any, f: any) => listeners.push(f), removeEventListener() {} },
      parent: { postMessage: (m: any, o: string) => sent.push({ m, o }) },
      tool: 'sign',
      knownParentOrigin: 'https://clipboardapp.org',
      handlers: {} as any,
    })
    b.ready()
    expect(sent[0].o).toBe('https://clipboardapp.org')
  })
  it('destroy 후에는 메시지를 받지 않는다', async () => {
    const s = setup()
    s.bridge.destroy()
    expect(s.listeners).toHaveLength(0)
  })
})

describe('params', () => {
  it('기본값과 파싱', () => {
    expect(parseParams('')).toMatchObject({ embed: false, tool: null, device: 'desktop', lang: 'ko', theme: 'dark' })
    expect(parseParams('?embed=cs&theme=light&tool=video&device=phone&lang=en')).toEqual({ embed: true, theme: 'light', tool: 'video', device: 'phone', lang: 'en' })
    expect(parseParams('?tool=zzz&lang=fr&theme=x', false)).toMatchObject({ tool: null, lang: 'ko', theme: 'light' })
  })
})

describe('request / shareText', () => {
  const origin = 'https://clipboardapp.org'
  it('부모 origin 을 알면 shareText 를 보내고 shareTextResult 로 결과를 받는다', async () => {
    const s = setup()
    await s.send(origin, { cbEdit: 1, id: 'x', method: 'state', args: {} })
    s.sent.length = 0
    const p = s.bridge.request('shareText', { text: '안녕' })
    const m = s.sent[0].msg
    expect(m).toMatchObject({ cbEdit: 1, event: 'shareText', text: '안녕' })
    expect(s.sent[0].origin).toBe(origin)
    await s.send(origin, { cbEdit: 1, event: 'shareTextResult', id: m.id, ok: true })
    expect(await p).toBe(true)
  })
  it('ok:false 와 시간 초과는 false, 모르는 origin 은 무시', async () => {
    const s = setup()
    await s.send(origin, { cbEdit: 1, id: 'x', method: 'state', args: {} })
    const p = s.bridge.request('shareText', { text: 'a' })
    await s.send('https://evil.com', { cbEdit: 1, event: 'shareTextResult', id: s.sent.at(-1)!.msg.id, ok: true })
    await s.send(origin, { cbEdit: 1, event: 'shareTextResult', id: s.sent.at(-1)!.msg.id, ok: false })
    expect(await p).toBe(false)
    expect(await s.bridge.request('shareText', { text: 'b' }, 10)).toBe(false)
  })
  it('shareFrame 은 이름과 바이트를 보내고 바이트를 transfer 로 넘긴다', async () => {
    const s = setup()
    await s.send(origin, { cbEdit: 1, id: 'x', method: 'state', args: {} })
    s.sent.length = 0
    const bytes = new ArrayBuffer(8)
    const p = s.bridge.request('shareFrame', { name: 'a_00-01.000.png', bytes }, 1000, [bytes])
    expect(s.sent[0].msg).toMatchObject({ event: 'shareFrame', name: 'a_00-01.000.png', bytes })
    expect(s.sent[0].transfer).toEqual([bytes])
    await s.send(origin, { cbEdit: 1, event: 'shareFrameResult', id: s.sent[0].msg.id, ok: true })
    expect(await p).toBe(true)
  })
  it('부모를 모르면 즉시 false', async () => {
    expect(await setup().bridge.request('shareText', { text: 'a' })).toBe(false)
  })
})

const PNG_1x1 = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

describe('pdf 내보내기', () => {
  it('format=pdf 가 핸들러까지 전달되고 {bytes, ext:pdf} 로 응답된다', async () => {
    let got: any
    const s = setup({ export: async (a: any) => { got = a; return { bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer, ext: 'pdf', mime: 'application/pdf' } } })
    await s.send('https://clipboardapp.org', { cbEdit: 1, id: 'p', method: 'export', args: { format: 'pdf' } })
    expect(got.format).toBe('pdf')
    expect(s.sent[0].msg.result.ext).toBe('pdf')
  })
  it('이미지를 원본 크기 한 쪽 PDF 로 만든다', async () => {
    const cv: any = { width: 640, height: 480, toBlob: (cb: any) => cb(new Blob([PNG_1x1], { type: 'image/png' })) }
    const buf = await buildSinglePagePdf(cv, 'webp')
    expect(new TextDecoder().decode(new Uint8Array(buf).slice(0, 4))).toBe('%PDF')
    const doc = await PDFDocument.load(buf)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getPage(0).getSize()).toEqual({ width: 640, height: 480 })
  })
  it('너무 큰 이미지는 A4 비율로 줄인다', async () => {
    const cv: any = { width: 20000, height: 10000, toBlob: (cb: any) => cb(new Blob([PNG_1x1], { type: 'image/png' })) }
    const doc = await PDFDocument.load(await buildSinglePagePdf(cv, 'png'))
    expect(doc.getPage(0).getSize().width).toBeCloseTo(841.89, 1)
  })
})
