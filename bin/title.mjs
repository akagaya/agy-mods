#!/usr/bin/env node
// Antigravity CLI (agy) title エントリポイント

import { renderTitle } from '../lib/render.mjs'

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

  const output = renderTitle(payload)
  process.stdout.write(output)
}

main()
