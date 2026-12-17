// Daily backup of every setting and assignment (tablets ↔ groups, groups ↔ profiles, schools, brands, whitelist…)
// to the private storage bucket "backups". Runs every night from pg_cron (secret header), or from the panel by an admin.
// Keeps 30 days of automatic backups; manual ones stay until deleted in the panel.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-secret' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const TABLES = ['groups', 'profiles', 'profile_order', 'devices', 'brands', 'library', 'contracts', 'school_managers',
  'teachers', 'school_holidays', 'video_groups', 'video_sources', 'videos', 'link_icons', 'automations', 'wa_numbers', 'settings_global']
const DROP: Record<string, string[]> = { devices: ['secret_hash', 'thumb'], settings_global: ['enroll_secret', 'publish_token', 'immersive_token'] }
const KEEP_DAYS = 30

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    // the nightly job sends the secret kept in Vault; backup_cron_ok compares it inside the database
    const given = req.headers.get('x-backup-secret') || ''
    const fromCron = !!given && (await db.rpc('backup_cron_ok', { p: given })).data === true
    if (!fromCron) {
      const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } })
      const { data: admin } = await user.rpc('is_admin')
      if (!admin) return json({ error: 'not admin' }, 403)
    }
    const kind = fromCron ? 'auto' : 'manual'

    const data: Record<string, unknown[]> = {}
    for (const t of TABLES) {
      const rows: Record<string, unknown>[] = []
      for (let from = 0; ; from += 1000) {
        const { data: part, error } = await db.from(t).select('*').range(from, from + 999)
        if (error) throw new Error(`${t}: ${error.message}`)
        rows.push(...part)
        if (part.length < 1000) break
      }
      data[t] = DROP[t] ? rows.map(r => { const x = { ...r }; DROP[t].forEach(k => delete x[k]); return x }) : rows
    }
    const counts = Object.fromEntries(TABLES.map(t => [t, data[t].length]))
    const now = new Date()
    const name = `${kind}/${now.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
    const body = JSON.stringify({ app: 'tabletkeff', kind, made_at: now.toISOString(), counts, data })
    const { error: upErr } = await db.storage.from('backups').upload(name, new Blob([body], { type: 'application/json' }), { upsert: true, contentType: 'application/json' })
    if (upErr) throw new Error(`upload: ${upErr.message}`)

    // keep 30 days of automatic backups
    let removed = 0
    if (kind === 'auto') {
      const { data: files } = await db.storage.from('backups').list('auto', { limit: 1000 })
      const old = (files || []).filter(f => f.created_at && Date.now() - new Date(f.created_at).getTime() > KEEP_DAYS * 86400e3).map(f => `auto/${f.name}`)
      if (old.length) { await db.storage.from('backups').remove(old); removed = old.length }
    }
    await db.from('audit_log').insert({ action: 'backup', details: { kind, file: name, counts, bytes: body.length, removed } })
    return json({ ok: true, file: name, counts, bytes: body.length, removed })
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500)
  }
})
