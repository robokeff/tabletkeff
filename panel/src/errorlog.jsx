import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { sb } from './supabase.js'

const SRC = { panel: '🖥️ פאנל הניהול', tablet_page: '📄 דפים בטאבלט', tablet: '📱 הטאבלט עצמו', server: '🗄️ שרת' }
const when = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
const errText = e => e?.message?.includes('permission') || e?.code === '42501' ? 'אין הרשאה לפעולה הזו. צריך להיות מחובר כמנהל.' : (e?.message || 'משהו השתבש')

// open errors count for the side menu badge
export function useOpenErrors(on) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!on) return
    const get = () => sb.from('site_errors').select('id', { count: 'exact', head: true }).eq('resolved', false).then(({ count }) => setN(count || 0), () => {})
    get(); const t = setInterval(get, 60000); window.tkErrorsChanged = get
    return () => clearInterval(t)
  }, [on])
  return n
}

export function ErrorLog({ devices = [], toast }) {
  const [rows, setRows] = useState(null)
  const [loadErr, setLoadErr] = useState('')
  const [state, setState] = useState('open')
  const [src, setSrc] = useState('')
  const [area, setArea] = useState('')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(new Set())
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const devName = useMemo(() => Object.fromEntries(devices.map(d => [d.id, d.name || d.model || 'טאבלט'])), [devices])

  const load = useCallback(async () => {
    const { data, error } = await sb.from('site_errors').select('*').order('last_at', { ascending: false }).limit(2000)
    if (error) { setLoadErr(errText(error)); setRows([]); return }
    setLoadErr(''); setRows(data || []); window.tkErrorsChanged?.()
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])

  const base = (rows || []).filter(r => (state === 'all' || (state === 'open' ? !r.resolved : r.resolved)) && (!src || r.source === src))
  const areas = useMemo(() => { const m = {}; base.forEach(r => { m[r.area] = (m[r.area] || 0) + 1 }); return Object.entries(m).sort((a, b) => b[1] - a[1]) }, [base])
  const ql = q.trim().toLowerCase()
  const list = base.filter(r => (!area || r.area === area) && (!ql || [r.message, r.area, r.url, devName[r.device_id], r.note, JSON.stringify(r.details || {})].join(' ').toLowerCase().includes(ql)))
  const counts = useMemo(() => { const c = { open: 0, done: 0 }; (rows || []).forEach(r => c[r.resolved ? 'done' : 'open']++); return c }, [rows])

  async function run(label, fn) {
    setBusy(true)
    try { const { error } = await fn(); if (error) throw error; toast?.(label); setSel(new Set()); await load() }
    catch (e) { toast?.(`הפעולה לא הצליחה: ${errText(e)}`) }
    setBusy(false)
  }
  const mark = (ids, done) => run(done ? `✓ סומן כטופל (${ids.length})` : `נפתח מחדש (${ids.length})`,
    () => sb.from('site_errors').update({ resolved: done, resolved_at: done ? new Date().toISOString() : null }).in('id', ids))
  const del = ids => { if (confirm(`למחוק ${ids.length === 1 ? 'את השגיאה הזו' : `${ids.length} שגיאות`} מהיומן? אם היא תקרה שוב, היא תירשם מחדש.`)) run(`🗑 נמחקו ${ids.length}`, () => sb.from('site_errors').delete().in('id', ids)) }
  const delResolved = () => { const n = counts.done; if (!n) return toast?.('אין שגיאות שטופלו למחיקה'); if (confirm(`למחוק את כל ${n} השגיאות שסומנו כטופלו?`)) run(`🗑 נמחקו ${n} שגיאות שטופלו`, () => sb.from('site_errors').delete().eq('resolved', true)) }
  const saveNote = (r, note) => run('ההערה נשמרה', () => sb.from('site_errors').update({ note: note.trim() || null }).eq('id', r.id))
  const copy = r => {
    const txt = [`מקור: ${SRC[r.source] || r.source}`, `אזור: ${r.area}`, `שגיאה: ${r.message}`, `כמה פעמים: ${r.count}`, `ראשונה: ${when(r.first_at)}`, `אחרונה: ${when(r.last_at)}`,
      r.device_id ? `טאבלט: ${devName[r.device_id] || r.device_id}` : '', r.url ? `כתובת: ${r.url}` : '', r.user_agent ? `דפדפן: ${r.user_agent}` : '', `פרטים: ${JSON.stringify(r.details || {}, null, 2)}`].filter(Boolean).join('\n')
    navigator.clipboard?.writeText(txt).then(() => toast?.('הפרטים הועתקו'), () => toast?.('לא הצלחנו להעתיק. אפשר לסמן את הטקסט ולהעתיק ידנית.'))
  }
  const ids = [...sel].filter(id => list.some(r => r.id === id))
  const allOn = list.length > 0 && list.every(r => sel.has(r.id))

  return (
    <div className="card errlog">
      <h2>🐞 יומן שגיאות</h2>
      <p className="muted">כל שגיאה בפאנל, בדפים שנפתחים בטאבלטים (תיקיות, סרטונים, לוח שנה), קריסות של אפליקציית הטאבלט, התקנות שנכשלו ופקודות שנכשלו נרשמת כאן אוטומטית. שגיאה שחוזרת נספרת באותה שורה.</p>
      {loadErr && <div className="note">⚠️ לא הצלחנו לטעון את היומן: {loadErr} <button className="small" onClick={load}>לנסות שוב</button></div>}
      <div className="row" style={{ marginBottom: 8 }}>
        {[['open', `פתוחות (${counts.open})`], ['done', `טופלו (${counts.done})`], ['all', 'הכול']].map(([k, t]) =>
          <button key={k} className={`small ${state === k ? '' : 'ghost'}`} onClick={() => { setState(k); setArea(''); setSel(new Set()) }}>{t}</button>)}
        <select value={src} onChange={e => { setSrc(e.target.value); setArea('') }} style={{ width: 'auto' }}>
          <option value="">כל המקורות</option>{Object.entries(SRC).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <input placeholder="🔍 חיפוש בשגיאות, טאבלט, כתובת…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
        <button className="small ghost" onClick={load}>🔄 רענון</button>
      </div>
      {areas.length > 1 && <div className="chips" style={{ marginBottom: 8 }}>
        <button className={`small ${area ? 'ghost' : ''}`} onClick={() => setArea('')}>כל האזורים</button>
        {areas.map(([a, n]) => <button key={a} className={`small ${area === a ? '' : 'ghost'}`} onClick={() => setArea(area === a ? '' : a)}>{a} · {n}</button>)}
      </div>}
      <div className="row" style={{ marginBottom: 8 }}>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(list.map(r => r.id)))} /> סימון הכול ({list.length})</label>
        {ids.length > 0 && <>
          <span className="muted">נבחרו {ids.length}</span>
          <button className="small" disabled={busy} onClick={() => mark(ids, true)}>✓ סימון כטופל</button>
          <button className="small ghost" disabled={busy} onClick={() => mark(ids, false)}>↩ פתיחה מחדש</button>
          <button className="small ghost" disabled={busy} onClick={() => del(ids)}>🗑 מחיקה</button>
        </>}
        <span style={{ flex: 1 }} />
        <button className="small ghost" disabled={busy} onClick={delResolved}>🧹 מחיקת כל מה שטופל</button>
      </div>
      {rows === null ? <p className="muted">טוען…</p> : !list.length ? <p className="muted">{state === 'open' && !q && !src ? '🎉 אין שגיאות פתוחות.' : 'אין שגיאות שמתאימות לסינון.'}</p> :
        <div className="errlist">{list.map(r => {
          const isOpen = open === r.id
          return <div key={r.id} className={`erow ${r.resolved ? 'done' : ''}`}>
            <div className="erow-h">
              <input type="checkbox" checked={sel.has(r.id)} onChange={() => { const s = new Set(sel); s.has(r.id) ? s.delete(r.id) : s.add(r.id); setSel(s) }} />
              <div className="erow-m" onClick={() => setOpen(isOpen ? null : r.id)}>
                <b>{r.resolved ? '✅ ' : ''}{r.message}</b>
                <span className="muted">{SRC[r.source] || r.source} · {r.area}{r.device_id ? ` · ${devName[r.device_id] || 'טאבלט'}` : ''} · {r.count > 1 ? `${r.count} פעמים · ` : ''}אחרונה {when(r.last_at)}</span>
                {r.note && <span className="muted">📝 {r.note}</span>}
              </div>
              <button className="small ghost" title={r.resolved ? 'פתיחה מחדש' : 'סימון כטופל'} disabled={busy} onClick={() => mark([r.id], !r.resolved)}>{r.resolved ? '↩' : '✓'}</button>
            </div>
            {isOpen && <div className="erow-d">
              <div className="muted">ראשונה: {when(r.first_at)} · אחרונה: {when(r.last_at)}{r.resolved_at ? ` · טופלה: ${when(r.resolved_at)}` : ''}</div>
              {r.url && <div className="muted" dir="ltr" style={{ wordBreak: 'break-all' }}>{r.url}</div>}
              {r.user_agent && <div className="muted" dir="ltr" style={{ wordBreak: 'break-all' }}>{r.user_agent}</div>}
              {r.details && Object.keys(r.details).length > 0 && <pre dir="ltr">{JSON.stringify(r.details, null, 2)}</pre>}
              <NoteEdit r={r} onSave={saveNote} busy={busy} />
              <div className="row">
                <button className="small ghost" onClick={() => copy(r)}>📋 העתקת הפרטים</button>
                <button className="small ghost" disabled={busy} onClick={() => del([r.id])}>🗑 מחיקה</button>
              </div>
            </div>}
          </div>
        })}</div>}
    </div>
  )
}

function NoteEdit({ r, onSave, busy }) {
  const [v, setV] = useState(r.note || '')
  useEffect(() => setV(r.note || ''), [r.note])
  return <div className="row">
    <input placeholder="הערה (למשל מה תוקן)" value={v} onChange={e => setV(e.target.value)} style={{ flex: 1 }} />
    <button className="small" disabled={busy || v === (r.note || '')} onClick={() => onSave(r, v)}>שמירת הערה</button>
  </div>
}
