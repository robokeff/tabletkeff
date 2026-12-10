// Finds each website's own icon (apple-touch-icon / largest <link rel=icon> / og:image / favicon.ico)
// and stores it in link_icons, so tablet tiles show the picture the site shows in the browser.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const key = (u: string) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'

async function get(url: string, ms = 7000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms)
  try { return await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'he,en' }, redirect: 'follow', signal: c.signal }) }
  finally { clearTimeout(t) }
}
async function isImage(u: string) {
  try { const r = await get(u, 5000); const ct = r.headers.get('content-type') || ''; const ok = r.ok && /image|octet-stream/.test(ct); await r.body?.cancel(); return ok } catch { return false }
}
async function findIcon(pageUrl: string): Promise<string | null> {
  let html = '', base = pageUrl
  try { const r = await get(pageUrl); base = r.url || pageUrl; html = (await r.text()).slice(0, 300_000) } catch { /* fall back to /favicon.ico */ }
  const cands: { u: string; score: number }[] = []
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0]
    const rel = /rel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() || ''
    const href = /href\s*=\s*["']([^"']+)/i.exec(tag)?.[1]
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue
    const sz = /sizes\s*=\s*["']?(\d+)/i.exec(tag)?.[1]
    let score = sz ? +sz : (/apple-touch/.test(rel) ? 180 : 32)
    if (/\.svg(\?|$)/i.test(href)) score = Math.max(score, 150)
    cands.push({ u: href, score })
  }
  const og = /<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)/i.exec(html)?.[1]
    || /<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:image/i.exec(html)?.[1]
  cands.sort((a, b) => b.score - a.score)
  const list = [...cands.map(c => c.u), ...(og ? [og] : []), '/favicon.ico']
  for (const h of list) {
    let abs: string
    try { abs = new URL(h.replace(/&amp;/g, '&'), base).href } catch { continue }
    if (!abs.startsWith('http')) continue
    if (await isImage(abs)) return abs
  }
  return null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } })
    const { data: admin } = await user.rpc('is_admin')
    if (!admin) return json({ error: 'not admin' }, 403)
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const body = await req.json().catch(() => ({}))
    let urls: string[] = (body.urls || []).filter((u: string) => /^https?:\/\//i.test(u))
    const force = !!body.force
    urls = [...new Map(urls.map(u => [key(u), u])).values()].slice(0, 60)
    const { data: have } = await db.from('link_icons').select('url_key,custom,checked_at').in('url_key', urls.map(key))
    const skip = new Set((have || []).filter(h => h.custom || (!force && Date.now() - new Date(h.checked_at).getTime() < 7 * 864e5)).map(h => h.url_key))
    const todo = urls.filter(u => !skip.has(key(u)))
    const found: Record<string, string> = {}
    for (let i = 0; i < todo.length; i += 6) {
      await Promise.all(todo.slice(i, i + 6).map(async u => { const ic = await findIcon(u); if (ic) found[key(u)] = ic }))
    }
    const rows = Object.entries(found).map(([k, icon]) => ({ url_key: k, icon, custom: false, checked_at: new Date().toISOString() }))
    if (rows.length) await db.from('link_icons').upsert(rows)
    return json({ checked: todo.length, found: rows.length, skipped: skip.size })
  } catch (e) { return json({ error: String(e) }, 500) }
})
