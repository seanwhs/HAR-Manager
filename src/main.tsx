import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/instrument-sans'
import './index.css'
try { document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'dark' } catch { /* storage blocked */ }
createRoot(document.getElementById('root')!).render(<App />)
