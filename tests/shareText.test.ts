import { describe, it, expect } from 'vitest'
import { clampShareText, MAX_SHARE_TEXT } from '../src/lib/shareText'
describe('clampShareText', () => {
  it('trim 하고 짧으면 그대로', () => expect(clampShareText('  hi \n')).toEqual({ text: 'hi', cut: false }))
  it('10000자 넘으면 자른다', () => {
    const r = clampShareText('가'.repeat(MAX_SHARE_TEXT + 5))
    expect(r.text.length).toBe(MAX_SHARE_TEXT); expect(r.cut).toBe(true)
  })
})
