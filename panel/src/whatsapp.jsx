import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

const ALERTS = [
  ['offline', '📴 טאבלט לא מחובר (בימי לימודים, פעם ביום לכל טאבלט)'],
  ['battery', '🪫 סוללה חלשה'],
  ['contracts', '📑 חוזה מסתיים / הסתיים (פעם בשבוע)'],
  ['crashes', '🐞 קריסות של אפליקציית הטאבלט'],
]

/** Green API settings: the token is write-only – once saved it is never shown again. */
export function WhatsAppBox({ toast }) {
  const [c, setC] = useState(null)
  const [f, setF] = useState({})
  const [token, setToken] = useState('')
  const [test, setTest] = useState('')
  const [log, setLog] = useState([])
  const load = async () => {
    const { data, error } = await sb.rpc('wa_config_get')
    if (error) return toast(error.message)
    setC(data); setF({ id_instance: data.id_instance || '', api_url: data.api_url, admin_phone: data.admin_phone || '', enabled: data.enabled, alerts: data.alerts || {},
      min_gap_sec: data.min_gap_sec, max_hour: data.max_hour, max_day: data.max_day, quiet_from: data.quiet_from, quiet_to: data.quiet_to })
    const r = await sb.from('wa_outbox').select('id,to_phone,kind,status,error,created_at').order('id', { ascending: false }).limit(8)
    setLog(r.data || [])
    return data
  }
  useEffect(() => { load() }, [])
  async function save(extra = {}) {
    const p = { ...f, ...extra }
    if (token.trim()) p.api_token = token.trim()
    const { error } = await sb.rpc('wa_config_set', { p })
    setToken(''); toast(error ? error.message : 'נשמר'); load()
  }
  async function sendTest() {
    const to = test || f.admin_phone
    if (!to) return toast('כתבו מספר טלפון')
    const { error } = await sb.rpc('wa_send', { p_phone: to, p_text: '✅ הודעת בדיקה מ-Tabletkeff – וואטסאפ מחובר!', p_kind: 'test' })
    toast(error ? error.message : 'נכנס לתור – בפעם הראשונה המספר נבדק קודם (עד דקה)')
    for (const t of [8000, 20000, 40000, 70000]) setTimeout(load, t)
  }
  async function check() {
    if (token.trim() || f.id_instance !== (c.id_instance || '')) await save()
    const { error } = await sb.rpc('wa_check_connection')
    if (error) return toast(error.message)
    setC({ ...c, checking: true, state: 'בודק…' })
    for (let i = 0; i < 8; i++) { await new Promise(r => setTimeout(r, 1500)); const d = await load(); if (d && !d.checking) break }
  }
  if (!c) return null
  const STATES = { authorized: ['ok', '✅ מחובר ומוכן לשליחה'], notAuthorized: ['bad', '⚠️ לא מחובר – סרקו QR בקונסולה של Green API'],
    blocked: ['bad', '⛔ החשבון נחסם בוואטסאפ'], sleepMode: ['bad', '😴 הטלפון במצב שינה/כבוי'], starting: ['', '⏳ המופע עולה…'], yellowCard: ['bad', '🟨 כרטיס צהוב – וואטסאפ חושד בספאם, הורידו קצב'] }
  const [stCls, stTxt] = STATES[c.state] || ['', c.state || 'עוד לא נבדק']
  const paused = c.paused_until && new Date(c.paused_until) > new Date()
  const ready = c.has_token && f.id_instance
  const st = { sent: '✅', failed: '❌', sending: '⏳', pending: '🕓', skipped: '⏭' }
  const kinds = { alert: 'התראה', teacher: 'מורה', test: 'בדיקה', manual: 'ידני', contract: 'חוזה', guide: 'מדריך התקנה' }
  return <div className="card">
    <div className="row"><h3 style={{ margin: 0, flex: 1 }}>💬 וואטסאפ (Green API)</h3>
      <span className={'pill ' + (c.enabled && ready ? 'ok' : '')}>{c.enabled && ready ? 'פעיל' : ready ? 'כבוי' : 'לא מחובר'}</span></div>
    <p className="muted" style={{ fontSize: 13 }}>כל הודעות הוואטסאפ של המערכת יוצאות דרך המופע שלכם ב-Green API: התראות למנהל, פרטי כניסה למורים והודעות בדיקה.
      את ה-idInstance וה-apiTokenInstance מעתיקים מ-<a href="https://console.green-api.com" target="_blank" rel="noopener">console.green-api.com</a>.</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <div className="field"><label>idInstance</label><input dir="ltr" value={f.id_instance} onChange={e => setF({ ...f, id_instance: e.target.value.replace(/\s/g, '') })} style={{ width: 160 }} /></div>
      <div className="field"><label>apiTokenInstance {c.has_token && <span className="muted">(שמור ✓ – השאירו ריק כדי לא לשנות)</span>}</label>
        <input dir="ltr" type="password" autoComplete="off" placeholder={c.has_token ? '••••••••' : 'הדביקו כאן'} value={token} onChange={e => setToken(e.target.value)} style={{ width: 260 }} /></div>
      <div className="field"><label>כתובת API</label><input dir="ltr" value={f.api_url} onChange={e => setF({ ...f, api_url: e.target.value })} style={{ width: 230 }} /></div>
    </div>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <div className="field"><label>הטלפון שלי (לקבלת התראות)</label><input dir="ltr" placeholder="050-0000000" value={f.admin_phone} onChange={e => setF({ ...f, admin_phone: e.target.value })} style={{ width: 160 }} /></div>
      <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> שליחה פעילה</label>
    </div>
    <div className={'wa-state ' + stCls}>
      <b>מצב חיבור: {c.checking ? '⏳ בודק…' : stTxt}</b>
      {c.state_phone && <span> · מספר <span dir="ltr">{c.state_phone}</span></span>}
      {c.state_at && !c.checking && <span className="muted"> · נבדק {new Date(c.state_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>}
      <button className="small" style={{ marginInlineStart: 8 }} disabled={!f.id_instance || (!c.has_token && !token)} onClick={check}>🔌 בדיקת חיבור</button>
    </div>
    {paused && <div className="wa-state bad">⏸ השליחה נעצרה זמנית עד {new Date(c.paused_until).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} אחרי כמה כישלונות ברצף (הגנה על המספר).
      <button className="small" style={{ marginInlineStart: 8 }} onClick={() => save({ resume: true })}>▶ להמשיך עכשיו</button></div>}
    <details style={{ margin: '8px 0' }}><summary style={{ cursor: 'pointer' }}><b>🛡️ שליחה בטוחה (נגד חסימה)</b> <span className="muted">· הודעה כל {f.min_gap_sec}–{f.min_gap_sec * 2} שניות · עד {f.max_hour} בשעה · עד {f.max_day} ביום</span></summary>
      <p className="muted" style={{ fontSize: 13 }}>ההודעות יוצאות אחת־אחת בהפרש אקראי, רק למספרים שנבדקו שהם בוואטסאפ, בלי כפילויות, ולא בשעות השקטות (חוץ מהודעות אליכם). אחרי 3 כישלונות ברצף השליחה נעצרת ל-30 דקות.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="field"><label>הפרש מינימלי (שניות)</label><input type="number" min="10" value={f.min_gap_sec} onChange={e => setF({ ...f, min_gap_sec: +e.target.value })} style={{ width: 90 }} /></div>
        <div className="field"><label>מקסימום בשעה</label><input type="number" min="1" value={f.max_hour} onChange={e => setF({ ...f, max_hour: +e.target.value })} style={{ width: 90 }} /></div>
        <div className="field"><label>מקסימום ביום</label><input type="number" min="1" value={f.max_day} onChange={e => setF({ ...f, max_day: +e.target.value })} style={{ width: 90 }} /></div>
        <div className="field"><label>שקט מ-</label><input type="time" value={f.quiet_from} onChange={e => setF({ ...f, quiet_from: e.target.value })} /></div>
        <div className="field"><label>עד</label><input type="time" value={f.quiet_to} onChange={e => setF({ ...f, quiet_to: e.target.value })} /></div>
      </div>
    </details>
    <Holidays toast={toast} />
    <b style={{ fontSize: 14 }}>התראות אוטומטיות אליי (נבדק כל 5 דקות, מאוגד להודעה אחת)</b>
    {ALERTS.map(([k, t]) => <label key={k} className="row" style={{ gap: 6, fontSize: 14 }}>
      <input type="checkbox" checked={f.alerts?.[k] !== false} onChange={e => setF({ ...f, alerts: { ...f.alerts, [k]: e.target.checked } })} /> {t}</label>)}
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <button className="green" onClick={() => save()}>שמירה</button>
      <input dir="ltr" placeholder={f.admin_phone || 'מספר לבדיקה'} value={test} onChange={e => setTest(e.target.value)} style={{ width: 150 }} />
      <button className="small" disabled={!ready || !c.enabled} onClick={sendTest}>📨 הודעת בדיקה</button>
    </div>
    <p className="muted" style={{ fontSize: 13 }}>היום: {c.sent_today} נשלחו{c.queued ? ` · ${c.queued} בתור` : ''}{c.failed_today ? ` · ${c.failed_today} נכשלו` : ''}{c.last_error ? ` · שגיאה אחרונה: ${c.last_error}` : ''}</p>
    {log.length > 0 && <details><summary className="muted" style={{ cursor: 'pointer' }}>הודעות אחרונות</summary>
      {log.map(m => <div key={m.id} style={{ fontSize: 13 }}>{st[m.status] || m.status} <span dir="ltr">{m.to_phone}</span> · {kinds[m.kind] || m.kind} · {new Date(m.created_at).toLocaleString('he-IL')}{m.error ? ' · ' + m.error.slice(0, 80) : ''}</div>)}
    </details>}
  </div>
}

/** Ministry of Education vacations – no school messages on these days. */
function Holidays({ toast }) {
  const [list, setList] = useState([])
  const [n, setN] = useState({ name: '', day_from: '', day_to: '' })
  const load = () => sb.from('school_holidays').select('*').order('day_from').then(({ data }) => setList(data || []))
  useEffect(() => { load() }, [])
  const today = new Date().toISOString().slice(0, 10)
  const fmt = d => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' })
  async function add() {
    if (!n.name || !n.day_from) return toast('שם ותאריך התחלה')
    const { error } = await sb.from('school_holidays').insert({ ...n, day_to: n.day_to || n.day_from })
    if (error) return toast(error.message)
    setN({ name: '', day_from: '', day_to: '' }); load()
  }
  return <details style={{ margin: '8px 0' }}><summary style={{ cursor: 'pointer' }}><b>🏖️ חופשות – לא נשלחות הודעות לבתי הספר</b>
    <span className="muted"> · {list.find(h => h.day_from <= today && h.day_to >= today) ? 'היום חופשה' : list.filter(h => h.day_to >= today).length + ' חופשות קרובות'}</span></summary>
    <p className="muted" style={{ fontSize: 13 }}>בימים האלה, וגם בשישי-שבת, לא יוצאים סיכומי בוקר והתראות לרכזים, וגם לא התראות "לא מחובר" אליך. התראות על חוזים וקריסות אליך ממשיכות.</p>
    {list.filter(h => h.day_to >= today).map(h => <div key={h.id} className="row" style={{ gap: 6, fontSize: 14 }}>
      <span style={{ flex: 1 }}>{h.day_from <= today ? '🟢 ' : ''}{h.name} · {fmt(h.day_from)}{h.day_to !== h.day_from ? ' – ' + fmt(h.day_to) : ''}</span>
      <button className="ghost small" onClick={async () => { await sb.from('school_holidays').delete().eq('id', h.id); load() }}>🗑</button></div>)}
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
      <input placeholder="שם (למשל: יום בחירות)" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} style={{ flex: 1, minWidth: 140 }} />
      <input type="date" value={n.day_from} onChange={e => setN({ ...n, day_from: e.target.value })} />
      <input type="date" value={n.day_to} onChange={e => setN({ ...n, day_to: e.target.value })} title="עד (לא חובה)" />
      <button className="small" onClick={add}>+ חופשה</button>
    </div>
  </details>
}

/** Is Green API configured and on? Cached for the page's lifetime. */
let _ready
export function waReady() {
  if (!_ready) _ready = sb.rpc('wa_config_get').then(({ data }) => !!(data?.enabled && data?.has_token && data?.id_instance)).catch(() => false)
  return _ready
}
