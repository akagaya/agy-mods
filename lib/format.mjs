// ANSI 装飾、表示幅計算（全角文字対応）、切り詰め、数値・時刻フォーマット

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g

export const SEPARATOR = ' │ '

export const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
}

export const style = (text, ...codes) => {
  if (text === '' || codes.length === 0) return text
  return `${codes.join('')}${text}${ANSI.reset}`
}

export const stripAnsi = text => text.replace(ANSI_PATTERN, '')

// 結合文字・ゼロ幅文字の簡易判定
const isZeroWidth = cp =>
  cp === 0x200d ||
  cp === 0xfe0e ||
  cp === 0xfe0f ||
  (cp >= 0x0300 && cp <= 0x036f) ||
  (cp >= 0x1ab0 && cp <= 0x1aff) ||
  (cp >= 0x1dc0 && cp <= 0x1dff) ||
  (cp >= 0x20d0 && cp <= 0x20ff) ||
  (cp >= 0xfe20 && cp <= 0xfe2f)

// East Asian Wide / Fullwidth および絵文字を幅 2 と見なす
export const charWidth = cp => {
  if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f) || isZeroWidth(cp)) return 0
  if (
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0x303e) ||
      (cp >= 0x3040 && cp <= 0x3247) ||
      (cp >= 0x3250 && cp <= 0x4dbf) ||
      (cp >= 0x4e00 && cp <= 0xa4c6) ||
      (cp >= 0xa960 && cp <= 0xa97c) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6b) ||
      (cp >= 0xff01 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1faff) ||
      (cp >= 0x20000 && cp <= 0x3fffd))
  ) {
    return 2
  }
  return 1
}

export const displayWidth = text => {
  let width = 0
  for (const ch of stripAnsi(text)) {
    width += charWidth(ch.codePointAt(0))
  }
  return width
}

// 末尾を "…" で切り詰める（プレーン文字列向け）
export const clipEnd = (text, maxCells) => {
  if (maxCells <= 0) return ''
  if (displayWidth(text) <= maxCells) return text
  if (maxCells === 1) return '…'

  const limit = maxCells - 1
  let out = ''
  let width = 0
  for (const ch of text) {
    const w = charWidth(ch.codePointAt(0))
    if (width + w > limit) break
    out += ch
    width += w
  }
  return `${out}…`
}

// 先頭を "…" で切り詰める（長いファイルパス向け）
export const clipStart = (text, maxCells) => {
  if (maxCells <= 0) return ''
  if (displayWidth(text) <= maxCells) return text
  if (maxCells === 1) return '…'

  const limit = maxCells - 1
  const chars = [...text]
  const kept = []
  let width = 0
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    const w = charWidth(chars[i].codePointAt(0))
    if (width + w > limit) break
    kept.push(chars[i])
    width += w
  }
  kept.reverse()
  return `…${kept.join('')}`
}

export const compactNumber = n => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '-'
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  }
  if (n >= 1000) {
    return `${Math.round(n / 1000)}k`
  }
  return `${Math.round(n)}`
}

export const formatClock = iso => {
  if (typeof iso !== 'string' || iso === '') return undefined
  const at = new Date(iso)
  const ms = at.getTime()
  // 未使用バケットの 1970-01-01T00:00:00Z 等は無効扱いとする
  if (Number.isNaN(ms) || ms <= 0) return undefined

  const hours = `${at.getHours()}`.padStart(2, '0')
  const minutes = `${at.getMinutes()}`.padStart(2, '0')
  return `${hours}:${minutes}`
}
