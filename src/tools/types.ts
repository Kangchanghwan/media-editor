import type { Bridge, ExportResult, Theme } from '../lib/bridge'
import type { Params } from '../lib/params'
import type { Shell } from '../ui/shell'

export interface ToolHost {
  root: HTMLElement
  shell: Shell
  params: Params
  bridge: Bridge | null
  notifyDirty(dirty: boolean): void
  progress(pct: number | null, label: string): void
  toast(msg: string): void
}

export interface Tool {
  /** true 면 open 에 Blob 을 그대로 준다 (큰 파일을 메모리에 펼치지 않는다) */
  takesBlob?: boolean
  open?(name: string, bytes: ArrayBuffer | Blob): Promise<void>
  export(format?: string, asBlob?: boolean): Promise<ExportResult>
  isDirty(): boolean
  markSaved(): void
  setTheme?(theme: Theme): void
  dispose(): void
}

export type ToolFactory = (host: ToolHost) => Promise<Tool> | Tool
