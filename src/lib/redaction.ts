export const MASK = '[REDACTED]'
const norm = (s: string) => s.toLowerCase().replace(/[-_]/g, '')
const HEADERS = 'authorization proxy-authorization cookie set-cookie x-api-key x-auth-token x-csrf-token x-xsrf-token x-session-id x-amz-security-token'
const PARAMS = 'token access_token refresh_token id_token api_key apikey key secret client_secret sig signature x-amz-signature x-amz-security-token x-amz-credential password code state nonce session'
const BODY = 'password passwd secret client_secret token access_token refresh_token id_token api_key apikey authorization credential credentials session_id email phone ssn credit_card card_number iban address dob pan tax_id'
const sensitiveNames = new Set(`${HEADERS} ${PARAMS} ${BODY}`.split(' ').map(norm))
const bodyKeys = new Set(BODY.split(' ').map(norm))
const paramRe = new RegExp(`((?:^|[?&#;])(?:${[...new Set(`${PARAMS} ${BODY}`.split(' '))].join('|')})=)[^&#;\\s"'<>]+`, 'gi')
const PATTERNS = [
  /eyJ[\w-]+\.[\w-]+\.[\w-]*/g,
  /\bBearer\s+[\w.~+/=-]+/gi,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|[sr]k_(?:live|test)_\w{10,}|xox[abprs]-[\w-]{10,})/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/g,
]
const luhn = (s: string) => [...s.replace(/\D/g, '')].reverse().reduce((t, c, i) => { const n = +c * (i % 2 ? 2 : 1); return t + (n > 9 ? n - 9 : n) }, 0) % 10 === 0

export interface Audit { count: number; found?: Map<string, number> }

/** Returns a redacted copy of any HAR fragment. */
export function redact<T>(input: T, audit: Audit = { count: 0 }): T {
  const hit = (rule: string, path: string) => {
    audit.count++
    if (audit.found) {
      const key = `${PATTERNS.reduce((p, re) => p.replace(re, MASK), path)}\n${rule}`
      audit.found.set(key, (audit.found.get(key) ?? 0) + 1)
    }
    return MASK
  }
  const text = (s: string, path: string): string => {
    if (/^\s*[[{]/.test(s)) { try { return JSON.stringify(walk(JSON.parse(s), '', path)) } catch { /* not JSON */ } }
    let out = s.replace(paramRe, (_m, p: string) => p + hit('URL or form parameter', path))
    PATTERNS.forEach((re, i) => { out = out.replace(re, () => hit(['JWT', 'Bearer token', 'AWS key', 'Service token', 'Private key', 'Email'][i], path)) })
    return out.replace(/\b(?:\d[ -]?){12,18}\d\b/g, m => (luhn(m) ? hit('Card number', path) : m))
  }
  const walk = (v: unknown, parent = '', path = ''): unknown => {
    if (typeof v === 'string') return text(v, path)
    if (Array.isArray(v)) return v.map(x => walk(x, parent, `${path}[]`))
    if (!v || typeof v !== 'object') return v
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(o)) out[k] = bodyKeys.has(norm(k)) && x !== null && x !== '' ? hit('Sensitive field', `${path}.${k}`) : walk(x, k, `${path}.${k}`)
    if (typeof o.value === 'string' && (parent === 'cookies' || (typeof o.name === 'string' && sensitiveNames.has(norm(o.name))))) out.value = hit(parent === 'cookies' ? 'Cookie' : `Sensitive name: ${norm(String(o.name))}`, path)
    // Encoded and multipart bodies cannot be scanned reliably, so they are removed.
    if (o.encoding === 'base64') { out.text = hit('Encoded body removed', path); delete out.encoding }
    if (/multipart/i.test(String(o.mimeType ?? ''))) { if (o.text) out.text = hit('Multipart body removed', path); delete out.params }
    return out
  }
  return walk(input) as T
}
