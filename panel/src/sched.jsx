import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { ChoiceIcon, favOf } from './choiceicon.jsx'
import { waReady } from './whatsapp.jsx'
import { CompeteTeacher } from './compete.jsx'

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

/** Admin: the school's teachers – name + 4-digit code for the quick teacher login */
const WA_NOTIFY = [
  ['morning', '☀️ סיכום בוקר', 'בימי לימודים ב-07:45: כמה טאבלטים מחוברים ואילו להטעין'],
  ['offline', '📴 טאבלט לא מחובר לוויי-פיי', 'בימי לימודים 08:00–15:30, פעם ביום לכל טאבלט'],
  ['battery', '🪫 סוללה חלשה', 'פעם ביום לכל טאבלט, בשעות הלימודים'],
]
/** What the school's coordinators receive on WhatsApp – everything is off until chosen. */
function WaNotify({ g, toast, hasCoord }) {
  const [n, setN] = useState({ morning: false, offline: true, battery: false, offline_min: 45, ...(g.wa_notify || {}) })
  async function set(k, v) {
    const next = { ...n, [k]: v }; setN(next)
    const { error } = await sb.from('groups').update({ wa_notify: next }).eq('id', g.id)
    if (error) toast(error.message)
  }
  const any = n.morning || n.offline || n.battery
  return <div className="wanotify">
    <b>💬 הודעות וואטסאפ אוטומטיות לרכזי הטאבלטים של {g.name}</b>
    <div className="muted" style={{ fontSize: 13 }}>{any ? 'נשלח רק מה שמסומן.' : 'כרגע לא נשלח להם כלום אוטומטית.'} למורים רגילים לא נשלחות הודעות אוטומטיות – רק פרטי כניסה כשלוחצים 💬.{!hasCoord && ' (אין עדיין רכז/ת עם טלפון בקבוצה)'}</div>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{WA_NOTIFY.map(([k, l, d]) =>
      <label key={k} title={d} className={`wcheck ${n[k] ? 'on' : ''}`}><input type="checkbox" checked={!!n[k]} onChange={e => set(k, e.target.checked)} />{l}</label>)}</div>
    {n.offline && <div className="row" style={{ gap: 6, marginTop: 6, fontSize: 14 }}>להתריע אחרי
      <select value={n.offline_min} onChange={e => set('offline_min', +e.target.value)} style={{ width: 'auto' }}>
        {[15, 30, 45, 60, 90, 120].map(m => <option key={m} value={m}>{m < 60 ? m + ' דקות' : m === 60 ? 'שעה' : m === 90 ? 'שעה וחצי' : 'שעתיים'}</option>)}</select>
      בלי חיבור</div>}
    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>🏖️ בשישי-שבת ובחופשות משרד החינוך לא נשלחות הודעות (רשימת החופשות בהגדרות → וואטסאפ).</div>
  </div>
}

function TeachersList({ g, toast }) {
  const [list, setList] = useState(null)
  const [n, setN] = useState({ name: '', pin: '', phone: '', role: 'teacher' })
  const [wa, setWa] = useState(false)
  useEffect(() => { waReady().then(setWa) }, [])
  const sendWa = async t => {
    let phone = t.phone
    if (!phone) { phone = (prompt(`טלפון של ${t.name}:`) || '').trim(); if (!phone) return; await sb.from('teachers').update({ phone }).eq('id', t.id); load() }
    const { error } = await sb.rpc('wa_send_teacher', { p_teacher: t.id })
    toast(error ? error.message : `📨 פרטי הכניסה נכנסו לתור השליחה ל${t.name}`)
  }
  const load = () => sb.from('teachers').select('*').eq('group_id', g.id).order('name').then(({ data }) => setList(data || []))
  useEffect(() => { load() }, [g.id])
  const rnd = () => String(Math.floor(1000 + Math.random() * 9000))
  async function add() {
    if (!n.name.trim()) return toast('צריך שם מורה')
    const pin = /^\d{4}$/.test(n.pin) ? n.pin : rnd()
    const { error } = await sb.from('teachers').insert({ group_id: g.id, name: n.name.trim(), pin, phone: n.phone.trim() || null, role: n.role })
    if (error) return toast(error.message.includes('duplicate') ? 'כבר יש מורה בשם הזה' : error.message)
    setN({ name: '', pin: '', phone: '', role: 'teacher' }); load(); toast(`נוסף: ${n.name.trim()} · קוד ${pin}`)
  }
  const login = `${location.origin}/tabletkeff/#/teacher`
  const share = t => `https://wa.me/?text=${encodeURIComponent(`שלום ${t.name} 👋\nכניסה לשליטה בטאבלטים של ${g.name}:\n${login}\nבית ספר: ${g.name}\nשם: ${t.name}\nקוד: ${t.pin}`)}`
  return <div id="teachers-box" style={{ marginTop: 10, scrollMarginTop: 20 }}>
    <b>👩‍🏫 מורים – כניסה מהירה</b>
    <p className="muted" style={{ margin: '2px 0 4px', fontSize: 13 }}><b>⭐ רכז/ת טאבלטים</b> – שליטה מלאה בבית הספר (שעות פעילות, קישורים, נעילה, שיעור, מסכים) ומקבל/ת בוואטסאפ סיכום בוקר והתראות על טאבלט מנותק או סוללה חלשה. <b>👩‍🏫 מורה</b> – רק שליטה במכשירים בזמן השיעור (החשכה, הודעה, פתיחת אתר, מסכים).</p>
    <p className="muted" style={{ margin: '2px 0 8px', fontSize: 13 }}>כל מורה נכנס ב-<span dir="ltr">{login}</span>: בוחר בית ספר, כותב שם וקוד של 4 ספרות.</p>
    {<WaNotify g={g} toast={toast} hasCoord={list?.some(t => t.role === 'coordinator' && t.phone)} />}
    {list?.length > 0 && <div className="tlinks" style={{ marginTop: 0 }}>{list.map(t => (
      <div key={t.id} className="tlink" style={{ gridTemplateColumns: '1fr auto' }}>
        <b>{t.active ? '' : '⏸ '}{t.name} · <span dir="ltr">{t.pin}</span>{' '}
          <select className="trole" value={t.role || 'teacher'} title="תפקיד" onChange={async e => { await sb.from('teachers').update({ role: e.target.value }).eq('id', t.id); load() }}>
            <option value="teacher">👩‍🏫 מורה</option><option value="coordinator">⭐ רכז/ת טאבלטים</option></select></b>
        <span>{t.phone && <span dir="ltr">{t.phone} · </span>}{t.last_login ? 'כניסה אחרונה ' + new Date(t.last_login).toLocaleDateString('he-IL') : 'עוד לא נכנס'}</span>
        <div className="row" style={{ gap: 4, gridRow: '1 / 3', gridColumn: 2 }}>
          {wa && <button className="small share" title={t.phone ? `שליחה אוטומטית ל-${t.phone}` : 'שליחה אוטומטית בוואטסאפ (יבקש טלפון)'} onClick={() => sendWa(t)}>💬</button>}
          <a className="btn small share" href={share(t)} target="_blank" rel="noopener" title="שיתוף ידני בוואטסאפ">📤</a>
          <button className="ghost small" title={t.active ? 'השהיה' : 'הפעלה'} onClick={async () => { await sb.from('teachers').update({ active: !t.active }).eq('id', t.id); load() }}>{t.active ? '⏸' : '▶'}</button>
          <button className="ghost small" title="קוד חדש" onClick={async () => { const pin = rnd(); await sb.from('teachers').update({ pin }).eq('id', t.id); await sb.from('teacher_sessions').delete().eq('teacher_id', t.id); load(); toast('קוד חדש: ' + pin) }}>🔄</button>
          <button className="ghost small" title="מחיקה" onClick={async () => { if (!confirm(`למחוק את ${t.name}?`)) return; await sb.from('teachers').delete().eq('id', t.id); load() }}>🗑</button>
        </div>
      </div>))}</div>}
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
      <input placeholder="שם המורה" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} style={{ flex: 1, minWidth: 140 }} onKeyDown={e => e.key === 'Enter' && add()} />
      <input inputMode="numeric" maxLength={4} placeholder="קוד (אוטומטי)" value={n.pin} onChange={e => setN({ ...n, pin: e.target.value.replace(/\D/g, '') })} style={{ width: 120 }} />
      <select value={n.role} onChange={e => setN({ ...n, role: e.target.value })}><option value="teacher">👩‍🏫 מורה</option><option value="coordinator">⭐ רכז/ת טאבלטים</option></select>
      <input dir="ltr" inputMode="tel" placeholder="טלפון (לא חובה)" value={n.phone} onChange={e => setN({ ...n, phone: e.target.value })} style={{ width: 140 }} />
      <button className="green small" onClick={add}>+ מורה</button>
    </div>
  </div>
}

const PERMS = [['power', '⏻ כיבוי והפעלה'], ['lesson', '🎯 שידור תוכן (מצב שיעור)'], ['links', '🔗 הוספת קישורים לכיתה'], ['schedule', '🕒 שינוי שעות פעילות'], ['compete', '🏆 ניהול תלמידי התחרות השבועית']]

/** Admin: the teacher link for a group */
export function TeacherLinkBox({ g, toast }) {
  const [t, setT] = useState(g.teacher_token || null)
  const [perms, setPerms] = useState({ power: true, lesson: true, links: true, schedule: true, compete: true, ...(g.teacher_perms || {}) })
  const url = t ? `${location.origin}/tabletkeff/#/t/${t}` : ''
  async function make(renew) {
    if (renew && !confirm('הקישור הישן יפסיק לעבוד. להמשיך?')) return
    const { data, error } = await sb.rpc('teacher_link', { p_group: g.id, p_renew: !!renew })
    if (error) return toast(error.message)
    setT(data); if (renew) toast('נוצר קישור חדש')
  }
  async function setPerm(k, v) {
    const n = { ...perms, [k]: v }; setPerms(n)
    const { error } = await sb.from('groups').update({ teacher_perms: n }).eq('id', g.id)
    if (error) toast(error.message)
  }
  const share = (u, what) => `https://wa.me/?text=${encodeURIComponent(`${what} – ${g.name}:\n${u}`)}`
  const row = (u, label, what) => <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
    <span className="muted" style={{ minWidth: 120 }}>{label}</span>
    <input readOnly dir="ltr" value={u} onFocus={e => e.target.select()} style={{ flex: 1, minWidth: 180 }} />
    <button className="ghost small" onClick={() => { navigator.clipboard?.writeText(u); toast('הקישור הועתק') }}>📋</button>
    <a className="btn small share" href={share(u, what)} target="_blank" rel="noopener">📤 וואטסאפ</a></div>
  return (
    <section>
      <h4>👩‍🏫 קישור למורים</h4>
      <p className="muted" style={{ margin: '4px 0 8px' }}>המורה שולט רק בקבוצה הזאת, וכל פעולה נרשמת ביומן עם שם המורה.</p>
      <TeachersList g={g} toast={toast} />
      <h4 style={{ marginTop: 14 }}>🔗 קישור קבוע לכיתה (בלי שם וקוד)</h4>
      {!t ? <button className="green small" onClick={() => make(false)}>יצירת קישור למורים</button> : <>
        {row(url, 'שליטה מלאה בכיתה', 'קישור לשליטה בטאבלטים של הכיתה')}
        {perms.links && row(url + '/links', 'הוספת קישורים בלבד', 'קישור להוספת קישורים לטאבלטים של הכיתה')}
        <div className="wchecks" style={{ margin: '6px 0' }}>{PERMS.map(([k, l]) =>
          <label key={k} className={`wcheck ${perms[k] ? 'on' : ''}`}><input type="checkbox" checked={!!perms[k]} onChange={e => setPerm(k, e.target.checked)} />{l}</label>)}</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
          <span className="muted" style={{ minWidth: 120 }}>🔢 קוד למורים (רשות)</span>
          <input inputMode="numeric" maxLength={6} placeholder="4–6 ספרות" defaultValue={g.teacher_pin || ''} style={{ width: 110 }}
            onBlur={async e => { const v = e.target.value.replace(/\D/g, ''); if (v && v.length < 4) return toast('קוד של 4 ספרות לפחות'); const { error } = await sb.from('groups').update({ teacher_pin: v || null, teacher_pin_fails: 0, teacher_pin_lock: null }).eq('id', g.id); toast(error ? error.message : v ? 'נקבע קוד למורים' : 'הקוד הוסר') }} />
          <span className="muted" style={{ fontSize: 12 }}>עם קוד, קישור שהועבר הלאה לא יעבוד בלי הקוד. 10 טעויות נועלות ל-15 דקות.</span>
        </div>
        <button className="ghost small" onClick={() => make(true)} title="מבטל את הקישור הקודם">🔄 קישור חדש (מבטל את הישן)</button>
      </>}
    </section>
  )
}

/** ready sentences for the "screens off" screen */
export const BLACKOUT_LINES = [
  'עיניים למורה – מקשיבים 🙂', 'עיניים אליי 👀', 'רגע של הקשבה 🤫', 'מניחים את הטאבלט ומקשיבים 🙏',
  'עכשיו מדברים ביחד – בלי מסכים 💬', 'זמן לחשוב: מה למדנו עד עכשיו? 🤔', 'מרימים יד לפני שמדברים ✋',
  'הפסקה קצרה – נושמים עמוק 🌬️', 'עבודה בזוגות: מדברים עם החבר שלידכם 👫', 'מתכוננים למשימה הבאה 🚀',
  'כל הכבוד על העבודה! עכשיו מסכמים ביחד 🏆', 'הלוח מחכה לכם – מסתכלים קדימה 📋', 'סדר וניקיון: מסדרים את השולחן 🧹',
  'עוד רגע ממשיכים – תודה על הסבלנות ⏳', 'שאלה לכיתה: מי יודע? 🙋',
]

const TABS = [['control', '🎛️ שליטה', 'power'], ['screens', '👀 מסכים', 'power'], ['lesson', '🎯 שידור', 'lesson'], ['links', '🔗 קישורים לכיתה', 'links'], ['hours', '🕒 שעות', 'schedule'], ['compete', '🏆 תחרות', 'compete']]

/** Public page for teachers: #/t/<token>[/links] */
/** Quick teacher login: school + name + 4-digit code → personal session, remembered on this phone */
export function TeacherLogin() {
  const [schools, setSchools] = useState(null)
  const [q, setQ] = useState('')
  const [school, setSchool] = useState(() => { try { return JSON.parse(localStorage.getItem('tk_t_school') || 'null') } catch { return null } })
  const [name, setName] = useState(() => { try { return localStorage.getItem('tk_t_name') || '' } catch { return '' } })
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    try { const s = localStorage.getItem('tk_t_session'); if (s) { location.hash = '#/t/' + s; return } } catch {}
    sb.rpc('teacher_schools').then(({ data }) => setSchools(data || []))
  }, [])
  async function go() {
    if (!school || !name.trim() || pin.length !== 4) return
    setBusy(true); setErr('')
    const { data, error } = await sb.rpc('teacher_login', { p_group: school.id, p_name: name.trim(), p_pin: pin })
    setBusy(false)
    if (error || data?.error) return setErr(data?.error || error.message)
    try { localStorage.setItem('tk_t_session', data.token); localStorage.setItem('tk_t_name', name.trim()); localStorage.setItem('tk_t_school', JSON.stringify(school)) } catch {}
    location.hash = '#/t/' + data.token
  }
  const shown = (schools || []).filter(x => !q || x.name.includes(q))
  return <div className="tpage">
    <div className="thead"><img src="/tabletkeff/logo.png" alt="" /><div><h1>כניסת מורים</h1><span className="muted">שליטה בטאבלטים של הכיתה</span></div></div>
    <div className="card tlogin">
      <label>1. בית הספר</label>
      {school ? <div className="row" style={{ gap: 8 }}><b style={{ flex: 1, fontSize: 18 }}>🏫 {school.name}</b><button className="ghost small" onClick={() => setSchool(null)}>החלפה</button></div> : <>
        <input placeholder="חיפוש בית ספר…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="tpick" style={{ maxHeight: 260 }}>{schools === null ? <span className="muted">טוען…</span> : shown.length ? shown.map(x => <button key={x.id} onClick={() => setSchool(x)}>🏫 {x.name}</button>) : <span className="muted">לא נמצא</span>}</div>
      </>}
      <label>2. השם שלך</label>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="כפי שהמנהל רשם אותך" autoComplete="name" />
      <label>3. קוד של 4 ספרות</label>
      <input inputMode="numeric" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && go()} style={{ fontSize: 28, letterSpacing: 10, textAlign: 'center', width: 180 }} />
      {err && <div className="note" style={{ color: '#b0305c' }}>{err}</div>}
      <button className="green" style={{ fontSize: 18, padding: '12px 28px' }} disabled={busy || !school || !name.trim() || pin.length !== 4} onClick={go}>{busy ? 'נכנס…' : 'כניסה'}</button>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>הטלפון יזכור את הכניסה. אין לך קוד? בקשו מהאחראי על הטאבלטים.</p>
    </div>
  </div>
}

/** Teacher's classroom view: thumbnails of every screen in the class, refreshed every few seconds */
function ClassScreens({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [big, setBig] = useState(null)
  useEffect(() => {
    let live = true
    const tick = () => sb.rpc('teacher_watch', { p_token: token }).then(({ data, error }) => { if (!live) return; if (error) setErr(error.message); else { setErr(''); setList(data || []) } })
    tick(); const t = setInterval(tick, 4000)
    return () => { live = false; clearInterval(t) }
  }, [token])
  if (err) return <p className="muted">{err.includes('not allowed') ? 'אין הרשאה לצפייה במסכים' : 'שגיאה: ' + err}</p>
  if (!list) return <p className="muted">מתחבר למסכים…</p>
  const cur = big && list.find(x => x.id === big)
  return <>
    <p className="muted" style={{ marginTop: 0 }}>תמונה מכל טאבלט בכיתה, מתעדכנת כל כמה שניות. לחיצה מגדילה.</p>
    <div className="cscreens">{list.map(x => (
      <button key={x.id} className="cscreen" onClick={() => setBig(x.id)}>
        {x.thumb ? <img src={`data:image/jpeg;base64,${x.thumb}`} alt="" /> : <span className="cs-empty">{!x.online ? '📴 לא מחובר' : x.thumb === '' ? '🌙 מסך כבוי' : '⏳ ממתין…'}</span>}
        <b>{x.name}</b>
      </button>))}</div>
    {cur && <div className="gal-zoom" onClick={() => setBig(null)}>{cur.thumb ? <img src={`data:image/jpeg;base64,${cur.thumb}`} alt="" style={{ width: 'min(96vw, 900px)', imageRendering: 'auto' }} /> : <p style={{ color: '#fff' }}>אין תמונה כרגע</p>}<span>✕ {cur.name}</span></div>}
  </>
}

export function TeacherPage({ token: rawToken, start }) {
  const pinKey = 'tk_pin_' + rawToken.slice(0, 8)
  const [pin, setPin] = useState(() => { try { return localStorage.getItem(pinKey) || '' } catch { return '' } })
  const [pinIn, setPinIn] = useState('')
  const token = pin ? `${rawToken}:${pin}` : rawToken
  const [d, setD] = useState(undefined)
  const [sch, setSch] = useState(null)
  const [links, setLinks] = useState(null)
  const [tab, setTab] = useState(start || 'control')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [mins, setMins] = useState(30)
  const [lmin, setLmin] = useState(45)
  const [target, setTarget] = useState('')
  const [text, setText] = useState('')
  const [btext, setBtext] = useState('')
  const [nl, setNl] = useState({ title: '', url: '' })
  const load = () => sb.rpc('teacher_get', { p_token: token }).then(({ data }) => {
    setD(data)
    if (data && !data.needs_pin) {
      setSch(s => s || (data.schedule?.days ? { ...data.schedule, enabled: true } : { enabled: true, days: {} }))
      setLinks(l => l || (data.extra_links || []))
    }
  })
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [token])
  const say = m => { setMsg(m); setTimeout(() => setMsg(''), 3500) }
  const run = async (fn, ok) => { setBusy(true); const { error } = await fn(); setBusy(false); say(error ? 'שגיאה: ' + (error.message.includes('not allowed') ? 'אין הרשאה לפעולה הזאת' : error.message) : ok); load() }
  const state = (s, m) => run(() => sb.rpc('teacher_state', { p_token: token, p_state: s, p_minutes: m ?? null }), s === 'closed' ? 'הכיתה כבויה' : s === 'open' ? 'הכיתה פתוחה' : 'חזרה ללוח הזמנים')
  const cmd = (type, payload, ok) => run(() => sb.rpc('teacher_command', { p_token: token, p_type: type, p_payload: payload || {} }), ok)
  const lesson = (t, m) => run(() => sb.rpc('teacher_lesson', { p_token: token, p_target: t, p_minutes: m }), t ? `משדר לכיתה ל-${m} דקות` : 'השידור הופסק')
  const saveLinks = l => { setLinks(l); run(() => sb.rpc('teacher_links_save', { p_token: token, p_links: l }), 'הקישורים עודכנו בטאבלטים') }
  if (d === undefined) return <div className="tpage"><p className="muted">טוען…</p></div>
  if (d?.needs_pin) return <div className="tpage"><div className="card" style={{ textAlign: 'center' }}>
    <img src="/tabletkeff/logo.png" alt="" style={{ height: 70 }} />
    <h2>{d.group}</h2>
    <p className="muted">{d.locked ? 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה.' : d.wrong ? 'הקוד שגוי – נסו שוב' : 'הקישור מוגן בקוד. הקלידו את קוד המורים:'}</p>
    <input inputMode="numeric" autoFocus maxLength={6} value={pinIn} onChange={e => setPinIn(e.target.value.replace(/\D/g, ''))}
      onKeyDown={e => e.key === 'Enter' && pinIn && (setPin(pinIn), (() => { try { localStorage.setItem(pinKey, pinIn) } catch {} })())}
      style={{ fontSize: 28, textAlign: 'center', letterSpacing: 8, width: 200 }} />
    <div><button className="green" style={{ marginTop: 12 }} disabled={pinIn.length < 4 || d.locked} onClick={() => { setPin(pinIn); try { localStorage.setItem(pinKey, pinIn) } catch {} }}>כניסה</button></div>
  </div></div>
  if (!d && rawToken.startsWith('S.')) { try { localStorage.removeItem('tk_t_session') } catch {}; return <div className="tpage"><div className="card"><h2>פג תוקף הכניסה</h2><p className="muted">היכנסו שוב עם השם והקוד.</p><a className="btn green" href="#/teacher">לכניסת מורים</a></div></div> }
  if (!d) return <div className="tpage"><div className="card"><h2>הקישור לא תקין</h2><p className="muted">ייתכן שהוחלף בקישור חדש. בקשו מהאחראי קישור עדכני.</p></div></div>
  const can = k => d.perms?.[k] !== false
  const tabs = TABS.filter(x => can(x[2]))
  const cur = tabs.some(x => x[0] === tab) ? tab : tabs[0]?.[0]
  const hhmm = t => t ? new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : null
  const lessonName = x => { const all = [...(d.content?.links || []), ...(d.extra_links || [])]; return all.find(l => l.url === x)?.title || d.content?.apps?.find(a => a.package === x)?.title || x }
  const items = [...(d.extra_links || []).map(l => ({ t: l.title, v: l.url, k: '⭐', icon: l.icon || favOf(l.url) })), ...(d.content?.links || []).map(l => ({ t: l.title, v: l.url, k: '🔗', icon: l.icon || favOf(l.url) })), ...(d.content?.apps || []).map(a => ({ t: a.title, v: a.package, k: '📱', icon: a.icon }))]
  return (
    <div className="tpage">
      <div className="thead"><img src="/tabletkeff/logo.png" alt="" /><div style={{ flex: 1 }}><h1>{d.group}</h1><span className="muted">{d.teacher ? `שלום ${d.teacher}${d.role === 'coordinator' ? ' ⭐ רכז/ת' : ''} · ` : ''}{d.devices} טאבלטים · {d.online} מחוברים עכשיו</span></div>
        {rawToken.startsWith('S.') && <button className="ghost small" onClick={async () => { await sb.rpc('teacher_logout', { p_token: rawToken }); try { localStorage.removeItem('tk_t_session') } catch {}; location.hash = '#/teacher' }}>יציאה</button>}</div>
      <div className={`tstate ${d.paused ? 'off' : d.lesson ? 'on' : d.forced_open ? 'on' : ''}`}>
        {d.lesson ? `🎯 משדר: ${lessonName(d.lesson.target)} · עד ${hhmm(d.lesson.until)}` : d.paused ? `⏸️ הכיתה כבויה${d.paused_until ? ` עד ${hhmm(d.paused_until)}` : ' עד שתפעילו'}` : d.forced_open ? '▶️ פתוח עכשיו (בלי קשר לשעות)' : '🕒 לפי לוח הזמנים'}</div>
      <div className="ttabs">{tabs.map(([k, l]) => <button key={k} className={cur === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {cur === 'control' && <div className="card">
        <h3 style={{ marginTop: 0 }}>מסכים</h3>
        <div className="tgrid">
          <button className="tbig dark" disabled={busy} onClick={() => cmd('blackout', { on: true, text: btext.trim(), minutes: 60 }, '🌙 המסכים כבויים – על המסכים מופיע "עיניים למורה"')}>🌙<span>כיבוי מסכים</span></button>
          <button className="tbig" disabled={busy} onClick={() => cmd('wake', {}, '☀️ המסכים הודלקו')}>☀️<span>הדלקת מסכים</span></button>
        </div>
        <input style={{ marginTop: 8, width: '100%' }} placeholder='טקסט על המסך הכבוי (רשות) – או בחרו משפט מוכן' value={btext} onChange={e => setBtext(e.target.value)} />
        <div className="tpick" style={{ maxHeight: 170 }}>{BLACKOUT_LINES.map(l => <button key={l} className={btext === l ? 'on' : ''} onClick={() => setBtext(btext === l ? '' : l)}>{l}</button>)}</div>
        <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>במסך הכבוי התלמידים רואים מסך כהה עם ההודעה ולא יכולים ללחוץ על כלום, עד ש"הדלקת מסכים" (או אחרי שעה).</p>
        <h3>נעילת הכיתה</h3>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <select value={mins} onChange={e => setMins(+e.target.value)}>{[[10, '10 דקות'], [15, '15 דקות'], [30, 'חצי שעה'], [45, '45 דקות'], [60, 'שעה'], [120, 'שעתיים'], [0, 'עד שאפעיל']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <button className="pink" disabled={busy} onClick={() => state('closed', mins || null)}>⏸️ נעילה</button>
          <button className="green" disabled={busy} onClick={() => state('open', mins || null)}>▶️ פתיחה עכשיו</button>
          {(d.paused || d.forced_open) && <button className="ghost" disabled={busy} onClick={() => state('auto')}>🕒 חזרה ללו״ז</button>}
        </div>
        <h3>הודעה למסכים</h3>
        <div className="row" style={{ gap: 8 }}>
          <input placeholder="למשל: כולם לסגור ולהקשיב 🙂" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && text.trim()) { cmd('message', { text: text.trim() }, '💬 ההודעה נשלחה'); setText('') } }} style={{ flex: 1 }} />
          <button className="green" disabled={busy || !text.trim()} onClick={() => { cmd('message', { text: text.trim() }, 'ההודעה נשלחה'); setText('') }}>💬 שליחה</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}><button className="ghost small" disabled={busy} onClick={() => cmd('buzz', { seconds: 10 }, 'הטאבלטים מצלצלים')}>🔔 צלצול לאיתור טאבלטים</button></div>
      </div>}

      {cur === 'screens' && <div className="card"><h3 style={{ marginTop: 0 }}>👀 מסכי הכיתה</h3><ClassScreens token={token} /></div>}

      {cur === 'lesson' && <div className="card">
        <h3 style={{ marginTop: 0 }}>שידור תוכן לכל הכיתה</h3>
        <p className="muted" style={{ marginTop: 0 }}>כל הטאבלטים נפתחים על האתר או האפליקציה שבחרתם, ואי אפשר לצאת עד סוף הזמן.</p>
        {d.lesson && <div className="note" style={{ marginBottom: 10 }}>🎯 עכשיו משודר: <b>{lessonName(d.lesson.target)}</b> עד {hhmm(d.lesson.until)} <button className="pink small" disabled={busy} onClick={() => lesson(null)}>⏹ הפסקת שידור</button></div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input dir="ltr" placeholder="https://… או בחרו מהרשימה" value={target} onChange={e => setTarget(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
          <select value={lmin} onChange={e => setLmin(+e.target.value)}>{[10, 15, 20, 30, 45, 60, 90].map(v => <option key={v} value={v}>{v} דקות</option>)}</select>
          <button className="green" disabled={busy || !target.trim()} onClick={() => lesson(target.trim(), lmin)}>▶ שידור</button>
        </div>
        <div className="tpick">{items.map((x, i) => <button key={i} className={target === x.v ? 'on' : ''} onClick={() => setTarget(x.v)}><ChoiceIcon src={x.icon} alt={x.k} />{x.t}</button>)}</div>
      </div>}

      {cur === 'links' && links && <div className="card">
        <h3 style={{ marginTop: 0 }}>קישורים של הכיתה</h3>
        <p className="muted" style={{ marginTop: 0 }}>הקישורים מופיעים מיד במסך הבית של הטאבלטים בכיתה, לצד התכנים הקבועים. סינון התוכן ממשיך לפעול.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input placeholder="שם הקישור" value={nl.title} onChange={e => setNl({ ...nl, title: e.target.value })} style={{ flex: 1, minWidth: 140 }} />
          <input dir="ltr" placeholder="https://…" value={nl.url} onChange={e => setNl({ ...nl, url: e.target.value })} style={{ flex: 2, minWidth: 200 }} />
          <button className="green" disabled={busy || !/^https?:\/\/\S+$/.test(nl.url.trim())} onClick={() => { saveLinks([...links, { title: nl.title.trim() || nl.url.trim(), url: nl.url.trim() }]); setNl({ title: '', url: '' }) }}>➕ הוספה</button>
        </div>
        {links.length === 0 ? <p className="muted">עוד אין קישורים של הכיתה.</p> : <div className="tlinks">{links.map((l, i) =>
          <div key={i} className="tlink"><b>⭐ {l.title}</b><span dir="ltr">{l.url}</span>
            <button className="icon" title="הסרה" disabled={busy} onClick={() => saveLinks(links.filter((_, j) => j !== i))}>🗑</button></div>)}</div>}
      </div>}

      {cur === 'hours' && sch && <div className="card">
        <h3 style={{ marginTop: 0 }}>שעות פעילות</h3>
        <p className="muted" style={{ marginTop: 0 }}>אפשר כמה חלונות פעילות ביום, למשל לנעול בהפסקות. בחרו תבנית מהירה ושנו לפי בית הספר.</p>
        <ScheduleEditor value={sch} onChange={setSch} closedText="נעול כל היום" />
        <div className="row" style={{ marginTop: 12 }}><button className="green" disabled={busy} onClick={() => run(() => sb.rpc('teacher_save_schedule', { p_token: token, p_schedule: sch }), '✅ השעות נשמרו ונשלחו לטאבלטים')}>💾 שמירה ושליחה לטאבלטים</button></div>
      </div>}

      {cur === 'compete' && <CompeteTeacher token={token} say={say} />}

      {msg && <div className="toast">{msg}</div>}
      <p className="muted" style={{ textAlign: 'center', fontSize: 12 }}>Tabletkeff של רובוכיף</p>
    </div>
  )
}
