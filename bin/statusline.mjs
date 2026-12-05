#!/usr/bin/env node
// Antigravity CLI (agy) statusLine エントリポイント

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

  const showEmptyMarkdown = process.env.AGY_STATUS_SHOW_EMPTY_MD === '1'
  const output = renderStatusLine(payload, { showEmptyMarkdown })
  process.stdout.write(output)
}

main()
