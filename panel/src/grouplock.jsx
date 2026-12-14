import { ScheduleEditor, TeacherLinkBox } from './sched.jsx'
import React, { useState } from 'react'
import { sb } from './supabase.js'
import { useLinkIcons } from './linkicons.js'
import { ChoiceIcon, favOf } from './choiceicon.jsx'


const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const pad = n => String(n).padStart(2, '0')
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Group: exit code for all its tablets, its own opening hours, and lock / open now until a time. */
export function GroupLock({ g, devices, profiles, library = [], close, load, toast }) {
  const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
  const prof = profiles.find(p => p.id === g.profile_id)
  const [code, setCode] = useState(g.exit_code || '')
  const [lock, setLock] = useState(g.app_lock || {})
  const [lcode, setLcode] = useState(g.lock_code || '')
  const setLk = (k, v) => setLock(l => { const n = { ...l }; if (v === '') delete n[k]; else n[k] = +v; return n })
  const MINS = [5, 10, 15, 20, 30, 45, 60, 90]
  const [sch, setSch] = useState(g.schedule?.days ? g.schedule : { enabled: false, days: prof?.schedule?.days || {} })
  const [until, setUntil] = useState(hhmm(new Date(Date.now() + 60 * 60e3)))
  const [busy, setBusy] = useState(false)
  const locked = devices.filter(d => d.group_id === g.id && d.manual_state === 'closed')
  const opened = devices.filter(d => d.group_id === g.id && d.manual_state === 'open')
  // one simple switch: open always / closed / by the hours
  const mine = devices.filter(d => d.group_id === g.id)
  const mode = mine.length && mine.every(d => d.manual_state === 'closed' && !d.manual_until) ? 'closed'
    : mine.length && mine.every(d => d.manual_state === 'open' && !d.manual_until) ? 'open' : 'sched'
  async function setMode(k) {
    if (k === 'sched') {
      await manual(null, null)
      if (!sch.enabled && !prof?.schedule?.enabled) toast('אין שעות פעילות – הטאבלטים פתוחים. קובעים שעות למטה ב"שעות פעילות לקבוצה"')
    } else await manual(k, null)
  }
  const setDay = (i, v) => setSch(s => { const days = { ...(s.days || {}) }; if (v) days[i] = v; else delete days[i]; return { ...s, days } })

  async function refresh() { if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' }) }
  async function save() {
    setBusy(true)
    const { error } = await sb.from('groups').update({ exit_code: code || null, schedule: sch, app_lock: lock, lock_code: lcode || null }).eq('id', g.id)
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
  // lesson mode: every tablet in the group opens one site or app until the end of the lesson
  const lessonOn = g.lesson?.target && new Date(g.lesson.until) > new Date()
  const [lt, setLt] = useState(g.lesson?.target || '')
  const [lq, setLq] = useState('')
  const [lmin, setLmin] = useState(45)
  const { picOf } = useLinkIcons(toast, library)
  const choices = [...(prof?.links || []).map(l => ({ v: l.url, t: l.title, e: '🔗', icon: picOf(l, favOf(l.url)) })),
    ...(prof?.apps || []).map(a => ({ v: a.package, t: a.name, e: '📱', icon: a.icon_url })),
    ...library.filter(x => x.kind === 'link' && !(prof?.links || []).some(l => l.url === x.url)).map(x => ({ v: x.url, t: x.title, e: '📋', icon: picOf(x, favOf(x.url)) }))]
  const shownChoices = choices.filter(c => !lq || `${c.t} ${c.v}`.toLowerCase().includes(lq.toLowerCase())).slice(0, 40)
  async function lesson(start) {
    setBusy(true)
    const val = start ? { target: lt.trim(), until: new Date(Date.now() + lmin * 60e3).toISOString(), started: new Date().toISOString() } : null
    const { error } = await sb.from('groups').update({ lesson: val }).eq('id', g.id)
    if (!error) await refresh()
    setBusy(false)
    toast(error ? error.message : start ? `מצב שיעור הופעל ל-${lmin} דקות (${ids.length} מכשירים)` : 'מצב שיעור הסתיים')
    load()
  }
  const untilDate = () => { const [h, m] = until.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1); return d }
  const inMin = m => new Date(Date.now() + m * 60e3)

  return (
    <div className="modal-bg" onClick={close}><div className="modal glock" onClick={e => e.stopPropagation()}>
      <div className="row"><h3 style={{ margin: 0, flex: 1 }}>⏰ נעילה וקוד – {g.name}</h3><button className="ghost small" onClick={close}>✕</button></div>
      <p className="muted" style={{ marginTop: 4 }}>{ids.length} מכשירים · פרופיל: {prof?.name || 'ללא'}</p>

      <section>
        <h4>🔑 קוד יציאה לכל המכשירים בקבוצה</h4>
        <div className="row">
          <input className="gcode" inputMode="numeric" placeholder={prof?.settings?.exit_code || '1234'} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} />
          <span className="muted">{code ? 'הקוד הזה גובר על הקוד שבפרופיל' : `ריק = הקוד של הפרופיל (${prof?.settings?.exit_code || '1234'})`}</span>
        </div>
      </section>
      <section id="applock-box">
        <h4>⏱ נעילה בקוד אחרי זמן באפליקציה</h4>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>אחרי הזמן שנקבע, מסך נעילה מכסה את האפליקציה, והמורה מקיש את קוד הנעילה של הקבוצה כדי להמשיך לסבב נוסף.</p>
        <div className="row" style={{ gap: 8, marginBottom: 8 }}>
          <b>🔐 קוד הנעילה:</b>
          <input className="gcode" inputMode="numeric" value={lcode} onChange={e => setLcode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="קוד" />
          <span className="muted" style={{ fontSize: 13 }}>{lcode && lcode === code ? '⚠️ זהה לקוד היציאה – כדאי קוד אחר' : 'שונה מקוד היציאה: המורה פותח/ת נעילה בלי לדעת איך יוצאים מהקיוסק'}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <b>כל האפליקציות:</b>
          <select value={lock.all ?? ''} onChange={e => setLk('all', e.target.value)}>
            <option value="">לפי הפרופיל</option><option value="0">בלי נעילה</option>
            {MINS.map(m => <option key={m} value={m}>כל {m} דק׳</option>)}
          </select>
        </div>
        {(prof?.apps || []).length > 0 && <details style={{ marginTop: 8 }}><summary className="muted" style={{ cursor: 'pointer' }}>זמן שונה לאפליקציה מסוימת</summary>
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            {prof.apps.map(a => <div key={a.package} className="row" style={{ gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
              <select value={lock[a.package] ?? ''} onChange={e => setLk(a.package, e.target.value)}>
                <option value="">כמו כולן</option><option value="0">בלי נעילה</option>
                {MINS.map(m => <option key={m} value={m}>{m} דק׳</option>)}
              </select></div>)}
          </div></details>}
        <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>נשמר בלחיצה על "שמירה" למטה. ברירת המחדל בכל בית ספר: נעילה כל 10 דקות.</p>
      </section>
      <section>
        <h4>מצב הטאבלטים</h4>
        <div className="tri">
          {[['open', '🔓', 'פתוח', 'כל הזמן, בלי שעות'], ['closed', '🔒', 'סגור', 'עד שתפתחו'], ['sched', '⏰', 'לפי השעות', sch.enabled ? 'השעות של הקבוצה' : prof?.schedule?.enabled ? 'השעות של הפרופיל' : 'אין שעות: פתוח']].map(([k, ic, t, sub]) =>
            <button key={k} className={mode === k ? 'on ' + k : ''} disabled={busy} onClick={() => setMode(k)}><span>{ic}</span><b>{t}</b><small>{sub}</small></button>)}
        </div>
      </section>

      <section>
        <h4>🔒 נעילה / פתיחה לזמן קצוב</h4>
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

      <section className={lessonOn ? 'lesson-on' : ''}>
        <h4>🎯 מצב שיעור / מבחן</h4>
        {lessonOn ? <div className="row" style={{ gap: 8 }}>
          <b>פעיל עד {hhmm(new Date(g.lesson.until))}</b><span className="muted" dir="ltr" style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260, whiteSpace: 'nowrap' }}>{g.lesson.target}</span>
          <button className="pink small" disabled={busy} onClick={() => lesson(false)}>⏹ סיום עכשיו</button>
        </div> : <>
          <p className="muted" style={{ margin: '0 0 8px' }}>כל הטאבלטים בקבוצה פותחים אתר או אפליקציה אחת בלבד, בלי מסך הבית, עד סוף הזמן. אחר כך הכול חוזר לבד.</p>
          <input placeholder="🔍 חיפוש אתר או אפליקציה… או הדבקת כתובת" value={lq} onChange={e => { setLq(e.target.value); if (/^https?:\/\//.test(e.target.value)) setLt(e.target.value.trim()) }} style={{ width: '100%', marginBottom: 6 }} />
          <div className="lchoices">{shownChoices.map(c => <button key={c.v} className={lt === c.v ? 'on' : ''} onClick={() => setLt(c.v)}><ChoiceIcon src={c.icon} alt={c.e} />{c.t}</button>)}</div>
          <div className="row glk" style={{ marginTop: 8 }}>
            <span>למשך</span>{[20, 45, 90].map(m => <button key={m} className={`small ${lmin === m ? '' : 'ghost'}`} onClick={() => setLmin(m)}>{m} דק׳</button>)}
            <input type="number" min="5" max="480" value={lmin} onChange={e => setLmin(+e.target.value || 45)} style={{ width: 80 }} />
            <button className="green" disabled={busy || !lt} onClick={() => lesson(true)}>▶ התחלת שיעור</button>
          </div></>}
      </section>


      <section>
        <div className="row"><h4 style={{ margin: 0, flex: 1 }}>🕒 שעות פעילות לקבוצה</h4>
          <label className="switch"><input type="checkbox" checked={!!sch.enabled} onChange={e => setSch({ ...sch, enabled: e.target.checked })} /><span /></label></div>
        <p className="muted" style={{ margin: '4px 0 8px' }}>{sch.enabled ? 'מחוץ לשעות האלה הטאבלטים נעולים (מסך "סגור"). גובר על לוח הזמנים של הפרופיל.' : `כבוי – הקבוצה משתמשת בלוח הזמנים של הפרופיל${prof?.schedule?.enabled ? '' : ' (שגם הוא כבוי: פתוח תמיד)'}.`}</p>
        {sch.enabled && <ScheduleEditor value={sch} onChange={v => setSch({ ...v, enabled: true })} closedText="נעול כל היום" />}
      </section>

      <TeacherLinkBox g={g} toast={toast} />

      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button className="ghost" onClick={close}>ביטול</button>
        <button className="green" disabled={busy} onClick={save}>💾 שמירת קוד ושעות ושליחה</button>
      </div>
    </div></div>
  )
}
