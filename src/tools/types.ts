import type { Bridge, ExportResult, Theme } from '../lib/bridge'
import type { Params } from '../lib/params'

export interface ToolHost {
  root: HTMLElement
  params: Params
  bridge: Bridge | null
  notifyDirty(dirty: boolean): void
  progress(pct: number | null, label: string): void
  toast(msg: string): void
}

export interface Tool {
  open?(name: string, bytes: ArrayBuffer): Promise<void>
  export(format?: string): Promise<ExportResult>
  isDirty(): boolean
  markSaved(): void
  setTheme?(theme: Theme): void
  dispose(): void
}

export type ToolFactory = (host: ToolHost) => Promise<Tool> | Tool
