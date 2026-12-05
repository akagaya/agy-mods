// モデル・effort・コンテキスト使用量・レート制限の色付きゲージ描画

import { ANSI, compactNumber, formatClock, SEPARATOR, style } from './format.mjs'

const BAR_CELLS = 4
const EFFORT_SHORT = {
  low: 'low',
  medium: 'med',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
}

const TRAILING_EFFORT = /\s*\((low|medium|high|xhigh|max)\)\s*$/i

export const parseModelLabel = model => {
  if (!model || typeof model !== 'object') return undefined
  const raw = model.display_name || model.id
  if (typeof raw !== 'string' || raw.trim() === '') return undefined

  let name = raw.trim()
  let extractedEffort

  const effortMatch = TRAILING_EFFORT.exec(name)
  if (effortMatch) {
    extractedEffort = effortMatch[1].toLowerCase()
    name = name.slice(0, effortMatch.index).trim()
  }

  // モデル名をコンパクトなハイフン区切りに短縮する
  name = name
    .replace(/\[.*\]$/, '')
    .replace(/^claude-/i, '')
    .replace(/-\d{8}$/, '')
    .replace(/-(\d+)-(\d+)$/, '-$1.$2')
    .replace(/\s+/g, '-')
    .toLowerCase()

  const rawEffort =
    typeof model.effort === 'string' && model.effort.trim() !== ''
      ? model.effort.trim().toLowerCase()
      : extractedEffort
  const effort = rawEffort ? (EFFORT_SHORT[rawEffort] ?? rawEffort) : undefined

  return effort ? `${name} ${effort}` : name
}

export const colorOf = percent => {
  if (percent >= 80) return ANSI.red
  if (percent >= 50) return ANSI.yellow
  return ANSI.green
}

export const makeBar = percent => {
  const clamped = Math.min(100, Math.max(0, percent))
  const cells = Math.min(BAR_CELLS, Math.max(0, Math.round((clamped / 100) * BAR_CELLS)))
  return {
    filled: '█'.repeat(cells),
    empty: '░'.repeat(BAR_CELLS - cells),
  }
}

const formatPercent = value => {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1)
}

const sumUsageTokens = current => {
  if (!current || typeof current !== 'object') return undefined
  const fields = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
  let sum = 0
  for (const key of fields) {
    if (typeof current[key] === 'number') sum += current[key]
  }
  return sum > 0 ? sum : undefined
}

export const buildContextGauge = (contextWindow, modelLabel) => {
  const label = modelLabel ?? 'ctx'
  const size = contextWindow?.context_window_size
  const hasSize = typeof size === 'number' && size > 0

  let tokens = sumUsageTokens(contextWindow?.current_usage)
  let percent
  if (tokens !== undefined && hasSize) {
    percent = Math.round((tokens / size) * 100)
  } else if (
    typeof contextWindow?.used_percentage === 'number' &&
    Number.isFinite(contextWindow.used_percentage)
  ) {
    percent = Math.round(contextWindow.used_percentage)
    if (tokens === undefined && hasSize) {
      tokens = Math.round((contextWindow.used_percentage / 100) * size)
    }
  }

  if (!hasSize) {
    if (tokens === undefined && percent === undefined) {
      return modelLabel ? { label } : undefined
    }
    return {
      label,
      percent,
      detail: tokens !== undefined ? compactNumber(tokens) : undefined,
    }
  }

  const windowText = compactNumber(size)
  return {
    label,
    ...(percent !== undefined ? { percent } : {}),
    detail: tokens !== undefined ? `${compactNumber(tokens)}/${windowText}` : `-/${windowText}`,
  }
}

const isThirdPartyModel = model => {
  const raw = `${model?.id ?? ''} ${model?.display_name ?? ''}`.toLowerCase()
  return /\b(claude|sonnet|opus|haiku|gpt|o1|o3|o4)\b/.test(raw)
}

const classifyQuota = id => {
  const lower = id.toLowerCase()
  if (lower.includes('5h') || lower === 'five_hour') {
    return { label: '5h', order: 0, showClock: true }
  }
  if (lower.includes('weekly') || lower.includes('7d') || lower === 'seven_day') {
    return { label: '7d', order: 1, showClock: false }
  }
  if (lower === 'spend_limit') {
    return { label: 'spend', order: 2, showClock: false }
  }
  return { label: id, order: 2, showClock: false }
}

const selectModelGroup = (entries, model) => {
  const hasGemini = entries.some(([id]) => id.toLowerCase().startsWith('gemini-'))
  const has3p = entries.some(([id]) => id.toLowerCase().startsWith('3p-'))
  if (!hasGemini || !has3p) return [...entries]

  const targetPrefix = isThirdPartyModel(model) ? '3p-' : 'gemini-'
  const filtered = entries.filter(([id]) => id.toLowerCase().startsWith(targetPrefix))
  return filtered.length > 0 ? filtered : [...entries]
}

export const buildQuotaGauges = (quota, model) => {
  if (!quota || typeof quota !== 'object') return []

  const validEntries = Object.entries(quota).filter(
    ([, info]) =>
      info &&
      typeof info === 'object' &&
      info.disabled !== true &&
      typeof info.remaining_fraction === 'number' &&
      Number.isFinite(info.remaining_fraction),
  )
  if (validEntries.length === 0) return []

  const selected = selectModelGroup(validEntries, model).map(([id, info]) => ({
    id,
    info,
    meta: classifyQuota(id),
  }))

  selected.sort((a, b) => {
    const diff = a.meta.order - b.meta.order
    return diff !== 0 ? diff : a.id.localeCompare(b.id)
  })

  return selected.map(({ info, meta }) => {
    const usedPercent = Math.min(100, Math.max(0, (1 - info.remaining_fraction) * 100))
    const percent = Math.round(usedPercent * 10) / 10
    const clock = meta.showClock ? formatClock(info.reset_time) : undefined
    return {
      label: meta.label,
      percent,
      detail: clock ? `~${clock}` : undefined,
    }
  })
}

const renderGauge = gauge => {
  const parts = [style(gauge.label, ANSI.bold)]

  if (typeof gauge.percent === 'number') {
    const { filled, empty } = makeBar(gauge.percent)
    const color = colorOf(gauge.percent)
    parts.push(
      ` ${style(filled, color)}${style(empty, ANSI.dim)} ${style(`${formatPercent(gauge.percent)}%`, color)}`,
    )
  }

  if (gauge.detail !== undefined) {
    parts.push(style(` ${gauge.detail}`, ANSI.dim))
  }

  return parts.join('')
}

export const renderRightFooter = payload => {
  const modelLabel = parseModelLabel(payload?.model)
  const gauges = []

  const contextGauge = buildContextGauge(payload?.context_window, modelLabel)
  if (contextGauge) gauges.push(contextGauge)

  gauges.push(...buildQuotaGauges(payload?.quota, payload?.model))

  const sections = gauges.map(renderGauge)
  if (typeof payload?.cycle_mode === 'string' && payload.cycle_mode.trim() !== '') {
    sections.push(style(payload.cycle_mode.trim(), ANSI.dim))
  }

  return sections.join(style(SEPARATOR, ANSI.dim))
}
