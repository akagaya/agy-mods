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

  it('statusLine を 1 行目左右寄せ + 2 行目 ctx/mcp/skill + 3 行目追加ファイルで出力する', () => {
    const widePayload = { ...samplePayload, terminal_width: 130 }
    const out = renderStatusLine(widePayload, {
      getBranch: () => 'main',
      discoverRules: () => ['C:\\Users\\dev\\.gemini\\GEMINI.md'],
      discoverMcpServers: () => ['sqlite-helper'],
      readTranscript: () => ({
        files: [
          'C:\\Users\\dev\\work\\gemini-mods\\README.md',
          'C:\\Users\\dev\\.gemini\\skills\\agy-customizations\\SKILL.md',
        ],
        mcpServers: ['sqlite-helper'],
      }),
    })
    const lines = out.split('\n')
    assert.equal(lines.length, 3)
    assert.equal(displayWidth(lines[0]), 130)
    assert.ok(displayWidth(lines[1]) <= 130)
    assert.ok(displayWidth(lines[2]) <= 130)
    assert.ok(stripAnsi(lines[0]).startsWith('Antigravity mod 再現検証 │ gemini-mods ⎇ main'))
    assert.ok(stripAnsi(lines[0]).includes('gemini-4-neon high'))
    assert.ok(stripAnsi(lines[1]).startsWith('CTX  3 │ ctx:['))
    assert.ok(stripAnsi(lines[1]).includes('mcp:[sqlite-helper], skill:[agy-customizations]'))
    assert.equal(stripAnsi(lines[2]), 'MD   1 │ README.md')
  })

  it('幅が狭い場合はセッション名を自動省略して 1 行目を幅内に収める', () => {
    const out = renderStatusLine(samplePayload, {
      getBranch: () => 'main',
      discoverRules: () => [],
      discoverMcpServers: () => [],
      readTranscript: () => ({ files: [], mcpServers: [] }),
    })
    const line = out.split('\n')[0]
    assert.equal(displayWidth(line), 110)
    assert.ok(stripAnsi(line).includes('… │ gemini-mods ⎇ main'))
    assert.ok(stripAnsi(line).includes('gemini-4-neon high'))
  })

  it('コンテキスト対象が 0 件のときはデフォルト 1 行、showEmptyContext 指定時は 2 行出力する', () => {
    const out = renderStatusLine(samplePayload, {
      getBranch: () => 'main',
      discoverRules: () => [],
      discoverMcpServers: () => [],
      readTranscript: () => ({ files: [], mcpServers: [] }),
    })
    assert.equal(out.split('\n').length, 1)

    const withEmpty = renderStatusLine(samplePayload, {
      getBranch: () => 'main',
      discoverRules: () => [],
      discoverMcpServers: () => [],
      readTranscript: () => ({ files: [], mcpServers: [] }),
      showEmptyContext: true,
    })
    const lines = withEmpty.split('\n').map(stripAnsi)
    assert.equal(lines.length, 2)
    assert.equal(lines[1], 'CTX  0')
  })

  it('includeNonMarkdown と contextMaxLines の設定が反映される', () => {
    let passedIncludeNonMarkdown = false
    const narrowPayload = { ...samplePayload, terminal_width: 48 }
    const out = renderStatusLine(narrowPayload, {
      getBranch: () => 'main',
      discoverRules: () => ['C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md'],
      discoverMcpServers: () => [],
      readTranscriptFiles: (_path, opts) => {
        passedIncludeNonMarkdown = Boolean(opts?.includeNonMarkdown)
        return [
          'C:\\Users\\dev\\work\\gemini-mods\\lib\\render.mjs',
          'C:\\Users\\dev\\work\\gemini-mods\\lib\\config.mjs',
          'C:\\Users\\dev\\work\\gemini-mods\\README.md',
        ]
      },
      contextMaxLines: 0,
      includeNonMarkdown: true,
    })

    assert.equal(passedIncludeNonMarkdown, true)
    const lines = out.split('\n').map(stripAnsi)
    assert.equal(lines.length, 4)
    assert.equal(lines[1], 'CTX   1 │ ctx:[GEMINI.md]')
    assert.equal(lines[2], 'FILE  3 │ lib/render.mjs, lib/config.mjs')
    assert.equal(lines[3], '        │ README.md')

    // contextMaxLines: 1 のときはコンテキスト表示を 1 行に制限する
    const limited = renderStatusLine(narrowPayload, {
      getBranch: () => 'main',
      discoverRules: () => ['C:\\Users\\dev\\.gemini\\GEMINI.md'],
      discoverMcpServers: () => [],
      readTranscript: () => ({
        files: ['C:\\Users\\dev\\work\\gemini-mods\\README.md'],
        mcpServers: [],
      }),
      contextMaxLines: 1,
    })
    assert.equal(limited.split('\n').length, 2)
  })
})
