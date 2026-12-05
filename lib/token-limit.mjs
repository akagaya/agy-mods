// モデル・effort・コンテキスト使用量・レート制限の色付きゲージ描画

import { ANSI, compactNumber, formatClock, style } from './format.mjs'

const SEPARATOR = ' │ '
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

export const buildContextGauge = (contextWindow, modelLabel) => {
  const label = modelLabel ?? 'ctx'
  const size = contextWindow?.context_window_size
  const hasSize = typeof size === 'number' && size > 0

  const current = contextWindow?.current_usage
  let tokens
  if (current && typeof current === 'object') {
    const input = typeof current.input_tokens === 'number' ? current.input_tokens : 0
    const cacheCreate =
      typeof current.cache_creation_input_tokens === 'number'
        ? current.cache_creation_input_tokens
        : 0
    const cacheRead =
      typeof current.cache_read_input_tokens === 'number'
        ? current.cache_read_input_tokens
        : 0
    const sum = input + cacheCreate + cacheRead
    if (sum > 0) tokens = sum
  }

  let percent
  if (tokens !== undefined && hasSize) {
    percent = Math.round((tokens / size) * 100)
  } else if (typeof contextWindow?.used_percentage === 'number' && Number.isFinite(contextWindow.used_percentage)) {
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
  if (tokens === undefined && percent === undefined) {
    return { label, detail: `-/${windowText}` }
  }

  return {
    label,
    percent,
    detail: tokens !== undefined ? `${compactNumber(tokens)}/${windowText}` : `-/${windowText}`,
  }
}

const isThirdPartyModel = model => {
  const raw = `${model?.id ?? ''} ${model?.display_name ?? ''}`.toLowerCase()
  return /\b(claude|sonnet|opus|haiku|gpt|o1|o3|o4)\b/.test(raw)
}

const quotaLabel = id => {
  const lower = id.toLowerCase()
  if (lower.includes('5h') || lower === 'five_hour') return '5h'
  if (lower.includes('weekly') || lower.includes('7d') || lower === 'seven_day') return '7d'
  if (lower === 'spend_limit') return 'spend'
  return id
}

const quotaSortKey = id => {
  const lower = id.toLowerCase()
  if (lower.includes('5h') || lower === 'five_hour') return 0
  if (lower.includes('weekly') || lower.includes('7d') || lower === 'seven_day') return 1
  return 2
}

export const buildQuotaGauges = (quota, model) => {
  if (!quota || typeof quota !== 'object') return []

  const allEntries = Object.entries(quota).filter(
    ([, info]) =>
      info &&
      typeof info === 'object' &&
      info.disabled !== true &&
      typeof info.remaining_fraction === 'number' &&
      Number.isFinite(info.remaining_fraction),
  )
  if (allEntries.length === 0) return []

  // gemini-* と 3p-* が混在している場合、選択中モデルに合うグループを優先する
  const hasGemini = allEntries.some(([id]) => id.toLowerCase().startsWith('gemini-'))
  const has3p = allEntries.some(([id]) => id.toLowerCase().startsWith('3p-'))
  let selected = allEntries
  if (hasGemini && has3p) {
    const prefer3p = isThirdPartyModel(model)
    const filtered = allEntries.filter(([id]) =>
      prefer3p ? id.toLowerCase().startsWith('3p-') : id.toLowerCase().startsWith('gemini-'),
    )
    if (filtered.length > 0) selected = filtered
  }

  selected.sort(([a], [b]) => {
    const diff = quotaSortKey(a) - quotaSortKey(b)
    return diff !== 0 ? diff : a.localeCompare(b)
  })

  return selected.map(([id, info]) => {
    const label = quotaLabel(id)
    const usedPercent = Math.min(100, Math.max(0, (1 - info.remaining_fraction) * 100))
    const percent = Math.round(usedPercent * 10) / 10
    const clock = formatClock(info.reset_time)
    const isShortWindow = label === '5h'
    return {
      label,
      percent,
      detail: isShortWindow && clock ? `~${clock}` : undefined,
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
