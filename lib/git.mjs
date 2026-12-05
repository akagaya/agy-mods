// .git/HEAD を直接読み取り、外部プロセスを起動せず高速にブランチ名を取得する

import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const HEAD_REF_PREFIX = 'ref: refs/heads/'
const HEX_COMMIT_PATTERN = /^[0-9a-f]{7,64}$/i
const defaultReadFile = filePath => readFileSync(filePath, 'utf8')

export const resolveGitDir = (
  startDir,
  { stat = statSync, readFile = defaultReadFile } = {},
) => {
  if (typeof startDir !== 'string' || startDir === '') return undefined

  let current = resolve(startDir)
  while (true) {
    const dotGit = join(current, '.git')
    try {
      const info = stat(dotGit)
      if (info.isDirectory()) return dotGit
      if (info.isFile()) {
        const content = readFile(dotGit)
        const match = /^gitdir:\s*(.+)\s*$/im.exec(content)
        if (match) {
          return resolve(current, match[1].trim())
        }
      }
    } catch {
      // 存在しない、または権限がない場合は親ディレクトリへ遡る
    }

    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

export const parseHead = content => {
  if (typeof content !== 'string') return undefined
  const line = content.trim()
  if (line === '') return undefined

  if (line.startsWith(HEAD_REF_PREFIX)) {
    const branch = line.slice(HEAD_REF_PREFIX.length).trim()
    return branch === '' ? undefined : branch
  }

  // detached HEAD は先頭 7 文字を "@<commit>" 形式で返す
  if (HEX_COMMIT_PATTERN.test(line)) {
    return `@${line.slice(0, 7)}`
  }

  return undefined
}

export const readBranch = (
  cwd,
  { stat = statSync, readFile = defaultReadFile } = {},
) => {
  const gitDir = resolveGitDir(cwd, { stat, readFile })
  if (gitDir === undefined) return undefined

  try {
    const head = readFile(join(gitDir, 'HEAD'))
    return parseHead(head)
  } catch {
    return undefined
  }
}
