// コンテキストエントリ（ctx / mcp / skill / 追加読込ファイル）の複数行・幅制限付きレイアウト描画

import { homedir } from 'node:os'

import { formatContextPath } from './context-files.mjs'
import { ANSI, clipStart, displayWidth, style } from './format.mjs'

const COMMA_SEP = style(', ', ANSI.dim)
const COMMA_WIDTH = 2
const MIN_CLIPPED_CELLS = 4

const formatEntry = (entry, { cwd, home }) => {
  if (entry.kind === 'mcp') {
    return { group: 'mcp', kind: 'mcp', label: entry.name }
  }
  if (entry.kind === 'skill') {
    return { group: 'skill', kind: 'skill', label: entry.name }
  }
  if (entry.kind === 'rule') {
    return {
      group: 'ctx',
      kind: 'rule',
      label: formatContextPath(entry.path, cwd, { kind: 'rule', home }),
    }
  }
  return {
    group: 'extra',
    kind: 'file',
    label: formatContextPath(entry.path, cwd, { kind: 'file', home }),
  }
}

const paintItem = item => (item.kind === 'rule' ? style(item.label, ANSI.cyan) : item.label)

const formatOmittedSuffix = count => (count > 0 ? style(` +${count}`, ANSI.dim) : '')
const omittedSuffixWidth = count => (count > 0 ? displayWidth(` +${count}`) : 0)

const hasOpenBracket = group =>
  group.openBracket !== undefined ? group.openBracket : Boolean(group.bracketed)

const hasCloseBracket = group =>
  group.closeBracket !== undefined ? group.closeBracket : Boolean(group.bracketed)

const renderGroup = (group, shownItems, omittedInGroup) => {
  const body = shownItems.map(paintItem).join(COMMA_SEP)
  const open = hasOpenBracket(group) ? style(`${group.name}:[`, ANSI.dim) : ''
  const close = hasCloseBracket(group) ? style(']', ANSI.dim) : ''
  return `${open}${body}${formatOmittedSuffix(omittedInGroup)}${close}`
}

const renderBracketedLine = (prefix, groups, maxWidth) => {
  const budget = maxWidth - displayWidth(prefix)
  if (budget <= 0) return prefix.trimEnd()

  const fullRendered = groups.map(g => renderGroup(g, g.items, 0)).join(COMMA_SEP)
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
    const outerSuffixReserve = omittedSuffixWidth(remainingGroupsItems)

    const gSepWidth = renderedGroups.length > 0 ? COMMA_WIDTH : 0
    const openWidth = hasOpenBracket(group) ? displayWidth(`${group.name}:[`) : 0
    const closeWidth = hasCloseBracket(group) ? 1 : 0
    const groupBudget = budget - used - gSepWidth - openWidth - closeWidth

    if (renderedGroups.length > 0 && groupBudget - outerSuffixReserve < MIN_CLIPPED_CELLS) {
      omittedLaterGroups = group.items.length + remainingGroupsItems
      break
    }

    const shown = []
    let innerUsed = 0
    for (let i = 0; i < group.items.length; i += 1) {
      const item = group.items[i]
      const itemWidth = displayWidth(item.label)
      const remainingInGroup = group.items.length - (i + 1)
      const innerSuffixReserve = omittedSuffixWidth(remainingInGroup)
      const itemSepWidth = shown.length > 0 ? COMMA_WIDTH : 0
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
      const innerSuffixReserve = omittedSuffixWidth(remainingInGroup)
      const firstBudget = Math.max(
        MIN_CLIPPED_CELLS,
        groupBudget - innerSuffixReserve - outerSuffixReserve,
      )
      const clipped = { ...group.items[0], label: clipStart(group.items[0].label, firstBudget) }
      const rendered = renderGroup(group, [clipped], remainingInGroup)
      renderedGroups.push(rendered)
      used += gSepWidth + displayWidth(rendered)
      omittedLaterGroups = remainingGroupsItems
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

  const body = renderedGroups.join(COMMA_SEP)
  return `${prefix}${body}${formatOmittedSuffix(omittedLaterGroups)}`
}

const makeLinePrefixes = (
  label,
  count,
  { labelWidth = displayWidth(label), countWidth = 2 } = {},
) => {
  const paddedLabel = label.padEnd(labelWidth, ' ')
  const paddedCount = String(count).padStart(countWidth, ' ')
  const firstPrefix = `${style(paddedLabel, ANSI.bold)}${style(` ${paddedCount} │ `, ANSI.dim)}`
  const indentSpaces = ' '.repeat(displayWidth(paddedLabel) + 1 + paddedCount.length + 1)
  const contPrefix = `${indentSpaces}${style('│ ', ANSI.dim)}`
  return { firstPrefix, contPrefix }
}

const renderFlatLines = (firstPrefix, contPrefix, items, maxWidth, maxLines) => {
  const budget = maxWidth - displayWidth(firstPrefix)
  if (budget <= 0) {
    return { lines: [firstPrefix.trimEnd()], truncated: items.length > 0 }
  }

  const lines = []
  let idx = 0
  let truncated = false

  while (idx < items.length) {
    const prefix = lines.length === 0 ? firstPrefix : contPrefix
    const isLastAllowed = maxLines > 0 && lines.length === maxLines - 1
    const shown = []
    let used = 0

    while (idx < items.length) {
      const item = items[idx]
      const itemWidth = displayWidth(item.label)
      const itemSepWidth = shown.length > 0 ? COMMA_WIDTH : 0
      const remainingAfter = items.length - (idx + 1)
      const suffixReserve = isLastAllowed ? omittedSuffixWidth(remainingAfter) : 0

      if (used + itemSepWidth + itemWidth + suffixReserve <= budget) {
        shown.push(item)
        used += itemSepWidth + itemWidth
        idx += 1
      } else {
        break
      }
    }

    if (shown.length === 0) {
      const item = items[idx]
      const remainingAfter = items.length - (idx + 1)
      const suffixReserve = isLastAllowed ? omittedSuffixWidth(remainingAfter) : 0
      const clippedBudget = Math.max(MIN_CLIPPED_CELLS, budget - suffixReserve)
      shown.push({ ...item, label: clipStart(item.label, clippedBudget) })
      idx += 1
    }

    const remaining = items.length - idx
    const body = shown.map(paintItem).join(COMMA_SEP)
    if (isLastAllowed && remaining > 0) {
      lines.push(`${prefix}${body}${formatOmittedSuffix(remaining)}`)
      truncated = true
      break
    }
    lines.push(`${prefix}${body}`)
  }

  return { lines, truncated }
}

const formatGroupToken = (group, item, { needSep, needOpen, needClose }) => {
  const sepStr = needSep ? COMMA_SEP : ''
  const openStr = needOpen ? style(`${group.name}:[`, ANSI.dim) : ''
  const closeStr = needClose ? style(']', ANSI.dim) : ''
  return `${sepStr}${openStr}${paintItem(item)}${closeStr}`
}

const renderGroupLines = (firstPrefix, contPrefix, groups, maxWidth, maxLines) => {
  const budget = maxWidth - displayWidth(firstPrefix)
  if (budget <= 0) {
    return { lines: [firstPrefix.trimEnd()], truncated: true }
  }

  const fullRendered = groups.map(g => renderGroup(g, g.items, 0)).join(COMMA_SEP)
  if (displayWidth(fullRendered) <= budget) {
    return { lines: [`${firstPrefix}${fullRendered}`], truncated: false }
  }

  if (maxLines === 1) {
    return {
      lines: [renderBracketedLine(firstPrefix, groups, maxWidth)],
      truncated: true,
    }
  }

  const lines = []
  let gIdx = 0
  let iIdx = 0
  let groupOpen = false
  let truncated = false

  const advanceCursor = group => {
    if (iIdx === group.items.length - 1) {
      gIdx += 1
      iIdx = 0
      groupOpen = false
    } else {
      iIdx += 1
      groupOpen = hasOpenBracket(group)
    }
  }

  while (gIdx < groups.length) {
    const prefix = lines.length === 0 ? firstPrefix : contPrefix
    const isLastAllowed = maxLines > 0 && lines.length === maxLines - 1

    if (isLastAllowed) {
      const currentGroup = groups[gIdx]
      const remainingGroups = [
        {
          ...currentGroup,
          openBracket: !groupOpen && hasOpenBracket(currentGroup),
          closeBracket: hasCloseBracket(currentGroup),
          items: currentGroup.items.slice(iIdx),
        },
        ...groups.slice(gIdx + 1),
      ]

      const fullRest = remainingGroups.map(g => renderGroup(g, g.items, 0)).join(COMMA_SEP)
      lines.push(renderBracketedLine(prefix, remainingGroups, maxWidth))
      truncated = displayWidth(fullRest) > budget
      break
    }

    const parts = []
    let used = 0

    while (gIdx < groups.length) {
      const group = groups[gIdx]
      const item = group.items[iIdx]
      const needSep = parts.length > 0
      const needOpen = iIdx === 0 && hasOpenBracket(group)
      const needClose = iIdx === group.items.length - 1 && hasCloseBracket(group)

      const itemSepWidth = needSep ? COMMA_WIDTH : 0
      const openWidth = needOpen ? displayWidth(`${group.name}:[`) : 0
      const closeWidth = needClose ? 1 : 0
      const tokenWidth = itemSepWidth + openWidth + displayWidth(item.label) + closeWidth

      if (used + tokenWidth <= budget) {
        parts.push(formatGroupToken(group, item, { needSep, needOpen, needClose }))
        used += tokenWidth
        advanceCursor(group)
      } else if (parts.length > 0) {
        break
      } else {
        const avail = Math.max(MIN_CLIPPED_CELLS, budget - openWidth - closeWidth)
        const clipped = { ...item, label: clipStart(item.label, avail) }
        parts.push(formatGroupToken(group, clipped, { needSep: false, needOpen, needClose }))
        advanceCursor(group)
        break
      }
    }

    lines.push(`${prefix}${parts.join('')}`)
  }

  return { lines, truncated }
}

const normalizeMaxLines = value =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 2

export const renderContextLines = (
  items,
  {
    cwd = '',
    home = homedir(),
    maxWidth = 120,
    showEmpty = false,
    maxLines = 2,
    includeNonMarkdown = false,
  } = {},
) => {
  if (!Array.isArray(items) || items.length === 0) {
    if (!showEmpty) return null
    return `${style('CTX', ANSI.bold)}${style(` ${String(0).padStart(2, ' ')}`, ANSI.dim)}`
  }

  const limit = normalizeMaxLines(maxLines)
  const entries = items.map(item =>
    typeof item === 'string' ? { kind: 'file', path: item } : item,
  )

  const formatted = entries.map(entry => formatEntry(entry, { cwd, home }))
  const ctxItems = formatted.filter(item => item.group === 'ctx')
  const mcpItems = formatted.filter(item => item.group === 'mcp')
  const skillItems = formatted.filter(item => item.group === 'skill')
  const extraItems = formatted.filter(item => item.group === 'extra')

  const headGroups = [
    ...(ctxItems.length > 0 ? [{ name: 'ctx', bracketed: true, items: ctxItems }] : []),
    ...(mcpItems.length > 0 ? [{ name: 'mcp', bracketed: true, items: mcpItems }] : []),
    ...(skillItems.length > 0 ? [{ name: 'skill', bracketed: true, items: skillItems }] : []),
  ]
  const headCount = ctxItems.length + mcpItems.length + skillItems.length

  const hasHead = headGroups.length > 0
  const hasExtra = extraItems.length > 0
  const willShowExtra = hasExtra && !(limit === 1 && hasHead)

  const headLabel = 'CTX'
  const extraLabel = includeNonMarkdown ? 'FILE' : 'MD'

  const shownLabels = [
    ...(hasHead ? [headLabel] : []),
    ...(willShowExtra ? [extraLabel] : []),
  ]
  const shownCounts = [
    ...(hasHead ? [headCount] : []),
    ...(willShowExtra ? [extraItems.length] : []),
  ]
  const labelWidth = Math.max(...shownLabels.map(l => displayWidth(l)))
  const countWidth = Math.max(2, ...shownCounts.map(c => String(c).length))

  const renderBlock = (label, count, blockMaxLines, renderer) => {
    const { firstPrefix, contPrefix } = makeLinePrefixes(label, count, {
      labelWidth,
      countWidth,
    })
    if (maxWidth - displayWidth(firstPrefix) <= 0) {
      return { lines: [style(`${label} ${count}`, ANSI.bold)], truncated: true }
    }
    return renderer(firstPrefix, contPrefix, blockMaxLines)
  }

  const renderHead = blockMaxLines =>
    renderBlock(headLabel, headCount, blockMaxLines, (firstPrefix, contPrefix, linesLimit) =>
      renderGroupLines(firstPrefix, contPrefix, headGroups, maxWidth, linesLimit),
    )

  const renderExtra = blockMaxLines =>
    renderBlock(extraLabel, extraItems.length, blockMaxLines, (firstPrefix, contPrefix, linesLimit) =>
      renderFlatLines(firstPrefix, contPrefix, extraItems, maxWidth, linesLimit),
    )

  if (limit === 0) {
    return [
      ...(hasHead ? renderHead(0).lines : []),
      ...(hasExtra ? renderExtra(0).lines : []),
    ].join('\n')
  }

  if (hasHead && !hasExtra) return renderHead(limit).lines.join('\n')
  if (!hasHead && hasExtra) return renderExtra(limit).lines.join('\n')
  if (limit === 1) return renderHead(1).lines.join('\n')

  let headResult = renderHead(1)
  const extraResult = renderExtra(limit - headResult.lines.length)
  if (headResult.truncated && headResult.lines.length + extraResult.lines.length < limit) {
    headResult = renderHead(limit - extraResult.lines.length)
  }

  return [...headResult.lines, ...extraResult.lines].join('\n')
}
