export interface Header { name: string; value: string }
export interface Entry {
  time?: number
  startedDateTime?: string
  request: { method: string; url: string; headers?: Header[]; postData?: { text?: string; mimeType?: string } }
  response: { status: number; headers?: Header[]; content?: { size?: number; mimeType?: string; text?: string; encoding?: string } }
  timings?: Record<string, number>
}
export interface Summary { i: number; method: string; status: number; url: string; time: number; ttfb: number; size: number; start: number; phases: number[]; flags: string[] }
export type Req =
  | { type: 'load'; source: File | string }
  | { type: 'detail'; i: number; redacted: boolean }
  | { type: 'export'; slim: boolean }
  | { type: 'report'; kind: import('./reports').Kind }
