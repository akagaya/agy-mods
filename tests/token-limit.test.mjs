import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { ANSI, stripAnsi } from '../lib/format.mjs'
import {
  buildContextGauge,
  buildQuotaGauges,
  colorOf,
  parseModelLabel,
  renderRightFooter,
} from '../lib/token-limit.mjs'

describe('token-limit', () => {
  it('モデル名と effort を重複なく短縮する', () => {
    assert.equal(
      parseModelLabel({ id: 'Gemini 4 Neon (High)', display_name: 'Gemini 4 Neon (High)', effort: 'high' }),
      'gemini-4-neon high',
    )
    assert.equal(
      parseModelLabel({ display_name: 'Gemini 4 Argon (Medium)', effort: 'medium' }),
      'gemini-4-argon med',
    )
    assert.equal(
      parseModelLabel({ id: 'claude-haiku-4-5-20251001', effort: 'low' }),
      'haiku-4.5 low',
    )
  })

  it('使用率の閾値に応じて色を切り替える', () => {
    assert.equal(colorOf(49.9), ANSI.green)
    assert.equal(colorOf(50), ANSI.yellow)
    assert.equal(colorOf(79.9), ANSI.yellow)
    assert.equal(colorOf(80), ANSI.red)
  })

  it('コンテキストゲージを current_usage または未計測状態で生成する', () => {
    const measured = buildContextGauge(
      {
        context_window_size: 1_000_000,
        current_usage: {
          input_tokens: 100_000,
          cache_creation_input_tokens: 20_000,
          cache_read_input_tokens: 300_000,
        },
      },
      'gemini-4-neon high',
    )
    assert.deepEqual(measured, {
      label: 'gemini-4-neon high',
      percent: 42,
      detail: '420k/1M',
    })

    const initial = buildContextGauge({ context_window_size: 1_000_000 }, 'gemini-4-neon high')
    assert.deepEqual(initial, {
      label: 'gemini-4-neon high',
      detail: '-/1M',
    })
  })

  it('クォータを残量から使用率へ変換し、モデル種別に合うバケットを優先する', () => {
    const quota = {
      'gemini-weekly': { remaining_fraction: 0.4, reset_time: '2026-12-12T00:00:00Z' },
      'gemini-5h': { remaining_fraction: 0.145, reset_time: '2026-12-05T14:30:00Z' },
      '3p-weekly': { remaining_fraction: 1.0, reset_time: '2026-12-12T00:00:00Z' },
      '3p-5h': { remaining_fraction: 1.0, reset_time: '1970-01-01T00:00:00Z' },
    }
    const geminiGauges = buildQuotaGauges(quota, { display_name: 'Gemini 4 Neon (High)' })
    assert.equal(geminiGauges.length, 2)
    assert.equal(geminiGauges[0].label, '5h')
    assert.equal(geminiGauges[0].percent, 85.5)
    assert.match(geminiGauges[0].detail ?? '', /^~\d{2}:\d{2}$/)
    assert.equal(geminiGauges[1].label, '7d')
    assert.equal(geminiGauges[1].percent, 60)
    assert.equal(geminiGauges[1].detail, undefined)

    const claudeGauges = buildQuotaGauges(quota, { display_name: 'Claude Sonnet 4.6' })
    assert.equal(claudeGauges.length, 2)
    assert.equal(claudeGauges[0].percent, 0)
    assert.equal(claudeGauges[0].detail, undefined)
  })

  it('右フッターにゲージと cycle_mode を描画する', () => {
    const rendered = renderRightFooter({
      model: { display_name: 'Gemini 4 Neon (High)', effort: 'high' },
      context_window: {
        context_window_size: 200_000,
        current_usage: { input_tokens: 84_000, cache_read_input_tokens: 0 },
      },
      quota: {
        'gemini-weekly': { remaining_fraction: 0.6 },
      },
      cycle_mode: 'plan',
    })
    const plain = stripAnsi(rendered)
    assert.equal(plain, 'gemini-4-neon high ██░░ 42% 84k/200k │ 7d ██░░ 40% │ plan')
  })
})
