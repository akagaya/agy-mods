#!/usr/bin/env node
// Antigravity CLI (agy) title エントリポイント

import { renderTitle } from '../lib/render.mjs'
import { readJsonStream } from '../lib/stdin.mjs'

const main = async () => {
  const payload = await readJsonStream()
  process.stdout.write(renderTitle(payload))
}

main()
