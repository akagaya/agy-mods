import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { describe, it } from 'node:test'

import {
  collectContextEntries,
  discoverRuleFiles,
  formatContextPath,
  parseReadFiles,
  resolveTranscriptPath,
  unwrapArgString,
} from '../lib/context-files.mjs'

describe('context-files', () => {
  it('JSON エンコードされたパス文字列をアンラップする', () => {
    assert.equal(
      unwrapArgString('"C:\\\\Users\\\\dev\\\\work\\\\README.md"'),
      'C:\\Users\\dev\\work\\README.md',
    )
    assert.equal(unwrapArgString('/tmp/notes.md'), '/tmp/notes.md')
  })

  it('transcript.jsonl から read_file の対象ファイルを新しい順・重複排除で抽出する', () => {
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

    assert.deepEqual(parseReadFiles(lines), [
      'C:\\work\\repo\\README.md',
      'C:\\work\\repo\\docs\\spec.markdown',
    ])

    // includeNonMarkdown: true のときは Markdown 以外の read_file も抽出する（edit_file は除外）
    assert.deepEqual(parseReadFiles(lines, { includeNonMarkdown: true }), [
      'C:\\work\\repo\\README.md',
      'C:\\work\\repo\\docs\\spec.markdown',
      'C:\\work\\repo\\src\\index.ts',
    ])
  })

  it('コンパクション発生時に以前のファイル履歴をリセットする', () => {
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

    assert.deepEqual(parseReadFiles(lines), ['/repo/new.md'])
  })

  it('ワークスペース内は相対パス、グローバルルールは ~/、その他は親フォルダ/ファイル名に短縮する', () => {
    assert.equal(
      formatContextPath(
        'C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md',
        'C:\\Users\\dev\\work\\gemini-mods',
      ),
      'docs/guide.md',
    )
    assert.equal(
      formatContextPath(
        'C:\\Users\\dev\\.gemini\\GEMINI.md',
        'C:\\Users\\dev\\work\\gemini-mods',
        { kind: 'rule', home: 'C:\\Users\\dev' },
      ),
      '~/.gemini/GEMINI.md',
    )
    assert.equal(
      formatContextPath(
        'C:\\Users\\dev\\.gemini\\skills\\agy-customizations\\SKILL.md',
        'C:\\Users\\dev\\work\\gemini-mods',
      ),
      'agy-customizations/SKILL.md',
    )
  })

  it('resolveTranscriptPath は .gemini/antigravity/ を .gemini/antigravity-cli/ へフォールバックする', () => {
    const cliPath =
      'C:\\Users\\dev\\.gemini\\antigravity-cli\\brain\\abc\\.system_generated\\logs\\transcript.jsonl'
    const resolved = resolveTranscriptPath(
      'C:\\Users\\dev\\.gemini\\antigravity\\brain\\abc\\.system_generated\\logs\\transcript.jsonl',
      { fileExists: p => p === cliPath },
    )
    assert.equal(resolved, cliPath)
  })

  it('discoverRuleFiles は cwd から .git ルートまでの階層とグローバル配下のルールを重複なく検出する', () => {
    const outerDir = resolve('/work')
    const repoRoot = join(outerDir, 'repo')
    const subDir = join(repoRoot, 'sub')
    const home = resolve('/home/dev')

    const existingFiles = new Set([
      join(outerDir, 'AGENTS.md'), // .git より外なので含まれない
      join(repoRoot, 'GEMINI.md'),
      join(subDir, 'AGENTS.md'),
      join(home, '.gemini', 'GEMINI.md'),
    ])
    const rulesByDir = new Map([
      [join(repoRoot, '.agents', 'rules'), [join(repoRoot, '.agents', 'rules', 'coding.md')]],
      [join(home, '.gemini', 'config', 'rules'), [join(home, '.gemini', 'config', 'rules', 'global.md')]],
    ])

    const rules = discoverRuleFiles(subDir, {
      home,
      pathExists: p => p === join(repoRoot, '.git'),
      isFile: p => existingFiles.has(p),
      listMarkdown: dir => rulesByDir.get(dir) ?? [],
    })

    assert.deepEqual(rules, [
      join(subDir, 'AGENTS.md'),
      join(repoRoot, 'GEMINI.md'),
      join(repoRoot, '.agents', 'rules', 'coding.md'),
      join(home, '.gemini', 'GEMINI.md'),
      join(home, '.gemini', 'config', 'rules', 'global.md'),
    ])
  })

  it('collectContextEntries はルール・スキル・ワークスペース内ファイルの順に統合し外部ファイルを除外する', () => {
    const cwd = 'C:\\Users\\dev\\work\\gemini-mods'
    const entries = collectContextEntries(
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
  })
})
