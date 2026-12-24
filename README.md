# HAR Tool
Inspect and redact HAR files entirely in your browser.

Local: `npm ci && npm run dev`. Deploy: push to `main`, with Settings → Pages → Source set to **GitHub Actions**.

Redaction is pattern-based. Secrets in URL paths, unusual field names or free text can survive, so review every export.
The "Redacted view" toggle affects the inspector and Copy as curl; downloads are always redacted.

Not built yet: shadcn/ui, light mode, custom rules and presets, hash masking, regex/body search, facet filters,
HAR diffing, reports and CSV, waterfall graphic, further diagnostics, full in-app docs.
