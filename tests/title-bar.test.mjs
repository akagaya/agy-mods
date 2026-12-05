import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { displayWidth, stripAnsi } from '../lib/format.mjs'
import {
  buildTitleBarData,
  formatWindowTitle,
  renderLeftFooter,
  resolveSessionName,
} from '../lib/title-bar.mjs'

describe('title-bar', () => {
  it('セッション名は conversation_title > ID 先頭 8 文字 > new の優先順位で決める', () => {
    assert.equal(
      resolveSessionName({ conversation_title: '設計レビュー', conversation_id: '12345678-abcd' }),
      '設計レビュー',
    )
    assert.equal(
      resolveSessionName({ conversation_title: '   ', conversation_id: '12345678-abcd' }),
      '12345678',
    )
    assert.equal(resolveSessionName({ session_id: 'abcdef12-9999' }), 'abcdef12')
    assert.equal(resolveSessionName({}), 'new')
  })

  it('ウィンドウタイトルをブランチ有無に応じて整形する', () => {
    assert.equal(
      formatWindowTitle({ session: '作業中', folder: 'gemini-mods', branch: 'main' }),
      '作業中 - gemini-mods ⎇ main',
    )
    assert.equal(
      formatWindowTitle({ session: '作業中', folder: 'gemini-mods', branch: undefined }),
      '作業中 - gemini-mods',
    )
  })

  it('幅制限に合わせてフッター左側を切り詰める', () => {
    const data = buildTitleBarData(
      {
        conversation_title: 'とても長い日本語のセッションタイトルが設定されているケース',
        workspace: { current_dir: 'C:\\Users\\dev\\work\\gemini-mods' },
      },
      { getBranch: () => 'feat/agy-statusline-title' },
    )
    const rendered = renderLeftFooter(data, 45)
    assert.ok(displayWidth(rendered) <= 45, `width=${displayWidth(rendered)}`)
    assert.ok(stripAnsi(rendered).includes('gemini-mods'))
  })
})
