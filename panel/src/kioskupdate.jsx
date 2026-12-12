import { createPortal } from 'react-dom'
import React, { useState } from 'react'
import { sb } from './supabase.js'

const online = d => d.last_seen && Date.now() - new Date(d.last_seen) < 10 * 60e3

/** Main-menu button: update the kiosk app (Tabletkeff) and refresh settings on all tablets. */
export function KioskUpdate({ devices = [], groups = [], settings, toast, load }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [scope, setScope] = useState('all')
  const latest = settings?.agent_version_code || 0
  const list = devices.filter(d => d.status !== 'retired' && (scope === 'all' || d.group_id === scope))
  const old = list.filter(d => latest && (d.app_version || 0) < latest)
  const oldAll = devices.filter(d => latest && (d.app_version || 0) < latest)
  async function send(type, ids, label) {
    if (!ids.length) return toast('אין מכשירים לשליחה')
    setBusy(label)
    const { error } = await sb.rpc('send_command', { p_device_ids: ids, p_type: type, p_payload: {} })
    setBusy('')
    toast(error ? error.message : `${label} נשלח ל-${ids.length} מכשירים`)
    load?.()
  }
  return (
    <>
      <button className={`kup ${oldAll.length ? 'has' : ''}`} title="עדכון קיוסק" aria-label="עדכון קיוסק" onClick={() => setOpen(true)}>
        ⟳<span className="kup-t">עדכון קיוסק</span>{oldAll.length > 0 && <b>{oldAll.length}</b>}
      </button>
      {open && createPortal(<div className="modal-bg" onClick={() => setOpen(false)}><div className="modal kup-m" onClick={e => e.stopPropagation()}>
        <div className="row"><h3 style={{ margin: 0, flex: 1 }}>⟳ עדכון קיוסק</h3><button className="ghost small" onClick={() => setOpen(false)}>✕</button></div>
        <div className="kup-stats">
          <div><b>v{latest || '—'}</b><span>הגרסה האחרונה</span></div>
          <div className="g"><b>{list.length - old.length}</b><span>מעודכנים</span></div>
          <div className={old.length ? 'r' : ''}><b>{old.length}</b><span>צריכים עדכון</span></div>
          <div><b>{list.filter(online).length}</b><span>מחוברים עכשיו</span></div>
        </div>
        <label className="muted">על אילו מכשירים:</label>
        <select value={scope} onChange={e => setScope(e.target.value)}>
          <option value="all">כל המכשירים ({devices.length})</option>
          {groups.filter(g => devices.some(d => d.group_id === g.id)).map(g => <option key={g.id} value={g.id}>{g.name} ({devices.filter(d => d.group_id === g.id).length})</option>)}
        </select>
        <div className="kup-acts">
          <button className="green" disabled={!!busy || !old.length} onClick={() => send('update_agent', old.map(d => d.id), 'עדכון גרסה')}>⬆️ עדכון גרסת הקיוסק ({old.length})</button>
          <button disabled={!!busy || !list.length} onClick={() => send('refresh', list.map(d => d.id), 'רענון הגדרות')}>🔄 רענון הגדרות ותכנים ({list.length})</button>
          <button className="ghost" disabled={!!busy || !list.length} onClick={() => send('relock', list.map(d => d.id), 'נעילה מחדש')}>🔐 נעילת קיוסק מחדש ({list.length})</button>
          <button className="ghost" disabled={!!busy || !list.length} onClick={() => confirm(`להפעיל מחדש את Tabletkeff ב-${list.length} מכשירים?`) && send('restart_app', list.map(d => d.id), 'הפעלה מחדש')}>♻️ הפעלה מחדש של הקיוסק</button>
        </div>
        {busy && <p className="muted">שולח… {busy}</p>}
        {old.length > 0 && <details><summary className="muted">מכשירים בגרסה ישנה ({old.length})</summary>
          <div className="kup-list">{old.map(d => <div key={d.id}><span>{online(d) ? '🟢' : '⚪'}</span>{d.name}<span className="muted">v{d.app_version || '?'}</span></div>)}</div></details>}
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>הטאבלטים מתעדכנים לבד גם בלי הכפתור, בסנכרון הבא. הכפתור מזרז את זה. מכשיר כבוי יקבל את הפקודה כשיידלק.</p>
      </div></div>, document.body)}
    </>
  )
}
