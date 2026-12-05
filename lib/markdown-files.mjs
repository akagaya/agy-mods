// ルール系 Markdown、ワークスペース内読込 Markdown、スキル読込を抽出し 1 行表示へ整形する

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { ANSI, clipStart, displayWidth, style } from './format.mjs'

const READ_TOOLS = new Set(['read_file', 'view_file', 'read'])
const MARKDOWN_EXT = /\.(md|markdown)$/i
const MAX_FILES = 100
const RULE_FILENAMES = ['GEMINI.md', 'AGENTS.md']
const RULE_DOTDIRS = ['.agents', '.agent', '_agents', '_agent']
const PRODUCT_DIRS = ['antigravity-cli', 'antigravity', 'antigravity-ide']
// builtin/skills/<name>/... や .agents/skills/<name>/... からスキル名を抽出する
const SKILL_PATH_PATTERN = /(?:^|\/)skills\/([^/]+)\//i

const toSlash = filePath => filePath.replace(/\\/g, '/')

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

const extractPathFromArgs = args => {
  if (!args || typeof args !== 'object') return undefined
  for (const key of ['Path', 'path', 'AbsolutePath', 'file_path', 'FilePath']) {
    if (key in args) {
      const unwrapped = unwrapArgString(args[key])
      if (unwrapped) return unwrapped
    }
  }
  return undefined
}

const isMarkdownPath = filePath => MARKDOWN_EXT.test(filePath)

export const extractSkillName = filePath => {
  if (typeof filePath !== 'string' || filePath === '') return undefined
  const match = SKILL_PATH_PATTERN.exec(toSlash(filePath))
  return match ? match[1] : undefined
}

export const isInsideDir = (filePath, dirPath) => {
  if (typeof filePath !== 'string' || typeof dirPath !== 'string' || dirPath === '') return false
  const full = toSlash(filePath)
  const root = toSlash(dirPath).replace(/\/+$/, '')
  return root !== '' && full.toLowerCase().startsWith(`${root.toLowerCase()}/`)
}

// 新しい順に重複排除して先頭へ追加する
export const pushRecentFile = (files, filePath) => {
  const key = toSlash(filePath).toLowerCase()
  const rest = files.filter(item => toSlash(item).toLowerCase() !== key)
  return [filePath, ...rest].slice(0, MAX_FILES)
}

export const parseReadMarkdownFiles = content => {
  if (typeof content !== 'string' || content === '') return []

  let files = []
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
      continue
    }

    if (!Array.isArray(row?.tool_calls)) continue

    for (const call of row.tool_calls) {
      const toolName = typeof call?.name === 'string' ? call.name.toLowerCase() : ''
      if (!READ_TOOLS.has(toolName)) continue

      const filePath = extractPathFromArgs(call.args)
      if (!filePath || !isMarkdownPath(filePath)) continue

      files = pushRecentFile(files, filePath)
    }
  }

  return files
}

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

export const readMarkdownFilesFromTranscript = (transcriptPath, options = {}) => {
  const resolved = resolveTranscriptPath(transcriptPath, options)
  if (!resolved) return []
  try {
    const content = readFileSync(resolved, 'utf8')
    return parseReadMarkdownFiles(content)
  } catch {
    return []
  }
}

const isExistingFile = filePath => {
  try {
    return statSync(filePath).isFile()
  } catch {
    return false
  }
}

const listMarkdownInDir = dirPath => {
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

// ワークスペース階層（cwd -> リポジトリルート）とグローバル（~/.gemini 配下）のルール Markdown を検出する
export const discoverRuleMarkdownFiles = (cwd, { home = homedir() } = {}) => {
  const found = []
  const seen = new Set()
  const add = filePath => {
    const key = toSlash(filePath).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    found.push(filePath)
  }

  if (typeof cwd === 'string' && cwd !== '') {
    let current = resolve(cwd)
    const dirs = []
    while (true) {
      dirs.push(current)
      if (existsSync(join(current, '.git'))) break
      const parent = dirname(current)
      if (parent === current) break
      current = parent
    }

    for (const dir of dirs) {
      for (const name of RULE_FILENAMES) {
        const candidate = join(dir, name)
        if (isExistingFile(candidate)) add(candidate)
      }
      for (const dotDir of RULE_DOTDIRS) {
        for (const md of listMarkdownInDir(join(dir, dotDir, 'rules'))) {
          add(md)
        }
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
      if (isExistingFile(candidate)) add(candidate)
    }
    for (const md of listMarkdownInDir(join(home, '.gemini', 'config', 'rules'))) {
      add(md)
    }
  }

  return found
}

// ルール -> スキル（skill:<name>）-> 会話で追加読み込みしたワークスペース内 .md の順に統合する
// ルールでもスキルでもないワークスペース外の Markdown（scratch 等）は除外する
export const collectMarkdownEntries = (ruleFiles = [], readFiles = [], { cwd = '' } = {}) => {
  const rules = []
  const workspaceFiles = []
  const skills = []

  const seenPaths = new Set()
  const seenSkills = new Set()

  for (const path of ruleFiles) {
    const key = toSlash(path).toLowerCase()
    if (seenPaths.has(key)) continue
    seenPaths.add(key)
    rules.push({ kind: 'rule', path })
  }

  for (const path of readFiles) {
    const key = toSlash(path).toLowerCase()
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

  return [...rules, ...skills, ...workspaceFiles]
}

export const formatMarkdownPath = (filePath, cwd, { kind = 'file', home = homedir() } = {}) => {
  const full = toSlash(filePath)
  const root = typeof cwd === 'string' ? toSlash(cwd).replace(/\/+$/, '') : ''

  if (root !== '' && full.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    return full.slice(root.length + 1)
  }

  if (kind === 'rule' && typeof home === 'string' && home !== '') {
    const homeSlash = toSlash(home).replace(/\/+$/, '')
    if (full.toLowerCase().startsWith(`${homeSlash.toLowerCase()}/`)) {
      return `~/${full.slice(homeSlash.length + 1)}`
    }
  }

  const parts = full.split('/').filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`
  }
  return full
}

const formatEntry = (entry, { cwd, home }) => {
  if (entry.kind === 'skill') {
    return { group: 'skill', kind: 'skill', label: entry.name }
  }
  if (entry.kind === 'rule') {
    return {
      group: 'cxt',
      kind: 'rule',
      label: formatMarkdownPath(entry.path, cwd, { kind: 'rule', home }),
    }
  }
  return {
    group: 'extra',
    kind: 'file',
    label: formatMarkdownPath(entry.path, cwd, { kind: 'file', home }),
  }
}

const paintItem = item => (item.kind === 'rule' ? style(item.label, ANSI.cyan) : item.label)

const renderGroup = (group, shownItems, omittedInGroup) => {
  const comma = style(', ', ANSI.dim)
  const body = shownItems.map(paintItem).join(comma)
  const innerSuffix = omittedInGroup > 0 ? style(` +${omittedInGroup}`, ANSI.dim) : ''
  if (!group.bracketed) {
    return `${body}${innerSuffix}`
  }
  return `${style(`${group.name}:[`, ANSI.dim)}${body}${innerSuffix}${style(']', ANSI.dim)}`
}

const renderBracketedLine = (prefix, groups, maxWidth) => {
  const prefixWidth = displayWidth(prefix)
  const budget = maxWidth - prefixWidth
  if (budget <= 0) return prefix.trimEnd()

  const groupSep = style(', ', ANSI.dim)
  const sepWidth = 2

  const fullRendered = groups.map(g => renderGroup(g, g.items, 0)).join(groupSep)
  if (displayWidth(fullRendered) <= budget) {
    return `${prefix}${fullRendered}`
  }

  const renderedGroups = []
  let used = 0
  let omittedLaterGroups = 0

  for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
    const group = groups[gIdx]
    const remainingGroupsItems = groups
      .slice(gIdx + 1)
      .reduce((acc, g) => acc + g.items.length, 0)
    const outerSuffixReserve =
      remainingGroupsItems > 0 ? displayWidth(` +${remainingGroupsItems}`) : 0

    const gSepWidth = renderedGroups.length > 0 ? sepWidth : 0
    const openWidth = group.bracketed ? displayWidth(`${group.name}:[`) : 0
    const closeWidth = group.bracketed ? 1 : 0
    const groupBudget = budget - used - gSepWidth - openWidth - closeWidth

    if (renderedGroups.length > 0 && groupBudget - outerSuffixReserve < 4) {
      omittedLaterGroups = group.items.length + remainingGroupsItems
      break
    }

    const shown = []
    let innerUsed = 0
    for (let i = 0; i < group.items.length; i += 1) {
      const item = group.items[i]
      const itemWidth = displayWidth(item.label)
      const remainingInGroup = group.items.length - (i + 1)
      const innerSuffixReserve =
        remainingInGroup > 0 ? displayWidth(` +${remainingInGroup}`) : 0
      const itemSepWidth = shown.length > 0 ? sepWidth : 0
      const neededOuter = remainingInGroup > 0 ? outerSuffixReserve : 0

      if (innerUsed + itemSepWidth + itemWidth + innerSuffixReserve + neededOuter <= groupBudget) {
        shown.push(item)
        innerUsed += itemSepWidth + itemWidth
      } else {
        break
      }
    }

    if (shown.length === 0) {
      if (renderedGroups.length > 0) {
        omittedLaterGroups = group.items.length + remainingGroupsItems
        break
      }
      const remainingInGroup = group.items.length - 1
      const innerSuffixReserve =
        remainingInGroup > 0 ? displayWidth(` +${remainingInGroup}`) : 0
      const firstBudget = Math.max(
        4,
        groupBudget - innerSuffixReserve - outerSuffixReserve,
      )
      const clipped = { ...group.items[0], label: clipStart(group.items[0].label, firstBudget) }
      const rendered = renderGroup(group, [clipped], remainingInGroup)
      renderedGroups.push(rendered)
      used += gSepWidth + displayWidth(rendered)
      if (remainingGroupsItems > 0) {
        omittedLaterGroups = remainingGroupsItems
      }
      break
    }

    const omittedInGroup = group.items.length - shown.length
    const rendered = renderGroup(group, shown, omittedInGroup)
    renderedGroups.push(rendered)
    used += gSepWidth + displayWidth(rendered)

    if (omittedInGroup > 0) {
      omittedLaterGroups = remainingGroupsItems
      break
    }
  }

  const body = renderedGroups.join(groupSep)
  const outerSuffix = omittedLaterGroups > 0 ? style(` +${omittedLaterGroups}`, ANSI.dim) : ''
  return `${prefix}${body}${outerSuffix}`
}

const formatMdCount = count => String(count).padStart(2, ' ')
const makeMdPrefix = count => `${style('MD', ANSI.bold)}${style(` ${formatMdCount(count)} │ `, ANSI.dim)}`

export const renderMarkdownLine = (
  items,
  { cwd = '', home = homedir(), maxWidth = 120, showEmpty = false } = {},
) => {
  if (!Array.isArray(items) || items.length === 0) {
    return showEmpty ? `${style('MD', ANSI.bold)}${style(` ${formatMdCount(0)}`, ANSI.dim)}` : null
  }

  const entries = items.map(item =>
    typeof item === 'string' ? { kind: 'file', path: item } : item,
  )

  const formatted = entries.map(entry => formatEntry(entry, { cwd, home }))
  const cxtItems = formatted.filter(item => item.group === 'cxt')
  const skillItems = formatted.filter(item => item.group === 'skill')
  const extraItems = formatted.filter(item => item.group === 'extra')

  const headGroups = [
    ...(cxtItems.length > 0 ? [{ name: 'cxt', bracketed: true, items: cxtItems }] : []),
    ...(skillItems.length > 0 ? [{ name: 'skill', bracketed: true, items: skillItems }] : []),
  ]
  const headCount = cxtItems.length + skillItems.length
  const extraGroup = { name: '', bracketed: false, items: extraItems }

  const lines = []
  if (headGroups.length > 0) {
    const headPrefix = makeMdPrefix(headCount)
    lines.push(
      maxWidth - displayWidth(headPrefix) <= 0
        ? style(`MD ${headCount}`, ANSI.bold)
        : renderBracketedLine(headPrefix, headGroups, maxWidth),
    )
  }

  if (extraItems.length > 0) {
    const extraPrefix = makeMdPrefix(extraItems.length)
    lines.push(
      maxWidth - displayWidth(extraPrefix) <= 0
        ? style(`MD ${extraItems.length}`, ANSI.bold)
        : renderBracketedLine(extraPrefix, [extraGroup], maxWidth),
    )
  }

  return lines.join('\n')
}
