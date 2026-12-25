import { buildReport } from '../lib/reports'
import { redact } from '../lib/redaction'
import type { Entry, Req, Summary } from '../lib/types'
let har: { log: { entries: Entry[] } } | null = null

async function read(source: File | string) {
  if (typeof source === 'string') return source
  if (!source.name.endsWith('.gz')) return source.text()
  if (!('DecompressionStream' in self)) throw new Error('This browser cannot open .gz files. Unzip it first.')
  return new Response(source.stream().pipeThrough(new DecompressionStream('gzip'))).text()
}
function summarize(e: Entry, i: number): Summary {
  const status = e.response.status, ttfb = Math.max(0, e.timings?.wait ?? 0), time = Math.max(0, Number(e.time) || 0)
  const c = e.response.content, size = Math.max(0, c?.size ?? 0)
  const encoded = e.response.headers?.some(h => h.name.toLowerCase() === 'content-encoding')
  const flags: string[] = []
  if (status === 0 || status >= 400) flags.push('failed')
  if (ttfb > 1500) flags.push('TTFB critical'); else if (ttfb > 500) flags.push('TTFB slow')
  if (time > 1000) flags.push('slow')
  if (size > 102400 && !encoded && /text|json|javascript|css/.test(c?.mimeType ?? '')) flags.push('uncompressed')
  const t = (k: string) => Math.max(0, Number(e.timings?.[k]) || 0)
  // HAR counts ssl inside connect, so take it out to avoid showing it twice.
  const phases = [t('blocked'), t('dns'), Math.max(0, t('connect') - t('ssl')), t('ssl'), t('send'), t('wait'), t('receive')]
  const start = Date.parse(e.startedDateTime ?? '') || 0
  return { start, phases, i, method: e.request.method, status, url: redact(e.request.url), time, ttfb, size, flags }
}
async function handle(m: Req) {
  if (m.type === 'load') {
    const text = await read(m.source)
    let parsed
    try { parsed = JSON.parse(text) } catch { throw new Error('It is not a HAR file: the content is not valid JSON.') }
    if (!Array.isArray(parsed?.log?.entries)) throw new Error('It is not a HAR file: log.entries is missing.')
    parsed.log.entries = parsed.log.entries.filter((e: Entry) => e?.request?.url && e?.response)
    if (!parsed.log.entries.length) throw new Error('This HAR file has no requests in it.')
    har = parsed
    return har!.log.entries.map(summarize)
  }
  if (!har) throw new Error('Load a HAR file first.')
  if (m.type === 'detail') { const e = har.log.entries[m.i]; return m.redacted ? redact(e) : e }
  if (m.type === 'report') {
    // Build from original data for accurate findings, then redact the finished report.
    const report = buildReport(m.kind, har, har.log.entries.map(summarize))
    return { ...report, sections: report.sections.map(s => ({ ...s, rows: s.rows.map(row => row.map(c => typeof c === 'string' && m.kind !== 'security' ? redact(c) : c)) })) }
  }
  const audit = { count: 0 }
  const out = redact(har, audit)
  if (m.slim) for (const e of out.log.entries) {
    const c = e.response.content
    if (c?.text && (c.text.length > 262144 || /image|font|css|javascript|audio|video/.test(c.mimeType ?? ''))) delete c.text
  }
  return { json: JSON.stringify(out, null, 2), count: audit.count }
}
self.onmessage = async (ev: MessageEvent<Req & { id: number }>) => {
  const { id } = ev.data
  try { self.postMessage({ id, data: await handle(ev.data) }) }
  catch (err) { self.postMessage({ id, error: err instanceof Error ? err.message : String(err) }) }
}
