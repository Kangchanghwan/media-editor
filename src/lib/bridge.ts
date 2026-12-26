/** cbEdit v1 규약의 iframe 쪽. 부모 창과 postMessage 로 대화한다. */

export type Theme = 'dark' | 'light'
export type ToolName = 'photo' | 'video' | 'sign' | 'text'

export interface ExportResult {
  bytes: ArrayBuffer
  /** 부모가 export({ blob: true }) 로 부르면 bytes 대신 이것을 준다. 큰 영상은 메모리에 펼치지 않는다 */
  blob?: Blob
  ext: string
  mime: string
  name?: string
}

export class BridgeError extends Error {
  code: string
  constructor(code: string, message?: string) {
    super(message || code)
    this.code = code
  }
}

export interface Handlers {
  open(args: { name: string; bytes: ArrayBuffer | Blob }): Promise<void> | void
  export(args: { format?: string; blob?: boolean }): Promise<ExportResult> | ExportResult
  markSaved(): Promise<void> | void
  state(): { dirty: boolean; tool: ToolName }
  setTheme(args: { theme: Theme }): Promise<void> | void
}

const ALLOWED = [
  /^https:\/\/clipboardapp\.org$/,
  /^https:\/\/www\.clipboardapp\.org$/,
  /^https:\/\/([a-z0-9-]+\.)+vercel\.app$/,
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
]

export function isAllowedOrigin(origin: unknown): origin is string {
  return typeof origin === 'string' && ALLOWED.some((re) => re.test(origin))
}

export interface MessageEventLike {
  origin: string
  source?: unknown
  data: any
}
export interface WinLike {
  addEventListener(type: 'message', fn: (ev: any) => void): void
  removeEventListener(type: 'message', fn: (ev: any) => void): void
}
export interface PosterLike {
  postMessage(msg: unknown, targetOrigin: string, transfer?: Transferable[]): void
}

export interface BridgeOptions {
  win: WinLike
  parent: PosterLike
  tool: ToolName
  handlers: Handlers
  /** 부모 origin 을 미리 알 수 있으면(ancestorOrigins/referrer) 넣는다 */
  knownParentOrigin?: string | null
}

export interface Bridge {
  emit(event: string, data?: Record<string, unknown>): void
  /** 부모에게 이벤트를 보내고 `${event}Result` {id, ok} 응답을 기다린다. 시간 초과/실패는 false */
  request(event: string, data?: Record<string, unknown>, timeoutMs?: number, transfer?: Transferable[]): Promise<boolean>
  ready(chrome?: { bg: string; fg: string; border: string }): void
  dirty(dirty: boolean): void
  progress(pct: number | null, label: string): void
  error(code: string, message: string): void
  destroy(): void
}

export function createBridge(opts: BridgeOptions): Bridge {
  const { win, parent, handlers, tool } = opts
  let peerOrigin: string | null = isAllowedOrigin(opts.knownParentOrigin) ? opts.knownParentOrigin : null

  function post(msg: unknown, origin: string, transfer: Transferable[] = []) {
    parent.postMessage(msg, origin, transfer)
  }

  async function run(method: string, args: any): Promise<{ result: unknown; transfer: Transferable[] }> {
    switch (method) {
      case 'open': {
        // blob 은 파일을 가리키기만 하므로 수 GB 여도 복사되지 않는다
        const bytes = args?.blob instanceof Blob ? args.blob : args?.bytes
        if (!(bytes instanceof ArrayBuffer) && !(bytes instanceof Blob)) throw new BridgeError('BAD_ARGS', 'bytes (ArrayBuffer) or blob (Blob) required')
        await handlers.open({ name: String(args.name ?? ''), bytes })
        return { result: { ok: true }, transfer: [] }
      }
      case 'export': {
        const r = await handlers.export({ format: args?.format, blob: args?.blob === true })
        return { result: r, transfer: r.blob ? [] : [r.bytes] }
      }
      case 'markSaved':
        await handlers.markSaved()
        return { result: { ok: true }, transfer: [] }
      case 'state':
        return { result: handlers.state(), transfer: [] }
      case 'setTheme':
        if (args?.theme !== 'dark' && args?.theme !== 'light') throw new BridgeError('BAD_ARGS', 'theme must be dark|light')
        await handlers.setTheme({ theme: args.theme })
        return { result: { ok: true }, transfer: [] }
      default:
        throw new BridgeError('UNKNOWN_METHOD', `unknown method: ${method}`)
    }
  }

  const pending = new Map<string, (ok: boolean) => void>()
  let seq = 0

  async function onMessage(ev: MessageEventLike) {
    if (!isAllowedOrigin(ev.origin)) return
    if (ev.source !== undefined && ev.source !== parent) return
    const d = ev.data
    if (d && typeof d === 'object' && d.cbEdit === 1 && typeof d.event === 'string' && d.event.endsWith('Result') && typeof d.method !== 'string') {
      const w = pending.get(`${d.event}:${d.id}`)
      if (w) { pending.delete(`${d.event}:${d.id}`); w(d.ok === true) }
      return
    }
    if (!d || typeof d !== 'object' || d.cbEdit !== 1 || typeof d.method !== 'string') return
    peerOrigin = ev.origin
    const id = d.id
    try {
      const { result, transfer } = await run(d.method, d.args)
      post({ cbEdit: 1, id, ok: true, result }, ev.origin, transfer)
    } catch (e: any) {
      const code = e instanceof BridgeError ? e.code : e?.code && typeof e.code === 'string' ? e.code : 'INTERNAL'
      post({ cbEdit: 1, id, ok: false, error: { code, message: String(e?.message || code) } }, ev.origin)
    }
  }
  win.addEventListener('message', onMessage)

  function emit(event: string, data: Record<string, unknown> = {}, transfer: Transferable[] = []) {
    // 부모 origin 을 모르는 동안은 ready 만 '*' 로 보낸다(민감한 내용 없음). 그 외 이벤트는 알 때까지 보내지 않는다.
    if (peerOrigin) post({ cbEdit: 1, event, ...data }, peerOrigin, transfer)
    else if (event === 'ready') post({ cbEdit: 1, event, ...data }, '*')
  }

  function request(event: string, data: Record<string, unknown> = {}, timeoutMs = 15000, transfer: Transferable[] = []): Promise<boolean> {
    if (!peerOrigin) return Promise.resolve(false)
    const id = `${Date.now().toString(36)}-${++seq}`
    const key = `${event}Result:${id}`
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => { pending.delete(key); resolve(false) }, timeoutMs)
      pending.set(key, (ok) => { clearTimeout(timer); resolve(ok) })
      emit(event, { ...data, id }, transfer)
    })
  }

  return {
    emit: (event, data) => emit(event, data),
    request,
    ready: (chrome) => emit('ready', { version: 1, tool, features: ['blob'], ...(chrome ? { chrome } : {}) }),
    dirty: (dirty) => emit('dirty', { dirty }),
    progress: (pct, label) => emit('progress', { pct, label }),
    error: (code, message) => emit('error', { code, message }),
    destroy: () => win.removeEventListener('message', onMessage),
  }
}
