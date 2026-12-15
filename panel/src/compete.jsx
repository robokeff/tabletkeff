import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { sb } from './supabase.js'

// Weekly competition in each school (group): children type a first name and grade on the tablet and earn points
// in the ImmersiveKeff games. Admins (Compete) and teachers (CompeteTeacher) see and fix the players here.

export const GRADES = ['גן', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב']
const BOARD = 'https://robokeff-immersive.robokeff.workers.dev/compete'
const day = t => t ? new Date(t).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
const ago = t => {
  if (!t) return ''
  const s = (Date.now() - new Date(t)) / 1000
  return s < 3600 ? 'בשעה האחרונה' : s < 86400 ? `לפני ${Math.round(s / 3600)} שע׳` : `לפני ${Math.round(s / 86400)} ימים`
}
export const competeErr = e => {
  const m = e?.message || ''
  if (e?.code === '42501' || m.includes('permission')) return 'אין הרשאה לפעולה הזו. צריך להיות מחובר כמנהל.'
  if (m.includes('not allowed')) return 'אין לכם הרשאה לפעולה הזאת. אפשר לבקש מהאחראי.'
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב.'
  if (m.includes('does not exist') || e?.code === 'PGRST202') return 'התחרות עוד לא הותקנה במסד הנתונים.'
  return m || 'משהו השתבש. נסו שוב.'
}
const clsName = p => `${p.grade}${p.cls ? `'${p.cls}` : '\''}`

// one list for both pages: rows of players with inline edit and delete
function Players({ data, busy, onEdit, onDelete }) {
  const [q, setQ] = useState('')
  const [grade, setGrade] = useState('')
  const [edit, setEdit] = useState(null)
  const players = data?.players || []
  const grades = useMemo(() => GRADES.filter(g => players.some(p => p.grade === g)), [players])
  const ql = q.trim().toLowerCase()
  const list = players.filter(p => (!grade || p.grade === grade) && (!ql || p.name.toLowerCase().includes(ql)))
  const rank = new Map(players.filter(p => p.week > 0).map((p, i) => [p.id, i + 1]))
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
      <input placeholder="🔍 חיפוש תלמיד" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 150 }} />
      {grades.length > 1 && <>
        <button className={`small ${grade ? 'ghost' : ''}`} onClick={() => setGrade('')}>כל הכיתות</button>
        {grades.map(g => <button key={g} className={`small ${grade === g ? '' : 'ghost'}`} onClick={() => setGrade(grade === g ? '' : g)}>{g}</button>)}
      </>}
    </div>
    {!players.length ? <p className="muted">עוד אין תלמידים. ילד שנכנס למשחק בטאבלט של הקבוצה מתבקש לרשום שם וכיתה, ומופיע כאן.</p> :
      !list.length ? <p className="muted">אין תלמידים שמתאימים לחיפוש.</p> :
      <div className="tlinks">{list.map(p => edit?.id === p.id ?
        <div key={p.id} className="tlink" style={{ flexWrap: 'wrap', gap: 6 }}>
          <input value={edit.name} maxLength={20} onChange={e => setEdit({ ...edit, name: e.target.value })} style={{ flex: 1, minWidth: 110 }} placeholder="שם פרטי" />
          <select value={edit.grade} onChange={e => setEdit({ ...edit, grade: e.target.value })} style={{ width: 'auto' }}>{GRADES.map(g => <option key={g} value={g}>{g}</option>)}</select>
          <input value={edit.cls} inputMode="numeric" maxLength={2} onChange={e => setEdit({ ...edit, cls: e.target.value.replace(/\D/g, '') })} style={{ width: 60 }} placeholder="מס׳" title="מספר הכיתה (רשות)" />
          <button className="small green" disabled={busy || edit.name.trim().length < 2} onClick={() => onEdit(edit).then(ok => ok && setEdit(null))}>💾 שמירה</button>
          <button className="small ghost" onClick={() => setEdit(null)}>ביטול</button>
        </div> :
        <div key={p.id} className="tlink">
          <b>{rank.get(p.id) <= 3 ? ['🥇', '🥈', '🥉'][rank.get(p.id) - 1] + ' ' : rank.get(p.id) ? `${rank.get(p.id)}. ` : ''}{p.name} · {clsName(p)}</b>
          <span className="muted">השבוע {p.week} נק׳ · {p.games} משחקים · {p.correct || 0} תשובות נכונות · סה״כ {p.total} · {ago(p.last_seen)}</span>
          <button className="icon" title="עריכה" disabled={busy} onClick={() => setEdit({ id: p.id, name: p.name, grade: p.grade, cls: p.cls || '' })}>✏️</button>
          <button className="icon" title="מחיקה" disabled={busy} onClick={() => confirm(`למחוק את ${p.name} (${clsName(p)}) מהתחרות? כל הנקודות שלו יימחקו.`) && onDelete(p)}>🗑</button>
        </div>)}</div>}
  </>
}

// ---------- Panel page (admins) ----------
export function Compete({ groups = [], devices = [], toast, load: reloadAll }) {
  const real = groups
  const [gid, setGid] = useState(() => { try { return localStorage.getItem('tk_compete_group') || '' } catch { return '' } })
  const g = real.find(x => x.id === gid) || real[0]
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    if (!g) return
    const { data, error } = await sb.rpc('admin_compete', { p_group: g.id })
    if (error) { setErr(competeErr(error)); return }
    setErr(''); setData(data)
  }, [g?.id])
  useEffect(() => { setData(null); load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const pick = id => { setGid(id); try { localStorage.setItem('tk_compete_group', id) } catch {} }
  async function run(ok, fn) {
    setBusy(true)
    try { const { data, error } = await fn(); if (error) throw error; if (data?.players) setData(data); else await load(); toast?.(ok); return true }
    catch (e) { toast?.(`הפעולה לא הצליחה: ${competeErr(e)}`); return false }
    finally { setBusy(false) }
  }
  // the on/off switch is the group's own (same as in the groups tab); tablets get the tile added or removed right away
  const set = (args, ok) => run(ok, () => sb.rpc('admin_compete_set', { p_group: g.id, ...args })).then(async r => {
    if (r && 'p_on' in args) {
      const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
      if (ids.length) { const { error } = await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' }); if (error) toast?.(`נשמר, אבל הטאבלטים יתעדכנו רק בסנכרון הבא: ${competeErr(error)}`) }
      reloadAll?.()
    }
    return r })
  const edit = e => run('✓ הפרטים נשמרו', () => sb.rpc('admin_compete_edit', { p_group: g.id, p_player: e.id, p_name: e.name, p_grade: e.grade, p_cls: e.cls }))
  const del = p => run(`🗑 ${p.name} נמחק מהתחרות`, () => sb.rpc('admin_compete_edit', { p_group: g.id, p_player: p.id, p_delete: true }))
  if (!real.length) return <div className="card"><h2>🏆 תחרות שבועית</h2><p className="muted">עוד אין קבוצות. צרו קבוצה בלשונית "קבוצות".</p></div>
  const players = data?.players || []
  const active = players.filter(p => p.week > 0).length
  return (
    <div className="card">
      <h2>🏆 תחרות שבועית</h2>
      <p className="muted">בכל בית ספר (קבוצה) יש טבלה משלו. ילד רושם שם פרטי וכיתה בפעם הראשונה שהוא נכנס למשחק, ובית הספר נקבע לפי הקבוצה של הטאבלט. נקודה על כל תשובה נכונה, 5 נקודות על כל משחק שהושלם. הטבלה מתאפסת בכל יום ראשון בחצות.</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {real.map(x => <button key={x.id} className={`small ${x.id === g.id ? '' : 'ghost'}`} onClick={() => pick(x.id)}>{x.compete_on === false ? '⏸️ ' : ''}{x.name}</button>)}
      </div>
      {err && <div className="note">⚠️ לא הצלחנו לטעון את התחרות: {err} <button className="small" onClick={load}>לנסות שוב</button></div>}
      {!data && !err ? <p className="muted">טוען…</p> : data && <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
          <label className="row" style={{ gap: 6 }}>
            <input type="checkbox" checked={data.on} disabled={busy} onChange={e => set({ p_on: e.target.checked }, e.target.checked ? '▶️ התחרות פועלת בקבוצה' : '⏸️ התחרות כבויה בקבוצה')} />
            <b>{data.on ? 'התחרות פועלת' : 'התחרות כבויה'}</b>
            <small className="muted">{data.on ? '(האייקון במסך הבית של הקבוצה)' : '(בלי אייקון ובלי צבירת נקודות)'}</small>
          </label>
          <span className="muted">{players.length} תלמידים רשומים · {active} צברו נקודות השבוע</span>
          <span style={{ flex: 1 }} />
          {g.compete_token && <a className="btn ghost small" href={`${BOARD}?ikt=${encodeURIComponent(g.compete_token)}`} target="_blank" rel="noreferrer">👀 הטבלה כמו בטאבלט</a>}
          <button className="small ghost" onClick={load}>🔄 רענון</button>
        </div>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>השבוע הנוכחי נספר מ{day(data.from)} ומתאפס ב{day(data.ends)}.{!data.on && ' כשהתחרות כבויה, בטאבלטים לא מופיעים השם והנקודות.'}</p>
        <Players data={data} busy={busy} onEdit={edit} onDelete={del} />
        <h3>איפוס</h3>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="small ghost" disabled={busy} onClick={() => confirm(`להתחיל את השבוע מחדש ב"${g.name}"? הנקודות של השבוע יתחילו מאפס. התלמידים והנקודות הכלליות נשמרים.`) && set({ p_reset: true }, '🔄 השבוע התחיל מחדש')}>🔄 התחלת השבוע מחדש</button>
          <button className="small ghost" disabled={busy || !players.length} onClick={() => prompt(`מחיקת כל ${players.length} התלמידים והנקודות של "${g.name}". הילדים יתבקשו לרשום שם מחדש. כדי לאשר, הקלידו: מחיקה`) === 'מחיקה' && set({ p_clear_all: true }, '🗑 כל התלמידים נמחקו')}>🗑 מחיקת כל התלמידים</button>
        </div>
      </>}
    </div>
  )
}

// ---------- Teacher page section ----------
export function CompeteTeacher({ token, say }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('teacher_compete', { p_token: token })
    if (error) { setErr(competeErr(error)); return }
    setErr(''); setData(data)
  }, [token])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  async function run(ok, fn) {
    setBusy(true)
    try { const { error } = await fn(); if (error) throw error; await load(); say(ok); return true }
    catch (e) { say(`שגיאה: ${competeErr(e)}`); return false }
    finally { setBusy(false) }
  }
  const edit = e => run('✓ הפרטים נשמרו', () => sb.rpc('teacher_compete_edit', { p_token: token, p_player: e.id, p_name: e.name, p_grade: e.grade, p_cls: e.cls }))
  const del = p => run(`${p.name} נמחק מהתחרות`, () => sb.rpc('teacher_compete_edit', { p_token: token, p_player: p.id, p_delete: true }))
  return <div className="card">
    <h3 style={{ marginTop: 0 }}>🏆 תחרות השבוע</h3>
    <p className="muted" style={{ marginTop: 0 }}>התלמידים צוברים נקודות במשחקים בטאבלט: נקודה על תשובה נכונה ו-5 על משחק שהושלם. הטבלה מתאפסת בכל יום ראשון. אפשר לתקן שם או כיתה, או למחוק תלמיד.</p>
    {err && <div className="note">⚠️ {err} <button className="small" onClick={load}>לנסות שוב</button></div>}
    {!data && !err ? <p className="muted">טוען…</p> : data && <>
      {!data.on && <div className="note">⏸️ התחרות כבויה בבית הספר הזה. אפשר להפעיל אותה מפאנל הניהול.</div>}
      <Players data={data} busy={busy} onEdit={edit} onDelete={del} />
    </>}
  </div>
}
