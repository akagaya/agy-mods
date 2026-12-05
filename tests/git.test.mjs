import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { describe, it } from 'node:test'

import { parseHead, readBranch, resolveGitDir } from '../lib/git.mjs'

describe('git', () => {
  it('通常ブランチとスラッシュ入りブランチを抽出する', () => {
    assert.equal(parseHead('ref: refs/heads/main\n'), 'main')
    assert.equal(parseHead('ref: refs/heads/feat/agy-statusline-title\n'), 'feat/agy-statusline-title')
  })

  it('detached HEAD を @<7文字> 形式で返す', () => {
    assert.equal(parseHead('abcdef1234567890abcdef1234567890abcdef12\n'), '@abcdef1')
  })

  it('親ディレクトリ遡及と worktree 形式の .git ファイルを解決する', () => {
    const root = resolve('/workspace/repo')
    const subDir = join(root, 'packages', 'sub')
    const dotGitFile = join(root, '.git')
    const worktreeGitDir = resolve(root, '../.git/worktrees/repo-wt')

    const branch = readBranch(subDir, {
      stat: target => {
        if (target === dotGitFile) return { isDirectory: () => false, isFile: () => true }
        throw new Error('ENOENT')
      },
      readFile: target => {
        if (target === dotGitFile) return 'gitdir: ../.git/worktrees/repo-wt\n'
        if (target === join(worktreeGitDir, 'HEAD')) return 'ref: refs/heads/refactor/wt\n'
        throw new Error('ENOENT')
      },
    })

    assert.equal(branch, 'refactor/wt')
    assert.equal(
      resolveGitDir('/workspace/non-git', {
        stat: () => {
          throw new Error('ENOENT')
        },
      }),
      undefined,
    )
  })

  it('現在のワークスペースのブランチを取得できる', () => {
    const branch = readBranch(process.cwd())
    assert.equal(typeof branch, 'string')
    assert.ok(branch.length > 0)
  })
})
