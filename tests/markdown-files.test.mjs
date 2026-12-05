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

    // includeNonMarkdown: true のときは Markdown 以外の read_file も抽出する（edit_file は除外）
    assert.deepEqual(parseReadMarkdownFiles(lines, { includeNonMarkdown: true }), [
      'C:\\work\\repo\\README.md',
      'C:\\work\\repo\\docs\\spec.markdown',
      'C:\\work\\repo\\src\\index.ts',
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

  it('1 行制限時は幅制限に収まる件数だけ表示し、溢れた分を +N で示す', () => {
    const files = ['/repo/a.md', '/repo/b.md', '/repo/very-long-document-name.md', '/repo/d.md']
    const line = renderMarkdownLine(files, { cwd: '/repo', maxWidth: 28, maxLines: 1 })
    assert.ok(line !== null)
    assert.ok(displayWidth(line) <= 28, `width=${displayWidth(line)} plain="${stripAnsi(line)}"`)
    assert.equal(stripAnsi(line), 'MD  4 │ a.md, b.md +2')
  })

  it('複数行制限時は継続行に区切り線付きインデントを付け、最終行のみ +N で省略する', () => {
    const files = ['/repo/a.md', '/repo/b.md', '/repo/c.md', '/repo/d.md', '/repo/e.md']
    const twoLines = renderMarkdownLine(files, { cwd: '/repo', maxWidth: 22, maxLines: 2 })
    assert.ok(twoLines !== null)
    const parts = twoLines.split('\n')
    assert.equal(parts.length, 2)
    for (const part of parts) {
      assert.ok(displayWidth(part) <= 22, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(parts[0]), 'MD  5 │ a.md, b.md')
    assert.equal(stripAnsi(parts[1]), '      │ c.md, d.md +1')

    // maxLines: 0 のときは +N を付けずに全件折り返し表示する
    const unlimited = renderMarkdownLine(files, { cwd: '/repo', maxWidth: 22, maxLines: 0 })
    assert.ok(unlimited !== null)
    const allParts = unlimited.split('\n')
    assert.equal(allParts.length, 3)
    for (const part of allParts) {
      assert.ok(displayWidth(part) <= 22, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(allParts[0]), 'MD  5 │ a.md, b.md')
    assert.equal(stripAnsi(allParts[1]), '      │ c.md, d.md')
    assert.equal(stripAnsi(allParts[2]), '      │ e.md')
  })

  it('0 件のときはデフォルトで null、showEmpty 指定時はラベル付き 0 件を返す', () => {
    assert.equal(renderMarkdownLine([]), null)
    assert.equal(stripAnsi(renderMarkdownLine([], { showEmpty: true }) ?? ''), 'MD  0')
    assert.equal(
      stripAnsi(renderMarkdownLine([], { showEmpty: true, includeNonMarkdown: true }) ?? ''),
      'CTX  0',
    )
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

  it('コンテキスト全体行数（cxt/skill 含む）で制限し、0 のときは cxt/skill も含め全件折り返す', () => {
    const home = 'C:\\Users\\dev'
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md' },
      { kind: 'skill', name: 'conversations' },
      { kind: 'skill', name: 'agy-customizations' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\a.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\b.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\c.md' },
    ]

    // maxLines: 1 のときは cxt/skill 行のみ 1 行出力する
    const oneLine = renderMarkdownLine(entries, { cwd, home, maxWidth: 120, maxLines: 1 })
    assert.ok(oneLine !== null)
    assert.equal(oneLine.split('\n').length, 1)
    assert.ok(stripAnsi(oneLine).startsWith('MD  4 │ cxt:['))

    // maxLines: 3 で cxt/skill が 2 行必要・追加分が 1 行で収まる場合は余剰行を cxt/skill へ配分する
    const balanced = renderMarkdownLine(entries, { cwd, home, maxWidth: 55, maxLines: 3 })
    assert.ok(balanced !== null)
    const balancedLines = balanced.split('\n')
    assert.equal(balancedLines.length, 3)
    for (const part of balancedLines) {
      assert.ok(displayWidth(part) <= 55, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(balancedLines[0]), 'MD  4 │ cxt:[~/.gemini/GEMINI.md, GEMINI.md]')
    assert.equal(stripAnsi(balancedLines[1]), '      │ skill:[conversations, agy-customizations]')
    assert.equal(stripAnsi(balancedLines[2]), 'MD  3 │ a.md, b.md, c.md')

    // maxLines: 0 で幅が狭い場合、cxt/skill と追加分の両方を全件折り返し表示する
    const all = renderMarkdownLine(entries, { cwd, home, maxWidth: 55, maxLines: 0 })
    assert.ok(all !== null)
    const allLines = all.split('\n')
    assert.equal(allLines.length, 3)
    assert.ok(!stripAnsi(all).includes('+'))

    // cxt グループの途中で折り返され、2 行目で上限に達した場合も括弧を閉じて +N を示す
    const partialHead = renderMarkdownLine(
      [
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\a.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\b.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\c.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\d.md' },
        { kind: 'skill', name: 'conversations' },
        { kind: 'skill', name: 'agy-customizations' },
      ],
      { cwd, home, maxWidth: 26, maxLines: 2 },
    )
    assert.ok(partialHead !== null)
    const partialLines = partialHead.split('\n')
    assert.equal(partialLines.length, 2)
    for (const part of partialLines) {
      assert.ok(displayWidth(part) <= 26, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(partialLines[0]), 'MD  6 │ cxt:[a.md, b.md')
    assert.equal(stripAnsi(partialLines[1]), '      │ c.md, d.md] +2')
  })

  it('includeNonMarkdown が有効なときは追加読込行に FILE ラベルを使い、縦線位置を揃える', () => {
    const home = 'C:\\Users\\dev'
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\lib\\render.mjs' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\lib\\config.mjs' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\README.md' },
    ]

    const rendered = renderMarkdownLine(entries, {
      cwd,
      home,
      maxWidth: 42,
      maxLines: 0,
      includeNonMarkdown: true,
    })
    assert.ok(rendered !== null)
    const lines = rendered.split('\n').map(stripAnsi)
    assert.deepEqual(lines, [
      'MD    1 │ cxt:[~/.gemini/GEMINI.md]',
      'FILE  3 │ lib/render.mjs, lib/config.mjs',
      '        │ README.md',
    ])
  })
})
