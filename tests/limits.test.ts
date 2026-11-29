import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-ignore
import { checkLimits, MAX_FILE_BYTES } from '../scripts/check-limits.mjs'

describe('check-limits', () => {
  it('작은 파일은 통과, 25MiB 초과는 실패', () => {
    const d = mkdtempSync(join(tmpdir(), 'lim-'))
    writeFileSync(join(d, 'a.txt'), 'x')
    expect(checkLimits(d).ok).toBe(true)
    writeFileSync(join(d, 'big.bin'), Buffer.alloc(MAX_FILE_BYTES + 1))
    expect(checkLimits(d).ok).toBe(false)
  })
})
