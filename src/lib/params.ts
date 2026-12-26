import type { Theme, ToolName } from './bridge'

export type Lang = 'ko' | 'en'
export interface Params {
  embed: boolean
  theme: Theme
  tool: ToolName | null
  device: 'phone' | 'desktop'
  lang: Lang
}

export function parseParams(search: string, prefersDark = true): Params {
  const q = new URLSearchParams(search)
  const tool = q.get('tool')
  const theme = q.get('theme')
  const device = q.get('device')
  const lang = q.get('lang')
  return {
    embed: q.get('embed') === 'cs',
    theme: theme === 'light' || theme === 'dark' ? theme : prefersDark ? 'dark' : 'light',
    tool: tool === 'photo' || tool === 'video' || tool === 'sign' || tool === 'text' ? tool : null,
    device: device === 'phone' ? 'phone' : 'desktop',
    lang: lang === 'en' ? 'en' : 'ko',
  }
}
