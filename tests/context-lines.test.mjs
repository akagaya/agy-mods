import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { renderContextLines } from '../lib/context-lines.mjs'
import { displayWidth, stripAnsi } from '../lib/format.mjs'

describe('context-lines', () => {
  it('1 行制限時は幅制限に収まる件数だけ表示し、溢れた分を +N で示す', () => {
    const files = ['/repo/a.md', '/repo/b.md', '/repo/very-long-document-name.md', '/repo/d.md']
    const line = renderContextLines(files, { cwd: '/repo', maxWidth: 28, maxLines: 1 })
    assert.ok(line !== null)
    assert.ok(displayWidth(line) <= 28, `width=${displayWidth(line)} plain="${stripAnsi(line)}"`)
    assert.equal(stripAnsi(line), 'MD  4 │ a.md, b.md +2')
  })

  it('複数行制限時は継続行に区切り線付きインデントを付け、最終行のみ +N で省略する', () => {
    const files = ['/repo/a.md', '/repo/b.md', '/repo/c.md', '/repo/d.md', '/repo/e.md']
    const twoLines = renderContextLines(files, { cwd: '/repo', maxWidth: 22, maxLines: 2 })
    assert.ok(twoLines !== null)
    const parts = twoLines.split('\n')
    assert.equal(parts.length, 2)
    for (const part of parts) {
      assert.ok(displayWidth(part) <= 22, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(parts[0]), 'MD  5 │ a.md, b.md')
    assert.equal(stripAnsi(parts[1]), '      │ c.md, d.md +1')

    // maxLines: 0 のときは +N を付けずに全件折り返し表示する
    const unlimited = renderContextLines(files, { cwd: '/repo', maxWidth: 22, maxLines: 0 })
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

  it('0 件のときはデフォルトで null、showEmpty 指定時は CTX  0 を返す', () => {
    assert.equal(renderContextLines([]), null)
    assert.equal(stripAnsi(renderContextLines([], { showEmpty: true }) ?? ''), 'CTX  0')
    assert.equal(
      stripAnsi(renderContextLines([], { showEmpty: true, includeNonMarkdown: true }) ?? ''),
      'CTX  0',
    )
  })

  it('自動ロードを ctx:[...]、MCP を mcp:[...]、スキルを skill:[...] の順に CTX 行へ表示し、追加読込を改行して縦線を揃える', () => {
    const home = 'C:\\Users\\dev'
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md' },
      { kind: 'mcp', name: 'sqlite-helper' },
      { kind: 'skill', name: 'conversations' },
      { kind: 'skill', name: 'agy-customizations' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\README.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md' },
    ]

    const rendered = renderContextLines(entries, { cwd, home, maxWidth: 160 })
    assert.equal(
      stripAnsi(rendered ?? ''),
      'CTX  5 │ ctx:[~/.gemini/GEMINI.md, GEMINI.md], mcp:[sqlite-helper], skill:[conversations, agy-customizations]\nMD   2 │ README.md, docs/guide.md',
    )

    // 追加読込行が幅を超える場合は 1 行分だけ表示して +N を付ける
    const narrow = renderContextLines(entries, { cwd, home, maxWidth: 25 })
    assert.ok(narrow !== null)
    const narrowLines = narrow.split('\n')
    assert.equal(narrowLines.length, 2)
    assert.ok(
      displayWidth(narrowLines[1]) <= 25,
      `width=${displayWidth(narrowLines[1])} plain="${stripAnsi(narrowLines[1])}"`,
    )
    assert.equal(stripAnsi(narrowLines[1]), 'MD   2 │ README.md +1')
  })

  it('コンテキスト全体行数（ctx/mcp/skill 含む）で制限し、0 のときは全件折り返す', () => {
    const home = 'C:\\Users\\dev'
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md' },
      { kind: 'mcp', name: 'sqlite' },
      { kind: 'skill', name: 'conversations' },
      { kind: 'skill', name: 'agy-customizations' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\a.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\b.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\c.md' },
    ]

    // maxLines: 1 のときは CTX 行のみ 1 行出力する
    const oneLine = renderContextLines(entries, { cwd, home, maxWidth: 120, maxLines: 1 })
    assert.ok(oneLine !== null)
    assert.equal(oneLine.split('\n').length, 1)
    assert.ok(stripAnsi(oneLine).startsWith('CTX  5 │ ctx:['))

    // maxLines: 3 で CTX 行が 2 行必要・追加分が 1 行で収まる場合は余剰行を CTX 行へ配分する
    const balanced = renderContextLines(entries, { cwd, home, maxWidth: 66, maxLines: 3 })
    assert.ok(balanced !== null)
    const balancedLines = balanced.split('\n')
    assert.equal(balancedLines.length, 3)
    for (const part of balancedLines) {
      assert.ok(displayWidth(part) <= 66, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(balancedLines[0]), 'CTX  5 │ ctx:[~/.gemini/GEMINI.md, GEMINI.md], mcp:[sqlite]')
    assert.equal(stripAnsi(balancedLines[1]), '       │ skill:[conversations, agy-customizations]')
    assert.equal(stripAnsi(balancedLines[2]), 'MD   3 │ a.md, b.md, c.md')

    // maxLines: 0 で幅が狭い場合、CTX 行と追加分の両方を全件折り返し表示する
    const all = renderContextLines(entries, { cwd, home, maxWidth: 66, maxLines: 0 })
    assert.ok(all !== null)
    const allLines = all.split('\n')
    assert.equal(allLines.length, 3)
    assert.ok(!stripAnsi(all).includes('+'))

    // ctx グループの途中で折り返され、2 行目で上限に達した場合も括弧を閉じて +N を示す
    const partialHead = renderContextLines(
      [
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\a.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\b.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\c.md' },
        { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\d.md' },
        { kind: 'mcp', name: 'github' },
        { kind: 'skill', name: 'conversations' },
      ],
      { cwd, home, maxWidth: 27, maxLines: 2 },
    )
    assert.ok(partialHead !== null)
    const partialLines = partialHead.split('\n')
    assert.equal(partialLines.length, 2)
    for (const part of partialLines) {
      assert.ok(displayWidth(part) <= 27, `width=${displayWidth(part)} plain="${stripAnsi(part)}"`)
    }
    assert.equal(stripAnsi(partialLines[0]), 'CTX  6 │ ctx:[a.md, b.md')
    assert.equal(stripAnsi(partialLines[1]), '       │ c.md, d.md] +2')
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

    const rendered = renderContextLines(entries, {
      cwd,
      home,
      maxWidth: 42,
      maxLines: 0,
      includeNonMarkdown: true,
    })
    assert.ok(rendered !== null)
    const lines = rendered.split('\n').map(stripAnsi)
    assert.deepEqual(lines, [
      'CTX   1 │ ctx:[~/.gemini/GEMINI.md]',
      'FILE  3 │ lib/render.mjs, lib/config.mjs',
      '        │ README.md',
    ])
  })
})
