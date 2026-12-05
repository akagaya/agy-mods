#!/usr/bin/env node
// Antigravity CLI (agy) statusLine エントリポイント

import { loadConfig } from '../lib/config.mjs'
import { renderStatusLine } from '../lib/render.mjs'
import { readJsonStream } from '../lib/stdin.mjs'

const main = async () => {
  const payload = await readJsonStream()
  const config = loadConfig()
  const output = renderStatusLine(payload, {
    showEmptyContext: config.context.showEmpty,
    contextMaxLines: config.context.maxLines,
    includeNonMarkdown: config.context.includeNonMarkdown,
  })
  process.stdout.write(output)
}

main()
