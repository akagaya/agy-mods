// ルール系 Markdown の探索、transcript.jsonl からの読込・MCP 抽出、コンテキストエントリ統合・パス整形

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const READ_TOOLS = new Set(['read_file', 'view_file', 'read'])
const MCP_DISPATCH_TOOLS = new Set([
  'call_mcp_tool',
  'read_mcp_resource',
  'read_resource',
  'list_mcp_resources',
  'list_resources',
])
const MARKDOWN_EXT = /\.(md|markdown)$/i
const MAX_FILES = 100
const MAX_MCP_SERVERS = 100
const PATH_ARG_KEYS = ['Path', 'path', 'AbsolutePath', 'file_path', 'FilePath']
const MCP_SERVER_ARG_KEYS = ['ServerName', 'server_name', 'serverName', 'server']
const RULE_FILENAMES = ['GEMINI.md', 'AGENTS.md']
const RULE_DOTDIRS = ['.agents', '.agent', '_agents', '_agent']
const PRODUCT_DIRS = ['antigravity-cli', 'antigravity', 'antigravity-ide']
// builtin/skills/<name>/... や .agents/skills/<name>/... からスキル名を抽出する
const SKILL_PATH_PATTERN = /(?:^|\/)skills\/([^/]+)\//i
// mcp__<server>__<tool>（二重アンダースコア）および mcp_<server>_<tool>（単一アンダースコア）
const MCP_DOUBLE_UNDERSCORE_PATTERN = /^mcp__([^_]+(?:_[^_]+)*)__.+$/i
const MCP_SINGLE_UNDERSCORE_PATTERN = /^mcp_([^_]+)_.+$/i

const toSlash = filePath => filePath.replace(/\\/g, '/')
const pathKey = filePath => toSlash(filePath).toLowerCase()
const isMarkdownPath = filePath => MARKDOWN_EXT.test(filePath)

// transcript.jsonl の args 値が JSON エンコード済み文字列（"\"C:\\\\...\""）の場合にアンラップする
export const unwrapArgString = value => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed === '') return undefined

  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (typeof parsed === 'string') return parsed
    } catch {
      // パース失敗時は元の文字列をそのまま返す
    }
  }
  return trimmed
}

const extractStringFromArgs = (args, keys) => {
  if (!args || typeof args !== 'object') return undefined
  for (const key of keys) {
    if (key in args) {
      const unwrapped = unwrapArgString(args[key])
      if (unwrapped) return unwrapped
    }
  }
  return undefined
}

const extractPathFromArgs = args => extractStringFromArgs(args, PATH_ARG_KEYS)
const extractMcpServerFromArgs = args => extractStringFromArgs(args, MCP_SERVER_ARG_KEYS)

// tool_call から MCP サーバー名を抽出する（未呼び出しサーバーは返さない）
export const extractMcpServerName = (call, { knownServers = [] } = {}) => {
  if (!call || typeof call !== 'object') return undefined
  const rawName = typeof call.name === 'string' ? call.name.trim() : ''
  if (rawName === '') return undefined

  const lowerName = rawName.toLowerCase()
  if (MCP_DISPATCH_TOOLS.has(lowerName)) {
    return extractMcpServerFromArgs(call.args)
  }

  const doubleMatch = MCP_DOUBLE_UNDERSCORE_PATTERN.exec(rawName)
  if (doubleMatch) return doubleMatch[1]

  if (lowerName.startsWith('mcp_') && !lowerName.startsWith('mcp__')) {
    // 単一アンダースコア形式ではサーバー名内の _ を既知サーバー名との最長一致で補完する
    const candidates = knownServers
      .filter(s => typeof s === 'string' && s.trim() !== '')
      .map(s => s.trim())
      .sort((a, b) => b.length - a.length)

    for (const server of candidates) {
      const prefix = `mcp_${server.toLowerCase()}_`
      if (lowerName.startsWith(prefix) && rawName.length > prefix.length) {
        return server
      }
    }

    const singleMatch = MCP_SINGLE_UNDERSCORE_PATTERN.exec(rawName)
    if (singleMatch) return singleMatch[1]
  }

  return undefined
}

export const extractSkillName = filePath => {
  if (typeof filePath !== 'string' || filePath === '') return undefined
  const match = SKILL_PATH_PATTERN.exec(toSlash(filePath))
  return match ? match[1] : undefined
}

// dirPath 配下にある場合はスラッシュ区切りの相対パスを返し、外にある場合は undefined を返す
export const relativeFromDir = (filePath, dirPath) => {
  if (typeof filePath !== 'string' || typeof dirPath !== 'string' || dirPath === '') {
    return undefined
  }
  const full = toSlash(filePath)
  const root = toSlash(dirPath).replace(/\/+$/, '')
  if (root === '') return undefined

  const prefix = `${root.toLowerCase()}/`
  return full.toLowerCase().startsWith(prefix) ? full.slice(root.length + 1) : undefined
}

export const isInsideDir = (filePath, dirPath) => relativeFromDir(filePath, dirPath) !== undefined

// 新しい順に重複排除して先頭へ追加する
export const pushRecentFile = (files, filePath) => {
  const key = pathKey(filePath)
  const rest = files.filter(item => pathKey(item) !== key)
  return [filePath, ...rest].slice(0, MAX_FILES)
}

export const pushRecentName = (names, name) => {
  const key = name.toLowerCase()
  const rest = names.filter(item => item.toLowerCase() !== key)
  return [name, ...rest].slice(0, MAX_MCP_SERVERS)
}

export const parseTranscriptContext = (
  content,
  { includeNonMarkdown = false, knownMcpServers = [] } = {},
) => {
  if (typeof content !== 'string' || content === '') {
    return { files: [], mcpServers: [] }
  }

  let files = []
  let mcpServers = []
  for (const line of content.split('\n')) {
    if (line.trim() === '') continue

    // 高速化のため関連キーワードを含まない行は JSON.parse を省く
    const mayBeCompaction = line.includes('COMPACT')
    const mayHaveToolCalls = line.includes('"tool_calls"')
    if (!mayBeCompaction && !mayHaveToolCalls) continue

    let row
    try {
      row = JSON.parse(line)
    } catch {
      // 書き込み途中の行はスキップする
      continue
    }

    if (typeof row?.type === 'string' && row.type.toUpperCase().includes('COMPACT')) {
      files = []
      mcpServers = []
      continue
    }

    if (!Array.isArray(row?.tool_calls)) continue

    for (const call of row.tool_calls) {
      const toolName = typeof call?.name === 'string' ? call.name.toLowerCase() : ''
      if (READ_TOOLS.has(toolName)) {
        const filePath = extractPathFromArgs(call.args)
        if (filePath && (includeNonMarkdown || isMarkdownPath(filePath))) {
          files = pushRecentFile(files, filePath)
        }
        continue
      }

      const mcpServer = extractMcpServerName(call, { knownServers: knownMcpServers })
      if (mcpServer) {
        mcpServers = pushRecentName(mcpServers, mcpServer)
      }
    }
  }

  return { files, mcpServers }
}

export const parseReadFiles = (content, options = {}) =>
  parseTranscriptContext(content, options).files

// agy CLI で transcript_path が .gemini/antigravity/ を指すズレを補完する
export const resolveTranscriptPath = (
  transcriptPath,
  { conversationId, home = homedir(), fileExists = existsSync } = {},
) => {
  const candidates = []

  if (typeof transcriptPath === 'string' && transcriptPath !== '') {
    candidates.push(transcriptPath)
    const replacedCli = transcriptPath.replace(
      /([\\/]\.gemini[\\/])antigravity([\\/])/i,
      '$1antigravity-cli$2',
    )
    if (replacedCli !== transcriptPath) {
      candidates.push(replacedCli)
    }
  }

  if (typeof conversationId === 'string' && conversationId.trim() !== '' && home) {
    const id = conversationId.trim()
    for (const productDir of PRODUCT_DIRS) {
      candidates.push(
        join(home, '.gemini', productDir, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl'),
      )
    }
  }

  for (const candidate of candidates) {
    try {
      if (fileExists(candidate)) return candidate
    } catch {
      // ignore
    }
  }

  return undefined
}

export const readTranscriptContext = (
  transcriptPath,
  { readFile = p => readFileSync(p, 'utf8'), ...options } = {},
) => {
  const resolved = resolveTranscriptPath(transcriptPath, options)
  if (!resolved) return { files: [], mcpServers: [] }
  try {
    const content = readFile(resolved)
    return parseTranscriptContext(content, {
      includeNonMarkdown: Boolean(options.includeNonMarkdown),
      knownMcpServers: options.knownMcpServers,
    })
  } catch {
    return { files: [], mcpServers: [] }
  }
}

export const readFilesFromTranscript = (transcriptPath, options = {}) =>
  readTranscriptContext(transcriptPath, options).files

const defaultIsFile = filePath => {
  try {
    return statSync(filePath).isFile()
  } catch {
    return false
  }
}

const defaultListMarkdownInDir = dirPath => {
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true })
    return entries
      .filter(entry => entry.isFile() && isMarkdownPath(entry.name))
      .map(entry => join(dirPath, entry.name))
      .sort((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

const collectWorkspaceDirs = (cwd, pathExists) => {
  if (typeof cwd !== 'string' || cwd === '') return []
  let current = resolve(cwd)
  const dirs = []
  while (true) {
    dirs.push(current)
    try {
      if (pathExists(join(current, '.git'))) break
    } catch {
      // ignore
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return dirs
}

// ワークスペース階層（cwd -> リポジトリルート）とグローバル（~/.gemini 配下）のルール Markdown を検出する
export const discoverRuleFiles = (
  cwd,
  {
    home = homedir(),
    pathExists = existsSync,
    isFile = defaultIsFile,
    listMarkdown = defaultListMarkdownInDir,
  } = {},
) => {
  const found = []
  const seen = new Set()
  const add = filePath => {
    const key = pathKey(filePath)
    if (seen.has(key)) return
    seen.add(key)
    found.push(filePath)
  }

  for (const dir of collectWorkspaceDirs(cwd, pathExists)) {
    for (const name of RULE_FILENAMES) {
      const candidate = join(dir, name)
      if (isFile(candidate)) add(candidate)
    }
    for (const dotDir of RULE_DOTDIRS) {
      for (const md of listMarkdown(join(dir, dotDir, 'rules'))) {
        add(md)
      }
    }
  }

  if (typeof home === 'string' && home !== '') {
    const globalCandidates = [
      join(home, '.gemini', 'GEMINI.md'),
      join(home, '.gemini', 'AGENTS.md'),
      join(home, '.gemini', 'config', 'GEMINI.md'),
      join(home, '.gemini', 'config', 'AGENTS.md'),
    ]
    for (const candidate of globalCandidates) {
      if (isFile(candidate)) add(candidate)
    }
    for (const md of listMarkdown(join(home, '.gemini', 'config', 'rules'))) {
      add(md)
    }
  }

  return found
}

// mcp_<server>_<tool> 形式の _ を含むサーバー名境界を解決するための補助ヒントとして設定済みサーバー名を取得する
export const discoverKnownMcpServers = (
  cwd,
  {
    home = homedir(),
    pathExists = existsSync,
    isFile = defaultIsFile,
    readFile = p => readFileSync(p, 'utf8'),
  } = {},
) => {
  const configPaths = []
  for (const dir of collectWorkspaceDirs(cwd, pathExists)) {
    for (const dotDir of RULE_DOTDIRS) {
      configPaths.push(join(dir, dotDir, 'mcp_config.json'))
    }
  }
  if (typeof home === 'string' && home !== '') {
    configPaths.push(
      join(home, '.gemini', 'config', 'mcp_config.json'),
      join(home, '.gemini', 'antigravity-cli', 'mcp_config.json'),
      join(home, '.gemini', 'antigravity', 'mcp_config.json'),
    )
  }

  const names = []
  const seen = new Set()
  for (const configPath of configPaths) {
    if (!isFile(configPath)) continue
    try {
      const raw = readFile(configPath)
      if (typeof raw !== 'string' || raw.trim() === '') continue
      const parsed = JSON.parse(raw)
      const servers = parsed?.mcpServers
      if (!servers || typeof servers !== 'object' || Array.isArray(servers)) continue
      for (const name of Object.keys(servers)) {
        const trimmed = name.trim()
        if (trimmed === '') continue
        const key = trimmed.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        names.push(trimmed)
      }
    } catch {
      // 設定ファイル破損・読込エラー時は無視する
    }
  }

  return names
}

// ルール -> MCP（mcp:<name>）-> スキル（skill:<name>）-> 会話で追加読み込みしたワークスペース内ファイルの順に統合する
// ルールでもスキルでもないワークスペース外のファイル（scratch 等）は除外する
export const collectContextEntries = (
  ruleFiles = [],
  readFiles = [],
  { cwd = '', mcpServers = [] } = {},
) => {
  const rules = []
  const mcps = []
  const workspaceFiles = []
  const skills = []

  const seenPaths = new Set()
  const seenMcps = new Set()
  const seenSkills = new Set()

  for (const path of ruleFiles) {
    const key = pathKey(path)
    if (seenPaths.has(key)) continue
    seenPaths.add(key)
    rules.push({ kind: 'rule', path })
  }

  for (const serverName of mcpServers) {
    if (typeof serverName !== 'string') continue
    const trimmed = serverName.trim()
    if (trimmed === '') continue
    const mcpKey = trimmed.toLowerCase()
    if (seenMcps.has(mcpKey)) continue
    seenMcps.add(mcpKey)
    mcps.push({ kind: 'mcp', name: trimmed })
  }

  for (const path of readFiles) {
    const key = pathKey(path)
    if (seenPaths.has(key)) continue

    const skillName = extractSkillName(path)
    if (skillName !== undefined) {
      const skillKey = skillName.toLowerCase()
      if (!seenSkills.has(skillKey)) {
        seenSkills.add(skillKey)
        skills.push({ kind: 'skill', name: skillName })
      }
      continue
    }

    if (isInsideDir(path, cwd)) {
      seenPaths.add(key)
      workspaceFiles.push({ kind: 'file', path })
    }
  }

  return [...rules, ...mcps, ...skills, ...workspaceFiles]
}

export const formatContextPath = (filePath, cwd, { kind = 'file', home = homedir() } = {}) => {
  const relFromCwd = relativeFromDir(filePath, cwd)
  if (relFromCwd !== undefined) return relFromCwd

  if (kind === 'rule') {
    const relFromHome = relativeFromDir(filePath, home)
    if (relFromHome !== undefined) return `~/${relFromHome}`
  }

  const full = toSlash(filePath)
  const parts = full.split('/').filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`
  }
  return full
}
