import assert from 'node:assert/strict'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { DEFAULT_CONFIG, loadConfig, normalizeConfig, resolveConfigPath } from '../lib/config.mjs'

describe('config', () => {
  it('設定ファイルが存在しない場合はデフォルト設定を返す', () => {
    const config = loadConfig({
      repoRoot: '/repo',
      home: '/home/dev',
      env: {},
      fileExists: () => false,
    })
    assert.deepEqual(config, DEFAULT_CONFIG)
  })

  it('設定ファイル探索の優先順位（AGY_STATUS_CONFIG > repo/config.json > antigravity-cli > .gemini）に従う', () => {
    const repoPath = join('/repo', 'config.json')
    const cliPath = join('/home/dev', '.gemini', 'antigravity-cli', 'agy-mods.json')
    const homePath = join('/home/dev', '.gemini', 'agy-mods.json')

    assert.equal(
      resolveConfigPath({
        repoRoot: '/repo',
        home: '/home/dev',
        env: { AGY_STATUS_CONFIG: '/custom/cfg.json' },
        fileExists: p => p === '/custom/cfg.json' || p === repoPath,
      }),
      '/custom/cfg.json',
    )

    assert.equal(
      resolveConfigPath({
        repoRoot: '/repo',
        home: '/home/dev',
        env: {},
        fileExists: p => p === repoPath || p === cliPath || p === homePath,
      }),
      repoPath,
    )

    assert.equal(
      resolveConfigPath({
        repoRoot: '/repo',
        home: '/home/dev',
        env: {},
        fileExists: p => p === cliPath || p === homePath,
      }),
      cliPath,
    )

    assert.equal(
      resolveConfigPath({
        repoRoot: '/repo',
        home: '/home/dev',
        env: {},
        fileExists: p => p === homePath,
      }),
      homePath,
    )
  })

  it('AGY_STATUS_CONFIG 明示指定時にファイルが存在しなければ他候補へフォールバックしない', () => {
    const repoPath = join('/repo', 'config.json')
    const resolved = resolveConfigPath({
      repoRoot: '/repo',
      home: '/home/dev',
      env: { AGY_STATUS_CONFIG: '/missing/cfg.json' },
      fileExists: p => p === repoPath,
    })
    assert.equal(resolved, undefined)
  })

  it('JSON 設定を読み込み、maxLines=0 や includeNonMarkdown=true を反映する', () => {
    const repoPath = join('/repo', 'config.json')
    const config = loadConfig({
      repoRoot: '/repo',
      home: '/home/dev',
      env: {},
      fileExists: p => p === repoPath,
      readFile: () =>
        JSON.stringify({
          context: {
            maxLines: 0,
            includeNonMarkdown: true,
            showEmpty: true,
          },
        }),
    })
    assert.deepEqual(config, {
      context: {
        maxLines: 0,
        includeNonMarkdown: true,
        showEmpty: true,
      },
    })
  })

  it('不正な JSON や不正な値型はデフォルト値へフォールバックする', () => {
    const repoPath = join('/repo', 'config.json')
    const broken = loadConfig({
      repoRoot: '/repo',
      home: '/home/dev',
      env: {},
      fileExists: p => p === repoPath,
      readFile: () => '{ broken json',
    })
    assert.deepEqual(broken, DEFAULT_CONFIG)

    const invalidTypes = normalizeConfig(
      {
        context: {
          maxLines: -1,
          includeNonMarkdown: 'yes',
          showEmpty: 1,
        },
      },
      { env: {} },
    )
    assert.deepEqual(invalidTypes, DEFAULT_CONFIG)

    const nonInt = normalizeConfig({ context: { maxLines: 1.5 } }, { env: {} })
    assert.equal(nonInt.context.maxLines, 2)
  })

  it('AGY_STATUS_SHOW_EMPTY_MD=1 は設定ファイルで showEmpty 未指定時のみフォールバック適用する', () => {
    const fallback = normalizeConfig({}, { env: { AGY_STATUS_SHOW_EMPTY_MD: '1' } })
    assert.equal(fallback.context.showEmpty, true)

    const overridden = normalizeConfig(
      { context: { showEmpty: false } },
      { env: { AGY_STATUS_SHOW_EMPTY_MD: '1' } },
    )
    assert.equal(overridden.context.showEmpty, false)
  })
})
