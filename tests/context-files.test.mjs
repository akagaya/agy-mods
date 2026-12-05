import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { describe, it } from 'node:test'

import {
  collectContextEntries,
  discoverKnownMcpServers,
  discoverRuleFiles,
  extractMcpServerName,
  formatContextPath,
  parseReadFiles,
  parseTranscriptContext,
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

  it('コンパクション発生時に以前のファイルおよび MCP 履歴をリセットする', () => {
    const lines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'read_file', args: { Path: '"/repo/old.md"' } },
          { name: 'mcp__old-server__query', args: {} },
        ],
      }),
      JSON.stringify({ type: 'CONTEXT_COMPACTION' }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'read_file', args: { Path: '"/repo/new.md"' } },
          { name: 'mcp__new-server__list', args: {} },
        ],
      }),
    ].join('\n')

    assert.deepEqual(parseReadFiles(lines), ['/repo/new.md'])
    assert.deepEqual(parseTranscriptContext(lines), {
      files: ['/repo/new.md'],
      mcpServers: ['new-server'],
    })
  })

  it('extractMcpServerName は各種 MCP ツール呼び出し形式からサーバー名を抽出し対象外を無視する', () => {
    // ディスパッチャ形式
    assert.equal(
      extractMcpServerName({
        name: 'call_mcp_tool',
        args: { ServerName: '"sqlite-explorer"', ToolName: '"query"' },
      }),
      'sqlite-explorer',
    )
    assert.equal(
      extractMcpServerName({
        name: 'read_mcp_resource',
        args: { server_name: 'docs-server', uri: 'file:///a' },
      }),
      'docs-server',
    )
    assert.equal(
      extractMcpServerName({
        name: 'list_resources',
        args: { serverName: '"notion"' },
      }),
      'notion',
    )

    // 二重アンダースコア形式
    assert.equal(extractMcpServerName({ name: 'mcp__sqlite-helper__query' }), 'sqlite-helper')
    assert.equal(extractMcpServerName({ name: 'mcp__my_db__run_query' }), 'my_db')

    // 単一アンダースコア形式（既知サーバー名による _ 境界解決含む）
    assert.equal(
      extractMcpServerName({ name: 'mcp_bigquery-toolbox_run_query' }),
      'bigquery-toolbox',
    )
    assert.equal(
      extractMcpServerName(
        { name: 'mcp_my_db_server_list_tables' },
        { knownServers: ['my_db', 'my_db_server'] },
      ),
      'my_db_server',
    )

    // 対象外
    assert.equal(extractMcpServerName({ name: 'read_file', args: { Path: '"/a.md"' } }), undefined)
    assert.equal(extractMcpServerName({ name: 'mcp_' }), undefined)
    assert.equal(extractMcpServerName({ name: 'mcp_only' }), undefined)
    assert.equal(extractMcpServerName({ name: 'mcp____tool' }), undefined)
    assert.equal(extractMcpServerName({ name: 'call_mcp_tool', args: {} }), undefined)
  })

  it('parseTranscriptContext は呼び出された MCP サーバーを新しい順・重複排除で抽出する', () => {
    const lines = [
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'mcp_github_list_issues', args: {} },
          { name: 'call_mcp_tool', args: { ServerName: '"sqlite-helper"', ToolName: '"query"' } },
          { name: 'read_file', args: { Path: '"/repo/README.md"' } },
        ],
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'mcp__my_db__select', args: {} },
          { name: 'mcp_GitHub_get_pr', args: {} },
        ],
      }),
    ].join('\n')

    assert.deepEqual(parseTranscriptContext(lines), {
      files: ['/repo/README.md'],
      mcpServers: ['GitHub', 'my_db', 'sqlite-helper'],
    })
  })

  it('discoverKnownMcpServers はワークスペース階層とグローバルの mcp_config.json からサーバー名を収集する', () => {
    const repoRoot = resolve('/work/repo')
    const subDir = join(repoRoot, 'sub')
    const home = resolve('/home/dev')

    const workspaceCfg = join(repoRoot, '.agents', 'mcp_config.json')
    const globalCfg = join(home, '.gemini', 'config', 'mcp_config.json')
    const brokenCfg = join(home, '.gemini', 'antigravity', 'mcp_config.json')

    const files = new Map([
      [workspaceCfg, JSON.stringify({ mcpServers: { my_db_server: {}, github: {} } })],
      [globalCfg, JSON.stringify({ mcpServers: { GitHub: {}, sqlite: {} } })],
      [brokenCfg, '{ broken'],
    ])

    const servers = discoverKnownMcpServers(subDir, {
      home,
      pathExists: p => p === join(repoRoot, '.git'),
      isFile: p => files.has(p),
      readFile: p => files.get(p) ?? '',
    })

    assert.deepEqual(servers, ['my_db_server', 'github', 'sqlite'])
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

  it('collectContextEntries はルール・MCP・スキル・ワークスペース内ファイルの順に統合し外部ファイルを除外する', () => {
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
      { cwd, mcpServers: ['sqlite-helper', 'github', 'GitHub', ''] },
    )

    assert.deepEqual(entries, [
      { kind: 'rule', path: 'C:\\Users\\dev\\.gemini\\GEMINI.md' },
      { kind: 'rule', path: 'C:\\Users\\dev\\work\\gemini-mods\\GEMINI.md' },
      { kind: 'mcp', name: 'sqlite-helper' },
      { kind: 'mcp', name: 'github' },
      { kind: 'skill', name: 'conversations' },
      { kind: 'skill', name: 'agy-customizations' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\README.md' },
      { kind: 'file', path: 'C:\\Users\\dev\\work\\gemini-mods\\docs\\guide.md' },
    ])
  })
})
