import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { displayWidth, stripAnsi } from '../lib/format.mjs'
import { renderStatusLine, renderTitle } from '../lib/render.mjs'

describe('render', () => {
  const samplePayload = {
    cwd: 'C:\\Users\\dev\\work\\gemini-mods',
    conversation_id: '6c9b97a6-9f6a-4303-b6ac-e82fdbc14111',
    conversation_title: 'Antigravity mod 再現検証',
    terminal_width: 110,
    model: {
      id: 'Gemini 4 Neon (High)',
      display_name: 'Gemini 4 Neon (High)',
      effort: 'high',
    },
    context_window: {
      context_window_size: 1_048_576,
      current_usage: {
        input_tokens: 40_000,
        cache_read_input_tokens: 160_000,
      },
    },
    quota: {
      'gemini-5h': { remaining_fraction: 0.75, reset_time: '2026-12-05T10:00:00Z' },
      'gemini-weekly': { remaining_fraction: 0.9, reset_time: '2026-12-12T00:00:00Z' },
    },
  }

  it('title 出力を組み立てる', () => {
    const title = renderTitle(samplePayload, { getBranch: () => 'feat/agy-statusline-title' })
    assert.equal(title, 'Antigravity mod 再現検証 - gemini-mods ⎇ feat/agy-statusline-title')
  })

  it('statusLine を 1 行目左右寄せ + 2 行目 cxt/skill + 3 行目追加 Markdown で出力する', () => {
    const widePayload = { ...samplePayload, terminal_width: 130 }
    const out = renderStatusLine(widePayload, {
      getBranch: () => 'main',
      discoverRules: () => ['C:\\Users\\dev\\.gemini\\GEMINI.md'],
      readMarkdownFiles: () => [
        'C:\\Users\\dev\\work\\gemini-mods\\README.md',
        'C:\\Users\\dev\\.gemini\\skills\\agy-customizations\\SKILL.md',
      ],
    })
    const lines = out.split('\n')
    assert.equal(lines.length, 3)
    assert.equal(displayWidth(lines[0]), 130)
    assert.ok(displayWidth(lines[1]) <= 130)
    assert.ok(displayWidth(lines[2]) <= 130)
    assert.ok(stripAnsi(lines[0]).startsWith('Antigravity mod 再現検証 │ gemini-mods ⎇ main'))
    assert.ok(stripAnsi(lines[0]).includes('gemini-4-neon high'))
    assert.ok(stripAnsi(lines[1]).startsWith('MD  2 │ cxt:['))
    assert.ok(stripAnsi(lines[1]).includes('skill:[agy-customizations]'))
    assert.equal(stripAnsi(lines[2]), 'MD  1 │ README.md')
  })

  it('幅が狭い場合はセッション名を自動省略して 1 行目を幅内に収める', () => {
    const out = renderStatusLine(samplePayload, {
      getBranch: () => 'main',
      discoverRules: () => [],
      readMarkdownFiles: () => [],
    })
    const line = out.split('\n')[0]
    assert.equal(displayWidth(line), 110)
    assert.ok(stripAnsi(line).includes('… │ gemini-mods ⎇ main'))
    assert.ok(stripAnsi(line).includes('gemini-4-neon high'))
  })

  it('読み込んだ Markdown が 0 件のときは 1 行のみ出力する', () => {
    const out = renderStatusLine(samplePayload, {
      getBranch: () => 'main',
      discoverRules: () => [],
      readMarkdownFiles: () => [],
    })
    assert.equal(out.split('\n').length, 1)
  })
})
