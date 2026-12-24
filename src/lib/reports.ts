import { redact, type Audit } from './redaction'
import type { Entry, Summary } from './types'

export type Kind = 'summary' | 'performance' | 'security' | 'inventory'
export type Format = 'html' | 'md' | 'csv' | 'json'
export interface Section { heading: string; columns: string[]; rows: (string | number)[][] }
export interface Report { title: string; sections: Section[] }

const section = (heading: string, columns: string[], rows: Section['rows']): Section => ({ heading, columns, rows })
const ms = (n: number) => Math.round(n)
const pct = (a: number[], p: number) => ms([...a].sort((x, y) => x - y)[Math.max(0, Math.ceil(a.length * p) - 1)] ?? 0)
const host = (u: string) => { try { return new URL(u).host } catch { return 'unknown' } }
const header = (e: Entry, name: string) => e.response.headers?.find(h => h.name.toLowerCase() === name)?.value ?? ''

export function buildReport(kind: Kind, har: { log: { entries: Entry[] } }, rows: Summary[]): Report {
  const entries = har.log.entries, n = rows.length || 1
  const failed = rows.filter(r => r.flags.includes('failed'))
  const slow = rows.filter(r => r.flags.includes('slow'))
  const big = rows.filter(r => r.flags.includes('uncompressed'))
  const slowest = [...rows].sort((a, b) => b.time - a.time).slice(0, 10)
  const list = (heading: string, items: Summary[]) => section(heading, ['Status', 'Method', 'URL', 'Time (ms)', 'Wait (ms)', 'Size (bytes)'],
    items.map(r => [r.status, r.method, r.url, ms(r.time), ms(r.ttfb), r.size]))

  if (kind === 'summary') {
    const score = Math.max(0, ms(100 - (failed.length / n) * 60 - (slow.length / n) * 30 - (big.length / n) * 10))
    const actions = [
      failed.length && `Investigate ${failed.length} failed requests, starting with 5xx responses.`,
      slow.length && `Profile ${slow.length} requests that took over 1 second.`,
      big.length && `Enable compression for ${big.length} large text responses.`,
    ].filter(Boolean) as string[]
    return { title: 'Incident summary', sections: [
      section('Overview', ['Measure', 'Value'], [['Health score (out of 100)', score], ['Requests', rows.length], ['Failed', failed.length], ['Slow (over 1 s)', slow.length], ['Total size (bytes)', rows.reduce((t, r) => t + r.size, 0)]]),
      list('Failed requests (first 20)', failed.slice(0, 20)), list('Slowest requests', slowest),
      section('Next actions', ['Action'], (actions.length ? actions : ['No issues matched the checks.']).map(a => [a])),
    ] }
  }
  if (kind === 'performance') {
    const hosts = new Map<string, Summary[]>()
    for (const r of rows) hosts.set(host(r.url), [...(hosts.get(host(r.url)) ?? []), r])
    const uncached = rows.filter(r => /image|font|css|javascript/.test(entries[r.i].response.content?.mimeType ?? '') && (!header(entries[r.i], 'cache-control') || /no-store/i.test(header(entries[r.i], 'cache-control'))))
    return { title: 'Performance report', sections: [
      section('Latency percentiles (ms)', ['Measure', 'p50', 'p90', 'p95', 'p99'], ([['Total time', rows.map(r => r.time)], ['Waiting (TTFB)', rows.map(r => r.ttfb)]] as const).map(([name, v]) => [name, ...[0.5, 0.9, 0.95, 0.99].map(p => pct([...v], p))])),
      section('By domain', ['Domain', 'Requests', 'Failed', 'p95 time (ms)', 'Size (bytes)'], [...hosts].map(([h, v]) => [h, v.length, v.filter(r => r.flags.includes('failed')).length, pct(v.map(r => r.time), 0.95), v.reduce((t, r) => t + r.size, 0)])),
      list('Slowest requests', slowest), list('Large uncompressed responses', big), list('Static files without caching', uncached),
    ] }
  }
  if (kind === 'security') {
    const audit: Audit = { count: 0, found: new Map() }
    redact(har, audit)
    return { title: 'Security audit', sections: [
      section('Sensitive values found (values are never listed)', ['Location', 'Rule', 'Count'], [...audit.found!].map(([k, c]) => [...k.split('\n'), c])),
      section('Insecure requests (plain HTTP)', ['URL'], rows.filter(r => r.url.startsWith('http://')).map(r => [r.url])),
    ] }
  }
  return { title: 'Request inventory', sections: [section('All requests', ['Index', 'Started', 'Status', 'Method', 'URL', 'Type', 'Time (ms)', 'Wait (ms)', 'Size (bytes)', 'Warnings'],
    rows.map(r => [r.i, (entries[r.i] as Entry & { startedDateTime?: string }).startedDateTime ?? '', r.status, r.method, r.url, entries[r.i].response.content?.mimeType ?? '', ms(r.time), ms(r.ttfb), r.size, r.flags.join('; ')]))] }
}

const html = (v: unknown) => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const md = (v: unknown) => String(v).replace(/[|`<>[\]\r\n]/g, c => encodeURIComponent(c))
// The leading apostrophe stops spreadsheets from running a cell as a formula.
const csv = (v: unknown) => { const s = String(v); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` }

export function render(r: Report, format: Format): string {
  if (format === 'json') return JSON.stringify(r, null, 2)
  if (format === 'csv') return r.sections.map(s => [[s.heading], s.columns, ...s.rows].map(row => row.map(csv).join(',')).join('\r\n')).join('\r\n\r\n')
  if (format === 'md') return `# ${r.title}\n\n` + r.sections.map(s => `## ${s.heading}\n\n` + (s.rows.length ? [s.columns, s.columns.map(() => '---'), ...s.rows].map(row => `| ${row.map(md).join(' | ')} |`).join('\n') : 'None found.')).join('\n\n')
  const cells = (row: unknown[], tag: string) => `<tr>${row.map(c => `<${tag}>${html(c)}</${tag}>`).join('')}</tr>`
  return `<!doctype html><meta charset="utf-8"><title>${html(r.title)}</title><style>body{font:14px system-ui;margin:2rem}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;overflow-wrap:anywhere}</style><h1>${html(r.title)}</h1>`
    + r.sections.map(s => `<h2>${html(s.heading)}</h2>${s.rows.length ? `<table>${cells(s.columns, 'th')}${s.rows.map(x => cells(x, 'td')).join('')}</table>` : '<p>None found.</p>'}`).join('')
}
