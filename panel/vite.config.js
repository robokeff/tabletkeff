import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const BUILD = String(Date.now())

export default defineConfig({
  plugins: [react(), {
    name: 'tk-version',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `// Tabletkeff panel service worker, build ${BUILD}
const CACHE = 'tk-${BUILD}'
self.addEventListener('install', e => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (u.pathname.endsWith('version.json')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r }).catch(() => caches.match(e.request)))
    return
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r })))
})
` })
    },
  }],
  define: { __BUILD__: JSON.stringify(BUILD) },
  base: '/tabletkeff/',
  build: { chunkSizeWarningLimit: 900 },
})
