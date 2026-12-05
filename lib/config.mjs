// JSON 設定ファイルの探索・読み込み・正規化

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

export const DEFAULT_CONFIG = Object.freeze({
  context: Object.freeze({
    maxLines: 2,
    includeNonMarkdown: false,
    showEmpty: false,
  }),
})

export const normalizeConfig = (raw, { env = process.env } = {}) => {
  const ctx =
    raw && typeof raw === 'object' && raw.context && typeof raw.context === 'object'
      ? raw.context
      : {}

  const maxLines =
    typeof ctx.maxLines === 'number' && Number.isInteger(ctx.maxLines) && ctx.maxLines >= 0
      ? ctx.maxLines
      : DEFAULT_CONFIG.context.maxLines

  const includeNonMarkdown =
    typeof ctx.includeNonMarkdown === 'boolean'
      ? ctx.includeNonMarkdown
      : DEFAULT_CONFIG.context.includeNonMarkdown

  const showEmpty =
    typeof ctx.showEmpty === 'boolean'
      ? ctx.showEmpty
      : env?.AGY_STATUS_SHOW_EMPTY_MD === '1'

  return {
    context: {
      maxLines,
      includeNonMarkdown,
      showEmpty,
    },
  }
}

export const resolveConfigPath = ({
  configPath,
  repoRoot = DEFAULT_REPO_ROOT,
  home = homedir(),
  env = process.env,
  fileExists = existsSync,
} = {}) => {
  const explicit =
    typeof configPath === 'string' && configPath.trim() !== ''
      ? configPath.trim()
      : typeof env?.AGY_STATUS_CONFIG === 'string' && env.AGY_STATUS_CONFIG.trim() !== ''
        ? env.AGY_STATUS_CONFIG.trim()
        : undefined

  const candidates = explicit
    ? [explicit]
    : [
        ...(typeof repoRoot === 'string' && repoRoot !== '' ? [join(repoRoot, 'config.json')] : []),
        ...(typeof home === 'string' && home !== ''
          ? [
              join(home, '.gemini', 'antigravity-cli', 'agy-mods.json'),
              join(home, '.gemini', 'agy-mods.json'),
            ]
          : []),
      ]

  for (const candidate of candidates) {
    try {
      if (fileExists(candidate)) return candidate
    } catch {
      // ignore
    }
  }

  return undefined
}

export const loadConfig = ({
  configPath,
  repoRoot = DEFAULT_REPO_ROOT,
  home = homedir(),
  env = process.env,
  fileExists = existsSync,
  readFile = p => readFileSync(p, 'utf8'),
} = {}) => {
  const resolved = resolveConfigPath({ configPath, repoRoot, home, env, fileExists })
  if (!resolved) {
    return normalizeConfig({}, { env })
  }

  try {
    const raw = JSON.parse(readFile(resolved))
    return normalizeConfig(raw, { env })
  } catch {
    return normalizeConfig({}, { env })
  }
}
