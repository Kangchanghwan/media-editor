export const MAX_SHARE_TEXT = 10000

/** 방으로 보낼 텍스트를 다듬는다. 너무 길면 앞부분만 남기고 cut=true */
export function clampShareText(text: string, max = MAX_SHARE_TEXT): { text: string; cut: boolean } {
  const s = text.trim()
  return s.length > max ? { text: s.slice(0, max), cut: true } : { text: s, cut: false }
}
