// セッション名・作業フォルダ・git ブランチの解決と、ウィンドウタイトル / フッター左側の描画

import { ANSI, clipEnd, displayWidth, SEPARATOR, style } from './format.mjs'
import { readBranch } from './git.mjs'

const BRANCH_MARK = '⎇'
const SESSION_MAX_CELLS = 32

export const resolveWorkingDir = payload =>
  payload?.workspace?.current_dir || payload?.cwd || ''

export const resolveFolder = dir => {
  if (typeof dir !== 'string' || dir === '') return ''
  const parts = dir.split(/[\\/]/).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : dir
}

export const resolveSessionName = payload => {
  const title =
    typeof payload?.conversation_title === 'string'
      ? payload.conversation_title.trim()
      : ''
  if (title !== '') return title

  const id = payload?.conversation_id || payload?.session_id
  if (typeof id === 'string' && id.trim() !== '') {
    return id.trim().slice(0, 8)
  }

  return 'new'
}

export const buildTitleBarData = (payload, { getBranch = readBranch } = {}) => {
  const cwd = resolveWorkingDir(payload)
  const folder = resolveFolder(cwd)
  const session = resolveSessionName(payload)
  const branch = cwd ? getBranch(cwd) : undefined
  return { session, folder, branch, cwd }
}

export const formatWindowTitle = ({ session, folder, branch }) => {
  if (!folder) return session
  if (!branch) return `${session} - ${folder}`
  return `${session} - ${folder} ${BRANCH_MARK} ${branch}`
}

const formatBranchSegment = branchText => ` ${BRANCH_MARK} ${branchText}`

const measureRestWidth = (folderText, branchText) =>
  (folderText ? displayWidth(SEPARATOR) + displayWidth(folderText) : 0) +
  (branchText ? displayWidth(formatBranchSegment(branchText)) : 0)

const renderParts = (sessionText, folderText, branchText) => {
  const parts = []
  if (sessionText) {
    parts.push(style(sessionText, ANSI.bold))
  }
  if (folderText) {
    if (parts.length > 0) parts.push(style(SEPARATOR, ANSI.dim))
    parts.push(style(folderText, ANSI.cyan))
  }
  if (branchText) {
    parts.push(style(formatBranchSegment(branchText), ANSI.green))
  }
  return parts.join('')
}

export const renderLeftFooter = ({ session, folder, branch }, maxCells = Infinity) => {
  if (maxCells <= 0) return ''

  let sessionText = clipEnd(session, SESSION_MAX_CELLS)
  let folderText = folder || ''
  let branchText = branch || ''

  let rendered = renderParts(sessionText, folderText, branchText)
  if (displayWidth(rendered) <= maxCells) return rendered

  // まずセッション名を縮めて収める
  const availableForSession = maxCells - measureRestWidth(folderText, branchText)
  if (availableForSession >= 6) {
    sessionText = clipEnd(session, availableForSession)
    return renderParts(sessionText, folderText, branchText)
  }

  // さらに狭い場合はブランチ → セッション → フォルダの順に縮める
  if (branchText) {
    const branchBudget = Math.max(4, Math.floor(maxCells * 0.3))
    branchText = clipEnd(branchText, branchBudget)
  }
  const sessionAfterBranch = maxCells - measureRestWidth(folderText, branchText)
  if (sessionAfterBranch >= 4) {
    sessionText = clipEnd(session, sessionAfterBranch)
    rendered = renderParts(sessionText, folderText, branchText)
    if (displayWidth(rendered) <= maxCells) return rendered
  }

  // 極端に狭い端末ではブランチを省き、セッションとフォルダを割り振る
  if (folderText) {
    const sepWidth = displayWidth(SEPARATOR)
    const folderBudget = Math.max(
      4,
      Math.min(displayWidth(folderText), Math.floor((maxCells - sepWidth) / 2)),
    )
    folderText = clipEnd(folderText, folderBudget)
    const sessionBudget = maxCells - sepWidth - displayWidth(folderText)
    sessionText = sessionBudget >= 2 ? clipEnd(session, sessionBudget) : ''
    return renderParts(sessionText, folderText, '')
  }

  return style(clipEnd(session, maxCells), ANSI.bold)
}
