// One place for all the apps: pick an app, see every profile with a tick where it is already in,
// search the profiles and tick or untick to add or remove it. New apps are added from the store here too.
import React, { useMemo, useState } from 'react'
import { sb } from './supabase.js'
import { AppIcon, playSearch } from './profiles.jsx'

export function AppsCenter({ library = [], profiles = [], groups = [], load, toast }) {
  const apps = library.filter(x => x.kind === 'app')
  const [q, setQ] = useState('')
  const [pq, setPq] = useState('')
  const [sel, setSel] = useState(apps[0]?.package || '')
  const [busy, setBusy] = useState('')
  const [sq, setSq] = useState('')
  const [res, setRes] = useState(null)
  const app = apps.find(a => a.package === sel)
  const count = pkg => profiles.filter(p => (p.apps || []).some(a => a.package === pkg)).length
  const groupsOf = id => groups.filter(g => g.profile_id === id).map(g => g.name)
  const list = useMemo(() => apps.filter(a => !q || `${a.title} ${a.package}`.toLowerCase().includes(q.toLowerCase())), [library, q])
  const profs = profiles.filter(p => !pq || `${p.name} ${groupsOf(p.id).join(' ')}`.toLowerCase().includes(pq.toLowerCase()))
  const has = p => (p.apps || []).some(a => a.package === sel)

  async function setIn(p, on) {
    if (!app) return
    setBusy(p.id)
    const entry = { name: app.title, package: app.package, apk_url: app.apk_url || '', version_code: app.version_code || 0, icon_url: app.icon_url || '', source: app.source || (app.apk_url ? 'apk' : 'play') }
    const apps2 = on ? [...(p.apps || []).filter(a => a.package !== app.package), entry] : (p.apps || []).filter(a => a.package !== app.package)
    const { error } = await sb.from('profiles').update({ apps: apps2, updated_at: new Date().toISOString() }).eq('id', p.id)
    setBusy('')
    if (error) return toast(error.message)
    await sb.from('audit_log').insert({ action: on ? 'app_assign' : 'app_unassign', details: { app: app.package, profile: p.name } })
    toast(on ? `"${app.title}" נוסף ל${p.name}` : `"${app.title}" הוסר מ${p.name}`); load()
  }
  async function all(on) {
    const targets = profs.filter(p => has(p) !== on)
    if (!targets.length || !confirm(`${on ? 'להוסיף' : 'להסיר'} את "${app.title}" ${on ? 'ל' : 'מ'}-${targets.length} פרופילים?`)) return
    for (const p of targets) await setIn(p, on)
  }
  async function search() {
    if (!sq.trim()) return
    setBusy('search'); setRes(null)
    try { const m = sq.match(/id=([A-Za-z0-9_.]+)/); setRes(await playSearch(m ? { pkg: m[1] } : /^[a-z][\w]*(\.[\w]+)+$/i.test(sq.trim()) ? { pkg: sq.trim() } : { q: sq })) }
    catch (e) { toast('החיפוש נכשל: ' + e.message) }
    setBusy('')
  }
  async function addApp(r) {
    const { error } = await sb.from('library').insert({ kind: 'app', title: r.title, package: r.package, icon_url: r.icon_url, developer: r.developer, source: 'play' })
    if (error) return toast(error.message)
    toast('נוסף למאגר'); setSel(r.package); load()
  }

  return (
    <div className="card">
      <div className="toolbar"><h2 style={{ margin: 0 }}>📱 אפליקציות</h2><span className="muted">בוחרים אפליקציה, ומסמנים באילו פרופילים היא תהיה</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px,1fr) 2fr', gap: 16, alignItems: 'start' }}>
        <div>
          <input className="search" placeholder={`🔍 חיפוש ב-${apps.length} אפליקציות…`} value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%' }} />
          <div style={{ maxHeight: '62vh', overflow: 'auto', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {list.map(a => <div key={a.id} className={`appcard pick ${a.package === sel ? 'on' : ''}`} onClick={() => setSel(a.package)} style={{ cursor: 'pointer' }}>
              <AppIcon src={a.icon_url} />
              <div className="lmain"><b>{a.title}</b><span className="muted" dir="ltr">{a.package}</span></div>
              <span className="pill p-open">{count(a.package)} פרופילים</span>
            </div>)}
            {!list.length && <p className="muted">אין אפליקציות. מוסיפים למטה מהחנות.</p>}
          </div>
          <details className="playbox" style={{ marginTop: 12 }} open={!apps.length}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>➕ הוספת אפליקציה חדשה מהחנות</summary>
            <div className="row" style={{ marginTop: 8 }}>
              <input className="search" placeholder="שם, שם חבילה או קישור…" value={sq} onChange={e => setSq(e.target.value)} onKeyDown={e => e.key === 'Enter' && search()} />
              <button onClick={search} disabled={busy === 'search'}>{busy === 'search' ? 'מחפש…' : 'חיפוש'}</button>
            </div>
            {res && (res.length ? res.map(r => <div key={r.package} className="appcard" style={{ marginTop: 6 }}>
              <AppIcon src={r.icon_url} /><div className="lmain"><b>{r.title}</b><span className="muted">{r.developer || r.package}</span></div>
              {apps.some(x => x.package === r.package) ? <span className="pill p-open">✓ במאגר</span> : <button className="green small" onClick={() => addApp(r)}>+ למאגר</button>}
            </div>) : <p className="muted">לא נמצאו תוצאות.</p>)}
          </details>
        </div>
        <div>
          {!app ? <p className="muted">בחרו אפליקציה מהרשימה.</p> : <>
            <div className="row" style={{ gap: 10, marginBottom: 8 }}>
              <AppIcon src={app.icon_url} /><b style={{ fontSize: 18 }}>{app.title}</b>
              <span className="muted">בפרופילים: {count(app.package)} מתוך {profiles.length}</span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <input className="search" placeholder="🔍 חיפוש פרופיל או בית ספר…" value={pq} onChange={e => setPq(e.target.value)} style={{ flex: 1 }} />
              <button className="small" onClick={() => all(true)}>✓ סימון לכל המוצגים</button>
              <button className="ghost small" onClick={() => all(false)}>הסרה מכל המוצגים</button>
            </div>
            <div style={{ maxHeight: '62vh', overflow: 'auto', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {[...profs].sort((a, b) => Number(has(b)) - Number(has(a)) || a.name.localeCompare(b.name, 'he')).map(p => {
                const on = has(p), gs = groupsOf(p.id)
                return <label key={p.id} className="row" style={{ gap: 10, padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 10, background: on ? '#ecfdf5' : '#fff', cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} disabled={busy === p.id} onChange={e => setIn(p, e.target.checked)} />
                  <b>{p.name}</b>{gs.length > 0 && <span className="muted" style={{ fontSize: 13 }}>· {gs.join(', ')}</span>}
                  <span className="spacer" />{busy === p.id && <span className="muted">שומר…</span>}
                </label>
              })}
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}
