import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

// Everything that is settings or assignments: tablets and their groups, groups and their profiles, schools, brands, the whitelist.
// Secrets (device keys, enrollment and publish tokens) stay out of the file.
export const BACKUP_TABLES = ['groups', 'profiles', 'profile_order', 'devices', 'brands', 'library', 'contracts', 'school_managers',
  'teachers', 'school_holidays', 'video_groups', 'video_sources', 'videos', 'link_icons', 'automations', 'wa_numbers', 'settings_global']
const DROP = { devices: ['secret_hash', 'thumb'], settings_global: ['enroll_secret', 'publish_token', 'immersive_token'] }

async function readAll(t) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(t).select('*').range(from, from + 999)
    if (error) throw new Error(`${t}: ${error.message}`)
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

function download(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }))
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
const stamp = d => new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Jerusalem' }).slice(0, 16).replace(' ', '_').replace(':', '-')
const countsLine = c => c ? `${c.devices ?? 0} מכשירים · ${c.groups ?? 0} קבוצות · ${c.profiles ?? 0} פרופילים` : ''

export function Backups({ toast }) {
  const [busy, setBusy] = useState('')
  const [list, setList] = useState(null) // null = loading, false = daily backup not set up yet
  const [err, setErr] = useState('')

  async function loadList() {
    const all = []
    for (const dir of ['auto', 'manual']) {
      const { data, error } = await sb.storage.from('backups').list(dir, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } })
      if (error) { setList(false); if (!/not found|does not exist/i.test(error.message)) setErr(error.message); return }
      all.push(...(data || []).filter(f => f.name.endsWith('.json')).map(f => ({ path: `${dir}/${f.name}`, kind: dir, at: f.created_at, size: f.metadata?.size })))
    }
    setErr(''); setList(all.sort((a, b) => String(b.at).localeCompare(String(a.at))))
  }
  useEffect(() => { loadList() }, [])

  async function downloadNow() {
    setBusy('now')
    try {
      const data = {}
      for (const t of BACKUP_TABLES) {
        const rows = await readAll(t)
        data[t] = DROP[t] ? rows.map(r => { const x = { ...r }; DROP[t].forEach(k => delete x[k]); return x }) : rows
      }
      const counts = Object.fromEntries(BACKUP_TABLES.map(t => [t, data[t].length]))
      download(`tabletkeff-backup_${stamp(Date.now())}.json`, { app: 'tabletkeff', made_at: new Date().toISOString(), counts, data })
      toast(`הגיבוי ירד למחשב · ${countsLine(counts)}`)
    } catch (e) { toast(`הגיבוי לא הורד: ${e.message}. נסו שוב בעוד רגע.`) }
    setBusy('')
  }

  async function saveNow() {
    setBusy('save')
    const { data, error } = await sb.functions.invoke('daily-backup', { body: {} })
    setBusy('')
    if (error || data?.error) return toast(`הגיבוי לא נשמר בשרת: ${data?.error || error.message}`)
    toast(`גיבוי נשמר בשרת ✓ · ${countsLine(data.counts)}`); loadList()
  }

  async function downloadSaved(b) {
    setBusy('dl' + b.path)
    const { data, error } = await sb.storage.from('backups').download(b.path)
    setBusy('')
    if (error) return toast(`הגיבוי לא הורד: ${error.message}`)
    const url = URL.createObjectURL(data); const a = document.createElement('a')
    a.href = url; a.download = `tabletkeff-backup_${b.kind}_${b.path.split('/')[1]}`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  async function remove(b) {
    if (!confirm(`למחוק את הגיבוי מ-${new Date(b.at).toLocaleString('he-IL')}? זה לא נוגע בנתונים עצמם, רק בעותק הגיבוי.`)) return
    const { error } = await sb.storage.from('backups').remove([b.path])
    if (error) return toast(`הגיבוי לא נמחק: ${error.message}`)
    toast('הגיבוי נמחק'); loadList()
  }

  return (
    <div className="card">
      <h2>💾 גיבויים</h2>
      <p className="muted">הגיבוי כולל את כל ההגדרות והשיוכים: מכשירים והקבוצה של כל אחד, קבוצות (בתי ספר) והפרופיל של כל אחת, פרופילים, מיתוגים, רשימה לבנה, חוזים, מורים ורכזים, סרטונים וחגים. מפתחות ההצפנה של המכשירים לא נכנסים לקובץ.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button className="green" disabled={!!busy} onClick={downloadNow}>{busy === 'now' ? 'מכין קובץ…' : '⬇️ הורדת גיבוי עכשיו'}</button>
        {list !== false && <button className="ghost" disabled={!!busy} onClick={saveNow}>{busy === 'save' ? 'שומר…' : '☁️ שמירת גיבוי בשרת עכשיו'}</button>}
      </div>
      <h3>גיבויים יומיים בשרת</h3>
      {err && <p className="muted">לא הצלחתי לטעון את רשימת הגיבויים: {err}</p>}
      {list === null && <p className="muted">טוען…</p>}
      {list === false && !err && <p className="muted">הגיבוי היומי האוטומטי עוד לא הופעל בשרת. עד אז אפשר להוריד גיבוי ידני בכפתור למעלה.</p>}
      {Array.isArray(list) && (list.length === 0 ? <p className="muted">עוד אין גיבויים שמורים. הגיבוי האוטומטי רץ כל לילה ב-03:00 ונשמר 30 יום.</p> :
        <>
          <p className="muted">גיבוי אוטומטי רץ כל לילה ב-03:00 ונשמר 30 יום. גיבויים ידניים נשמרים עד שמוחקים אותם.</p>
          <table><thead><tr><th>מתי</th><th>סוג</th><th>גודל</th><th></th></tr></thead><tbody>
            {list.map(b => <tr key={b.path}>
              <td>{new Date(b.at).toLocaleString('he-IL')}</td>
              <td className="muted">{b.kind === 'manual' ? 'ידני' : 'אוטומטי'}</td>
              <td className="muted">{b.size ? `${Math.round(b.size / 1024)} KB` : ''}</td>
              <td className="row" style={{ gap: 6 }}>
                <button className="ghost small" disabled={!!busy} onClick={() => downloadSaved(b)}>{busy === 'dl' + b.path ? '…' : '⬇️ הורדה'}</button>
                <button className="ghost small" onClick={() => remove(b)}>🗑️</button></td>
            </tr>)}
          </tbody></table>
        </>)}
    </div>
  )
}
