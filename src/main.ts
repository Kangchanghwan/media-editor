import './style.css'
import { createBridge, BridgeError, type Bridge, type Theme, type ToolName } from './lib/bridge'
import { h, download } from './lib/dom'
import { t, setLang } from './lib/i18n'
import { parseParams } from './lib/params'
import type { Tool, ToolFactory, ToolHost } from './tools/types'
import { createShell, type Shell } from './ui/shell'
import 'element-plus/theme-chalk/dark/css-vars.css'
import { ElMessage } from './ui/epCore'

const params = parseParams(location.search, matchMedia('(prefers-color-scheme: dark)').matches)
setLang(params.lang)
document.documentElement.lang = params.lang
const app = document.getElementById('app')!
let bridge: Bridge | null = null
let tool: Tool | null = null
let toolName: ToolName | null = null
let toolReady: Promise<Tool> | null = null
let lastDirty = false
let shell: Shell | null = null

function newShell(download: boolean) {
  shell?.destroy()
  shell = createShell(app, { download })
  host.shell = shell
  host.root = shell.stage
  return shell
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.documentElement.classList.toggle('dark', theme === 'dark')
  tool?.setTheme?.(theme)
}
applyTheme(params.theme)

function chromeColors() {
  const cs = getComputedStyle(document.documentElement)
  return { bg: cs.getPropertyValue('--bg').trim(), fg: cs.getPropertyValue('--fg').trim(), border: cs.getPropertyValue('--border').trim() }
}

const loaders: Record<ToolName, () => Promise<{ default: ToolFactory }>> = {
  photo: () => import('./tools/photo-entry'),
  video: () => import('./tools/video'),
  sign: () => import('./tools/sign'),
  text: () => import('./tools/text'),
}

const host: ToolHost = {
  root: app,
  shell: null as unknown as Shell,
  params,
  get bridge() { return bridge },
  notifyDirty(dirty) {
    if (dirty === lastDirty) return
    lastDirty = dirty
    bridge?.dirty(dirty)
  },
  progress: (pct, label) => bridge?.progress(pct, label),
  toast(msg) { ElMessage({ message: msg, duration: 2500, grouping: true }) },
}

function loadTool(name: ToolName): Promise<Tool> {
  if (toolReady && toolName === name) return toolReady
  toolName = name
  shell?.stage.replaceChildren(h('div', { class: 'center muted' }, t('loading')))
  toolReady = loaders[name]().then((m) => m.default(host)).then((tl) => (tool = tl))
  toolReady.catch((e) => bridge?.error('LOAD_FAILED', String(e?.message || e)))
  return toolReady
}

function phoneVideoBlocked() {
  app.replaceChildren(h('div', { class: 'center' }, t('phoneVideoBlocked')))
}

function startEmbed() {
  const toolWanted = params.tool ?? 'photo'
  const ancestor = (location as any).ancestorOrigins?.[0] as string | undefined
  let refOrigin: string | null = null
  try { refOrigin = document.referrer ? new URL(document.referrer).origin : null } catch { /* ignore */ }
  bridge = createBridge({
    win: window,
    parent: window.parent,
    tool: toolWanted,
    knownParentOrigin: ancestor || refOrigin,
    handlers: {
      async open({ name, bytes }) {
        const tl = await loadTool(toolWanted)
        if (!tl.open) throw new BridgeError('NOT_SUPPORTED', 'open is not supported for this tool')
        await tl.open(name, bytes instanceof Blob && !tl.takesBlob ? await bytes.arrayBuffer() : bytes)
      },
      async export({ format, blob }) {
        const tl = await loadTool(toolWanted)
        return tl.export(format, blob)
      },
      async markSaved() { tool?.markSaved(); host.notifyDirty(false); if (tool?.isDirty()) setTimeout(() => host.notifyDirty(true)) }, // 저장하는 동안 더 고친 것이 있으면 답을 보낸 뒤 다시 알린다
      state: () => ({ dirty: lastDirty, tool: toolWanted }),
      async setTheme({ theme }) { applyTheme(theme) },
    },
  })
  if (toolWanted === 'video' && params.device === 'phone') phoneVideoBlocked()
  else { newShell(false); shell!.stage.replaceChildren(h('div', { class: 'center muted' }, t('loading'))) }
  // 무거운 엔진을 읽기 전에 ready 부터 보낸다
  bridge.ready(chromeColors())
  // sign 은 open 이 오지 않으므로 바로 로드
  if (toolWanted === 'sign') void loadTool('sign')
}

function startStandalone() {
  const input = h('input', { type: 'file', accept: 'image/*,video/*,.txt,.md,.csv,.heic,.heif,.tif,.tiff,.avif,.svg,.ico', hidden: true }) as HTMLInputElement
  const openBtn = h('button', { class: 'primary', onclick: () => input.click() }, t('openFile'))
  const signBtn = h('button', { onclick: () => void mountStandalone('sign') }, t('newSign'))
  app.replaceChildren(
    h('div', { class: 'center' }, h('h2', {}, t('appTitle')), h('p', { class: 'muted' }, t('standaloneIntro')), h('div', { class: 'row', style: 'justify-content:center' }, openBtn, signBtn), input),
  )
  input.addEventListener('change', async () => {
    const f = input.files?.[0]
    if (!f) return
    const name: ToolName = f.type.startsWith('video/') ? 'video' : /\.(txt|md|csv)$/i.test(f.name) ? 'text' : 'photo'
    if (name === 'video' && params.device === 'phone') return phoneVideoBlocked()
    await mountStandalone(name, f)
  })
}

async function mountStandalone(name: ToolName, file?: File) {
  const sh = newShell(true)
  sh.setFile(file?.name ?? t('signTitle'), '')
  sh.setDownload(async () => {
    try {
      const r = await tool!.export(undefined, true)
      download(r.blob ?? r.bytes, r.name || `export.${r.ext}`, r.mime)
    } catch (e: any) { host.toast(e?.message || String(e)) }
  })
  try {
    if (!localStorage.getItem('media-editor-note')) { sh.showNote(t('downloadNote')); localStorage.setItem('media-editor-note', '1') }
  } catch { /* 저장소를 못 쓰면 안내만 건너뛴다 */ }
  toolReady = null
  const tl = await loadTool(name)
  if (file && tl.open) await tl.open(file.name, tl.takesBlob ? file : await file.arrayBuffer())
}

if (params.embed && window.parent !== window) startEmbed()
else startStandalone()
