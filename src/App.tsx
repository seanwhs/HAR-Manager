import { useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Home, Learn } from './Home'
import { Reports } from './Reports'
import { Waterfall, Legend, HEAD } from './Waterfall'
import type { Report } from './lib/reports'
import type { Entry, Req, Summary } from './lib/types'

const worker = new Worker(new URL('./workers/har.worker.ts', import.meta.url), { type: 'module' })
let seq = 0
const pending = new Map<number, { ok: (d: any) => void; no: (e: Error) => void }>()
worker.onmessage = ({ data }) => { const p = pending.get(data.id); pending.delete(data.id); data.error ? p?.no(new Error(data.error)) : p?.ok(data.data) }
worker.onerror = () => { pending.forEach(p => p.no(new Error('The file reader stopped unexpectedly. Reload the page; the file may be too large.'))); pending.clear() }
const call = <T,>(m: Req) => new Promise<T>((ok, no) => { pending.set(++seq, { ok, no }); worker.postMessage({ ...m, id: seq }) })

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
const curl = (e: Entry) => ['curl', q(e.request.url), '-X', q(e.request.method),
  ...(e.request.headers ?? []).filter(h => !h.name.startsWith(':')).flatMap(h => ['-H', q(`${h.name}: ${h.value}`)]),
  ...(e.request.postData?.text ? ['--data-raw', q(e.request.postData.text)] : [])].join(' ')

// Demo page load: a document, then bursts of parallel assets and API calls.
const sample = JSON.stringify({ log: { version: '1.2', creator: { name: 'demo', version: '1' }, entries: Array.from({ length: 40 }, (_, i) => {
  const offset = i === 0 ? 0 : i < 9 ? 420 + (i % 4) * 35 : i < 22 ? 900 + (i - 9) * 70 : 1900 + (i - 22) * 130
  const fresh = i === 0 || i === 1 || i === 9
  const timings = { blocked: i % 6 === 5 ? 110 : 4, dns: fresh ? 45 : -1, connect: fresh ? 120 : -1, ssl: fresh ? 70 : -1, send: 2, wait: i === 17 ? 1700 : 50 + (i % 7) * 75, receive: 15 + (i % 5) * 45 }
  return {
    startedDateTime: new Date(1.7e12 + offset).toISOString(), time: Object.entries(timings).reduce((t, [k, v]) => k === 'ssl' || v < 0 ? t : t + v, 0),
    request: { method: i % 4 ? 'GET' : 'POST', url: `https://api.example.com/items/${i}?token=demo-value`, headers: [{ name: 'Authorization', value: 'Bearer demo-not-real' }] },
    response: { status: i % 9 === 8 ? 500 : 200, headers: [], content: { size: 900 + i * 4000, mimeType: 'application/json', text: '{"email":"demo@example.com"}' } },
    timings,
  }
}) } })

export function App() {
  const [rows, setRows] = useState<Summary[]>([])
  const [filter, setFilter] = useState('')
  const [only, setOnly] = useState('')
  const [sel, setSel] = useState(-1)
  const [detail, setDetail] = useState<Entry | null>(null)
  const [redacted, setRedacted] = useState(true)
  const [slim, setSlim] = useState(true)
  const [msg, setMsg] = useState('')
  const scroll = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<'waterfall' | 'list'>('waterfall')
  const [zoom, setZoom] = useState(1)
  const wf = view === 'waterfall'
  const matched = rows.filter(r => r.url.toLowerCase().includes(filter.toLowerCase()) && (!only || (only === 'flagged' ? r.flags.length > 0 : r.flags.includes(only))))
  const shown = wf ? [...matched].sort((x, y) => x.start - y.start) : matched
  const [hash, setHash] = useState(location.hash)
  useEffect(() => { const on = () => { setHash(location.hash); scrollTo(0, 0) }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on) }, [])
  const page = hash.startsWith('#/learn') ? 'learn' : hash === '#/reports' && rows.length ? 'reports' : hash === '#/inspect' && rows.length ? 'inspect' : 'home'
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'dark')
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next; setTheme(next)
    try { localStorage.setItem('theme', next) } catch { /* storage blocked */ }
  }
  const virt = useVirtualizer({ count: shown.length, getScrollElement: () => scroll.current, estimateSize: () => 32, overscan: 15, scrollMargin: wf ? HEAD : 0, scrollPaddingStart: wf ? HEAD : 0 })

  const [bad, setBad] = useState(false)
  const load = async (source: File | string) => {
    const label = typeof source === 'string' ? 'the HAR data' : `“${source.name}”`
    setBad(false); setMsg(`Received ${label}. Reading and checking it…`)
    try {
      const next = await call<Summary[]>({ type: 'load', source })
      setRows(next); setSel(-1); setFilter(''); setOnly('')
      setMsg(`Loaded ${label}: ${next.length} requests.`); location.hash = '#/inspect'
    } catch (e) { setBad(true); setMsg(`Could not open ${label}. ${(e as Error).message}`) }
  }
  useEffect(() => {
    let live = true
    setDetail(null)
    if (sel >= 0) call<Entry>({ type: 'detail', i: sel, redacted }).then(d => live && setDetail(d))
    return () => { live = false }
  }, [sel, redacted, rows])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (page !== 'inspect') return
      if (e.key === 'Escape') return setSel(-1)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === '/') { e.preventDefault(); search.current?.focus() }
      const step = e.key === 'j' || e.key === 'ArrowDown' ? 1 : e.key === 'k' || e.key === 'ArrowUp' ? -1 : 0
      if (!step || !shown.length) return
      e.preventDefault()
      const at = Math.min(shown.length - 1, Math.max(0, shown.findIndex(r => r.i === sel) + step))
      setSel(shown[at].i); virt.scrollToIndex(at)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    const over = (e: DragEvent) => { e.preventDefault(); setDragging(true) }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false) }
    const drop = (e: DragEvent) => {
      e.preventDefault(); setDragging(false)
      const f = e.dataTransfer?.files[0]
      if (f) load(f)
      else { setBad(true); setMsg('No file was received. Save the HAR file to a folder and drag it from there, or use Open a HAR file.') }
    }
    const events = [['dragenter', over], ['dragover', over], ['dragleave', leave], ['drop', drop]] as const
    events.forEach(([n, h]) => addEventListener(n, h, true))
    return () => events.forEach(([n, h]) => removeEventListener(n, h, true))
  }, [])
  // The mouse does not move during a file drag, so movement means the drag ended without a drop.
  useEffect(() => {
    if (!dragging) return
    const stop = () => { setDragging(false); setBad(true); setMsg('The drag ended, but the browser did not deliver a file. Please use Open a HAR file.') }
    addEventListener('mousemove', stop)
    return () => removeEventListener('mousemove', stop)
  }, [dragging])
  const download = async () => {
    const { json, count } = await call<{ json: string; count: number }>({ type: 'export', slim })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = 'sanitized.har'; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setBad(false); setMsg(`Downloaded with ${count} redactions. Review the file before sharing it.`)
  }

  return (
    <main className={`p-4 flex flex-col gap-3 ${page === 'inspect' ? 'h-screen' : 'min-h-screen'}`}>
      {dragging && <div className="fixed inset-2 z-50 pointer-events-none grid place-items-center rounded-2xl border-2 border-dashed border-amber-300 bg-slate-950/90 text-2xl font-bold">Drop to open your HAR file</div>}
      <header className="flex flex-wrap gap-3 items-center border-b border-slate-800 pb-3">
        <a href="#/" className="mr-auto flex items-center gap-2 font-display text-xl font-extrabold"><span aria-hidden className="w-7 h-7 rounded-md bg-amber-300 flex flex-col justify-center gap-1 px-1.5"><i className="h-1 bg-[#101426] w-full" /><i className="h-1 bg-[#101426] w-2/3" /></span>HAR Tool</a>
        <a href="#/learn/1" className="hover:text-(--warn)">Tutorial</a>
        {rows.length > 0 && <a href="#/reports" className="btn">Reports</a>}
        <button onClick={toggleTheme}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
        {rows.length > 0 && page !== 'inspect' && <a href="#/inspect" className="btn">Back to your requests</a>}
        {page === 'inspect' && (<>
          <label><input type="checkbox" checked={slim} onChange={e => setSlim(e.target.checked)} /> Strip static and large bodies</label>
          <button className="primary" onClick={download}>Download redacted HAR</button>
        </>)}
      </header>
      {msg && (
        <div role="status" className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-max max-w-[92vw] flex items-center gap-3 rounded-lg border-2 bg-slate-900 px-4 py-3 text-base shadow-2xl ${bad ? 'border-rose-400' : 'border-emerald-400'}`}>
          <span><b>{bad ? '✕ ' : '✓ '}</b>{msg}</span>
          <button onClick={() => setMsg('')}>Dismiss</button>
        </div>)}
      {page === 'reports' ? <Reports key={rows.length} get={kind => call<Report>({ type: 'report', kind })} /> : page === 'learn' ? <Learn n={Number(hash.split('/')[2])} /> : page === 'home' ? <Home load={load} demo={() => load(sample)} /> : (<>
        <div className="flex gap-2">
          <input ref={search} type="search" aria-label="Filter by URL" placeholder="Filter by URL ( / )" className="flex-1" value={filter} onChange={e => setFilter(e.target.value)} />
          <select aria-label="Show" value={only} onChange={e => setOnly(e.target.value)}>
            <option value="">All requests</option><option value="flagged">Any warning</option><option value="failed">Failed</option><option value="slow">Slow</option><option value="uncompressed">Uncompressed</option>
          </select>
          <span className="self-center">{shown.length} of {rows.length}</span>
          <div className="flex gap-1" role="group" aria-label="View">
            {(['waterfall', 'list'] as const).map(v => <button key={v} aria-pressed={view === v} className={view === v ? 'bg-slate-800' : ''} onClick={() => setView(v)}>{v === 'list' ? 'List' : 'Waterfall'}</button>)}
          </div>
        </div>
        {wf && (<div className="flex flex-wrap gap-3 items-center justify-between">
          <Legend />
          <label className="text-xs">Zoom <select value={zoom} onChange={e => setZoom(Number(e.target.value))}>{[1, 2, 4, 8].map(z => <option key={z} value={z}>{z}×</option>)}</select></label>
        </div>)}
        <div className="flex flex-col lg:flex-row gap-3 flex-1 min-h-0">
          <div ref={scroll} className="flex-1 overflow-auto border border-slate-800 min-h-0">
            {wf ? <Waterfall rows={shown} items={virt.getVirtualItems()} height={virt.getTotalSize()} sel={sel} zoom={zoom} onSelect={setSel} /> : <div className="relative" style={{ height: virt.getTotalSize() }}>
              {virt.getVirtualItems().map(v => { const r = shown[v.index]; return (
                <div key={r.i} onClick={() => setSel(r.i)} style={{ transform: `translateY(${v.start}px)` }}
                  className={`absolute inset-x-0 h-8 flex gap-3 items-center px-2 cursor-pointer ${r.i === sel ? 'bg-sky-900' : 'hover:bg-slate-900'}`}>
                  <span className={`w-8 ${r.flags.includes('failed') ? 'text-rose-400' : 'text-emerald-400'}`}>{r.status}</span>
                  <span className="w-14">{r.method}</span>
                  <button className="flex-1 min-w-0 truncate text-left !border-0 !p-0">{r.url}</button>
                  <span className="text-(--warn) truncate">{r.flags.join(', ')}</span>
                  <span className="w-20 text-right">{(r.size / 1024).toFixed(1)} KB</span>
                  <span className="w-20 text-right">{Math.round(r.time)} ms</span>
                </div>) })}
            </div>}
          </div>
          {detail && (
            <aside className="lg:w-2/5 overflow-auto max-h-[50vh] lg:max-h-none flex flex-col gap-2">
              <div className="flex flex-wrap gap-2 items-center">
                <label className="mr-auto"><input type="checkbox" checked={redacted} onChange={e => setRedacted(e.target.checked)} /> Redacted view</label>
                <button onClick={() => navigator.clipboard.writeText(curl(detail))}>Copy as curl</button>
                <button onClick={() => setSel(-1)}>Close</button>
              </div>
              <p>{Object.entries(detail.timings ?? {}).filter(([, v]) => v >= 0).map(([k, v]) => `${k} ${Math.round(v)} ms`).join(', ')}</p>
              <pre className="text-xs whitespace-pre-wrap break-all">{JSON.stringify(detail, null, 2)}</pre>
            </aside>)}
        </div>
      </>)}
    </main>
  )
}
