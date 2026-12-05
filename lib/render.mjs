// statusLine（1行目左右レイアウト + 2行目以降コンテキスト一覧）と title の統合レンダラー

import {
  collectContextEntries,
  discoverKnownMcpServers,
  discoverRuleFiles,
  readTranscriptContext,
} from './context-files.mjs'
import { renderContextLines } from './context-lines.mjs'
import { displayWidth } from './format.mjs'
import { readBranch } from './git.mjs'
import { buildTitleBarData, formatWindowTitle, renderLeftFooter } from './title-bar.mjs'
import { renderRightFooter } from './token-limit.mjs'

const DEFAULT_TERMINAL_WIDTH = 120
const MIN_GAP = 2
const MIN_LEFT_WIDTH = 8

export const resolveTerminalWidth = payload => {
  const width = payload?.terminal_width
  if (typeof width === 'number' && Number.isFinite(width) && width >= 20) {
    return Math.floor(width)
  }
  return DEFAULT_TERMINAL_WIDTH
}

export const renderTitle = (payload, { getBranch = readBranch } = {}) => {
  const data = buildTitleBarData(payload, { getBranch })
  return formatWindowTitle(data)
}

const renderFirstLine = (titleData, right, width) => {
  if (right === '') {
    return renderLeftFooter(titleData, width)
  }

  const rightWidth = displayWidth(right)
  const maxLeft = Math.max(0, width - rightWidth - MIN_GAP)
  if (maxLeft < MIN_LEFT_WIDTH) {
    // 画面幅が極端に狭い場合は右側のメトリクスを優先表示する
    return right
  }

  const left = renderLeftFooter(titleData, maxLeft)
  const gap = Math.max(MIN_GAP, width - displayWidth(left) - rightWidth)
  return `${left}${' '.repeat(gap)}${right}`
}

export const renderStatusLine = (
  payload,
  {
    getBranch = readBranch,
    discoverRules = discoverRuleFiles,
    discoverMcpServers = discoverKnownMcpServers,
    readTranscript = readTranscriptContext,
    readTranscriptFiles,
    showEmptyContext = false,
    contextMaxLines = 2,
    includeNonMarkdown = false,
  } = {},
) => {
  const width = resolveTerminalWidth(payload)
  const titleData = buildTitleBarData(payload, { getBranch })
  const right = renderRightFooter(payload)
  const firstLine = renderFirstLine(titleData, right, width)

  const ruleFiles = discoverRules(titleData.cwd)
  const transcriptOptions = {
    conversationId: payload?.conversation_id || payload?.session_id,
    includeNonMarkdown,
    knownMcpServers: discoverMcpServers(titleData.cwd),
  }
  const transcript = readTranscriptFiles
    ? { files: readTranscriptFiles(payload?.transcript_path, transcriptOptions), mcpServers: [] }
    : readTranscript(payload?.transcript_path, transcriptOptions)

  const entries = collectContextEntries(ruleFiles, transcript?.files ?? [], {
    cwd: titleData.cwd,
    mcpServers: transcript?.mcpServers ?? [],
  })
  const contextLines = renderContextLines(entries, {
    cwd: titleData.cwd,
    maxWidth: width,
    showEmpty: showEmptyContext,
    maxLines: contextMaxLines,
    includeNonMarkdown,
  })

  return contextLines ? `${firstLine}\n${contextLines}` : firstLine
}
