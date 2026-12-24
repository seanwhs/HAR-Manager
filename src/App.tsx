import { useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Entry, Req, Summary } from './lib/types'

const worker = new Worker(new URL('./workers/har.worker.ts', import.meta.url), { type: 'module' })
let seq = 0
const pending = new Map<number, { ok: (d: any) => void; no: (e: Error) => void }>()
worker.onmessage = ({ data }) => { const p = pending.get(data.id); pending.delete(data.id); data.error ? p?.no(new Error(data.error)) : p?.ok(data.data) }
const call = <T,>(m: Req) => new Promise<T>((ok, no) => { pending.set(++seq, { ok, no }); worker.postMessage({ ...m, id: seq }) })

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
const curl = (e: Entry) => ['curl', q(e.request.url), '-X', q(e.request.method),
  ...(e.request.headers ?? []).filter(h => !h.name.startsWith(':')).flatMap(h => ['-H', q(`${h.name}: ${h.value}`)]),
  ...(e.request.postData?.text ? ['--data-raw', q(e.request.postData.text)] : [])].join(' ')

const sample = JSON.stringify({ log: { version: '1.2', creator: { name: 'demo', version: '1' }, entries: Array.from({ length: 40 }, (_, i) => ({
  startedDateTime: new Date(1.7e12 + i * 300).toISOString(), time: 80 + (i % 7) * 260,
  request: { method: i % 4 ? 'GET' : 'POST', url: `https://api.example.com/items/${i}?token=demo-value`, headers: [{ name: 'Authorization', value: 'Bearer demo-not-real' }] },
  response: { status: i % 9 === 8 ? 500 : 200, headers: [], content: { size: 900 + i * 4000, mimeType: 'application/json', text: '{"email":"demo@example.com"}' } },
  timings: { send: 1, wait: 40 + (i % 7) * 250, receive: 9 },
})) } })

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
  const shown = rows.filter(r => r.url.toLowerCase().includes(filter.toLowerCase()) && (!only || (only === 'flagged' ? r.flags.length > 0 : r.flags.includes(only))))
  const virt = useVirtualizer({ count: shown.length, getScrollElement: () => scroll.current, estimateSize: () => 32, overscan: 15 })

  const load = async (source: File | string) => {
    setMsg('Reading and checking the file…'); setRows([]); setSel(-1)
    try { setRows(await call<Summary[]>({ type: 'load', source })); setMsg('') } catch (e) { setMsg((e as Error).message) }
  }
  useEffect(() => {
    let live = true
    setDetail(null)
    if (sel >= 0) call<Entry>({ type: 'detail', i: sel, redacted }).then(d => live && setDetail(d))
    return () => { live = false }
  }, [sel, redacted, rows])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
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
  const download = async () => {
    const { json, count } = await call<{ json: string; count: number }>({ type: 'export', slim })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = 'sanitized.har'; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setMsg(`Downloaded with ${count} redactions. Review the file before sharing it.`)
  }

  return (
    <main className="p-4 flex flex-col gap-3 h-screen" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(f) }}>
      <header className="flex flex-wrap gap-2 items-center">
        <h1 className="text-lg font-semibold mr-auto">HAR Tool</h1>
        <label className="btn">Open HAR<input type="file" accept=".har,.gz,.json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = '' }} /></label>
        <button onClick={() => load(sample)}>Load demo</button>
        <label><input type="checkbox" checked={slim} onChange={e => setSlim(e.target.checked)} /> Strip static and large bodies</label>
        <button disabled={!rows.length} onClick={download}>Download redacted HAR</button>
      </header>
      {msg && <p role="status">{msg}</p>}
      {!rows.length ? (
        <section className="m-auto w-full max-w-xl flex flex-col gap-2">
          <p>Drop a .har or .har.gz file here, or paste HAR JSON. Files stay in your browser.</p>
          <textarea aria-label="Paste HAR JSON" rows={8} onPaste={e => { e.preventDefault(); load(e.clipboardData.getData('text')) }} />
        </section>
      ) : (<>
        <div className="flex gap-2">
          <input ref={search} type="search" aria-label="Filter by URL" placeholder="Filter by URL ( / )" className="flex-1" value={filter} onChange={e => setFilter(e.target.value)} />
          <select aria-label="Show" value={only} onChange={e => setOnly(e.target.value)}>
            <option value="">All requests</option><option value="flagged">Any warning</option><option value="failed">Failed</option><option value="slow">Slow</option><option value="uncompressed">Uncompressed</option>
          </select>
          <span>{shown.length} of {rows.length}</span>
        </div>
        <div className="flex flex-col lg:flex-row gap-3 flex-1 min-h-0">
          <div ref={scroll} className="flex-1 overflow-auto border border-slate-800 min-h-0">
            <div className="relative" style={{ height: virt.getTotalSize() }}>
              {virt.getVirtualItems().map(v => { const r = shown[v.index]; return (
                <div key={r.i} onClick={() => setSel(r.i)} style={{ transform: `translateY(${v.start}px)` }}
                  className={`absolute inset-x-0 h-8 flex gap-3 items-center px-2 cursor-pointer ${r.i === sel ? 'bg-sky-900' : 'hover:bg-slate-900'}`}>
                  <span className={`w-8 ${r.flags.includes('failed') ? 'text-rose-400' : 'text-emerald-400'}`}>{r.status}</span>
                  <span className="w-14">{r.method}</span>
                  <button className="flex-1 min-w-0 truncate text-left !border-0 !p-0">{r.url}</button>
                  <span className="text-amber-300 truncate">{r.flags.join(', ')}</span>
                  <span className="w-20 text-right">{(r.size / 1024).toFixed(1)} KB</span>
                  <span className="w-20 text-right">{Math.round(r.time)} ms</span>
                </div>) })}
            </div>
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
