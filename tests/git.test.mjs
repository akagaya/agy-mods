import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseHead, readBranch } from '../lib/git.mjs'

describe('git', () => {
  it('通常ブランチとスラッシュ入りブランチを抽出する', () => {
    assert.equal(parseHead('ref: refs/heads/main\n'), 'main')
    assert.equal(parseHead('ref: refs/heads/feat/agy-statusline-title\n'), 'feat/agy-statusline-title')
  })

  it('detached HEAD を @<7文字> 形式で返す', () => {
    assert.equal(parseHead('abcdef1234567890abcdef1234567890abcdef12\n'), '@abcdef1')
  })

  it('現在のワークスペースのブランチを取得できる', () => {
    const branch = readBranch(process.cwd())
    assert.equal(typeof branch, 'string')
    assert.ok(branch.length > 0)
  })
})
