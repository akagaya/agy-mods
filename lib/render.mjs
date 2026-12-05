// statusLine（1行目左右レイアウト + 2行目 Markdown 一覧）と title の統合レンダラー

import { displayWidth } from './format.mjs'
import { readBranch } from './git.mjs'
import {
  collectMarkdownEntries,
  discoverRuleMarkdownFiles,
  readMarkdownFilesFromTranscript,
  renderMarkdownLine,
} from './markdown-files.mjs'
import { buildTitleBarData, formatWindowTitle, renderLeftFooter } from './title-bar.mjs'
import { renderRightFooter } from './token-limit.mjs'

const DEFAULT_TERMINAL_WIDTH = 120
const MIN_GAP = 2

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

export const renderStatusLine = (
  payload,
  {
    getBranch = readBranch,
    discoverRules = discoverRuleMarkdownFiles,
    readMarkdownFiles = readMarkdownFilesFromTranscript,
    showEmptyMarkdown = false,
    contextMaxLines = 2,
    includeNonMarkdown = false,
  } = {},
) => {
  const width = resolveTerminalWidth(payload)
  const titleData = buildTitleBarData(payload, { getBranch })
  const right = renderRightFooter(payload)
  const rightWidth = displayWidth(right)

  let firstLine
  if (right === '') {
    firstLine = renderLeftFooter(titleData, width)
  } else {
    const maxLeft = Math.max(0, width - rightWidth - MIN_GAP)
    if (maxLeft >= 8) {
      const left = renderLeftFooter(titleData, maxLeft)
      const leftWidth = displayWidth(left)
      const gap = Math.max(MIN_GAP, width - leftWidth - rightWidth)
      firstLine = `${left}${' '.repeat(gap)}${right}`
    } else {
      // 画面幅が極端に狭い場合は右側のメトリクスを優先表示する
      firstLine = right
    }
  }

  const ruleFiles = discoverRules(titleData.cwd)
  const readFiles = readMarkdownFiles(payload?.transcript_path, {
    conversationId: payload?.conversation_id || payload?.session_id,
    includeNonMarkdown,
  })
  const mdEntries = collectMarkdownEntries(ruleFiles, readFiles, { cwd: titleData.cwd })
  const secondLine = renderMarkdownLine(mdEntries, {
    cwd: titleData.cwd,
    maxWidth: width,
    showEmpty: showEmptyMarkdown,
    maxLines: contextMaxLines,
    includeNonMarkdown,
  })

  return secondLine ? `${firstLine}\n${secondLine}` : firstLine
}
