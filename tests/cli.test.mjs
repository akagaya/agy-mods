import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { stripAnsi } from '../lib/format.mjs'

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

describe('cli entrypoints', () => {
  it('bin/title.mjs が標準入力 JSON からウィンドウタイトルを出力する', () => {
    const res = spawnSync(process.execPath, [join(REPO_ROOT, 'bin', 'title.mjs')], {
      input: JSON.stringify({ conversation_title: 'CLI確認' }),
      encoding: 'utf8',
    })
    assert.equal(res.status, 0)
    assert.equal(res.stdout, 'CLI確認')
  })

  it('bin/statusline.mjs が標準入力 JSON と環境設定から statusLine を出力する', () => {
    const res = spawnSync(process.execPath, [join(REPO_ROOT, 'bin', 'statusline.mjs')], {
      input: JSON.stringify({
        conversation_title: 'CLI確認',
        terminal_width: 80,
        model: { display_name: 'Gemini 4 Carbon (Medium)', effort: 'medium' },
      }),
      env: { ...process.env, AGY_STATUS_CONFIG: join(REPO_ROOT, '__nonexistent__.json') },
      encoding: 'utf8',
    })
    assert.equal(res.status, 0)
    const plain = stripAnsi(res.stdout)
    assert.ok(plain.includes('CLI確認'))
    assert.ok(plain.includes('gemini-4-carbon med'))
  })
})
