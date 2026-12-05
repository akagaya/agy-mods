#!/usr/bin/env node
// Antigravity CLI (agy) statusLine エントリポイント

import { loadConfig } from '../lib/config.mjs'
import { renderStatusLine } from '../lib/render.mjs'

const readStdin = async () => {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

const main = async () => {
  let payload = {}
  try {
    const raw = await readStdin()
    if (raw.trim() !== '') {
      payload = JSON.parse(raw)
    }
  } catch {
    payload = {}
  }

  const config = loadConfig()
  const output = renderStatusLine(payload, {
    showEmptyMarkdown: config.context.showEmpty,
    contextMaxLines: config.context.maxLines,
    includeNonMarkdown: config.context.includeNonMarkdown,
  })
  process.stdout.write(output)
}

main()
