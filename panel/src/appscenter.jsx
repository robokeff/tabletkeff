// One place for all the apps: pick an app, see every profile with a tick where it is already in,
// search the profiles and tick or untick to add or remove it. New apps are added from the store here too.
import React, { useMemo, useState } from 'react'
import { sb } from './supabase.js'
import { AppIcon, playSearch } from './profiles.jsx'
import { apkInfo, apkIcon, uploadApkFile } from './apkinfo.js'
import { uploadImage } from './brands.jsx'

export function AppsCenter({ library = [], profiles = [], groups = [], load, toast }) {
  const apps = library.filter(x => x.kind === 'app')
  const [q, setQ] = useState('')
  const [pq, setPq] = useState('')
  const [sel, setSel] = useState(apps[0]?.package || '')
  const [busy, setBusy] = useState('')
  const [cam, setCam] = useState({})   // shown at once, before the list reloads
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
  // upload an .apk from the computer: name, package and version are read from the file, then it joins the list
  const [up, setUp] = useState('')
  const [err, setErr] = useState('')   // stays on screen until the next action
  async function uploadApk(file) {
    if (!file) return
    setErr('')
    try {
      setUp('קורא את הקובץ…')
      const info = await apkInfo(file)
      const url = await uploadApkFile(sb, file, info.package, info.versionCode, setUp)
      const old = apps.find(a => a.package === info.package)
      // its picture: from inside the APK, otherwise the store's picture for the same package
      let icon = old?.icon_url || ''
      try {
        setUp('מחפש תמונה…')
        const b = await apkIcon(file)
        if (b) {
          const ip = `appicons/${info.package}-${Date.now().toString(36)}.${b.type === 'image/webp' ? 'webp' : 'png'}`
          const { error: ie } = await sb.storage.from('media').upload(ip, b, { upsert: true, contentType: b.type })
          if (!ie) icon = sb.storage.from('media').getPublicUrl(ip).data.publicUrl
        }
        if (!b && !icon) { const r = await playSearch({ pkg: info.package }); icon = r?.[0]?.icon_url || '' }
      } catch {}
      let storeName = ''
      if (!old?.title && !info.label) try { const r = await playSearch({ pkg: info.package }); storeName = r?.[0]?.title || ''; if (!icon) icon = r?.[0]?.icon_url || '' } catch {}
      const row = { kind: 'app', title: old?.title || info.label || storeName || prompt('שם האפליקציה (יופיע בטאבלטים)', file.name.replace(/\.apk$/i, '').replace(/[-_]+/g, ' ').slice(0, 40)) || info.package, package: info.package, apk_url: url, version_code: info.versionCode, source: 'apk', icon_url: icon }
      const { error: e2 } = old ? await sb.from('library').update(row).eq('id', old.id) : await sb.from('library').insert(row)
      if (e2) throw e2
      // profiles that already have it get the new file and version
      for (const p of profiles.filter(p => (p.apps || []).some(a => a.package === info.package)))
        await sb.from('profiles').update({ apps: p.apps.map(a => a.package === info.package ? { ...a, apk_url: url, version_code: info.versionCode, source: 'apk', icon_url: icon || a.icon_url } : a), updated_at: new Date().toISOString() }).eq('id', p.id)
      setUp(''); toast(`✓ ${row.title} (${info.versionName || info.versionCode}) ${old ? 'עודכנה' : 'נוספה'} – מסמנים עכשיו באילו פרופילים`)
      await load(); setSel(info.package)
    } catch (e) {
      setUp('')
      const m = String(e.message || e)
      const msg = /size|exceed|too large|413/i.test(m) ? 'הקובץ גדול מדי לשרת' : /not.*apk|AndroidManifest|zip/i.test(m) ? 'זה לא קובץ APK רגיל (אולי XAPK / APKS – צריך את קובץ ה-APK עצמו)' : m
      setErr('העלאה נכשלה: ' + msg); toast('העלאה נכשלה: ' + msg)
    }
  }
  // full management of one app: rename, picture, new version, delete everywhere
  async function rename() {
    const t = prompt('שם האפליקציה', app.title); if (!t || t === app.title) return
    const { error } = await sb.from('library').update({ title: t }).eq('id', app.id); if (error) return setErr(error.message)
    for (const p of profiles.filter(p => (p.apps || []).some(a => a.package === app.package)))
      await sb.from('profiles').update({ apps: p.apps.map(a => a.package === app.package ? { ...a, name: t } : a) }).eq('id', p.id)
    toast('השם עודכן'); load()
  }
  async function setPicture(file) {
    try {
      const url = file ? await uploadImage(file, 'appicons') : prompt('קישור לתמונה (ריק = בלי תמונה)', app.icon_url || '')
      if (url === null) return
      const { error } = await sb.from('library').update({ icon_url: url }).eq('id', app.id); if (error) throw error
      for (const p of profiles.filter(p => (p.apps || []).some(a => a.package === app.package)))
        await sb.from('profiles').update({ apps: p.apps.map(a => a.package === app.package ? { ...a, icon_url: url } : a) }).eq('id', p.id)
      toast('התמונה עודכנה'); load()
    } catch (e) { setErr('עדכון התמונה נכשל: ' + (e.message || e)) }
  }
  async function remove() {
    const inP = profiles.filter(p => (p.apps || []).some(a => a.package === app.package))
    if (!confirm(`למחוק את "${app.title}" מהמערכת?${inP.length ? `\nהיא תוסר גם מ-${inP.length} פרופילים, ותוסר מהטאבלטים שלהם.` : ''}`)) return
    for (const p of inP) await sb.from('profiles').update({ apps: p.apps.filter(a => a.package !== app.package), updated_at: new Date().toISOString() }).eq('id', p.id)
    const { error } = await sb.from('library').delete().eq('id', app.id); if (error) return setErr('המחיקה נכשלה: ' + error.message)
    await sb.from('audit_log').insert({ action: 'app_delete', details: { app: app.package || app.title, profiles: inP.map(p => p.name) } })
    toast(`"${app.title}" נמחקה`); setSel(''); load()
  }
  async function all(on) {
    const targets = profs.filter(p => has(p) !== on)
    if (!targets.length || !confirm(`${on ? 'להוסיף' : 'להסיר'} את "${app.title}" ${on ? 'ל' : 'מ'}-${targets.length} פרופילים?`)) return
    for (const p of targets) await setIn(p, on)
  }
  return (
    <div className="card ac-page ac-compact">
      <div className="toolbar"><h2 style={{ margin: 0 }}>📱 אפליקציות</h2><span className="muted">בוחרים אפליקציה, ומסמנים באילו פרופילים היא תהיה</span>
        <div className="spacer" />
        <label className="btn-apk" style={{ cursor: 'pointer' }}>📦 העלאת קובץ APK מהמחשב
          <input type="file" accept=".apk,application/vnd.android.package-archive" style={{ display: 'none' }} onChange={e => { uploadApk(e.target.files?.[0]); e.target.value = '' }} /></label>
        {up && <span className="muted">{up}</span>}</div>
      {err && <div className="note" style={{ background: '#fdecef', borderColor: '#f3b6c4', color: '#a8274a', margin: '0 0 10px' }}>⚠️ {err} <button className="ghost small" onClick={() => setErr('')}>✕</button></div>}
      <div className="ac-compact ac-store"><StoreSearch mine={apps} load={load} toast={toast} onAdded={setSel} /></div>
      <div className="ac-layout">
        <div className="ac-side">
          <input className="search ac-q" placeholder={`🔍 חיפוש ב-${apps.length} אפליקציות…`} value={q} onChange={e => setQ(e.target.value)} />
          <div className="ac-table">
            <div className="ac-th"><span /><span>אפליקציה</span><span>מקור</span><span title="בכמה פרופילים">פרופילים</span></div>
            <div className="ac-tb">
              {list.map(a => <div key={a.id} role="button" tabIndex={0} className={`ac-tr ${a.package === sel ? 'on' : ''}`} onClick={() => setSel(a.package)} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(a.package))} title={`${a.title}\n${a.package || ''}`}>
                <span className="ac-ic"><AppIcon src={a.icon_url} /></span>
                <span className="ac-name"><b>{a.title}</b><small dir="ltr">{a.package || '— בלי שם חבילה —'}</small></span>
                {a.apk_url ? <span className="ac-src apk" title="הועלה מהמחשב (APK)">📦 APK</span> : <span className="ac-src play" title="Google Play">▶ Play</span>}
                <span className={`ac-cnt ${count(a.package) ? '' : 'zero'}`}>{count(a.package)}</span>
              </div>)}
              {!list.length && <p className="muted ac-empty">{apps.length ? 'לא נמצאו אפליקציות בחיפוש הזה.' : 'אין אפליקציות. מוסיפים למעלה מהחנות או עם הסוכן.'}</p>}
            </div>
          </div>
        </div>
        <div className="ac-main">
          {!app ? <p className="muted">בחרו אפליקציה מהרשימה.</p> : <>
            <div className="ac-head">
              <AppIcon src={app.icon_url} />
              <div className="ac-title"><b>{app.title}</b><small dir="ltr">{app.package}</small>
                <span className="muted">בפרופילים: {count(app.package)} מתוך {profiles.length}</span></div>
              <div className="ac-tools">
                <button className="ghost small" onClick={rename}>✏️ שם</button>
                <label className="ghost small btn-like" style={{ cursor: 'pointer' }}>🖼️ תמונה<input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { setPicture(e.target.files?.[0]); e.target.value = '' }} /></label>
                <button className="ghost small" onClick={() => setPicture(null)} title="תמונה מקישור">🔗</button>
                {(app.apk_url || app.source === 'apk') && <label className="ghost small btn-like" style={{ cursor: 'pointer' }}>🔄 גרסה חדשה<input type="file" accept=".apk" style={{ display: 'none' }} onChange={e => { uploadApk(e.target.files?.[0]); e.target.value = '' }} /></label>}
                <button className="ghost small" style={{ color: '#c0335a' }} onClick={remove}>🗑️ מחיקה</button>
              </div>
            </div>
            {!app.package && <div className="note" style={{ background: '#fff4d6', margin: '0 0 8px' }}>⚠️ לאפליקציה הזו אין קובץ ואין שם חבילה, ולכן היא לא תותקן בטאבלטים. מוחקים אותה ומעלים שוב את קובץ ה-APK.</div>}
            <label className={`ac-cam ${(cam[app.package] ?? app.camera_ok) ? 'on' : ''}`}>
              <input type="checkbox" checked={!!(cam[app.package] ?? app.camera_ok)} onChange={async e => {
                const v = e.target.checked
                setCam(c => ({ ...c, [app.package]: v }))
                const { error } = await sb.from('library').update({ camera_ok: v }).eq('id', app.id)
                if (error) { setCam(c => ({ ...c, [app.package]: !v })); return toast('שמירת הרשאת המצלמה נכשלה: ' + error.message) }
                await sb.from('audit_log').insert({ action: 'app_camera', details: { app: app.package, camera_ok: v } })
                toast(v ? `📷 ${app.title} יכולה להשתמש במצלמה בכל הטאבלטים` : `📷 המצלמה חסומה ל${app.title}`); load()
              }} />
              <span><b>📷 מותר להשתמש במצלמה</b>
                <small className="muted">{(cam[app.package] ?? app.camera_ok) ? 'פתוח לאפליקציה הזו בכל הפרופילים, גם כשהמצלמה חסומה' : 'כשבפרופיל המצלמה חסומה – גם לה'}</small></span>
            </label>
            <div className="ac-pbar">
              <input className="search" placeholder="🔍 חיפוש פרופיל או בית ספר…" value={pq} onChange={e => setPq(e.target.value)} />
              <button className="small" onClick={() => all(true)}>✓ סימון לכל המוצגים</button>
              <button className="ghost small" onClick={() => all(false)}>הסרה מכל המוצגים</button>
            </div>
            <div className="ac-table">
              <div className="ac-th ac-pth"><span /><span>פרופיל</span><span>קבוצות</span></div>
              <div className="ac-tb">
                {[...profs].sort((a, b) => Number(has(b)) - Number(has(a)) || a.name.localeCompare(b.name, 'he')).map(p => {
                  const on = has(p), gs = groupsOf(p.id)
                  return <label key={p.id} className={`ac-tr ac-ptr ${on ? 'in' : ''}`}>
                    <input type="checkbox" checked={on} disabled={busy === p.id} onChange={e => setIn(p, e.target.checked)} />
                    <b className="ac-pname">{p.name}</b>
                    <span className="ac-groups muted" title={gs.join(', ')}>{busy === p.id ? 'שומר…' : gs.length ? gs.join(', ') : '—'}</span>
                  </label>
                })}
                {!profs.length && <p className="muted ac-empty">{profiles.length ? 'לא נמצאו פרופילים בחיפוש הזה.' : 'אין עדיין פרופילים.'}</p>}
              </div>
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}

// The store search and the schools apps agent (moved here from the profile editor): found apps go into "my apps".
function StoreSearch({ mine, load, toast, onAdded }) {
  const [pq, setPq] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [topic, setTopic] = useState('')
  async function search() {
    if (!pq.trim()) return
    setBusy(true); setRes(null)
    try {
      const m = pq.match(/id=([A-Za-z0-9_.]+)/)
      setRes(await playSearch(m ? { pkg: m[1] } : /^[a-z][\w]*(\.[\w]+)+$/i.test(pq.trim()) ? { pkg: pq.trim() } : { q: pq }))
    } catch (e) { toast('החיפוש נכשל: ' + e.message) }
    setBusy(false)
  }
  async function addMine(r) {
    if (mine.some(x => x.package === r.package)) return
    const { error } = await sb.from('library').insert({ kind: 'app', title: r.title, package: r.package, icon_url: r.icon_url, developer: r.developer, source: 'play' })
    if (error) return toast(error.message)
    toast('נוסף למאגר · עכשיו מסמנים באילו פרופילים'); onAdded?.(r.package); load()
  }
  return (
    <div>
      <div className="playbox agent">
        <div className="row"><b>🤖 סוכן אפליקציות לבתי ספר</b><span className="muted">מחפש בחנות אפליקציות חינמיות, מתאימות לכל הגילאים ובדירוג 3.8 ומעלה</span></div>
        <div className="row" style={{ marginTop: 8 }}>
          <select value={topic} onChange={e => setTopic(e.target.value)}>
            <option value="">כל התחומים</option>
            {['עברית וקריאה', 'מתמטיקה', 'אנגלית', 'ערבית', 'תכנות ורובוטיקה', 'מדעים', 'יצירה ואמנות', 'חשיבה ופאזלים', 'גאוגרפיה'].map(t => <option key={t}>{t}</option>)}
          </select>
          <button className="green" disabled={busy} onClick={async () => {
            setBusy(true); setRes(null)
            try { setRes(await playSearch({ mode: 'schools', topic: topic || undefined })) } catch (e) { toast('הסוכן נכשל: ' + e.message) }
            setBusy(false)
          }}>{busy ? 'הסוכן מחפש… (עד דקה)' : '✨ הפעלת הסוכן'}</button>
        </div>
      </div>
      <div className="playbox">
        <b>🔎 חיפוש בחנות Google Play</b>
        <div className="row" style={{ marginTop: 8 }}>
          <input className="search" placeholder="שם אפליקציה, שם חבילה או קישור מהחנות…" value={pq} onChange={e => setPq(e.target.value)} onKeyDown={e => e.key === 'Enter' && search()} />
          <button onClick={search} disabled={busy}>{busy ? 'מחפש…' : 'חיפוש'}</button>
        </div>
        {res && (res.length === 0 ? <p className="muted">לא נמצאו תוצאות.</p> :
          <div className="appgrid" style={{ marginTop: 10 }}>{res.map(r => (
            <div key={r.package} className="appcard">
              <AppIcon src={r.icon_url} />
              <div className="lmain"><b>{r.title}</b><span className="muted">{r.developer || r.package}</span>
                <div className="tags">
                  {r.topic && <span>{r.topic}</span>}
                  {r.free === true && <span className="g">חינם</span>}
                  {r.price && <span style={{ background: '#fff3d6', color: '#8a6111' }}>{r.price}</span>}
                  {r.rating && <span className="g">⭐ {r.rating}</span>}
                  {r.content_rating && <span className="g">{r.content_rating}</span>}
                  {r.ads && <span>פרסומות</span>}
                  {r.in_app_purchases && <span>רכישות בתוך האפליקציה</span>}
                </div></div>
              <a className="muted store" href={`https://play.google.com/store/apps/details?id=${r.package}`} target="_blank" title="פתיחה בחנות">↗</a>
              <div className="acts">{mine.some(x => x.package === r.package) ? <span className="pill p-open">✓ במאגר</span> : <button className="green small" onClick={() => addMine(r)}>+ למאגר</button>}</div>
            </div>))}</div>)}
        <p className="muted" style={{ margin: '8px 0 0' }}>אפליקציות מהחנות נשמרות ב"אפליקציות שלי" ואפשר לבחור אותן בכל פרופיל. אפליקציה עם קובץ APK מותקנת כבר עכשיו. אפליקציה מהחנות (כולל אפליקציות בתשלום שנרכשו) תותקן אוטומטית אחרי החיבור ל-Android Management.</p>
      </div>

    </div>
  )
}
