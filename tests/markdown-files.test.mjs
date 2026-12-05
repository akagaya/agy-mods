import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { displayWidth, stripAnsi } from '../lib/format.mjs'
import {
  collectMarkdownEntries,
  formatMarkdownPath,
  parseReadMarkdownFiles,
  renderMarkdownLine,
  resolveTranscriptPath,
  unwrapArgString,
} from '../lib/markdown-files.mjs'

describe('markdown-files', () => {
  it('JSON エンコードされたパス文字列をアンラップする', () => {
    assert.equal(
      unwrapArgString('"C:\\\\Users\\\\dev\\\\work\\\\README.md"'),
      'C:\\Users\\dev\\work\\README.md',
    )
    assert.equal(unwrapArgString('/tmp/notes.md'), '/tmp/notes.md')
  })

  it('transcript.jsonl から read_file の Markdown のみを新しい順・重複排除で抽出する', () => {
    const lines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'read_file', args: { Path: '"C:\\\\work\\\\repo\\\\README.md"' } },
          { name: 'read_file', args: { Path: '"C:\\\\work\\\\repo\\\\src\\\\index.ts"' } },
          { name: 'edit_file', args: { Path: '"C:\\\\work\\\\repo\\\\CHANGELOG.md"' } },
        ],
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'read_file', args: { Path: '"C:\\\\work\\\\repo\\\\docs\\\\spec.markdown"' } },
          { name: 'read_file', args: { Path: '"C:\\\\work\\\\repo\\\\README.md"' } },
        ],
      }),
    ].join('\n')

    assert.deepEqual(parseReadMarkdownFiles(lines), [
      'C:\\work\\repo\\README.md',
      'C:\\work\\repo\\docs\\spec.markdown',
    ])
  })

  it('コンパクション発生時に以前の Markdown 履歴をリセットする', () => {
    const lines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [{ name: 'read_file', args: { Path: '"/repo/old.md"' } }],
      }),
      JSON.stringify({ type: 'CONTEXT_COMPACTION' }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [{ name: 'read_file', args: { Path: '"/repo/new.md"' } }],
      }),
    ].join('\n')

    assert.deepEqual(parseReadMarkdownFiles(lines), ['/repo/new.md'])
  })

  it('ワークスペース内は相対パス、ワークスペース外は親フォルダ/ファイル名に短縮する', () => {
    assert.equal(
      formatMarkdownPath('C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md', 'C:\\Users\\dev\\work\\gemini-mods'),
      'docs/guide.md',
    )
    assert.equal(
      formatMarkdownPath('C:\\Users\\dev\\.gemini\\skills\\agy-customizations\\SKILL.md', 'C:\\Users\\dev\\work\\gemini-mods'),
      'agy-customizations/SKILL.md',
    )
  })

  it('幅制限に収まる件数だけ表示し、溢れた分を +N で示す', () => {
    const files = ['/repo/a.md', '/repo/b.md', '/repo/very-long-document-name.md', '/repo/d.md']
    const line = renderMarkdownLine(files, { cwd: '/repo', maxWidth: 28 })
    assert.ok(line !== null)
    assert.ok(displayWidth(line) <= 28, `width=${displayWidth(line)} plain="${stripAnsi(line)}"`)
    assert.equal(stripAnsi(line), 'MD  4 │ a.md, b.md +2')
  })

  it('0 件のときはデフォルトで null、showEmpty 指定時は MD  0 を返す', () => {
    assert.equal(renderMarkdownLine([]), null)
    assert.equal(stripAnsi(renderMarkdownLine([], { showEmpty: true }) ?? ''), 'MD  0')
  })

  it('resolveTranscriptPath は .gemini/antigravity/ を .gemini/antigravity-cli/ へフォールバックする', () => {
    const cliPath = 'C:\\Users\\dev\\.gemini\\antigravity-cli\\brain\\abc\\.system_generated\\logs\\transcript.jsonl'
    const resolved = resolveTranscriptPath(
      'C:\\Users\\dev\\.gemini\\antigravity\\brain\\abc\\.system_generated\\logs\\transcript.jsonl',
      { fileExists: p => p === cliPath },
    )
    assert.equal(resolved, cliPath)
  })

  it('自動ロードを cxt:[...]、スキルを skill:[...]、追加読込を改行して 1 行分だけ表示する', () => {
    const home = 'C:\\Users\\dev'
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = collectMarkdownEntries(
      ['C:\\Users\\dev\\.gemini\\GEMINI.md', 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md'],
      [
        'C:\\Users\\dev\\.gemini\\antigravity-cli\\builtin\\skills\\conversations\\SKILL.md',
        'C:\\Users\\dev\\.gemini\\antigravity-cli\\builtin\\skills\\agy-customizations\\docs\\hooks.md',
        'C:\\Users\\dev\\.gemini\\antigravity-cli\\builtin\\skills\\agy-customizations\\SKILL.md',
        'C:\\Users\\dev\\.gemini\\antigravity-cli\\brain\\abc\\scratch\\other\\README.md',
        'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md',
        'C:\\Users\\dev\\work\\gemini-mods\\README.md',
        'C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md',
      ],
      { cwd },
    )
    assert.deepEqual(entries, [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md' },
      { kind: 'skill', name: 'conversations' },
      { kind: 'skill', name: 'agy-customizations' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\README.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md' },
    ])
    const rendered = renderMarkdownLine(entries, { cwd, home, maxWidth: 140 })
    assert.equal(
      stripAnsi(rendered ?? ''),
      'MD  4 │ cxt:[~/.gemini/GEMINI.md, GEMINI.md], skill:[conversations, agy-customizations]\nMD  2 │ README.md, docs/guide.md',
    )

    // 追加読込行が幅を超える場合は 1 行分だけ表示して +N を付ける
    const narrow = renderMarkdownLine(entries, { cwd, home, maxWidth: 24 })
    assert.ok(narrow !== null)
    const narrowLines = narrow.split('\n')
    assert.equal(narrowLines.length, 2)
    assert.ok(displayWidth(narrowLines[1]) <= 24, `width=${displayWidth(narrowLines[1])} plain="${stripAnsi(narrowLines[1])}"`)
    assert.equal(stripAnsi(narrowLines[1]), 'MD  2 │ README.md +1')
  })
})
