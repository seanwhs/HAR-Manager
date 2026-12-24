import { useState } from 'react'

const bars = [['DNS', 0, 12, 'bg-teal-400'], ['Connect', 12, 18, 'bg-orange-400'], ['TLS', 30, 16, 'bg-violet-400'], ['Waiting', 46, 38, 'bg-emerald-400'], ['Receive', 84, 16, 'bg-sky-400']] as const

function Demo() {
  const [hidden, setHidden] = useState(true)
  const secret = (s: string) => <span className={`rounded-sm px-1 ${hidden ? 'bg-black text-black select-none' : 'bg-rose-950 text-rose-200'}`}>{hidden ? '████████████' : s}</span>
  return (
    <figure className="bg-slate-900 rounded-2xl p-5 flex flex-col gap-4 min-w-0">
      <div className="font-mono text-xs leading-7 break-all">
        <div>GET /account?token={secret('demo-4f9a1c')}</div>
        <div>Authorization: Bearer {secret('demo-not-real')}</div>
        <div>"email": {secret('sam@example.com')}</div>
      </div>
      <div aria-label="Example request timing">
        {bars.map(([name, left, width, color]) => (
          <div key={name} className="flex items-center gap-2 h-5 text-xs">
            <span className="w-14">{name}</span>
            <span className="flex-1 relative h-2"><span className={`absolute h-2 rounded-full ${color}`} style={{ left: `${left}%`, width: `${width}%` }} /></span>
          </div>))}
      </div>
      <button onClick={() => setHidden(!hidden)}>{hidden ? 'Show what was hidden' : 'Redact it again'}</button>
    </figure>
  )
}

const lessons: { title: string; intro: string; points: string[] }[] = [
  { title: 'What is a HAR file?', intro: 'HAR (HTTP Archive) is a JSON record of the requests your browser made and the responses it got back.', points: [
    'Each entry holds one request: URL, method, headers, status and body details.', 'Timings show where the time went, such as DNS, connecting, waiting and receiving.',
    'It is plain text. It can contain passwords, cookies, tokens and personal data.'] },
  { title: 'When should you capture one?', intro: 'Capture a HAR when a problem happens between the browser and a server.', points: [
    'A page or button fails, or a support team asks for evidence.', 'Something is slow and you need to know which request is responsible.',
    'Sign-in loops, redirects or CORS errors need tracing.', 'It will not explain layout bugs or server internals. Use screenshots or server logs for those.'] },
  { title: 'How to capture one', intro: 'Open the developer tools before you reproduce the problem.', points: [
    'Chrome and Edge: open the Network tab, tick Preserve log, reproduce the problem, then use the Export HAR (download) icon.',
    'Chrome’s default export leaves out cookies and authorization headers. Include sensitive data only if someone truly needs it.',
    'Firefox: in the Network tab, reproduce the problem, open the gear menu and choose Save All As HAR.',
    'Safari: in Settings, Advanced, turn on features for web developers. Open Web Inspector, Network, reproduce, then Export.'] },
  { title: 'How to read one', intro: 'Start with failures, then look at time.', points: [
    'Status 4xx means the request was rejected, 5xx means the server failed, and 0 usually means it was blocked or cancelled.',
    'A long wait points to a slow server or network round trip.', 'A long receive points to a large response or a slow connection.',
    'In this tool, pick Failed or Slow from the menu, then select a row to see the details.'] },
  { title: 'How to share one safely', intro: 'Treat an unredacted HAR like a password.', points: [
    'Use a demo account where you can.', 'Download the redacted HAR, then search it for names, IDs and tokens you recognise.',
    'Send it only through a private channel.', 'If a real secret was shared, sign out of the session or rotate the key.'] },
]

export function Learn({ n }: { n: number }) {
  const at = Math.min(lessons.length, Math.max(1, n || 1)) - 1, l = lessons[at]
  return (
    <div className="w-full max-w-5xl mx-auto py-8 grid md:grid-cols-[16rem_1fr] gap-10">
      <nav aria-label="Tutorial parts" className="flex flex-col gap-1">
        {lessons.map((x, i) => <a key={x.title} href={`#/learn/${i + 1}`} aria-current={i === at ? 'page' : undefined}
          className={`rounded-md px-3 py-2 ${i === at ? 'bg-amber-300 text-slate-950 font-semibold' : 'hover:bg-slate-900'}`}>{i + 1}. {x.title}</a>)}
      </nav>
      <article className="max-w-prose">
        <h1 className="text-4xl font-bold mb-4">{l.title}</h1>
        <p className="text-lg mb-6">{l.intro}</p>
        <ul className="list-disc pl-5 space-y-3 text-base leading-relaxed">{l.points.map(p => <li key={p}>{p}</li>)}</ul>
        <div className="flex justify-between mt-10">
          {at > 0 ? <a className="btn" href={`#/learn/${at}`}>Previous part</a> : <span />}
          <a className="btn primary" href={at < lessons.length - 1 ? `#/learn/${at + 2}` : '#/'}>{at < lessons.length - 1 ? 'Next part' : 'Open your HAR file'}</a>
        </div>
      </article>
    </div>
  )
}

export function Home({ load, demo }: { load: (s: File | string) => void; demo: () => void }) {
  return (
    <div className="w-full max-w-5xl mx-auto py-10 flex flex-col gap-14">
      <section className="grid md:grid-cols-2 gap-10 items-center">
        <div className="flex flex-col gap-5">
          <h1 className="text-5xl font-extrabold leading-tight">Debug the traffic. Keep the secrets.</h1>
          <p className="text-lg">HAR Tool helps you find failed and slow requests in a browser capture, and hide tokens, cookies and personal data before you share it. Your file never leaves your browser.</p>
          <div className="flex flex-wrap gap-3">
            <label className="btn primary">Open a HAR file<input type="file" accept=".har,.gz,.json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) load(f) }} /></label>
            <button onClick={demo}>Try the demo</button>
          </div>
        </div>
        <Demo />
      </section>
      <textarea aria-label="Paste HAR JSON" rows={4} className="border-dashed" placeholder="Or drop a .har file anywhere on this page, or paste HAR JSON here" onPaste={e => { e.preventDefault(); load(e.clipboardData.getData('text')) }} />
      <section>
        <h2 className="text-2xl font-bold mb-3">New to HAR files?</h2>
        <ol className="divide-y divide-slate-800">
          {lessons.map((l, i) => <li key={l.title}><a href={`#/learn/${i + 1}`} className="flex gap-4 py-3 hover:text-amber-300"><span className="w-4">{i + 1}</span><span className="font-semibold w-56">{l.title}</span><span className="flex-1 hidden sm:block">{l.intro}</span></a></li>)}
        </ol>
      </section>
    </div>
  )
}
