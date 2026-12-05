#!/usr/bin/env node
// 動作確認用の最小ダミー MCP サーバー（stdio / JSON-RPC 2.0 NDJSON）

import { createInterface } from 'node:readline'

const send = payload => {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

const handleRequest = msg => {
  const { id, method, params } = msg
  // 通知（id なし）には応答しない
  if (id === undefined || id === null) return

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'dummy-mcp', version: '0.1.0' },
      },
    })
    return
  }

  if (method === 'ping') {
    send({ jsonrpc: '2.0', id, result: {} })
    return
  }

  if (method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'ping',
            description: '動作確認用のダミー応答を返します。',
            inputSchema: {
              type: 'object',
              properties: {
                message: { type: 'string', description: '返送する任意の文字列' },
              },
            },
          },
        ],
      },
    })
    return
  }

  if (method === 'tools/call') {
    if (params?.name === 'ping') {
      const text =
        typeof params?.arguments?.message === 'string' && params.arguments.message !== ''
          ? `pong: ${params.arguments.message}`
          : 'pong'
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
        },
      })
      return
    }
    send({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${params?.name ?? ''}` }],
      },
    })
    return
  }

  send({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  })
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', line => {
  const trimmed = line.trim()
  if (trimmed === '') return
  try {
    handleRequest(JSON.parse(trimmed))
  } catch {
    // 不正 JSON は無視する
  }
})
