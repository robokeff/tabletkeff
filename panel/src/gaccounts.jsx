import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

// Google accounts the tablets sign in to (no passwords are stored). The server hands each new tablet
// the next active account with room; agent v100 types that address into Google's sign-in screen.
export const accLower = s => (s || '').trim().toLowerCase()
export function deviceGoogle(d, accounts = []) {
  const assigned = accounts.find(a => a.id === d.google_account_id)
  const actual = accLower(d.info?.google_account) || null
  const mismatch = !!(assigned && actual && accLower(assigned.email) !== actual)
  return { assigned, actual, mismatch }
}

export function useGoogleAccounts(toast) {
  const [list, setList] = useState(null)
  const load = async () => {
    const { data, error } = await sb.from('google_accounts').select('*').order('created_at')
    if (error) { toast?.('לא הצלחתי לטעון את חשבונות Google: ' + error.message); setList([]); return }
    setList(data)
  }
  useEffect(() => { load() }, [])
  return [list, load]
}

export function GoogleAccounts({ devices = [], toast, load: loadAll, focus }) {
  const [list, reload] = useGoogleAccounts(toast)
  const [edit, setEdit] = useState(null)   // {id?, email, max_devices, outside_devices, note, active}
  const [open, setOpen] = useState(null)   // account id whose devices are shown
  const live = devices.filter(d => d.status !== 'retired')
  const used = a => live.filter(d => d.google_account_id === a.id)
  const count = a => used(a).length + (a.outside_devices || 0)
  const hasRoom = (list || []).some(a => a.active && count(a) < a.max_devices)
  const waiting = live.filter(d => !d.info?.google_account && !d.google_account_id)

  async function save() {
    const email = accLower(edit.email)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('כתובת האימייל לא תקינה')
    const max = parseInt(edit.max_devices, 10), out = parseInt(edit.outside_devices || 0, 10)
    if (!(max > 0)) return toast('מספר המכשירים לחשבון צריך להיות לפחות 1')
    if (!(out >= 0)) return toast('מספר המכשירים מחוץ למערכת לא תקין')
    const row = { email, max_devices: max, outside_devices: out, note: edit.note?.trim() || null, active: edit.active !== false }
    const { error } = edit.id ? await sb.from('google_accounts').update(row).eq('id', edit.id) : await sb.from('google_accounts').insert(row)
    if (error) return toast(error.code === '23505' ? 'האימייל הזה כבר ברשימה' : 'השמירה נכשלה: ' + error.message)
    toast(edit.id ? 'החשבון עודכן' : 'החשבון נוסף. טאבלטים חדשים ישובצו אליו כשיש בו מקום')
    setEdit(null); reload()
  }
  async function toggle(a) {
    const { error } = await sb.from('google_accounts').update({ active: !a.active }).eq('id', a.id)
    if (error) return toast('השינוי נכשל: ' + error.message)
    toast(a.active ? 'החשבון הושבת: טאבלטים חדשים לא ישובצו אליו' : 'החשבון הופעל מחדש'); reload()
  }
  async function remove(a) {
    if (used(a).length) return toast(`יש ${used(a).length} מכשירים ששובצו לחשבון הזה. אפשר להשבית אותו במקום למחוק`)
    if (!confirm(`למחוק את ${a.email} מהרשימה? (החשבון עצמו בגוגל לא נמחק)`)) return
    const { error } = await sb.from('google_accounts').delete().eq('id', a.id)
    if (error) return toast('המחיקה נכשלה: ' + error.message)
    toast('החשבון הוסר מהרשימה'); reload()
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}>👤 חשבונות Google לטאבלטים</h2>
        <button onClick={() => setEdit({ email: '', max_devices: 30, outside_devices: 0, note: '', active: true })}>➕ הוספת חשבון</button>
      </div>
      <p className="muted">כל טאבלט חדש מקבל לבד את החשבון הבא שיש בו מקום, והאימייל מוקלד לבד במסך הכניסה של Google (צריך ששירות הנגישות של Tabletkeff יהיה דלוק בטאבלט). את הסיסמה מקלידים בטאבלט, והיא לא נשמרת כאן.</p>
      {list && !hasRoom && <div className="warn-box">⚠️ אין חשבון עם מקום פנוי. טאבלטים חדשים יקבלו את האימייל הכללי מההגדרות. פתחו חשבון Google חדש והוסיפו אותו כאן.</div>}
      {list === null ? <p>טוען…</p> : !list.length ? <p>עדיין אין חשבונות ברשימה.</p> :
        <div className="gacc-list">{list.map(a => {
          const n = count(a), full = n >= a.max_devices
          return <div key={a.id} className={`gacc ${a.active ? '' : 'off'}`}>
            <div className="gacc-top">
              <div style={{ minWidth: 0 }}><b dir="ltr">{a.email}</b>{a.note && <div className="muted">{a.note}</div>}</div>
              <span className={`pill ${!a.active ? 'p-pending' : full ? 'p-closed' : 'p-open'}`}>{!a.active ? 'מושבת' : full ? 'מלא' : 'יש מקום'} · {n} מתוך {a.max_devices}</span>
            </div>
            {a.outside_devices > 0 && <div className="muted" style={{ fontSize: 13 }}>כולל {a.outside_devices} מכשירים מחוץ למערכת</div>}
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <button className="ghost small" onClick={() => setOpen(open === a.id ? null : a.id)}>📱 המכשירים ({used(a).length})</button>
              <button className="ghost small" onClick={() => setEdit({ ...a })}>✏️ עריכה</button>
              <button className="ghost small" onClick={() => toggle(a)}>{a.active ? '⏸ השבתה' : '▶ הפעלה'}</button>
              <button className="ghost small" onClick={() => remove(a)}>🗑️</button>
            </div>
            {open === a.id && <div className="gacc-devs">{used(a).length ? used(a).map(d => {
              const g = deviceGoogle(d, list)
              return <div key={d.id} className="gacc-dev" onClick={() => focus?.(d.id)} style={{ cursor: focus ? 'pointer' : 'default' }}>
                <span>{d.name}</span>
                <span className={g.actual ? (g.mismatch ? 'warn-text' : 'muted') : 'muted'} dir="ltr">{g.actual ? (g.mismatch ? `⚠️ מחובר בפועל: ${g.actual}` : '✓ מחובר') : 'עוד לא מחובר'}</span>
              </div>
            }) : <div className="muted">אין מכשירים בחשבון הזה</div>}</div>}
          </div>
        })}</div>}
      {waiting.length > 0 && <p className="muted" style={{ marginTop: 10 }}>{waiting.length} מכשירים עוד בלי חשבון ובלי שיבוץ. הם ישובצו בסנכרון הבא שלהם.</p>}

      {edit && <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{edit.id ? 'עריכת חשבון' : 'חשבון Google חדש'}</h2>
        <label>אימייל<input dir="ltr" autoFocus value={edit.email} onChange={e => setEdit({ ...edit, email: e.target.value })} placeholder="name@gmail.com" /></label>
        <label>כמה מכשירים לכל היותר בחשבון הזה<input type="number" min="1" value={edit.max_devices} onChange={e => setEdit({ ...edit, max_devices: e.target.value })} /></label>
        <label>מכשירים שכבר מחוברים לחשבון מחוץ למערכת<input type="number" min="0" value={edit.outside_devices} onChange={e => setEdit({ ...edit, outside_devices: e.target.value })} /></label>
        <label>הערה<input value={edit.note || ''} onChange={e => setEdit({ ...edit, note: e.target.value })} /></label>
        <p className="muted" style={{ fontSize: 13 }}>לא שומרים כאן סיסמה. את הסיסמה מקלידים בטאבלט.</p>
        <div className="row" style={{ marginTop: 12, gap: 8 }}><button onClick={save}>שמירה</button><button className="ghost" onClick={() => setEdit(null)}>ביטול</button></div>
      </div></div>}
    </div>)
}
