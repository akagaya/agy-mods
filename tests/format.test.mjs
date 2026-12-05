import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  ANSI,
  clipEnd,
  clipStart,
  compactNumber,
  displayWidth,
  formatClock,
  stripAnsi,
  style,
} from '../lib/format.mjs'

describe('format', () => {
  it('ANSI コードを除去して表示幅を計算する（全角・半角混在）', () => {
    const decorated = style('日本語abc', ANSI.bold, ANSI.cyan)
    assert.equal(stripAnsi(decorated), '日本語abc')
    assert.equal(displayWidth(decorated), 9)
  })

  it('clipEnd は表示幅を超えた場合に末尾を省略する', () => {
    assert.equal(clipEnd('hello world', 8), 'hello w…')
    assert.equal(clipEnd('日本語タイトル', 7), '日本語…')
    assert.equal(clipEnd('short', 10), 'short')
  })

  it('clipStart は表示幅を超えた場合に先頭を省略する', () => {
    assert.equal(clipStart('docs/guide/reference.md', 14), '…/reference.md')
    assert.equal(clipStart('README.md', 14), 'README.md')
  })

  it('compactNumber は数値を k / M 表記に短縮する', () => {
    assert.equal(compactNumber(950), '950')
    assert.equal(compactNumber(84_200), '84k')
    assert.equal(compactNumber(1_048_576), '1M')
    assert.equal(compactNumber(1_250_000), '1.3M')
  })

  it('formatClock は無効値と 1970 年エポックを undefined にする', () => {
    assert.equal(formatClock('1970-01-01T00:00:00Z'), undefined)
    assert.equal(formatClock('invalid'), undefined)
    assert.match(formatClock('2026-12-05T06:30:00Z') ?? '', /^\d{2}:\d{2}$/)
  })
})
