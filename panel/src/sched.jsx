import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const SUN_THU = [0, 1, 2, 3, 4]

/** Ready-made days; the times can be changed after choosing. */
export const TEMPLATES = [
  { k: 'full', name: 'יום לימודים מלא', desc: '08:00–14:00 בלי הפסקות', days: SUN_THU, ranges: [['08:00', '14:00']] },
  { k: 'no_breaks', name: 'בלי זמני הפסקות', desc: 'פעיל בשיעורים, נעול בהפסקות', days: SUN_THU, ranges: [['08:00', '10:00'], ['10:20', '11:50'], ['12:05', '14:00']] },
  { k: 'breaks_only', name: 'רק בהפסקות', desc: 'פעיל בהפסקות בלבד', days: SUN_THU, ranges: [['10:00', '10:20'], ['11:50', '12:05']] },
  { k: 'long', name: 'יום ארוך', desc: '08:00–16:00, נעול בהפסקות', days: SUN_THU, ranges: [['08:00', '10:00'], ['10:20', '11:50'], ['12:05', '13:30'], ['14:00', '16:00']] },
  { k: 'morning', name: 'בוקר בלבד', desc: '08:00–12:00', days: SUN_THU, ranges: [['08:00', '12:00']] },
  { k: 'afterschool', name: 'צהרון', desc: '14:00–17:00', days: SUN_THU, ranges: [['14:00', '17:00']] },
  { k: 'with_friday', name: 'כולל שישי', desc: 'א׳–ה׳ 8–14, ו׳ 8–12', days: [0, 1, 2, 3, 4, 5], ranges: [['08:00', '14:00']], friday: [['08:00', '12:00']] },
]

const mk = rs => rs.map(([open, close]) => ({ open, close }))
/** day object with several windows; open/close kept for older tablets */
export const dayOf = ranges => {
  const rs = [...ranges].filter(r => r.open && r.close).sort((a, b) => a.open.localeCompare(b.open))
  return rs.length ? { ranges: rs, open: rs[0].open, close: rs[rs.length - 1].close } : null
}
export const rangesOf = day => !day ? [] : day.ranges?.length ? day.ranges : day.open && day.close ? [{ open: day.open, close: day.close }] : []
export function applyTemplate(t) {
  const days = {}
  t.days.forEach(i => { days[i] = dayOf(mk(i === 5 && t.friday ? t.friday : t.ranges)) })
  return { enabled: true, days }
}

/** Week editor: several activity windows per day, quick templates, copy a day to the others. */
export function ScheduleEditor({ value, onChange, closedText = 'סגור כל היום' }) {
  const sch = value || { enabled: true, days: {} }
  const setDay = (i, day) => { const days = { ...(sch.days || {}) }; if (day) days[i] = day; else delete days[i]; onChange({ ...sch, days }) }
  const copyToAll = i => { const days = { ...(sch.days || {}) }; SUN_THU.forEach(j => { days[j] = sch.days[i] }); onChange({ ...sch, days }) }
  return (
    <div className="sched">
      <div className="tpls">{TEMPLATES.map(t =>
        <button key={t.k} type="button" className="tpl" onClick={() => onChange(applyTemplate(t))}><b>{t.name}</b><span>{t.desc.replace(/(\d{1,2}(:\d\d)?–\d{1,2}(:\d\d)?)/g, '\u2066$1\u2069')}</span></button>)}</div>
      <div className="sdays">{DAY_NAMES.map((n, i) => {
        const rs = rangesOf(sch.days?.[i])
        return <div key={i} className={`sday ${rs.length ? 'on' : ''}`}>
          <div className="sday-h"><b>{n}</b>
            <label className="switch"><input type="checkbox" checked={rs.length > 0} onChange={e => setDay(i, e.target.checked ? dayOf([{ open: '08:00', close: '14:00' }]) : null)} /><span /></label>
            {rs.length > 0 && i < 5 && <button type="button" className="ghost small" title="להעתיק את השעות של היום הזה לראשון–חמישי" onClick={() => copyToAll(i)}>⧉ לכל השבוע</button>}</div>
          {rs.length === 0 ? <span className="muted">{closedText}</span> : <div className="sranges">
            {rs.map((r, k) => <div key={k} className="srange">
              <input type="time" value={r.open} onChange={e => setDay(i, dayOf(rs.map((x, j) => j === k ? { ...x, open: e.target.value } : x)))} />
              <span>–</span>
              <input type="time" value={r.close} onChange={e => setDay(i, dayOf(rs.map((x, j) => j === k ? { ...x, close: e.target.value } : x)))} />
              {rs.length > 1 && <button type="button" className="icon" title="הסרת חלון" onClick={() => setDay(i, dayOf(rs.filter((_, j) => j !== k)))}>✕</button>}
            </div>)}
            <button type="button" className="ghost small" onClick={() => {
              const last = rs[rs.length - 1]; const [h, m] = last.close.split(':').map(Number); const s = Math.min(h * 60 + m + 15, 23 * 60)
              const f = x => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
              setDay(i, dayOf([...rs, { open: f(s), close: f(Math.min(s + 60, 23 * 60 + 59)) }]))
            }}>+ חלון פעילות (אחרי הפסקה)</button>
          </div>}
        </div>
      })}</div>
    </div>
  )
}

/** Admin: the teacher link for a group */
export function TeacherLinkBox({ g, toast }) {
  const [t, setT] = useState(g.teacher_token || null)
  const url = t ? `${location.origin}/tabletkeff/#/t/${t}` : ''
  async function make(renew) {
    if (renew && !confirm('הקישור הישן יפסיק לעבוד. להמשיך?')) return
    const { data, error } = await sb.rpc('teacher_link', { p_group: g.id, p_renew: !!renew })
    if (error) return toast(error.message)
    setT(data); if (renew) toast('נוצר קישור חדש')
  }
  const wa = `https://wa.me/?text=${encodeURIComponent(`קישור לניהול זמני הפעילות של הטאבלטים – ${g.name}:\n${url}\n\nבקישור אפשר לשנות שעות, לכבות את הטאבלטים זמנית ולהדליק מחדש.`)}`
  return (
    <section>
      <h4>👩‍🏫 קישור למורים</h4>
      <p className="muted" style={{ margin: '4px 0 8px' }}>המורים פותחים את הקישור בטלפון, בלי סיסמה, ושולטים רק על הקבוצה הזאת: שעות פעילות, כיבוי זמני והפעלה. כל פעולה נרשמת ביומן.</p>
      {!t ? <button className="green small" onClick={() => make(false)}>יצירת קישור למורים</button> : <>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <input readOnly dir="ltr" value={url} onFocus={e => e.target.select()} style={{ flex: 1, minWidth: 200 }} />
          <button className="ghost small" onClick={() => { navigator.clipboard?.writeText(url); toast('הקישור הועתק') }}>📋 העתקה</button>
          <a className="btn small share" href={wa} target="_blank" rel="noopener">📤 וואטסאפ</a>
          <button className="ghost small" onClick={() => make(true)} title="מבטל את הקישור הקודם">🔄 קישור חדש</button>
        </div></>}
    </section>
  )
}

/** Public page for teachers: #/t/<token> */
export function TeacherPage({ token }) {
  const [d, setD] = useState(undefined)
  const [sch, setSch] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [mins, setMins] = useState(30)
  const load = () => sb.rpc('teacher_get', { p_token: token }).then(({ data }) => { setD(data); if (data && !sch) setSch(data.schedule?.days ? { ...data.schedule, enabled: true } : { enabled: true, days: {} }) })
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t) }, [])
  const say = m => { setMsg(m); setTimeout(() => setMsg(''), 3500) }
  async function state(s, m) {
    setBusy(true)
    const { error } = await sb.rpc('teacher_state', { p_token: token, p_state: s, p_minutes: m ?? null })
    setBusy(false); say(error ? 'שגיאה: ' + error.message : s === 'closed' ? 'הטאבלטים כבויים' : s === 'open' ? 'הטאבלטים פתוחים' : 'חזרה ללוח הזמנים'); load()
  }
  async function save() {
    setBusy(true)
    const { error } = await sb.rpc('teacher_save_schedule', { p_token: token, p_schedule: sch })
    setBusy(false); say(error ? 'שגיאה: ' + error.message : '✅ השעות נשמרו ונשלחו לטאבלטים'); load()
  }
  if (d === undefined) return <div className="tpage"><p className="muted">טוען…</p></div>
  if (!d) return <div className="tpage"><div className="card"><h2>הקישור לא תקין</h2><p className="muted">ייתכן שהוחלף בקישור חדש. בקשו מהאחראי קישור עדכני.</p></div></div>
  const until = d.paused_until ? new Date(d.paused_until).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : null
  return (
    <div className="tpage">
      <div className="thead"><img src="/tabletkeff/logo.png" alt="" /><div><h1>{d.group}</h1><span className="muted">ניהול זמני פעילות · {d.devices} טאבלטים · {d.online} מחוברים עכשיו</span></div></div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>מצב עכשיו</h2>
        <div className={`tstate ${d.paused ? 'off' : d.forced_open ? 'on' : ''}`}>
          {d.paused ? `⏸️ הטאבלטים כבויים${until ? ` עד ${until}` : ' עד שתפעילו'}` : d.forced_open ? '▶️ פתוחים עכשיו (בלי קשר לשעות)' : '🕒 לפי לוח הזמנים'}</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <select value={mins} onChange={e => setMins(+e.target.value)}>{[[15, '15 דקות'], [30, 'חצי שעה'], [45, '45 דקות'], [60, 'שעה'], [120, 'שעתיים'], [0, 'עד שאפעיל']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <button className="pink" disabled={busy} onClick={() => state('closed', mins || null)}>⏸️ כיבוי זמני</button>
          <button className="green" disabled={busy} onClick={() => state('open', mins || null)}>▶️ הפעלה עכשיו</button>
          {(d.paused || d.forced_open) && <button className="ghost" disabled={busy} onClick={() => state('auto')}>🕒 חזרה ללוח הזמנים</button>}
        </div>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>שעות פעילות</h2>
        <p className="muted" style={{ marginTop: 0 }}>אפשר כמה חלונות פעילות ביום, למשל לנעול בהפסקות. בחרו תבנית מהירה ושנו את השעות לפי בית הספר.</p>
        {sch && <ScheduleEditor value={sch} onChange={setSch} closedText="נעול כל היום" />}
        <div className="row" style={{ marginTop: 12 }}><button className="green" disabled={busy} onClick={save}>💾 שמירה ושליחה לטאבלטים</button></div>
      </div>
      {msg && <div className="toast">{msg}</div>}
      <p className="muted" style={{ textAlign: 'center', fontSize: 12 }}>Tabletkeff של רובוכיף</p>
    </div>
  )
}
