import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { describe, it } from 'node:test'

import { readJsonStream } from '../lib/stdin.mjs'

describe('stdin', () => {
  it('チャンク分割された JSON ストリームをオブジェクトとして読み取る', async () => {
    const stream = Readable.from(['{"cwd":', '"/repo","terminal_width":100}'])
    const payload = await readJsonStream(stream)
    assert.deepEqual(payload, { cwd: '/repo', terminal_width: 100 })
  })

  it('空入力・不正 JSON・非オブジェクト入力では空オブジェクトを返す', async () => {
    assert.deepEqual(await readJsonStream(Readable.from(['   \n  '])), {})
    assert.deepEqual(await readJsonStream(Readable.from(['{ broken'])), {})
    assert.deepEqual(await readJsonStream(Readable.from(['[1, 2, 3]'])), {})
    assert.deepEqual(await readJsonStream(Readable.from(['null'])), {})
  })
})
