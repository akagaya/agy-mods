// 標準入力ストリームからの JSON ペイロード読み取り

export const readJsonStream = async (stream = process.stdin) => {
  try {
    const chunks = []
    for await (const chunk of stream) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk)
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim()
    if (raw === '') return {}

    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}
