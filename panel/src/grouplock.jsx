import React, { useState } from 'react'
import { sb } from './supabase.js'

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const pad = n => String(n).padStart(2, '0')
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Group: exit code for all its tablets, its own opening hours, and lock / open now until a time. */
export function GroupLock({ g, devices, profiles, close, load, toast }) {
  const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
  const prof = profiles.find(p => p.id === g.profile_id)
  const [code, setCode] = useState(g.exit_code || '')
  const [sch, setSch] = useState(g.schedule?.days ? g.schedule : { enabled: false, days: prof?.schedule?.days || {} })
  const [until, setUntil] = useState(hhmm(new Date(Date.now() + 60 * 60e3)))
  const [busy, setBusy] = useState(false)
  const locked = devices.filter(d => d.group_id === g.id && d.manual_state === 'closed')
  const opened = devices.filter(d => d.group_id === g.id && d.manual_state === 'open')
  const setDay = (i, v) => setSch(s => { const days = { ...(s.days || {}) }; if (v) days[i] = v; else delete days[i]; return { ...s, days } })

  async function refresh() { if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' }) }
  async function save() {
    setBusy(true)
    const { error } = await sb.from('groups').update({ exit_code: code || null, schedule: sch }).eq('id', g.id)
    if (!error) await refresh()
    setBusy(false)
    toast(error ? error.message : `נשמר · נשלח ל-${ids.length} מכשירים`); if (!error) { load(); close() }
  }
  async function manual(state, untilDate) {
    if (!ids.length) return toast('אין מכשירים בקבוצה')
    setBusy(true)
    const { error } = await sb.from('devices').update({ manual_state: state, manual_until: untilDate ? untilDate.toISOString() : null }).in('id', ids)
    if (!error) {
      await refresh()
      await sb.from('audit_log').insert({ action: state === 'closed' ? 'force_close' : state === 'open' ? 'force_open' : 'manual_clear', details: { devices: ids, group: g.name, until: untilDate } })
    }
    setBusy(false)
    toast(error ? error.message : state === 'closed' ? `${ids.length} מכשירים ננעלו${untilDate ? ` עד ${hhmm(untilDate)}` : ''}` : state === 'open' ? `${ids.length} מכשירים נפתחו${untilDate ? ` עד ${hhmm(untilDate)}` : ''}` : 'חזרה ללוח הזמנים')
    load()
  }
  const untilDate = () => { const [h, m] = until.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1); return d }
  const inMin = m => new Date(Date.now() + m * 60e3)

  return (
    <div className="modal-bg" onClick={close}><div className="modal glock" onClick={e => e.stopPropagation()}>
      <div className="row"><h3 style={{ margin: 0, flex: 1 }}>⏰ נעילה וקוד – {g.name}</h3><button className="ghost small" onClick={close}>✕</button></div>
      <p className="muted" style={{ marginTop: 4 }}>{ids.length} מכשירים · פרופיל: {prof?.name || 'ללא'}</p>

      <section>
        <h4>🔒 נעילה / פתיחה עכשיו</h4>
        {(locked.length > 0 || opened.length > 0) && <div className="note">
          {locked.length > 0 && <div>🔒 {locked.length} נעולים{locked[0]?.manual_until ? ` עד ${hhmm(new Date(locked[0].manual_until))}` : ' עד שתפתחו'}</div>}
          {opened.length > 0 && <div>🔓 {opened.length} פתוחים ידנית{opened[0]?.manual_until ? ` עד ${hhmm(new Date(opened[0].manual_until))}` : ''}</div>}
        </div>}
        <div className="row glk">
          <span>עד השעה</span><input type="time" value={until} onChange={e => setUntil(e.target.value)} />
          <button className="pink" disabled={busy} onClick={() => manual('closed', untilDate())}>🔒 נעילה עד {until}</button>
          <button className="green" disabled={busy} onClick={() => manual('open', untilDate())}>🔓 פתיחה עד {until}</button>
        </div>
        <div className="row glk">
          <span className="muted">מהיר:</span>
          {[15, 30, 60, 120].map(m => <button key={m} className="ghost small" disabled={busy} onClick={() => manual('closed', inMin(m))}>🔒 {m < 60 ? `${m} דק׳` : `${m / 60} שע׳`}</button>)}
          <button className="ghost small" disabled={busy} onClick={() => manual('closed', null)}>🔒 עד שאפתח</button>
          <button className="ghost small" disabled={busy} onClick={() => manual(null, null)}>↩️ חזרה ללוח הזמנים</button>
        </div>
      </section>

      <section>
        <h4>🔑 קוד יציאה לכל המכשירים בקבוצה</h4>
        <div className="row">
          <input className="gcode" inputMode="numeric" placeholder={prof?.settings?.exit_code || '1234'} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} />
          <span className="muted">{code ? 'הקוד הזה גובר על הקוד שבפרופיל' : `ריק = הקוד של הפרופיל (${prof?.settings?.exit_code || '1234'})`}</span>
        </div>
      </section>

      <section>
        <div className="row"><h4 style={{ margin: 0, flex: 1 }}>🕒 שעות פעילות לקבוצה</h4>
          <label className="switch"><input type="checkbox" checked={!!sch.enabled} onChange={e => setSch({ ...sch, enabled: e.target.checked })} /><span /></label></div>
        <p className="muted" style={{ margin: '4px 0 8px' }}>{sch.enabled ? 'מחוץ לשעות האלה הטאבלטים נעולים (מסך "סגור"). גובר על לוח הזמנים של הפרופיל.' : `כבוי – הקבוצה משתמשת בלוח הזמנים של הפרופיל${prof?.schedule?.enabled ? '' : ' (שגם הוא כבוי: פתוח תמיד)'}.`}</p>
        {sch.enabled && <>
          <div className="row" style={{ marginBottom: 8 }}><span className="muted">תבניות:</span>
            {[[[0, 1, 2, 3, 4], '08:00', '14:00', 'א׳–ה׳ 8–14'], [[0, 1, 2, 3, 4, 5], '08:00', '13:00', 'א׳–ו׳ 8–13'], [[0, 1, 2, 3, 4], '08:00', '16:00', 'א׳–ה׳ 8–16']].map(([d, o, c, t]) =>
              <button key={t} className="ghost small" onClick={() => setSch({ enabled: true, days: Object.fromEntries(d.map(i => [i, { open: o, close: c }])) })}>{t}</button>)}</div>
          <div className="days">{DAYS.map((n, i) => { const day = sch.days?.[i]; return (
            <React.Fragment key={i}><b>{n}</b>
              <label className="switch"><input type="checkbox" checked={!!day} onChange={e => setDay(i, e.target.checked ? { open: '08:00', close: '14:00' } : null)} /><span /></label>
              {day ? <><input type="time" value={day.open} onChange={e => setDay(i, { ...day, open: e.target.value })} />
                <input type="time" value={day.close} onChange={e => setDay(i, { ...day, close: e.target.value })} /></> : <><span className="muted">נעול כל היום</span><span /></>}
            </React.Fragment>) })}</div>
        </>}
      </section>

      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button className="ghost" onClick={close}>ביטול</button>
        <button className="green" disabled={busy} onClick={save}>💾 שמירת קוד ושעות ושליחה</button>
      </div>
    </div></div>
  )
}
