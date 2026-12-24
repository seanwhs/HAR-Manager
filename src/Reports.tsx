import { useEffect, useState } from 'react'
import { render, type Format, type Kind, type Report } from './lib/reports'

const kinds: [Kind, string, string][] = [
  ['summary', 'Incident summary', 'For tickets and managers'], ['performance', 'Performance', 'For developers chasing slowness'],
  ['security', 'Security audit', 'What would be redacted, and where'], ['inventory', 'Request inventory', 'Every request, for spreadsheets'],
]

export function Reports({ get }: { get: (k: Kind) => Promise<Report> }) {
  const [kind, setKind] = useState<Kind>('summary')
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setReport(null); setError('')
    get(kind).then(r => live && setReport(r), e => live && setError(e.message))
    return () => { live = false }
  }, [kind])
  const save = (f: Format) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([render(report!, f)], { type: 'text/plain' })); a.download = `har-${kind}.${f}`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="w-full max-w-6xl mx-auto py-6 flex flex-col gap-5">
      <h1 className="text-3xl font-bold">Reports</h1>
      <div className="grid sm:grid-cols-4 gap-2">
        {kinds.map(([k, name, use]) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)} className={`text-left ${k === kind ? 'primary' : ''}`}><b className="block">{name}</b>{use}</button>)}
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <span>Download as</span>
        {(['html', 'md', 'csv', 'json'] as const).map(f => <button key={f} disabled={!report} onClick={() => save(f)}>{{ html: 'HTML', md: 'Markdown', csv: 'CSV', json: 'JSON' }[f]}</button>)}
      </div>
      <p>Reports use redacted data. Check them before sharing, especially URL paths.</p>
      {error && <p role="alert">{error}</p>}
      {!report && !error && <p role="status">Building report…</p>}
      {report?.sections.map(s => (
        <section key={s.heading}>
          <h2 className="text-xl font-bold mb-2">{s.heading}</h2>
          {!s.rows.length ? <p>None found.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr>{s.columns.map(c => <th key={c} className="border-b border-slate-700 p-2">{c}</th>)}</tr></thead>
                <tbody>{s.rows.slice(0, 50).map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} className="border-b border-slate-800 p-2 max-w-md break-all">{c}</td>)}</tr>)}</tbody>
              </table>
              {s.rows.length > 50 && <p>Showing 50 of {s.rows.length}. Downloads include all rows.</p>}
            </div>)}
        </section>))}
    </div>
  )
}
