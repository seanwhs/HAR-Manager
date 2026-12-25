import type { VirtualItem } from '@tanstack/react-virtual'
import type { Summary } from './lib/types'

export const PHASES = ['Queued', 'DNS', 'Connect', 'TLS', 'Send', 'Waiting', 'Download']
export const HEAD = 30

const fmt = (ms: number) => ms >= 1000 ? `${+(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`
const name = (url: string) => { try { const u = new URL(url); return [u.pathname.split('/').filter(Boolean).slice(-2).join('/') || '/', u.host] } catch { return [url, ''] } }
const niceStep = (raw: number) => { const p = 10 ** Math.floor(Math.log10(raw)); return p * ([1, 2, 5, 10].find(m => m * p >= raw) ?? 10) }

export function Waterfall({ rows, items, height, sel, zoom, onSelect }: { rows: Summary[]; items: VirtualItem[]; height: number; sel: number; zoom: number; onSelect: (i: number) => void }) {
  let first = Infinity, last = 0
  for (const r of rows) { if (r.start) first = Math.min(first, r.start); last = Math.max(last, (r.start || 0) + r.time) }
  if (!Number.isFinite(first)) first = 0
  if (!rows.length) return <p className="p-4">No requests match this filter.</p>
  const span = Math.max(1, last - (last > first ? first : 0)) * 1.1 // spare room for the last duration label
  const step = niceStep(span / (6 * zoom))
  const ticks = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step)
  const at = (ms: number) => `${(ms / span) * 100}%`

  return (
    <div className="wf" style={{ width: `${zoom * 100}%` }}>
      <div className="wf-head" style={{ height: HEAD }}>
        <div className="wf-name">Request</div>
        <div className="wf-track">{ticks.map(t => <span key={t} className="wf-tick" style={{ left: at(t) }}>{fmt(t)}</span>)}</div>
      </div>
      <div className="relative" style={{ height }}>
        <div className="wf-grid" aria-hidden><div className="wf-name" /><div className="wf-track">{ticks.map(t => <i key={t} style={{ left: at(t) }} />)}</div></div>
        {items.map(v => {
          const r = rows[v.index]; if (!r) return null
          const [path, host] = name(r.url), offset = r.start ? r.start - first : 0, failed = r.flags.includes('failed')
          const sum = r.phases.reduce((a, b) => a + b, 0)
          const tip = [r.url, `Starts at ${fmt(offset)}, takes ${fmt(r.time)}`, ...r.phases.map((p, i) => p > 0 ? `${PHASES[i]}: ${fmt(p)}` : '').filter(Boolean)].join('\n')
          const end = (offset + r.time) / span
          return (
            <div key={r.i} title={tip} onClick={() => onSelect(r.i)} className={`wf-row ${r.i === sel ? 'is-sel' : ''}`} style={{ top: v.start - HEAD }}>
              <div className="wf-name">
                <span className={`w-7 shrink-0 ${failed ? 'text-rose-400 font-semibold' : 'text-emerald-400'}`}>{r.status}</span>
                <button className="min-w-0 truncate text-left !border-0 !p-0">{path} <small className="opacity-50">{host}</small></button>
              </div>
              <div className="wf-track">
                <span className={`wf-bar ${failed ? 'is-failed' : ''}`} style={{ left: at(offset), width: at(r.time) }}>
                  {sum > 0 && r.phases.map((p, i) => p > 0 && <i key={i} style={{ width: `${(p / sum) * 100}%`, background: `var(--p${i})` }} />)}
                </span>
                <span className="wf-time" style={end > 0.88 ? { right: `calc(100% - ${at(offset)} + 6px)` } : { left: `calc(${at(offset + r.time)} + 6px)` }}>{fmt(r.time)}</span>
              </div>
            </div>)
        })}
      </div>
    </div>
  )
}

export const Legend = () => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
    {PHASES.map((p, i) => <li key={p} className="flex items-center gap-1.5"><i className="w-3 h-2 rounded-sm" style={{ background: `var(--p${i})` }} />{p}</li>)}
  </ul>
)
