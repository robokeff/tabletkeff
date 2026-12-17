import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

// RoboKeff's videos for the logo: when a child taps the RoboKeff logo, the tablet opens promo.html, which shows the
// logo big with the phone number and plays these videos one after the other (✕ closes at any moment).
// Owner only (main admin): YouTube links or uploaded video files, in the order set here.

export const PROMO_PAGE = 'https://robokeff.github.io/tabletkeff/promo.html'
const BUCKET = 'screensaver'
const MAX_MB = 200
const ytId = u => { try { const x = new URL(u.trim()); if (x.hostname.endsWith('youtu.be')) return x.pathname.slice(1, 12);
  if (!/(^|\.)youtube(-nocookie)?\.com$/.test(x.hostname)) return ''
  return x.searchParams.get('v') || (x.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/) || [])[2] || '' } catch { return '' } }
const errText = e => {
  const m = e?.message || String(e || '')
  if (e?.code === '42501' || /permission|row-level security|not allowed/i.test(m)) return 'אין הרשאה. רק המנהל הראשי יכול לערוך את סרטוני הלוגו.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב.'
  if (/does not exist|PGRST20[25]/.test(m) || e?.code === '42P01') return 'טבלת סרטוני הלוגו עוד לא הותקנה במסד הנתונים.'
  if (/exceeded the maximum|too large|Payload too large|413/i.test(m)) return `הקובץ גדול מדי. אפשר עד ${MAX_MB}MB, או להעלות ליוטיוב ולהוסיף קישור.`
  if (/mime type|not supported/i.test(m)) return 'סוג הקובץ לא נתמך. אפשר MP4, WEBM או MOV.'
  return m || 'משהו השתבש. נסו שוב.'
}

async function uploadVideo(file, onPct) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) throw new Error('mime type not supported')
  if (file.size > MAX_MB * 1024 * 1024) throw new Error('too large')
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4'
  const path = `promo/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  onPct?.('מעלה…')
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw error
  return { path, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }
}
const removeFile = async p => { if (p) await sb.storage.from(BUCKET).remove([p]).catch(() => {}) }

export function Promo({ toast }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [link, setLink] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState('')
  const [edit, setEdit] = useState(null)

  async function load() {
    const { data, error } = await sb.from('promo_videos').select('*').order('ord').order('created_at')
    if (error) { setErr(errText(error)); setRows([]); return }
    setErr(''); setRows(data)
  }
  useEffect(() => { load() }, [])
  const fail = e => { const t = errText(e); setErr(t); toast?.('⚠️ ' + t) }
  const nextOrd = () => (rows?.length ? Math.max(...rows.map(r => r.ord)) + 1 : 0)

  async function addLink() {
    const id = ytId(link)
    if (!id) { setErr('הקישור לא נראה כמו סרטון יוטיוב. מעתיקים את הכתובת מדף הסרטון (youtube.com/watch?v=… או youtu.be/…).'); return }
    setBusy('add')
    const { error } = await sb.from('promo_videos').insert({ kind: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, title: title.trim(), ord: nextOrd() })
    setBusy('')
    if (error) return fail(error)
    setLink(''); setTitle(''); toast?.('🎬 הסרטון נוסף לרשימה'); load()
  }
  async function addFile(file) {
    if (!file) return
    setBusy('upload'); setErr('')
    try {
      const f = await uploadVideo(file, setBusy)
      const { error } = await sb.from('promo_videos').insert({ kind: 'file', url: f.url, file_path: f.path, title: title.trim() || file.name.replace(/\.[^.]+$/, ''), ord: nextOrd() })
      if (error) { await removeFile(f.path); throw error }
      setTitle(''); toast?.('🎬 הקובץ הועלה ונוסף לרשימה'); load()
    } catch (e) { fail(e) } finally { setBusy('') }
  }
  async function replaceFile(r, file) {
    if (!file) return
    setBusy(r.id); setErr('')
    try {
      const f = await uploadVideo(file)
      const { error } = await sb.from('promo_videos').update({ kind: 'file', url: f.url, file_path: f.path }).eq('id', r.id)
      if (error) { await removeFile(f.path); throw error }
      await removeFile(r.file_path); toast?.('🔄 הקובץ הוחלף'); load()
    } catch (e) { fail(e) } finally { setBusy('') }
  }
  async function saveEdit() {
    const r = edit; const patch = { title: r.title.trim() }
    if (r.kind === 'youtube') { const id = ytId(r.url); if (!id) { setErr('הקישור לא נראה כמו סרטון יוטיוב.'); return } patch.url = `https://www.youtube.com/watch?v=${id}` }
    const { error } = await sb.from('promo_videos').update(patch).eq('id', r.id)
    if (error) return fail(error)
    setEdit(null); toast?.('✓ נשמר'); load()
  }
  async function remove(r) {
    if (!confirm(`למחוק את "${r.title || 'הסרטון'}" מסרטוני הלוגו?`)) return
    const { error } = await sb.from('promo_videos').delete().eq('id', r.id)
    if (error) return fail(error)
    await removeFile(r.file_path); toast?.('🗑️ הסרטון נמחק'); load()
  }
  async function move(i, d) {
    const a = rows[i], b = rows[i + d]; if (!a || !b) return
    const list = rows.slice(); list[i] = b; list[i + d] = a; setRows(list)
    const res = await Promise.all(list.map((r, k) => r.ord === k ? null : sb.from('promo_videos').update({ ord: k }).eq('id', r.id)))
    const e = res.find(x => x && x.error); if (e) fail(e.error)
    load()
  }

  return <div className="card">
    <h2>🎞️ סרטוני הלוגו של רובוכיף</h2>
    <p className="muted">ילד שנוגע בלוגו של רובוכיף רואה את הלוגו בגדול עם הטלפון, והסרטונים כאן מתנגנים ברצף לפי הסדר. כפתור "✕ סגירה" סוגר בכל רגע. בלי סרטונים: רק הלוגו והטלפון.</p>
    <p className="muted">הלוגו שבכותרת מסך הבית שייך לאפליקציית הטאבלט. הנגיעה בו תפתח את הדף הזה בגרסת האפליקציה הבאה, אחרי ש-Google תאשר. <a href={PROMO_PAGE} target="_blank" rel="noopener">לצפייה בדף ▸</a></p>
    {err && <p className="err" role="alert">⚠️ {err}</p>}
    <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <input placeholder="שם הסרטון (לא חובה)" value={title} onChange={e => setTitle(e.target.value)} style={{ minWidth: 180 }} />
      <input placeholder="קישור יוטיוב" value={link} dir="ltr" onChange={e => setLink(e.target.value)} onKeyDown={e => e.key === 'Enter' && addLink()} style={{ minWidth: 260, flex: 1 }} />
      <button onClick={addLink} disabled={!link.trim() || !!busy}>{busy === 'add' ? 'מוסיף…' : '＋ קישור יוטיוב'}</button>
      <label className="ghost btn-like" style={{ cursor: busy ? 'default' : 'pointer' }}>{busy === 'upload' || busy === 'מעלה…' ? 'מעלה…' : '⬆️ העלאת קובץ וידאו'}
        <input type="file" accept="video/mp4,video/webm,video/quicktime" style={{ display: 'none' }} disabled={!!busy} onChange={e => { addFile(e.target.files?.[0]); e.target.value = '' }} /></label>
    </div>
    <small className="muted">קבצים: MP4, WEBM או MOV עד {MAX_MB}MB. קובץ גדול יותר עדיף להעלות ליוטיוב ולהוסיף קישור.</small>
    {rows === null ? <p className="muted">טוען…</p> : !rows.length ? <p className="muted">עוד אין סרטונים. כרגע הנגיעה בלוגו מראה רק את הלוגו והטלפון.</p> :
      <table style={{ marginTop: 12 }}><thead><tr><th>#</th><th>סרטון</th><th>סוג</th><th>סדר</th><th></th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id}>
          <td>{i + 1}</td>
          <td>{edit?.id === r.id
            ? <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} placeholder="שם הסרטון" />
                {r.kind === 'youtube' && <input value={edit.url} dir="ltr" onChange={e => setEdit({ ...edit, url: e.target.value })} style={{ minWidth: 240 }} />}
                <button className="small" onClick={saveEdit}>שמירה</button><button className="ghost small" onClick={() => setEdit(null)}>ביטול</button></div>
            : <><b>{r.title || '(בלי שם)'}</b><br /><a href={r.url} target="_blank" rel="noopener" className="muted" dir="ltr">{r.kind === 'youtube' ? r.url.replace('https://www.', '') : 'קובץ שהועלה ▸'}</a></>}</td>
          <td>{r.kind === 'youtube' ? '▶️ יוטיוב' : '📁 קובץ'}</td>
          <td style={{ whiteSpace: 'nowrap' }}><button className="ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="למעלה">▲</button>
            <button className="ghost small" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="למטה">▼</button></td>
          <td style={{ whiteSpace: 'nowrap' }}>
            <button className="ghost small" onClick={() => setEdit({ id: r.id, kind: r.kind, title: r.title || '', url: r.url })}>✏️ עריכה</button>
            {r.kind === 'file' && <label className="ghost small btn-like" style={{ cursor: 'pointer' }}>{busy === r.id ? 'מעלה…' : '🔄 החלפת קובץ'}
              <input type="file" accept="video/mp4,video/webm,video/quicktime" style={{ display: 'none' }} onChange={e => { replaceFile(r, e.target.files?.[0]); e.target.value = '' }} /></label>}
            <button className="danger small" onClick={() => remove(r)}>🗑️ מחיקה</button></td>
        </tr>)}</tbody></table>}
  </div>
}
