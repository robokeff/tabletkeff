import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { sb } from './supabase.js'

const ONLINE_MS = 3 * 60 * 1000
const online = d => d.last_seen && Date.now() - new Date(d.last_seen) < ONLINE_MS

function distM(aLat, aLng, bLat, bLng) {
  const R = 6371000, r = x => x * Math.PI / 180
  const dLat = r(bLat - aLat), dLng = r(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// ======================= Alerts =======================
export function computeAlerts(devices = [], groups = [], s) {
  const offH = s?.alert_offline_hours ?? 48
  const bat = s?.alert_battery ?? 15
  const out = []
  for (const d of devices) {
    if (!d.group_id) continue
    const g = groups.find(x => x.id === d.group_id)
    if (!d.last_seen || Date.now() - new Date(d.last_seen) > offH * 3600e3)
      out.push({ d, kind: 'offline', color: 'var(--navy)', text: `לא התחבר ${offH} שעות או יותר` })
    if (d.battery != null && d.battery <= bat && !d.charging && online(d))
      out.push({ d, kind: 'battery', color: 'var(--yellow)', text: `סוללה ${d.battery}%` })
    if (g?.lat && d.lat && d.location_at && Date.now() - new Date(d.location_at) < 24 * 3600e3) {
      const m = distM(g.lat, g.lng, d.lat, d.lng)
      if (m > (g.radius_m || 300)) out.push({ d, kind: 'area', color: 'var(--pink)', text: `מחוץ לאזור בית הספר (${m > 2000 ? (m / 1000).toFixed(1) + ' ק״מ' : Math.round(m) + ' מ׳'})` })
    }
    if (d.exit_fail_at && Date.now() - new Date(d.exit_fail_at) < 7 * 24 * 3600e3)
      out.push({ d, kind: 'exit', color: 'var(--red)', text: `ניסיונות קוד מנהל שגוי (${d.exit_fails} סה״כ)` })
  }
  return out
}

export function Alerts({ devices, groups, settings, load, toast }) {
  const list = computeAlerts(devices, groups, settings)
  const gName = id => groups.find(g => g.id === id)?.name || ''
  const kinds = { offline: '📴 לא מחובר', battery: '🔋 סוללה חלשה', area: '📍 יצא מהאזור', exit: '🔐 קוד שגוי' }
  return (
    <div className="card">
      <h2>התראות</h2>
      <p className="muted">ההתראות מחושבות כל הזמן. את הספים משנים בלשונית "הגדרות", ואת אזור בית הספר מגדירים בלשונית "קבוצות".</p>
      {list.length === 0 ? <p>✅ אין התראות כרגע. הכול תקין.</p> :
        <table><thead><tr><th>סוג</th><th>מכשיר</th><th>קבוצה</th><th>פרטים</th><th></th></tr></thead>
          <tbody>{list.map((a, i) => (
            <tr key={i}>
              <td><span className="pill" style={{ background: a.color, color: a.kind === 'battery' ? 'var(--navy)' : '#fff' }}>{kinds[a.kind]}</span></td>
              <td><b>{a.d.name}</b></td>
              <td>{gName(a.d.group_id)}</td>
              <td>{a.text}</td>
              <td>{a.kind === 'exit' && <button className="ghost small" onClick={async () => {
                await sb.from('devices').update({ exit_fail_at: null, exit_fails: 0 }).eq('id', a.d.id); toast('סומן כטופל'); load()
              }}>טופל</button>}
                {a.d.lat && <a href={`https://maps.google.com/?q=${a.d.lat},${a.d.lng}`} target="_blank" style={{ marginRight: 8 }}>מפה</a>}</td>
            </tr>))}</tbody></table>}
    </div>
  )
}

// ======================= Map =======================
export function DeviceMap({ devices, groups }) {
  const el = useRef(null)
  const map = useRef(null)
  const [fg, setFg] = useState('all')
  useEffect(() => {
    if (!el.current || map.current) return
    map.current = L.map(el.current).setView([31.6, 34.9], 8)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current)
    return () => { map.current?.remove(); map.current = null }
  }, [])
  useEffect(() => {
    const m = map.current; if (!m) return
    const layer = L.layerGroup().addTo(m)
    const pts = []
    groups.filter(g => g.lat && (fg === 'all' || fg === g.id)).forEach(g => {
      L.circle([g.lat, g.lng], { radius: g.radius_m || 300, color: '#5ab9e9', weight: 1, fillOpacity: .08 }).bindTooltip(g.name).addTo(layer)
    })
    devices.filter(d => d.lat && (fg === 'all' || d.group_id === fg)).forEach(d => {
      const c = !online(d) ? '#9aa6b5' : d.battery != null && d.battery < 20 ? '#f2b945' : '#8eb946'
      const g = groups.find(x => x.id === d.group_id)
      L.circleMarker([d.lat, d.lng], { radius: 9, color: '#1e2b3e', weight: 2, fillColor: c, fillOpacity: 1 })
        .bindPopup(`<b>${d.name}</b><br>${g?.name || 'ממתין לשיוך'}<br>סוללה ${d.battery ?? '—'}%`)
        .addTo(layer)
      pts.push([d.lat, d.lng])
    })
    if (pts.length) m.fitBounds(pts, { padding: [40, 40], maxZoom: 16 })
    return () => { layer.remove() }
  }, [devices, groups, fg])
  const withLoc = devices.filter(d => d.lat).length
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>מפת מכשירים</h2>
        <select value={fg} onChange={e => setFg(e.target.value)}>
          <option value="all">כל הקבוצות</option>
          {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <span className="muted">{withLoc} מתוך {devices.length} מכשירים עם מיקום · 🟢 מחובר · 🟡 סוללה חלשה · ⚪ לא מחובר</span>
      </div>
      <div ref={el} style={{ height: '65vh', borderRadius: 14, overflow: 'hidden', direction: 'ltr' }} />
    </div>
  )
}

// ======================= Library =======================
export function LibraryPicker({ items, onPick }) {
  if (!items.length) return null
  return (
    <select value="" onChange={e => { const x = items.find(i => i.id === e.target.value); if (x) onPick(x) }}>
      <option value="">+ הוספה מהרשימה הלבנה…</option>
      {items.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
    </select>
  )
}

function LibRow({ x, profiles, load, toast }) {
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState(x)
  useEffect(() => setF(x), [x])
  async function save() {
    const patch = x.kind === 'link' ? { title: f.title, url: f.url }
      : { title: f.title, package: f.package, apk_url: f.apk_url, version_code: +f.version_code || 0 }
    const { error } = await sb.from('library').update(patch).eq('id', x.id)
    if (error) return toast(error.message)
    // update every profile that uses this item
    let n = 0
    for (const p of profiles) {
      if (x.kind === 'link' && p.links.some(l => l.url === x.url)) {
        await sb.from('profiles').update({ links: p.links.map(l => l.url === x.url ? { ...l, title: f.title, url: f.url } : l) }).eq('id', p.id); n++
      }
      if (x.kind === 'app' && p.apps.some(a => a.package === x.package)) {
        await sb.from('profiles').update({ apps: p.apps.map(a => a.package === x.package ? { name: f.title, package: f.package, apk_url: f.apk_url, version_code: +f.version_code || 0 } : a) }).eq('id', p.id); n++
      }
    }
    setEdit(false); toast(n ? `נשמר ועודכן ב-${n} פרופילים` : 'נשמר'); load()
  }
  async function del() {
    const used = profiles.filter(p => x.kind === 'link' ? p.links.some(l => l.url === x.url) : p.apps.some(a => a.package === x.package))
    if (!confirm(used.length ? `הפריט נמצא ב-${used.length} פרופילים ויוסר גם מהם. למחוק?` : 'למחוק?')) return
    for (const p of used) {
      if (x.kind === 'link') await sb.from('profiles').update({ links: p.links.filter(l => l.url !== x.url) }).eq('id', p.id)
      else await sb.from('profiles').update({ apps: p.apps.filter(a => a.package !== x.package) }).eq('id', p.id)
    }
    await sb.from('library').delete().eq('id', x.id); load()
  }
  const usedIn = profiles.filter(p => x.kind === 'link' ? p.links.some(l => l.url === x.url) : p.apps.some(a => a.package === x.package)).length
  if (edit) return (
    <tr><td>{x.kind === 'link' ? '🔗 קישור' : '📱 אפליקציה'}</td>
      <td><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></td>
      <td>{x.kind === 'link' ? <input dir="ltr" value={f.url || ''} onChange={e => setF({ ...f, url: e.target.value })} style={{ width: '100%' }} /> :
        <div className="row" style={{ gap: 6 }}>
          <input dir="ltr" placeholder="package" value={f.package || ''} onChange={e => setF({ ...f, package: e.target.value })} />
          <input dir="ltr" placeholder="APK" value={f.apk_url || ''} onChange={e => setF({ ...f, apk_url: e.target.value })} />
          <input type="number" placeholder="גרסה" value={f.version_code || ''} onChange={e => setF({ ...f, version_code: e.target.value })} style={{ width: 70 }} />
        </div>}</td>
      <td></td>
      <td><div className="row" style={{ gap: 6 }}><button className="green small" onClick={save}>שמירה</button>
        <button className="ghost small" onClick={() => { setF(x); setEdit(false) }}>ביטול</button></div></td></tr>
  )
  return (
    <tr><td>{x.kind === 'link' ? '🔗 קישור' : '📱 אפליקציה'}</td><td><b>{x.title}</b></td>
      <td className="muted" dir="ltr" style={{ textAlign: 'right' }}>{x.url ? <a href={x.url} target="_blank">{x.url}</a> : x.package}</td>
      <td className="muted">{usedIn ? `ב-${usedIn} פרופילים` : 'לא בשימוש'}</td>
      <td><div className="row" style={{ gap: 6 }}><button className="ghost small" onClick={() => setEdit(true)}>✏️ עריכה</button>
        <button className="ghost small" onClick={del}>מחיקה</button></div></td></tr>
  )
}

export function Library({ library, profiles = [], load, toast }) {
  const [q, setQ] = useState('')
  const [f, setF] = useState({ kind: 'link', title: '', url: '', package: '', apk_url: '', version_code: 0 })
  async function add() {
    if (!f.title.trim()) return toast('חסר שם')
    const row = f.kind === 'link' ? { kind: 'link', title: f.title, url: f.url }
      : { kind: 'app', title: f.title, package: f.package, apk_url: f.apk_url, version_code: +f.version_code || 0 }
    const { error } = await sb.from('library').insert(row)
    if (error) return toast(error.message)
    setF({ ...f, title: '', url: '', package: '', apk_url: '', version_code: 0 }); toast('נוסף לרשימה הלבנה'); load()
  }
  return (
    <div className="card">
      <h2>רשימה לבנה: אתרים ואפליקציות מאושרים</h2>
      <p className="muted">כאן מנהלים את כל האתרים והאפליקציות שאישרת. בכל פרופיל בוחרים מהרשימה מה יופיע במסך הבית, מה יהיה מאושר בלבד, ומה לא ייכלל.</p>
      <div className="row" style={{ marginBottom: 14 }}>
        <select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="link">קישור</option><option value="app">אפליקציה</option></select>
        <input placeholder="שם" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        {f.kind === 'link' ? <input placeholder="https://…" dir="ltr" value={f.url} onChange={e => setF({ ...f, url: e.target.value })} style={{ flex: 1 }} /> : <>
          <input placeholder="package" dir="ltr" value={f.package} onChange={e => setF({ ...f, package: e.target.value })} />
          <input placeholder="קישור ל-APK" dir="ltr" value={f.apk_url} onChange={e => setF({ ...f, apk_url: e.target.value })} style={{ flex: 1 }} />
          <input placeholder="גרסה" type="number" value={f.version_code || ''} onChange={e => setF({ ...f, version_code: e.target.value })} style={{ width: 80 }} />
        </>}
        <button className="green" onClick={add}>+ הוספה לרשימה</button>
      </div>
      <div className="row" style={{ marginBottom: 8 }}><input placeholder={`חיפוש ב-${library.length} פריטים…`} value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 260 }} /></div>
      <table><thead><tr><th>סוג</th><th>שם</th><th>כתובת / חבילה</th><th>שימוש</th><th></th></tr></thead>
        <tbody>{library.filter(x => !q || x.title.includes(q) || (x.url || x.package || '').includes(q)).map(x => <LibRow key={x.id} x={x} profiles={profiles} load={load} toast={toast} />)}</tbody>
      </table>
      {library.length === 0 && <p className="muted">הרשימה ריקה. הוסיפו את האתר הראשון למעלה.</p>}
    </div>
  )
}

// ======================= Settings + 2FA =======================
export function SettingsTab({ settings, load, toast }) {
  const [s, setS] = useState(settings || {})
  const [factors, setFactors] = useState([])
  const [enroll, setEnroll] = useState(null)
  const [code, setCode] = useState('')
  useEffect(() => setS(settings || {}), [settings])
  const refresh = () => sb.auth.mfa.listFactors().then(({ data }) => setFactors((data?.totp || []).filter(f => f.status === 'verified')))
  useEffect(() => { refresh() }, [])

  async function save() {
    const { error } = await sb.from('settings_global').update({
      alert_offline_hours: +s.alert_offline_hours || 48, alert_battery: +s.alert_battery || 15,
      sync_interval_sec: Math.max(15, +s.sync_interval_sec || 60),
    }).eq('id', 1)
    toast(error ? error.message : 'נשמר'); load()
  }
  async function startEnroll() {
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Tabletkeff ${Date.now()}` })
    if (error) return toast(error.message)
    setEnroll(data); setCode('')
  }
  async function verify() {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() })
    if (error) return toast('קוד שגוי, נסו שוב')
    setEnroll(null); toast('האימות הדו-שלבי הופעל'); refresh()
  }
  return (
    <>
      <div className="card">
        <h2>🔐 אימות דו-שלבי</h2>
        {factors.length ? <>
          <p>✅ מופעל. בכל כניסה לפאנל תתבקשו גם קוד מאפליקציית האימות.</p>
          {factors.map(f => <button key={f.id} className="ghost small" onClick={async () => {
            if (!confirm('לבטל את האימות הדו-שלבי?')) return
            const { error } = await sb.auth.mfa.unenroll({ factorId: f.id }); toast(error ? error.message : 'בוטל'); refresh()
          }}>ביטול האימות הדו-שלבי</button>)}
        </> : enroll ? <>
          <p>1. סרקו את הקוד באפליקציית אימות (Google Authenticator או Microsoft Authenticator).</p>
          <img src={enroll.totp.qr_code} width={200} alt="QR" style={{ background: '#fff', padding: 8, borderRadius: 12 }} />
          <p className="muted">או הקלידו ידנית: <code>{enroll.totp.secret}</code></p>
          <p>2. הקלידו את הקוד בן 6 הספרות שמופיע באפליקציה:</p>
          <div className="row"><input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" maxLength={6} style={{ width: 120 }} />
            <button onClick={verify} disabled={code.trim().length !== 6}>הפעלה</button>
            <button className="ghost" onClick={() => { sb.auth.mfa.unenroll({ factorId: enroll.id }); setEnroll(null) }}>ביטול</button></div>
        </> : <>
          <p className="muted">מי שנכנס לפאנל שולט בכל הטאבלטים, ולכן מומלץ להפעיל אימות דו-שלבי.</p>
          <button className="green" onClick={startEnroll}>הפעלת אימות דו-שלבי</button>
        </>}
      </div>
      <div className="card">
        <h2>⚙️ הגדרות מערכת</h2>
        <div className="row" style={{ gap: 20 }}>
          <div className="field"><label>התראה על מכשיר שלא התחבר (שעות)</label>
            <input type="number" value={s.alert_offline_hours ?? 48} onChange={e => setS({ ...s, alert_offline_hours: e.target.value })} style={{ width: 120 }} /></div>
          <div className="field"><label>התראה על סוללה מתחת ל- (%)</label>
            <input type="number" value={s.alert_battery ?? 15} onChange={e => setS({ ...s, alert_battery: e.target.value })} style={{ width: 120 }} /></div>
          <div className="field"><label>תדירות סנכרון של הטאבלטים (שניות)</label>
            <input type="number" value={s.sync_interval_sec ?? 60} onChange={e => setS({ ...s, sync_interval_sec: e.target.value })} style={{ width: 120 }} /></div>
        </div>
        <button onClick={save}>שמירה</button>
        <p className="muted" style={{ marginTop: 14 }}>גרסת Tabletkeff אחרונה שפורסמה: {settings?.agent_version_code || 'עדיין לא פורסמה'}</p>
      </div>
    </>
  )
}

export function MfaPrompt() {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  async function go(e) {
    e.preventDefault(); setErr('')
    const { data } = await sb.auth.mfa.listFactors()
    const f = (data?.totp || []).find(x => x.status === 'verified')
    if (!f) return setErr('לא נמצא אמצעי אימות')
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.trim() })
    if (error) setErr('קוד שגוי')
    else location.reload()
  }
  return (
    <form className="login card" onSubmit={go}>
      <img src="/tabletkeff/logo.png" alt="Tabletkeff" />
      <h2>קוד אימות</h2>
      <p className="muted">הקלידו את הקוד בן 6 הספרות מאפליקציית האימות</p>
      <input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" maxLength={6} autoFocus dir="ltr" />
      {err && <div className="err">{err}</div>}
      <button disabled={code.trim().length !== 6}>אישור</button>
      <p className="muted" style={{ cursor: 'pointer' }} onClick={() => sb.auth.signOut().then(() => location.reload())}>יציאה</p>
    </form>
  )
}
