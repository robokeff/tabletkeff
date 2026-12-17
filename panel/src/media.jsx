// Media library for screensavers: every picture and video in one place, searchable,
// with rename / replace / delete, and assigning to groups. Each group picks items from the library.
import React, { useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'

const BUCKET = 'screensaver'
const MAX_MB = 50
const kindOf = f => (f.type || '').startsWith('video/') ? 'video' : (f.type || '').startsWith('image/') ? 'image' : null
const mb = n => n ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : ''
const baseName = n => String(n || '').replace(/\.[^.]+$/, '')
const DEF_SS = { enabled: true, items: [], idle_min: 3, seconds: 8 }

async function uploadFile(f) {
  const kind = kindOf(f)
  if (!kind) throw new Error(`"${f.name}" אינו תמונה או סרטון`)
  if (f.size > MAX_MB * 1048576) throw new Error(`"${f.name}" גדול מ-${MAX_MB} MB (${mb(f.size)}). כדאי לכווץ את הסרטון ולנסות שוב.`)
  const ext = (f.name.split('.').pop() || (kind === 'video' ? 'mp4' : 'jpg')).toLowerCase()
  const path = `${kind}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false })
  if (error) throw new Error(`העלאת "${f.name}" נכשלה: ${error.message}`)
  return { kind, path, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, mime: f.type, size_bytes: f.size }
}

/** Uploads files into the library; returns the new rows. Errors are collected per file. */
export async function addToLibrary(files, toast) {
  const added = [], failed = []
  for (const f of files) {
    try {
      const up = await uploadFile(f)
      const { data, error } = await sb.from('media_library').insert({ name: baseName(f.name), ...up }).select().single()
      if (error) { await sb.storage.from(BUCKET).remove([up.path]); throw new Error(`שמירת "${f.name}" בספרייה נכשלה: ${error.message}`) }
      added.push(data)
    } catch (e) { failed.push(e.message) }
  }
  if (failed.length) toast(failed.join(' · '))
  return added
}

export function useMedia(toast) {
  const [items, setItems] = useState(null)
  async function reload() {
    const { data, error } = await sb.from('media_library').select('*').order('created_at', { ascending: false })
    if (error) { toast(/relation .*media_library|does not exist|schema cache/i.test(error.message) ? 'ספריית המדיה עוד לא הופעלה בשרת.' : 'טעינת ספריית המדיה נכשלה: ' + error.message); setItems([]); return }
    setItems(data || [])
  }
  useEffect(() => { reload() }, [])
  return [items, reload]
}

const Thumb = ({ m, size = 96 }) => m.kind === 'video'
  ? <div className="mthumb" style={{ width: size, height: size * .66 }}><video src={m.url} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /><span className="mbadge">🎬</span></div>
  : <div className="mthumb" style={{ width: size, height: size * .66, backgroundImage: `url("${m.url}")` }} />

/** Picks one or more groups. */
function GroupsPick({ groups, value, onChange }) {
  const [q, setQ] = useState('')
  const list = groups.filter(g => !q || g.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name, 'he'))
  return <div>
    <input placeholder="חיפוש קבוצה…" value={q} onChange={e => setQ(e.target.value)} />
    <div style={{ maxHeight: 260, overflow: 'auto', marginTop: 6 }}>{list.map(g =>
      <label key={g.id} className="row" style={{ gap: 6, padding: '3px 0' }}><input type="checkbox" style={{ width: 'auto' }} checked={value.has(g.id)}
        onChange={() => { const n = new Set(value); n.has(g.id) ? n.delete(g.id) : n.add(g.id); onChange(n) }} />{g.name}{g.active === false && <span className="muted"> (לא פעילה)</span>}</label>)}</div>
  </div>
}

// ======================= library page =======================
export function MediaLibrary({ groups = [], load, toast }) {
  const [items, reload] = useMedia(toast)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(new Set())
  const [assign, setAssign] = useState(null) // Set of group ids while the dialog is open
  const usedBy = id => groups.filter(g => (g.screensaver?.items || []).includes(id))
  const shown = useMemo(() => (items || []).filter(m => (kind === 'all' || m.kind === kind) &&
    (!q || `${m.name} ${usedBy(m.id).map(g => g.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [items, q, kind, groups])

  async function upload(files) {
    if (!files.length) return
    setBusy(true); const added = await addToLibrary(files, toast); setBusy(false)
    if (added.length) toast(`${added.length} קבצים נוספו לספרייה`)
    reload()
  }
  async function rename(m) {
    const n = prompt('שם חדש:', m.name); if (n == null || !n.trim() || n.trim() === m.name) return
    const { error } = await sb.from('media_library').update({ name: n.trim(), updated_at: new Date().toISOString() }).eq('id', m.id)
    toast(error ? 'שינוי השם נכשל: ' + error.message : 'השם עודכן'); reload()
  }
  async function replace(m, f) {
    if (!f) return
    if (kindOf(f) !== m.kind) return toast(m.kind === 'video' ? 'אפשר להחליף סרטון רק בסרטון' : 'אפשר להחליף תמונה רק בתמונה')
    setBusy(true)
    try {
      const up = await uploadFile(f)
      const { error } = await sb.from('media_library').update({ url: up.url, path: up.path, mime: up.mime, size_bytes: up.size_bytes, updated_at: new Date().toISOString() }).eq('id', m.id)
      if (error) { await sb.storage.from(BUCKET).remove([up.path]); throw new Error('ההחלפה לא נשמרה: ' + error.message) }
      if (m.path) await sb.storage.from(BUCKET).remove([m.path])
      await refreshGroups(usedBy(m.id).map(g => g.id))
      toast(`"${m.name}" הוחלף. הטאבלטים בקבוצות שמשתמשות בו יתעדכנו.`)
    } catch (e) { toast(e.message) }
    setBusy(false); reload()
  }
  async function removeItems(list) {
    const uses = list.flatMap(m => usedBy(m.id).map(g => g.name))
    if (!confirm(`למחוק ${list.length === 1 ? `את "${list[0].name}"` : `${list.length} קבצים`} מהספרייה?` +
      (uses.length ? `\n\nהם יוסרו גם משומר המסך של: ${[...new Set(uses)].join(', ')}` : '') + '\n\nאי אפשר לשחזר.')) return
    const ids = list.map(m => m.id)
    // take them out of every group first, so no group points to a missing file
    const touched = groups.filter(g => (g.screensaver?.items || []).some(i => ids.includes(i)))
    for (const g of touched) {
      const { error } = await sb.from('groups').update({ screensaver: { ...g.screensaver, items: g.screensaver.items.filter(i => !ids.includes(i)) } }).eq('id', g.id)
      if (error) return toast(`ההסרה מהקבוצה "${g.name}" נכשלה, ולכן לא מחקתי: ${error.message}`)
    }
    const { error } = await sb.from('media_library').delete().in('id', ids)
    if (error) { toast('המחיקה נכשלה: ' + error.message); load(); return reload() }
    const paths = list.map(m => m.path).filter(Boolean)
    if (paths.length) await sb.storage.from(BUCKET).remove(paths)
    await sb.from('audit_log').insert({ action: 'media_delete', details: { names: list.map(m => m.name), groups: touched.map(g => g.name) } })
    await refreshGroups(touched.map(g => g.id))
    setSel(new Set()); toast('נמחק'); load(); reload()
  }
  async function saveAssign() {
    const ids = [...sel], gids = [...assign]
    for (const gid of gids) {
      const g = groups.find(x => x.id === gid); const ss = { ...DEF_SS, ...(g.screensaver || {}) }
      const items = [...(ss.items || []), ...ids.filter(i => !(ss.items || []).includes(i))]
      const { error } = await sb.from('groups').update({ screensaver: { ...ss, enabled: true, items } }).eq('id', gid)
      if (error) return toast(`השיוך לקבוצה "${g.name}" נכשל: ${error.message}`)
    }
    await sb.from('audit_log').insert({ action: 'media_assign', details: { media: ids, groups: gids } })
    await refreshGroups(gids)
    toast(`${ids.length} קבצים נוספו לשומר המסך של ${gids.length} קבוצות`); setAssign(null); setSel(new Set()); load()
  }

  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const selected = (items || []).filter(m => sel.has(m.id))
  return <>
    <div className="card">
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}>🖼️ ספריית מדיה</h2>
        <span className="muted">תמונות וסרטונים לשומר המסך. כל קובץ יכול לשמש כמה קבוצות.</span>
        <div className="spacer" />
        <label className="btnfile">{busy ? 'מעלה…' : '⬆ העלאת תמונות וסרטונים'}
          <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple hidden disabled={busy} onChange={e => { upload([...e.target.files]); e.target.value = '' }} /></label>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input placeholder="חיפוש לפי שם או קבוצה…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        {[['all', 'הכול'], ['image', '🖼️ תמונות'], ['video', '🎬 סרטונים']].map(([k, t]) =>
          <button key={k} className={kind === k ? 'small' : 'ghost small'} onClick={() => setKind(k)}>{t} ({(items || []).filter(m => k === 'all' || m.kind === k).length})</button>)}
      </div>
      <div className="muted" style={{ marginTop: 6 }}>עד {MAX_MB} MB לקובץ. סרטונים מוצגים בטאבלט מגרסת הסוכן הבאה; תמונות כבר עכשיו.</div>
      {sel.size > 0 && <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <b>{sel.size} נבחרו:</b>
        <button className="small" onClick={() => setAssign(new Set())}>➕ שיוך לקבוצות</button>
        <button className="pink small" onClick={() => removeItems(selected)}>🗑️ מחיקה</button>
        <button className="ghost small" onClick={() => setSel(new Set())}>ביטול הבחירה</button></div>}
    </div>
    <div className="card">
      {items == null ? <div className="muted">טוען…</div> : !shown.length ? <div className="muted">{items.length ? 'לא נמצא קובץ שמתאים לחיפוש.' : 'הספרייה ריקה. מעלים תמונות או סרטונים בכפתור למעלה.'}</div> :
        <div className="mgrid">{shown.map(m => {
          const gs = usedBy(m.id)
          return <div key={m.id} className={`mcard ${sel.has(m.id) ? 'on' : ''}`}>
            <label className="mcheck"><input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} /></label>
            <a href={m.url} target="_blank" rel="noreferrer"><Thumb m={m} size={180} /></a>
            <b title={m.name}>{m.name}</b>
            <div className="muted" style={{ fontSize: 12 }}>{m.kind === 'video' ? 'סרטון' : 'תמונה'} {mb(m.size_bytes)}</div>
            <div className="muted" style={{ fontSize: 12 }} title={gs.map(g => g.name).join(', ')}>{gs.length ? `בשימוש ב-${gs.length} קבוצות: ${gs.slice(0, 2).map(g => g.name).join(', ')}${gs.length > 2 ? '…' : ''}` : 'לא בשימוש'}</div>
            <div className="row" style={{ gap: 4, marginTop: 4 }}>
              <button className="ghost small" onClick={() => rename(m)}>✏️ שם</button>
              <label className="btnfile small">🔁 החלפה<input type="file" hidden accept={m.kind === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/*'} onChange={e => { replace(m, e.target.files?.[0]); e.target.value = '' }} /></label>
              <button className="ghost small" onClick={() => removeItems([m])}>🗑️</button></div>
          </div> })}</div>}
    </div>
    {assign && <div className="modal-bg" onClick={() => setAssign(null)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
      <h3 style={{ marginTop: 0 }}>➕ שיוך {sel.size} קבצים לשומר מסך</h3>
      <p className="muted">הקבצים יתווספו לסוף הרשימה של כל קבוצה, ושומר המסך שלה יופעל.</p>
      <GroupsPick groups={groups} value={assign} onChange={setAssign} />
      <div className="row" style={{ marginTop: 10 }}><button className="green" disabled={!assign.size} onClick={saveAssign}>שיוך ל-{assign.size} קבוצות</button><button className="ghost" onClick={() => setAssign(null)}>ביטול</button></div>
    </div></div>}
  </>
}

async function refreshGroups(gids) {
  if (!gids.length) return
  const { data } = await sb.from('devices').select('id').in('group_id', gids)
  const ids = (data || []).map(d => d.id)
  if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
}

// ======================= one group's screensaver =======================
export function GroupScreensaver({ g, close, load, toast }) {
  const [items, reload] = useMedia(toast)
  const [mode, setMode] = useState(g.screensaver == null ? 'profile' : g.screensaver.enabled === false ? 'off' : 'own')
  const [ss, setSs] = useState({ ...DEF_SS, ...(g.screensaver || {}) })
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const byId = id => (items || []).find(m => m.id === id)
  const chosen = (ss.items || []).map(byId).filter(Boolean)
  const missing = items != null && (ss.items || []).some(id => !byId(id))
  const pool = (items || []).filter(m => !(ss.items || []).includes(m.id) && (!q || m.name.toLowerCase().includes(q.toLowerCase())))
  const setItems = list => setSs({ ...ss, items: list })
  const move = (i, d) => { const a = [...ss.items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setItems(a) }
  const videos = chosen.filter(m => m.kind === 'video')

  async function upload(files) {
    if (!files.length) return
    setBusy(true); const added = await addToLibrary(files, toast); setBusy(false)
    if (added.length) setItems([...(ss.items || []), ...added.map(m => m.id)])
    reload()
  }
  async function save() {
    if (mode === 'own' && !chosen.length) return toast('בחרו לפחות תמונה או סרטון אחד, או בחרו "לפי הפרופיל" או "כבוי".')
    const value = mode === 'profile' ? null : mode === 'off' ? { ...ss, enabled: false } : { ...ss, enabled: true, items: chosen.map(m => m.id) }
    setSaving(true)
    const { error } = await sb.from('groups').update({ screensaver: value }).eq('id', g.id)
    setSaving(false)
    if (error) return toast(/screensaver/.test(error.message) ? 'שומר המסך לקבוצות עוד לא הופעל בשרת.' : 'השמירה נכשלה: ' + error.message)
    await sb.from('audit_log').insert({ action: 'group_screensaver', details: { group: g.name, mode, items: value?.items?.length || 0 } })
    await refreshGroups([g.id])
    toast('שומר המסך נשמר. הטאבלטים בקבוצה מתעדכנים עכשיו.'); load(); close()
  }
  async function alwaysOn() {
    const { error } = await sb.from('groups').update({ screen_timeout_sec: 2147483 }).eq('id', g.id)
    toast(error ? 'השמירה נכשלה: ' + error.message : 'המסך בקבוצה יישאר דלוק תמיד'); if (!error) { await refreshGroups([g.id]); load() }
  }

  return <div className="modal-bg" onClick={close}><div className="modal wide tall" onClick={e => e.stopPropagation()}>
    <div className="row"><h3 style={{ margin: 0 }}>🖼️ שומר מסך: {g.name}</h3><div className="spacer" /><button className="icon" onClick={close}>✕</button></div>
    <div className="row" style={{ gap: 6, margin: '10px 0' }}>{[['profile', 'לפי הפרופיל'], ['own', 'שומר מסך לקבוצה'], ['off', 'כבוי בקבוצה']].map(([k, t]) =>
      <button key={k} className={mode === k ? 'small' : 'ghost small'} onClick={() => setMode(k)}>{t}</button>)}</div>
    {mode === 'profile' && <p className="muted">הקבוצה מציגה את שומר המסך שמוגדר בפרופיל שלה (אם הוא מופעל שם).</p>}
    {mode === 'off' && <p className="muted">בטאבלטים של הקבוצה לא יוצג שומר מסך, גם אם הוא מופעל בפרופיל.</p>}
    {mode === 'own' && <>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="muted">מופיע אחרי</span><input type="number" min="1" value={ss.idle_min} onChange={e => setSs({ ...ss, idle_min: Math.max(1, +e.target.value || 1) })} style={{ width: 64 }} />
        <span className="muted">דקות בלי נגיעה. כל תמונה</span><input type="number" min="2" value={ss.seconds} onChange={e => setSs({ ...ss, seconds: Math.max(2, +e.target.value || 2) })} style={{ width: 64 }} /><span className="muted">שניות</span></div>
      {g.screen_timeout_sec !== 2147483 && <div className="bnote" style={{ marginTop: 8 }}>שומר המסך מוצג רק כשהמסך דלוק. כרגע המסך בקבוצה נכבה אחרי {Math.round((g.screen_timeout_sec ?? 300) / 60)} דקות.
        <button className="small" onClick={alwaysOn}>☀️ מסך דולק תמיד</button></div>}
      {videos.length > 0 && <div className="bnote" style={{ marginTop: 8 }}>🎬 {videos.length > 1 ? `נבחרו ${videos.length} סרטונים, ויוצג הראשון שבהם (לולאה, בלי קול). ` : 'הסרטון מוצג בלולאה בלי קול. '}
        סרטונים מוצגים מגרסת הסוכן הבאה. בגרסה הנוכחית יוצגו רק התמונות.</div>}
      {missing && <div className="bnote" style={{ marginTop: 8 }}>חלק מהקבצים שנבחרו נמחקו מהספרייה, והם יוסרו בשמירה.</div>}
      <h4>בשומר המסך ({chosen.length}) · לפי הסדר</h4>
      {!chosen.length ? <div className="muted">עוד לא נבחר כלום. בוחרים מהספרייה למטה או מעלים קבצים חדשים.</div> :
        <div className="mgrid">{chosen.map((m, i) => <div key={m.id} className="mcard">
          <Thumb m={m} size={140} /><b title={m.name}>{i + 1}. {m.name}</b>
          <div className="row" style={{ gap: 4 }}>
            <button className="ghost small" disabled={i === 0} onClick={() => move(i, -1)} title="קודם">▶</button>
            <button className="ghost small" disabled={i === chosen.length - 1} onClick={() => move(i, 1)} title="אחר כך">◀</button>
            <button className="ghost small" onClick={() => setItems(ss.items.filter(x => x !== m.id))}>✕ הסרה</button></div>
        </div>)}</div>}
      <h4>הוספה מהספרייה</h4>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="חיפוש בספרייה…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
        <label className="btnfile">{busy ? 'מעלה…' : '⬆ העלאה חדשה'}<input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple hidden disabled={busy} onChange={e => { upload([...e.target.files]); e.target.value = '' }} /></label></div>
      {items == null ? <div className="muted">טוען…</div> : !pool.length ? <div className="muted" style={{ marginTop: 6 }}>{items.length ? 'אין עוד קבצים שמתאימים.' : 'הספרייה ריקה.'}</div> :
        <div className="mgrid" style={{ marginTop: 8 }}>{pool.map(m => <div key={m.id} className="mcard pick" onClick={() => setItems([...(ss.items || []), m.id])} title="לחיצה מוסיפה">
          <Thumb m={m} size={120} /><b title={m.name}>➕ {m.name}</b></div>)}</div>}
    </>}
    <div className="row" style={{ marginTop: 12 }}><button className="green" disabled={saving} onClick={save}>{saving ? 'שומר…' : '💾 שמירה'}</button><button className="ghost" onClick={close}>ביטול</button></div>
  </div></div>
}
