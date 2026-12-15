import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { sb, SUPABASE_URL } from './supabase.js'
import { shortUrl, normUrl, linkKey, CLAUDE_WORDS, ClaudeTag } from './profiles.jsx'
import { ManagersBox, contractAlerts } from './business.jsx'
import { WhatsAppBox } from './whatsapp.jsx'
import { useLinkIcons } from './linkicons.js'
import { apkInfo, apkIcon, uploadApkFile } from './apkinfo.js'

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
  }
  return out
}

export function Alerts({ devices, groups, settings, load, toast, contracts = [] }) {
  const list = computeAlerts(devices, groups, settings)
  const ending = contractAlerts(contracts)
  const gName = id => groups.find(g => g.id === id)?.name || ''
  const kinds = { offline: '📴 לא מחובר', battery: '🔋 סוללה חלשה', area: '📍 יצא מהאזור', exit: '🔐 קוד שגוי' }
  return (
    <div className="card">
      <h2>התראות</h2>
      <p className="muted">ההתראות מחושבות כל הזמן. את הספים משנים בלשונית "הגדרות", ואת אזור בית הספר מגדירים בלשונית "קבוצות".</p>
      {ending.length > 0 && <div className="note" style={{ marginBottom: 12 }}><b>📑 חוזים שמסתיימים:</b> {ending.map(c => {
        const n = Math.ceil((new Date(c.end_date + 'T23:59:59') - Date.now()) / 864e5)
        return <span key={c.id} className={`pill ${n < 0 ? 'p-closed' : 'p-pending'}`} style={{ margin: 2 }}>{c.name} · {n < 0 ? `הסתיים לפני ${-n} ימים` : `עוד ${n} ימים`}</span>
      })}</div>}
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

const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const fav = u => { const h = host(u); return h ? `https://www.google.com/s2/favicons?sz=64&domain=${h}` : '' }

// The link to share outside the tablets: a site's own address (our game pages keep ?device=tablet – it only opens the
// one game full-screen, sized for a touch screen, and works the same in any browser); an app → its Google Play page.
export function shareLink(x) {
  if (x.kind === 'link') return /^https?:\/\//i.test(x.url || '') ? x.url.trim() : ''
  if (x.source !== 'apk' && /^[\w.]+$/.test(x.package || '')) return `https://play.google.com/store/apps/details?id=${x.package}`
  return /^https?:\/\//i.test(x.apk_url || '') ? x.apk_url : ''
}
// copy text: clipboard API, then the old way, else false (the caller shows the text to copy by hand)
export async function copyText(t) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true } } catch {}
  try {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length); const ok = document.execCommand('copy'); ta.remove(); return ok
  } catch { return false }
}

function LibEdit({ x, onClose, profiles, load, toast }) {
  const [f, setF] = useState({ ...x })
  const [up, setUp] = useState('')
  // upload an .apk: package name and version are read from the file itself
  async function uploadApk(file) {
    if (!file) return
    try {
      setUp('קורא את הקובץ…')
      const info = await apkInfo(file)
      const url = await uploadApkFile(sb, file, info.package, info.versionCode, setUp)
      let icon = ''
      try { const b = await apkIcon(file); if (b) { const ip = `appicons/${info.package}-${Date.now().toString(36)}.${b.type === 'image/webp' ? 'webp' : 'png'}`
        const { error: ie } = await sb.storage.from('media').upload(ip, b, { upsert: true, contentType: b.type }); if (!ie) icon = sb.storage.from('media').getPublicUrl(ip).data.publicUrl } } catch {}
      setF(v => ({ ...v, apk_url: url, package: info.package, version_code: info.versionCode, title: v.title || info.label || info.package, icon_url: icon || v.icon_url }))
      setUp(`✓ הועלה: ${info.package} · גרסה ${info.versionName || info.versionCode}`)
    } catch (e) { const m = String(e.message || e); setUp('⚠️ העלאה נכשלה: ' + (/size|exceed|too large|413/i.test(m) ? 'הקובץ גדול מדי לשרת' : m)); toast('העלאה נכשלה: ' + m) }
  }
  async function save() {
    if (f.kind === 'app' && !(f.package || '').trim()) return toast('לאפליקציה חסר שם חבילה – מעלים קובץ APK (או מקלידים שם חבילה). בלי זה היא לא תותקן בטאבלטים.')
    if (!f.title?.trim()) return toast('חסר שם')
    const patch = x.kind === 'link' ? { title: f.title.trim(), url: f.url?.trim(), show_default: !!f.show_default, claude_game: !!f.claude_game }
      : { title: f.title.trim(), package: f.package?.trim(), apk_url: f.apk_url?.trim(), version_code: +f.version_code || 0 }
    const { error } = x.id ? await sb.from('library').update(patch).eq('id', x.id) : await sb.from('library').insert({ kind: x.kind, ...patch })
    if (error) return toast(error.message)
    let n = 0
    if (x.id) for (const p of profiles) {
      if (x.kind === 'link' && p.links.some(l => l.url === x.url)) {
        // folders keep the link when its address changes
        const folders = (p.folders || []).map(fo => ({ ...fo, links: (fo.links || []).map(u => u === x.url ? patch.url : u) }))
        await sb.from('profiles').update({ links: p.links.map(l => l.url === x.url ? { ...l, title: patch.title, url: patch.url } : l), folders }).eq('id', p.id); n++
      }
      if (x.kind === 'app' && p.apps.some(a => a.package === x.package)) {
        const folders = (p.folders || []).map(fo => ({ ...fo, apps: (fo.apps || []).map(q => q === x.package ? patch.package : q) }))
        await sb.from('profiles').update({ apps: p.apps.map(a => a.package === x.package ? { name: patch.title, package: patch.package, apk_url: patch.apk_url, version_code: patch.version_code } : a), folders }).eq('id', p.id); n++
      }
    }
    toast(x.id ? (n ? `נשמר ועודכן ב-${n} פרופילים` : 'נשמר') : 'נוסף לרשימה הלבנה'); onClose(); load()
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{x.id ? 'עריכה' : 'הוספה לרשימה הלבנה'}</h2>
        {!x.id && <div className="row" style={{ marginBottom: 10 }}>
          {[['link', '🔗 אתר'], ['app', '📱 אפליקציה']].map(([k, t]) =>
            <button key={k} className={f.kind === k ? 'navy' : 'ghost'} onClick={() => { x.kind = k; setF({ ...f, kind: k }) }}>{t}</button>)}
        </div>}
        <div className="field"><label>שם</label><input value={f.title || ''} onChange={e => setF({ ...f, title: e.target.value })} autoFocus /></div>
        {f.kind === 'link' ? <>
          <div className="field"><label>כתובת</label><input dir="ltr" value={f.url || ''} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://" /></div>
          <div className="field"><label>ברירת מחדל כשמוסיפים לפרופיל</label>
            <div className="row">{[[true, '🏠 במסך הבית'], [false, '✅ מאושר בלבד']].map(([v, t]) =>
              <button key={t} className={!!f.show_default === v ? 'green small' : 'ghost small'} onClick={() => setF({ ...f, show_default: v })}>{t}</button>)}</div></div>
          <div className="field"><label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!f.claude_game} onChange={e => setF({ ...f, claude_game: e.target.checked })} /> 🤖 משחקי קלוד</label>
            <small className="muted">סימון לחיפוש בניהול בלבד, לא מופיע בטאבלט. משחקים חדשים שנבנים עם Claude מסומנים לבד.</small></div>
        </> : <>
          <div className="field"><label>📦 קובץ APK מהמחשב</label>
            <input type="file" accept=".apk,application/vnd.android.package-archive" onChange={e => uploadApk(e.target.files?.[0])} />
            {up && <small className="muted">{up}</small>}
            <small className="muted">שם החבילה והגרסה נקראים מהקובץ לבד. אפשר גם להדביק קישור למטה במקום להעלות.</small></div>
          <div className="field"><label>שם החבילה (package)</label><input dir="ltr" value={f.package || ''} onChange={e => setF({ ...f, package: e.target.value })} /></div>
          <div className="field"><label>קישור לקובץ APK</label><input dir="ltr" value={f.apk_url || ''} onChange={e => setF({ ...f, apk_url: e.target.value })} /></div>
          <div className="field"><label>מספר גרסה</label><input type="number" value={f.version_code || ''} onChange={e => setF({ ...f, version_code: e.target.value })} style={{ width: 120 }} /></div>
        </>}
        {x.id && x.kind === 'link' && <p className="muted">שינוי השם או הכתובת מתעדכן אוטומטית בכל הפרופילים שמשתמשים באתר.</p>}
        <div className="row"><button className="green" onClick={save}>{x.id ? 'שמירה' : 'הוספה'}</button><button className="ghost" onClick={onClose}>ביטול</button></div>
      </div>
    </div>
  )
}

export function Library({ library, profiles = [], load, toast, focus }) {
  const [ytBusy, setYtBusy] = useState(false)
  const li = useLinkIcons(toast)
  const libUrls = library.filter(x => x.kind === 'link').map(x => x.url)
  useEffect(() => { if (libUrls.length) li.fetchIcons(libUrls) }, [library.length])
  async function fixYT() {
    setYtBusy(true)
    try {
      const { data: { session } } = await sb.auth.getSession()
      const r = await fetch(`${SUPABASE_URL}/functions/v1/yt-titles`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: '{}' })
      const j = await r.json()
      if (j.error) throw new Error(j.error)
      toast(`עודכנו ${j.library_updated} שמות ברשימה הלבנה ו-${j.profile_links_updated} קישורים בפרופילים (מתוך ${j.found} קישורי יוטיוב)`)
      load()
    } catch (e) { toast('העדכון נכשל: ' + e.message) }
    setYtBusy(false)
  }
  const [q, setQ] = useState('')
  useEffect(() => { if (focus?.type === 'library') { const x = library.find(i => i.id === focus.id); if (x) { setQ(x.title); setKind('all'); setUse('all'); setProf('all'); setDom('all') } } }, [focus?.at])
  const [kind, setKind] = useState('all')
  const [vis, setVis] = useState('all')
  const [use, setUse] = useState('all')
  const [prof, setProf] = useState('all')
  const [dom, setDom] = useState('all')
  const [claude, setClaude] = useState('all')
  const [sort, setSort] = useState('title')
  const [view, setView] = useState('cards')
  const [sel, setSel] = useState(new Set())
  const [edit, setEdit] = useState(null)
  const [manual, setManual] = useState(null)   // {title, url}: the browser blocked copying – show the link to copy by hand
  const [page, setPage] = useState(0)
  const PER = 60
  async function copyLink(x) {
    const u = shareLink(x)
    if (!u) return toast(x.kind === 'app' ? `ל"${x.title}" אין קישור חיצוני (אפליקציה מקובץ APK בלי כתובת הורדה)` : `ל"${x.title}" אין כתובת תקינה להעתקה. אפשר לתקן אותה ב"עריכה".`)
    if (await copyText(u)) toast(`הקישור הועתק ✓ ${x.title}`)
    else setManual({ title: x.title, url: u })
  }
  const usedIn = x => profiles.filter(p => x.kind === 'link' ? p.links.some(l => linkKey(l.url) === linkKey(x.url)) : p.apps.some(a => a.package === x.package))
  const domains = Object.entries(library.filter(x => x.url).reduce((a, x) => { const h = host(x.url); a[h] = (a[h] || 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1])
  const norm = t => (t || '').toLowerCase().replace(/[ךםןףץ]/g, c => ({ 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' }[c])).replace(/["'״׳.,\-_/]/g, ' ')
  const words = norm(q).split(/\s+/).filter(Boolean)
  const dupKey = x => x.kind === 'link' ? 'u:' + normUrl(x.url) : 'p:' + x.package
  const counts = library.reduce((a, x) => { const k = dupKey(x); a[k] = (a[k] || 0) + 1; const t = 't:' + x.kind + x.title.trim(); a[t] = (a[t] || 0) + 1; return a }, {})
  const isDup = x => counts[dupKey(x)] > 1 || counts['t:' + x.kind + x.title.trim()] > 1
  const dupCount = library.filter(isDup).length
  const list = library.filter(x => {
    if (use === 'dups' && !isDup(x)) return false
    const hay = norm(`${x.title} ${x.url || ''} ${x.package || ''} ${x.description || ''} ${(x.subjects || []).join(' ')} ${(x.grades || []).join(' ')} ${x.claude_game ? CLAUDE_WORDS : ''}`)
    if (words.some(w => !hay.includes(w))) return false
    if (claude === 'only' && !x.claude_game) return false
    if (kind !== 'all' && x.kind !== kind) return false
    if (vis !== 'all' && x.kind === 'link' && (vis === 'home') !== !!x.show_default) return false
    if (vis !== 'all' && x.kind !== 'link') return false
    const u = usedIn(x)
    if (use === 'used' && !u.length) return false
    if (use === 'unused' && u.length) return false
    if (prof !== 'all' && !u.some(p => p.id === prof)) return false
    if (dom !== 'all' && host(x.url) !== dom) return false
    return true
  }).sort((a, b) => sort === 'dupkey' ? dupKey(a).localeCompare(dupKey(b)) || a.title.localeCompare(b.title, 'he') : sort === 'title' ? a.title.localeCompare(b.title, 'he') : sort === 'new' ? (b.created_at > a.created_at ? 1 : -1) : usedIn(b).length - usedIn(a).length)
  useEffect(() => setPage(0), [q, kind, vis, use, prof, dom, sort, claude])
  const shown = list.slice(page * PER, page * PER + PER)
  const toggle = id => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s) }

  async function remove(items) {
    const n = items.reduce((a, x) => a + usedIn(x).length, 0)
    if (!confirm(`למחוק ${items.length} פריטים?${n ? ` הם יוסרו גם מ-${n} שימושים בפרופילים.` : ''}`)) return
    // the server also removes each deleted link / app from every profile (any http / www / trailing-slash variant)
    const ids = items.map(x => x.id); let err = null
    for (let i = 0; i < ids.length; i += 100) { const { error } = await sb.from('library').delete().in('id', ids.slice(i, i + 100)); if (error) err = error }
    setSel(new Set()); toast(err ? `שגיאה: ${err.message}` : `נמחקו ${items.length} · הוסרו גם מהפרופילים`); await load()
  }
  const [pub, setPub] = useState(null)   // {ids:Set of profile ids, mode:'home'|'allow'|'remove'}
  async function publish() {
    const items = library.filter(x => sel.has(x.id)); const targets = profiles.filter(p => pub.ids.has(p.id))
    if (!items.length || !targets.length) return
    let changed = 0, keptHome = 0
    for (const p of targets) {
      let links = [...p.links], apps = [...p.apps]
      for (const x of items) {
        if (x.kind === 'link') {
          const k = linkKey(x.url)
          // "מותר" never takes a site off the home screen: one that is already there stays as it is
          if (pub.mode === 'allow' && links.some(l => linkKey(l.url) === k && l.show !== false)) { keptHome++; continue }
          links = links.filter(l => linkKey(l.url) !== k)
          if (pub.mode !== 'remove') links.push({ title: x.title, url: x.url, show: pub.mode === 'home' })
        } else {
          const had = apps.some(a => a.package === x.package); apps = apps.filter(a => a.package !== x.package)
          if (pub.mode !== 'remove') apps.push(had ? p.apps.find(a => a.package === x.package) : { name: x.title, package: x.package, apk_url: x.apk_url || '', version_code: x.version_code || 0, icon_url: x.icon_url || '', source: x.source || (x.apk_url ? 'apk' : 'play') })
        }
      }
      const settings = pub.mode === 'allow' && !p.settings?.restrict_sites ? { ...p.settings, restrict_sites: true } : p.settings
      const { error } = await sb.from('profiles').update({ links, apps, settings }).eq('id', p.id)
      if (error) { toast(error.message); continue }
      changed++
      // tablets of this profile get the change right away
      const { data: gs } = await sb.from('groups').select('id').eq('profile_id', p.id)
      if (gs?.length) {
        const { data: ds } = await sb.from('devices').select('id').in('group_id', gs.map(g => g.id))
        if (ds?.length) await sb.rpc('send_command', { p_device_ids: ds.map(d => d.id), p_type: 'refresh' })
      }
    }
    await sb.from('audit_log').insert({ action: 'library_publish', details: { items: items.map(x => x.title), profiles: targets.map(p => p.name), mode: pub.mode } })
    toast(`${pub.mode === 'remove' ? 'הוסרו' : 'פורסמו'} ${items.length} פריטים ב-${changed} פרופילים` + (keptHome ? ` · ${keptHome} כבר היו במסך הבית ונשארו שם` : ''))
    setPub(null); setSel(new Set()); load()
  }
  async function setDefault(items, v) {
    await sb.from('library').update({ show_default: v }).in('id', items.filter(x => x.kind === 'link').map(x => x.id))
    setSel(new Set()); toast('עודכן'); load()
  }
  async function setClaudeMark(items, v) {
    const ids = items.filter(x => x.kind === 'link').map(x => x.id)
    if (!ids.length) return toast('הסימון "משחקי קלוד" מיועד לאתרים בלבד, לא לאפליקציות')
    const { error } = await sb.from('library').update({ claude_game: v }).in('id', ids)
    if (error) return toast('הסימון לא נשמר: ' + error.message)
    setSel(new Set()); toast(v ? `${ids.length} סומנו כ"משחקי קלוד"` : `הסימון הוסר מ-${ids.length}`); load()
  }
  const chip = (on, t, f, color = 'navy') => <button className={on ? `${color} small` : 'ghost small'} onClick={f}>{t}</button>
  const links = library.filter(x => x.kind === 'link')

  return (
    <>
      <div className="stats">
        <div className="stat" style={{ background: 'var(--navy)' }}>אתרים ברשימה<b>{links.length}</b></div>
        <div className="stat" style={{ background: 'var(--green)' }}>במסך הבית כברירת מחדל<b>{links.filter(x => x.show_default).length}</b></div>
        <div className="stat" style={{ background: 'var(--blue)' }}>בשימוש בפרופילים<b>{library.filter(x => usedIn(x).length).length}</b></div>
        <div className="stat" style={{ background: 'var(--pink)' }}>אפליקציות<b>{library.filter(x => x.kind === 'app').length}</b></div>
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>רשימה לבנה</h2>
          <span className="muted">כל האתרים והאפליקציות המאושרים. בכל פרופיל בוחרים מה מתוכם יופיע.</span>
          <div className="spacer" />
          <button className="green" onClick={() => setEdit({ kind: 'link', title: '', url: '', show_default: true })}>+ אתר חדש</button>
          <button className="ghost" onClick={() => setEdit({ kind: 'app', title: '', package: '', apk_url: '' })}>+ אפליקציה</button>
          <button className="ghost" disabled={ytBusy} title="מושך מיוטיוב את השם המלא של כל סרטון ופלייליסט – ברשימה הלבנה ובכל הפרופילים" onClick={fixYT}>{ytBusy ? '⏳ מעדכן שמות…' : '▶️ שמות מלאים מיוטיוב'}</button>
        </div>
        <input placeholder="🔍 חיפוש לפי שם, כתובת או חבילה (אפשר כמה מילים)" value={q} onChange={e => setQ(e.target.value)}
          style={{ width: '100%', padding: 12, fontSize: 16, marginBottom: 10 }} />
        <div className="row" style={{ gap: 6, marginBottom: 6 }}>
          <span className="muted">סוג:</span>
          {chip(kind === 'all', 'הכול', () => setKind('all'))}{chip(kind === 'link', '🔗 אתרים', () => setKind('link'))}{chip(kind === 'app', '📱 אפליקציות', () => setKind('app'))}
          <span className="muted" style={{ marginRight: 10 }}>ברירת מחדל:</span>
          {chip(vis === 'all', 'הכול', () => setVis('all'))}{chip(vis === 'home', '🏠 מסך הבית', () => setVis('home'), 'green')}{chip(vis === 'allow', '✅ מאושר בלבד', () => setVis('allow'), 'green')}
          <span className="muted" style={{ marginRight: 10 }}>שימוש:</span>
          {chip(use === 'all', 'הכול', () => setUse('all'))}{chip(use === 'used', 'בשימוש', () => setUse('used'))}{chip(use === 'unused', 'לא בשימוש', () => setUse('unused'))}
          {chip(use === 'dups', `⚠️ כפילויות (${dupCount})`, () => { setUse('dups'); setSort('dupkey') }, 'yellow')}
          <span className="muted" style={{ marginRight: 10 }}>מקור:</span>
          {chip(claude === 'only', `🤖 משחקי קלוד (${links.filter(x => x.claude_game).length})`, () => setClaude(claude === 'only' ? 'all' : 'only'))}
          {use === 'dups' && dupCount > 0 && <button className="danger small" onClick={() => {
            const seen = new Set(); const extra = []
            library.filter(x => isDup(x)).sort((a, b) => usedIn(b).length - usedIn(a).length).forEach(x => { const k = dupKey(x); if (seen.has(k)) extra.push(x); else seen.add(k) })
            if (!extra.length) return toast('הכפילויות הן רק בשם, לא בכתובת. בדקו ידנית.')
            remove(extra)
          }}>מחיקת כפילויות בכתובת (משאיר אחד מכל אחד)</button>}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <select value={prof} onChange={e => setProf(e.target.value)}><option value="all">בכל פרופיל</option>{profiles.map(p => <option key={p.id} value={p.id}>בפרופיל: {p.name}</option>)}</select>
          <select value={dom} onChange={e => setDom(e.target.value)}><option value="all">כל האתרים (דומיין)</option>{domains.map(([d, n]) => <option key={d} value={d}>{d} ({n})</option>)}</select>
          <select value={sort} onChange={e => setSort(e.target.value)}><option value="title">מיון: א-ב</option><option value="new">מיון: חדשים</option><option value="used">מיון: הכי בשימוש</option></select>
          <div className="spacer" />
          <span className="muted">{list.length} תוצאות</span>
          <button className="small ghost" disabled={li.fetching} onClick={() => li.fetchIcons(libUrls, true)} title="מושך מכל אתר את התמונה שהוא מציג בדפדפן. לחיצה על תמונה מחליפה אותה בכל הפרופילים">{li.fetching ? '⏳ מושך תמונות…' : '🖼️ תמונות מהאתרים'}</button>
          {chip(view === 'cards', '▦ כרטיסים', () => setView('cards'))}{chip(view === 'table', '☰ טבלה', () => setView('table'))}
        </div>
      </div>

      {sel.size > 0 && <div className="actions" style={{ position: 'sticky', top: 80, zIndex: 5, marginBottom: 12 }}>
        <b>{sel.size} נבחרו</b>
        <button className="ghost" onClick={() => setDefault(library.filter(x => sel.has(x.id)), true)}>ברירת מחדל: מסך הבית</button>
        <button className="ghost" onClick={() => setDefault(library.filter(x => sel.has(x.id)), false)}>ברירת מחדל: מאושר בלבד</button>
        <button className="ghost" title="נראה רק בניהול, לא בטאבלט" onClick={() => setClaudeMark(library.filter(x => sel.has(x.id)), true)}>🤖 סימון כמשחקי קלוד</button>
        <button className="ghost" onClick={() => setClaudeMark(library.filter(x => sel.has(x.id)), false)}>הסרת סימון קלוד</button>
        <button className="green" onClick={() => setPub({ ids: new Set(), mode: 'home' })}>📤 פרסום בפרופילים</button>
        <button className="danger" onClick={() => remove(library.filter(x => sel.has(x.id)))}>🗑 מחיקה</button>
        <button className="ghost" onClick={() => setSel(new Set())}>ביטול בחירה</button>
      </div>}

      {pub && <div className="modal-bg" onClick={() => setPub(null)}><div className="card" style={{ maxWidth: 560, width: '94vw', maxHeight: '86vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>📤 פרסום {sel.size} פריטים בפרופילים</h3>
        <div className="seg" style={{ marginBottom: 10 }}>{[['home', '🏠 במסך הבית'], ['allow', '🔓 מותר'], ['remove', '✕ הסרה מהפרופילים']].map(([k, t]) =>
          <button key={k} className={pub.mode === k ? 'on' : ''} onClick={() => setPub({ ...pub, mode: k })}>{t}</button>)}</div>
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          <button className="ghost small" onClick={() => setPub({ ...pub, ids: new Set(profiles.map(p => p.id)) })}>סמן הכול</button>
          <button className="ghost small" onClick={() => setPub({ ...pub, ids: new Set() })}>נקה</button></div>
        <div className="wchecks" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>{profiles.map(p => {
          const items = library.filter(x => sel.has(x.id))
          const has = items.filter(x => x.kind === 'link' ? p.links.some(l => linkKey(l.url) === linkKey(x.url)) : p.apps.some(a => a.package === x.package)).length
          const on = pub.ids.has(p.id)
          return <label key={p.id} className={`wcheck ${on ? 'on' : ''}`} style={{ justifyContent: 'space-between' }}>
            <span><input type="checkbox" checked={on} onChange={e => { const n = new Set(pub.ids); e.target.checked ? n.add(p.id) : n.delete(p.id); setPub({ ...pub, ids: n }) }} /> {p.name}</span>
            <span className="muted" style={{ fontSize: 12 }}>{has ? `${has} מתוך ${items.length} כבר בפרופיל` : 'לא בפרופיל'}</span></label>
        })}</div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className={pub.mode === 'remove' ? 'danger' : 'green'} disabled={!pub.ids.size} onClick={publish}>{pub.mode === 'remove' ? 'הסרה' : 'פרסום'} ב-{pub.ids.size} פרופילים</button>
          <button className="ghost" onClick={() => setPub(null)}>ביטול</button></div>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>הטאבלטים של הפרופילים שנבחרו מקבלים את השינוי מיד.</p>
      </div></div>}

      {view === 'cards' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {shown.map(x => { const u = usedIn(x); return (
            <div key={x.id} className={`card ${isDup(x) && use === 'dups' ? 'dup' : ''}`} style={{ margin: 0, padding: 14, border: sel.has(x.id) ? '2px solid var(--blue)' : '2px solid transparent', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                <input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} />
                {x.kind === 'link' ? <img src={li.picOf(x, fav(x.url))} title="לחיצה להחלפת התמונה (בכל הפרופילים)" width={40} height={40} style={{ borderRadius: 8, objectFit: 'cover', background: '#f3f8fc', cursor: 'pointer' }} onClick={() => li.changePic(x)} onError={e => { e.target.src = fav(x.url) }} /> : x.icon_url ? <img src={x.icon_url} width={40} height={40} style={{ borderRadius: 8, background: '#f3f8fc' }} onError={e => e.target.style.visibility = 'hidden'} />
                  : <span style={{ fontSize: 26 }}>📱</span>}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.title}</b>
                  <span className="muted" dir="ltr" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>{x.kind === 'link' ? shortUrl(x.url, 34) : x.package}</span>
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {x.kind === 'link' && <span className={`pill ${x.show_default ? 'p-open' : 'p-pending'}`}>{x.show_default ? '🏠 מסך הבית' : '✅ מאושר בלבד'}</span>}
                {x.claude_game && <ClaudeTag />}
                <span className="pill" style={{ background: '#eef2f6' }} title={u.map(p => p.name).join(', ')}>{u.length ? `ב-${u.length} פרופילים` : 'לא בשימוש'}</span>
              </div>
              <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
                {x.url && <a href={x.url} target="_blank" className="muted">פתיחה ↗</a>}
                <div className="spacer" />
                {shareLink(x) && <button className="ghost small" title={'העתקת הקישור לשימוש מחוץ לטאבלטים\n' + shareLink(x)} onClick={() => copyLink(x)}>📋 העתקת קישור</button>}
                <button className="ghost small" onClick={() => setEdit(x)}>✏️ עריכה</button>
                <button className="ghost small" onClick={() => remove([x])}>🗑</button>
              </div>
            </div>) })}
        </div>
      ) : (
        <div className="card"><table>
          <thead><tr><th><input type="checkbox" checked={shown.length > 0 && shown.every(x => sel.has(x.id))} onChange={e => setSel(e.target.checked ? new Set([...sel, ...shown.map(x => x.id)]) : new Set())} /></th>
            <th>שם</th><th>כתובת / חבילה</th><th>ברירת מחדל</th><th>שימוש</th><th></th></tr></thead>
          <tbody>{shown.map(x => { const u = usedIn(x); return (
            <tr key={x.id} className={sel.has(x.id) ? 'sel' : ''}>
              <td><input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} /></td>
              <td><b>{x.kind === 'app' ? '📱 ' : ''}{x.title}</b>{x.claude_game && <> <ClaudeTag /></>}</td>
              <td className="muted" dir="ltr" style={{ textAlign: 'right', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.url ? <a href={x.url} target="_blank" title={x.url}>{shortUrl(x.url, 45)}</a> : x.package}</td>
              <td>{x.kind === 'link' && <span className={`pill ${x.show_default ? 'p-open' : 'p-pending'}`}>{x.show_default ? 'מסך הבית' : 'מאושר בלבד'}</span>}</td>
              <td className="muted" title={u.map(p => p.name).join(', ')}>{u.length || '—'}</td>
              <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{shareLink(x) && <button className="ghost small" title={'העתקת הקישור לשימוש מחוץ לטאבלטים\n' + shareLink(x)} onClick={() => copyLink(x)}>📋 העתקת קישור</button>}<button className="ghost small" title="עריכה" onClick={() => setEdit(x)}>✏️</button><button className="ghost small" onClick={() => remove([x])}>🗑</button></div></td>
            </tr>) })}</tbody></table></div>
      )}
      {list.length === 0 && <div className="card"><p className="muted">לא נמצאו תוצאות.</p></div>}
      {list.length > PER && <div className="row" style={{ justifyContent: 'center', margin: 14 }}>
        <button className="ghost small" disabled={page === 0} onClick={() => setPage(page - 1)}>הקודם</button>
        <span className="muted">עמוד {page + 1} מתוך {Math.ceil(list.length / PER)}</span>
        <button className="ghost small" disabled={(page + 1) * PER >= list.length} onClick={() => setPage(page + 1)}>הבא</button></div>}
      {edit && <LibEdit x={edit} onClose={() => setEdit(null)} profiles={profiles} load={load} toast={toast} />}
      {manual && <div className="modal-bg" onClick={() => setManual(null)}><div className="card" style={{ maxWidth: 560, width: '94vw' }} onClick={e => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>📋 הקישור של "{manual.title}"</h3>
        <p className="muted" style={{ marginTop: 0 }}>הדפדפן לא אפשר להעתיק אוטומטית. הקישור מסומן: לוחצים Ctrl+C (או לחיצה ארוכה ← העתקה בטלפון).</p>
        <input readOnly dir="ltr" value={manual.url} autoFocus onFocus={e => e.target.select()} onClick={e => e.target.select()} style={{ width: '100%', padding: 10, fontSize: 15 }} />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="green" onClick={async () => { if (await copyText(manual.url)) { toast('הקישור הועתק ✓'); setManual(null) } else toast('גם עכשיו ההעתקה נחסמה. סמנו את הקישור והעתיקו ידנית.') }}>לנסות להעתיק שוב</button>
          <a className="muted" href={manual.url} target="_blank">פתיחה ↗</a>
          <div className="spacer" />
          <button className="ghost" onClick={() => setManual(null)}>סגירה</button></div>
      </div></div>}
    </>
  )
}

// ======================= Settings + 2FA =======================
export function SettingsTab({ settings, load, toast, groups = [] }) {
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
      rollout_mode: s.rollout_mode || 'all', rollout_wait_min: Math.max(10, +s.rollout_wait_min || 60),
      google_email: (s.google_email || '').trim(),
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
        <div className="field" style={{ marginBottom: 12 }}><label>📧 כתובת Gmail לכל הטאבלטים</label>
          <input type="email" dir="ltr" placeholder="school.tablets@gmail.com" value={s.google_email || ''} onChange={e => setS({ ...s, google_email: e.target.value })} style={{ maxWidth: 320 }} />
          <span className="muted" style={{ fontSize: 13 }}>חלה על כל הפרופילים, גם על חדשים. במסך הכניסה של Google הכתובת מוקלדת לבד ונשאר רק להקליד סיסמה בטאבלט. הסיסמה לא נשמרת במערכת.</span></div>
        <div className="row" style={{ gap: 20 }}>
          <div className="field"><label>התראה על מכשיר שלא התחבר (שעות)</label>
            <input type="number" value={s.alert_offline_hours ?? 48} onChange={e => setS({ ...s, alert_offline_hours: e.target.value })} style={{ width: 120 }} /></div>
          <div className="field"><label>התראה על סוללה מתחת ל- (%)</label>
            <input type="number" value={s.alert_battery ?? 15} onChange={e => setS({ ...s, alert_battery: e.target.value })} style={{ width: 120 }} /></div>
          <div className="field"><label>תדירות סנכרון של הטאבלטים (שניות)</label>
            <input type="number" value={s.sync_interval_sec ?? 60} onChange={e => setS({ ...s, sync_interval_sec: e.target.value })} style={{ width: 120 }} /></div>
        </div>
        <button onClick={save}>שמירה</button>
        <p className="muted" style={{ marginTop: 14 }}>גרסת Tabletkeff אחרונה שפורסמה: {settings?.agent_version_code || 'עדיין לא פורסמה'}{settings?.stable_version_code ? ` · גרסה יציבה לבתי הספר: ${settings.stable_version_code}` : ''}</p>
        <div className="setrow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, marginTop: 10 }}>
          <div><b>🧪 עדכונים קודם לקבוצת ניסוי</b>
            <div className="muted">גרסה חדשה מגיעה מיד רק לקבוצות שמסומנות "קבוצת ניסוי". שאר בתי הספר מקבלים אותה רק אחרי שעבר הזמן שקבעתם – כך באג לא מגיע לכל הטאבלטים בבת אחת.</div></div>
          <div className="row">
            <select value={s.rollout_mode || 'all'} onChange={e => setS({ ...s, rollout_mode: e.target.value })}>
              <option value="all">כולם מקבלים מיד</option><option value="test_first">קודם קבוצת ניסוי</option></select>
            {s.rollout_mode === 'test_first' && <><span className="muted">שאר בתי הספר אחרי</span>
              <input type="number" min="10" value={s.rollout_wait_min ?? 60} onChange={e => setS({ ...s, rollout_wait_min: e.target.value })} style={{ width: 90 }} /><span className="muted">דקות</span></>}
            <button className="small" onClick={save}>שמירה</button>
          </div>
        </div>
      </div>
      <WhatsAppBox toast={toast} />
      <ManagersBox groups={groups} toast={toast} />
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

