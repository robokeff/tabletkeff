import React, { useEffect, useMemo, useState, useCallback } from 'react'
import QRCode from 'qrcode'
import { sb, APK_URL, ADMIN_COMPONENT } from './supabase.js'
import { computeAlerts, Alerts, DeviceMap, Library, SettingsTab, MfaPrompt, LibraryPicker, Brands } from './extra.jsx'

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const ONLINE_MS = 3 * 60 * 1000

function ago(ts) {
  if (!ts) return 'אף פעם'
  const s = Math.round((Date.now() - new Date(ts)) / 1000)
  if (s < 60) return 'עכשיו'
  if (s < 3600) return `לפני ${Math.round(s / 60)} דק׳`
  if (s < 86400) return `לפני ${Math.round(s / 3600)} שע׳`
  return `לפני ${Math.round(s / 86400)} ימים`
}
const online = d => d.last_seen && Date.now() - new Date(d.last_seen) < ONLINE_MS

let toastTimer
function useToast() {
  const [msg, setMsg] = useState(null)
  const show = useCallback(m => { setMsg(m); clearTimeout(toastTimer); toastTimer = setTimeout(() => setMsg(null), 3200) }, [])
  return [msg, show]
}

// ======================= App =======================
export default function App() {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [isAdmin, setIsAdmin] = useState(null)
  const [tab, setTab] = useState('devices')
  const [toast, showToast] = useToast()
  const [data, setData] = useState({ devices: [], groups: [], profiles: [], settings: null, library: [], brands: [] })

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const [needMfa, setNeedMfa] = useState(false)
  useEffect(() => {
    if (!session) return
    sb.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') { setNeedMfa(true); return }
      setNeedMfa(false)
      sb.rpc('claim_admin').then(({ data, error }) => setIsAdmin(error ? false : !!data))
    })
  }, [session])

  const load = useCallback(async () => {
    const [d, g, p, s, l, b] = await Promise.all([
      sb.from('devices').select('*').order('enrolled_at', { ascending: false }),
      sb.from('groups').select('*').order('name'),
      sb.from('profiles').select('*').order('name'),
      sb.from('settings_global').select('*').single(),
      sb.from('library').select('*').order('title'),
      sb.from('brands').select('*').order('name'),
    ])
    setData({ devices: d.data || [], groups: g.data || [], profiles: p.data || [], settings: s.data, library: l.data || [], brands: b.data || [] })
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    load()
    const t = setInterval(load, 30000)
    const ch = sb.channel('live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commands' }, load)
      .subscribe()
    return () => { clearInterval(t); sb.removeChannel(ch) }
  }, [isAdmin, load])

  if (!ready) return null
  if (!session) return <Login />
  if (needMfa) return <MfaPrompt />
  if (isAdmin === false) return (
    <div className="login card"><img src="/tabletkeff/logo.png" /><p>למשתמש הזה אין הרשאת ניהול.</p>
      <button onClick={() => sb.auth.signOut()}>יציאה</button></div>
  )
  if (isAdmin === null) return null

  const ctx = { ...data, load, toast: showToast }
  const pending = data.devices.filter(d => !d.group_id).length
  const alertCount = computeAlerts(data.devices, data.groups, data.settings).length
  return (
    <>
      <div className="top">
        <img src="/tabletkeff/logo.png" alt="Tabletkeff" />
        <div className="tabs">
          {[['devices', `מכשירים${pending ? ` (${pending} ממתינים)` : ''}`], ['alerts', `התראות${alertCount ? ` (${alertCount})` : ''}`],
            ['map', 'מפה'], ['groups', 'קבוצות'], ['profiles', 'פרופילים'], ['library', 'רשימה לבנה'], ['brands', 'מיתוג'],
            ['enroll', 'רישום מכשיר'], ['log', 'יומן'], ['settings', 'הגדרות']].map(([k, t]) =>
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}
        </div>
        <div className="spacer" />
        <span className="muted">{session.user.email}</span>
        <button className="ghost small" onClick={() => sb.auth.signOut()}>יציאה</button>
      </div>
      <main>
        {tab === 'devices' && <Devices {...ctx} />}
        {tab === 'groups' && <Groups {...ctx} />}
        {tab === 'profiles' && <Profiles {...ctx} />}
        {tab === 'enroll' && <Enroll {...ctx} />}
        {tab === 'log' && <Log {...ctx} />}
        {tab === 'alerts' && <Alerts {...ctx} />}
        {tab === 'map' && <DeviceMap {...ctx} />}
        {tab === 'library' && <Library {...ctx} />}
        {tab === 'brands' && <Brands {...ctx} />}
        {tab === 'settings' && <SettingsTab {...ctx} session={session} />}
      </main>
      {toast && <div className="toast">{toast}</div>}
    </>
  )
}

// ======================= Login =======================
function Login() {
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [mode, setMode] = useState('login')
  const [busy, setBusy] = useState(false)
  async function go(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const fn = mode === 'login' ? sb.auth.signInWithPassword : sb.auth.signUp
    const { error, data } = await fn.call(sb.auth, { email, password: pass })
    setBusy(false)
    if (error) setErr(error.message)
    else if (mode === 'signup' && !data.session) setErr('נשלח מייל אישור. אחרי האישור אפשר להתחבר.')
  }
  return (
    <form className="login card" onSubmit={go}>
      <img src="/tabletkeff/logo.png" alt="Tabletkeff" />
      <h2>{mode === 'login' ? 'כניסה לפאנל הניהול' : 'יצירת חשבון מנהל'}</h2>
      <input type="email" placeholder="אימייל" value={email} onChange={e => setEmail(e.target.value)} dir="ltr" required />
      <input type="password" placeholder="סיסמה" value={pass} onChange={e => setPass(e.target.value)} dir="ltr" required minLength={8} />
      {err && <div className="err">{err}</div>}
      <button disabled={busy}>{mode === 'login' ? 'כניסה' : 'יצירת חשבון'}</button>
      <p className="muted" style={{ cursor: 'pointer' }} onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        {mode === 'login' ? 'פעם ראשונה? יצירת חשבון מנהל' : 'יש לי חשבון'}
      </p>
    </form>
  )
}

// ======================= Devices =======================
function Battery({ v, charging }) {
  if (v == null) return <span className="muted">—</span>
  const c = v < 20 ? 'var(--red)' : v < 50 ? 'var(--yellow)' : 'var(--green)'
  return <span className="battery"><i><span style={{ width: `${v}%`, background: c }} /></i>{v}%{charging ? ' ⚡' : ''}</span>
}

function StatePill({ d }) {
  if (!d.group_id) return <span className="pill p-pending">ממתין לשיוך</span>
  const s = d.manual_state || d.kiosk_state
  if (s === 'closed') return <span className="pill p-closed">סגור{d.manual_state ? ' (ידני)' : ''}</span>
  if (s === 'admin') return <span className="pill p-admin">מצב מנהל</span>
  return <span className="pill p-open">פתוח{d.manual_state ? ' (ידני)' : ''}</span>
}

function Devices({ devices, groups, profiles = [], load, toast }) {
  const [q, setQ] = useState('')
  const [fg, setFg] = useState('all')
  const [fs, setFs] = useState('all')
  const [fp, setFp] = useState('all')
  const [fm, setFm] = useState('all')
  const [fa, setFa] = useState('all')
  const [fk, setFk] = useState('all')
  const [fseen, setFseen] = useState('all')
  const [sort, setSort] = useState({ k: 'last_seen', dir: -1 })
  const [page, setPage] = useState(0)
  const PER = 50
  const profOf = d => profiles.find(p => p.id === groups.find(g => g.id === d.group_id)?.profile_id)
  const models = [...new Set(devices.map(d => d.model).filter(Boolean))].sort()
  const versions = [...new Set(devices.map(d => d.android_version).filter(Boolean))].sort()
  const [sel, setSel] = useState(new Set())
  const [detail, setDetail] = useState(null)
  const [modal, setModal] = useState(null)
  const gName = id => groups.find(g => g.id === id)?.name

  const list = useMemo(() => devices.filter(d => {
    if (q && !`${d.name} ${d.model} ${d.ssid}`.toLowerCase().includes(q.toLowerCase())) return false
    if (fg === 'none' && d.group_id) return false
    if (fg !== 'all' && fg !== 'none' && d.group_id !== fg) return false
    if (fs === 'online' && !online(d)) return false
    if (fs === 'offline' && online(d)) return false
    if (fs === 'low' && !(d.battery != null && d.battery < 20)) return false
    if (fp !== 'all' && profOf(d)?.id !== fp) return false
    if (fm !== 'all' && d.model !== fm) return false
    if (fa !== 'all' && d.android_version !== fa) return false
    if (fk !== 'all' && (d.manual_state || d.kiosk_state) !== fk) return false
    const age = d.last_seen ? Date.now() - new Date(d.last_seen) : Infinity
    if (fseen === 'today' && age > 864e5) return false
    if (fseen === 'week' && age > 7 * 864e5) return false
    if (fseen === 'old' && age <= 7 * 864e5) return false
    return true
  }).sort((a, b) => {
    const v = x => sort.k === 'group' ? (groups.find(g => g.id === x.group_id)?.name || '') : sort.k === 'profile' ? (profOf(x)?.name || '') : (x[sort.k] ?? '')
    const A = v(a), B = v(b)
    return (A > B ? 1 : A < B ? -1 : 0) * sort.dir
  }), [devices, q, fg, fs, fp, fm, fa, fk, fseen, sort, groups, profiles])
  useEffect(() => setPage(0), [q, fg, fs, fp, fm, fa, fk, fseen])
  const shown = list.slice(page * PER, page * PER + PER)
  const Th = ({ k, children }) => <th style={{ cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => setSort({ k, dir: sort.k === k ? -sort.dir : 1 })}>{children}{sort.k === k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>
  function csv() {
    const rows = [['שם', 'קבוצה', 'פרופיל', 'מצב', 'סוללה', 'חיבור אחרון', 'יצרן', 'דגם', 'אנדרואיד', 'גרסה', 'רשת', 'קו רוחב', 'קו אורך', 'נרשם']]
    list.forEach(d => rows.push([d.name, groups.find(g => g.id === d.group_id)?.name || '', profOf(d)?.name || '', d.manual_state || d.kiosk_state || '',
      d.battery ?? '', d.last_seen ? new Date(d.last_seen).toLocaleString('he-IL') : '', d.manufacturer || '', d.model || '', d.android_version || '',
      d.app_version || '', d.ssid || '', d.lat || '', d.lng || '', new Date(d.enrolled_at).toLocaleDateString('he-IL')]))
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tabletkeff-devices.csv'; a.click()
  }

  const ids = [...sel].filter(id => devices.some(d => d.id === id))
  const toggle = id => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s) }
  const allOn = shown.length > 0 && shown.every(d => sel.has(d.id))

  async function cmd(type, payload = {}, label) {
    const { error } = await sb.rpc('send_command', { p_device_ids: ids, p_type: type, p_payload: payload })
    toast(error ? `שגיאה: ${error.message}` : `${label || 'הפקודה'} נשלחה ל-${ids.length} מכשירים`)
    load()
  }
  async function update(patch, label) {
    const { error } = await sb.from('devices').update(patch).in('id', ids)
    await sb.from('audit_log').insert({ action: label, details: { devices: ids, patch } })
    if (!error && ('manual_state' in patch || 'group_id' in patch)) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    toast(error ? `שגיאה: ${error.message}` : 'עודכן'); load()
  }

  const on = devices.filter(online).length
  const low = devices.filter(d => d.battery != null && d.battery < 20).length
  const pending = devices.filter(d => !d.group_id).length

  return (
    <>
      <div className="stats">
        <div className="stat" style={{ background: 'var(--navy)' }}>סה״כ מכשירים<b>{devices.length}</b></div>
        <div className="stat" style={{ background: 'var(--green)' }}>מחוברים עכשיו<b>{on}</b></div>
        <div className="stat" style={{ background: 'var(--blue)' }}>ממתינים לשיוך<b>{pending}</b></div>
        <div className="stat" style={{ background: 'var(--pink)' }}>סוללה חלשה<b>{low}</b></div>
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input placeholder="חיפוש לפי שם, דגם או רשת…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
          <select value={fg} onChange={e => setFg(e.target.value)}>
            <option value="all">כל הקבוצות</option>
            <option value="none">ממתינים לשיוך</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <button className="ghost small" onClick={() => setSel(new Set(devices.filter(d => d.group_id).map(d => d.id)))}>בחירת כל המכשירים המשויכים</button>
          <select value={fs} onChange={e => setFs(e.target.value)}>
            <option value="all">כל המצבים</option>
            <option value="online">מחוברים</option>
            <option value="offline">לא מחוברים</option>
            <option value="low">סוללה חלשה</option>
          </select>
          <select value={fseen} onChange={e => setFseen(e.target.value)}>
            <option value="all">חיבור אחרון: הכול</option><option value="today">ב-24 שעות</option><option value="week">בשבוע האחרון</option><option value="old">לפני יותר משבוע</option>
          </select>
          <select value={fp} onChange={e => setFp(e.target.value)}><option value="all">כל הפרופילים</option>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select value={fk} onChange={e => setFk(e.target.value)}><option value="all">פתוח/סגור</option><option value="open">פתוח</option><option value="closed">סגור</option><option value="admin">מצב מנהל</option></select>
          <select value={fm} onChange={e => setFm(e.target.value)}><option value="all">כל הדגמים</option>{models.map(m => <option key={m}>{m}</option>)}</select>
          <select value={fa} onChange={e => setFa(e.target.value)}><option value="all">כל גרסאות אנדרואיד</option>{versions.map(m => <option key={m}>{m}</option>)}</select>
          <button className="ghost small" onClick={csv}>⬇ ייצוא לאקסל</button>
          <span className="muted">{list.length} מכשירים</span>
        </div>
        {devices.length === 0 ? <p className="muted">אין עדיין מכשירים. עברו ללשונית "רישום מכשיר" כדי לחבר את הטאבלט הראשון.</p> :
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr>
                <th><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(list.map(d => d.id)))} title="בחירת כל המסוננים" /></th>
                <Th k="name">מכשיר</Th><Th k="group">קבוצה</Th><Th k="profile">פרופיל</Th><Th k="kiosk_state">מצב</Th><Th k="battery">סוללה</Th><Th k="last_seen">חיבור אחרון</Th><th>מיקום</th><Th k="ssid">רשת</Th><Th k="app_version">גרסה</Th><Th k="enrolled_at">נרשם</Th>
              </tr></thead>
              <tbody>
                {shown.map(d => (
                  <tr key={d.id} className={sel.has(d.id) ? 'sel' : ''}>
                    <td><input type="checkbox" checked={sel.has(d.id)} onChange={() => toggle(d.id)} /></td>
                    <td><a href="#" onClick={e => { e.preventDefault(); setDetail(d) }}><b>{d.name}</b></a>
                      <div className="muted">{d.manufacturer} {d.model} · אנדרואיד {d.android_version}</div></td>
                    <td>{gName(d.group_id) || <span className="muted">—</span>}</td>
                    <td className="muted">{profOf(d)?.name || '—'}</td>
                    <td><StatePill d={d} /></td>
                    <td><Battery v={d.battery} charging={d.charging} /></td>
                    <td><span className={`dot ${online(d) ? 'on-line' : 'off-line'}`} />{ago(d.last_seen)}</td>
                    <td>{d.lat ? <a href={`https://maps.google.com/?q=${d.lat},${d.lng}`} target="_blank">מפה 📍</a> : <span className="muted">—</span>}</td>
                    <td className="muted">{d.ssid || '—'}</td>
                    <td className="muted">{d.app_version || '—'}</td>
                    <td className="muted">{new Date(d.enrolled_at).toLocaleDateString('he-IL')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > PER && <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
              <button className="ghost small" disabled={page === 0} onClick={() => setPage(page - 1)}>הקודם</button>
              <span className="muted">עמוד {page + 1} מתוך {Math.ceil(list.length / PER)}</span>
              <button className="ghost small" disabled={(page + 1) * PER >= list.length} onClick={() => setPage(page + 1)}>הבא</button></div>}
          </div>}
        {ids.length > 0 && (
          <div className="actions">
            <b>{ids.length} נבחרו:</b>
            <select onChange={e => { if (e.target.value) update({ group_id: e.target.value === 'none' ? null : e.target.value, status: 'active' }, 'assign_group'); e.target.value = '' }} defaultValue="">
              <option value="">שיוך לקבוצה…</option>
              {groups.filter(g => g.active).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              <option value="none">ללא קבוצה</option>
            </select>
            <button className="yellow" onClick={() => setModal({ type: 'message' })}>💬 הודעה</button>
            <button className="green" onClick={() => update({ manual_state: 'open' }, 'force_open')}>פתיחה</button>
            <button className="pink" onClick={() => update({ manual_state: 'closed' }, 'force_close')}>סגירה</button>
            <button className="ghost" onClick={() => update({ manual_state: null }, 'schedule_auto')}>לפי לוח זמנים</button>
            <button className="ghost" onClick={() => cmd('lock', {}, 'נעילת מסך')}>🔒 כיבוי מסך</button>
            <button className="ghost" onClick={() => cmd('buzz', { seconds: 15 }, 'צלצול')}>🔔 צלצול לאיתור</button>
            <button className="ghost" onClick={() => cmd('unlock_kiosk', { minutes: 15 }, 'פתיחת קיוסק למנהל')}>🔓 פתיחת קיוסק (15 דק׳)</button>
            <button className="ghost" onClick={() => cmd('relock', {}, 'נעילת קיוסק')}>🔐 נעילת קיוסק</button>
            <button className="ghost" onClick={() => cmd('refresh', {}, 'רענון')}>🔄 רענון</button>
            <button className="ghost" onClick={() => confirm(`לאתחל ${ids.length} מכשירים?`) && cmd('reboot', {}, 'אתחול')}>אתחול</button>
            <button className="ghost" onClick={() => setModal({ type: 'clear' })}>ניקוי נתוני אפליקציה</button>
            <button className="ghost" onClick={() => cmd('update_agent', {}, 'עדכון Tabletkeff')}>⬆ עדכון</button>
            <button className="danger" onClick={() => setModal({ type: 'wipe' })}>איפוס</button>
            <button className="danger" onClick={() => setModal({ type: 'delete' })}>מחיקה מהרשימה</button>
          </div>
        )}
      </div>

      {detail && <DeviceDetail d={devices.find(x => x.id === detail.id) || detail} groups={groups} load={load} toast={toast} close={() => setDetail(null)} />}

      {modal?.type === 'message' && <Prompt title="הודעה למכשירים" label="טקסט ההודעה" multiline
        onCancel={() => setModal(null)} onOk={t => { cmd('message', { text: t }, 'ההודעה'); setModal(null) }} />}
      {modal?.type === 'clear' && <Prompt title="ניקוי נתוני אפליקציה" label="שם החבילה (package), למשל com.example.app"
        onCancel={() => setModal(null)} onOk={t => { cmd('clear_app', { package: t.trim() }, 'ניקוי'); setModal(null) }} />}
      {modal?.type === 'wipe' && <Prompt title={`איפוס ${ids.length} מכשירים למצב יצרן`} label='זה מוחק הכול במכשיר. כדי לאשר, הקלידו "איפוס"'
        onCancel={() => setModal(null)} onOk={t => { if (t.trim() === 'איפוס') cmd('wipe', {}, 'איפוס'); else toast('לא אושר'); setModal(null) }} />}
      {modal?.type === 'delete' && <Prompt title="מחיקה מהרשימה" label='המכשירים יימחקו מהפאנל ויירשמו מחדש כממתינים בחיבור הבא. כדי לאשר, הקלידו "מחק"'
        onCancel={() => setModal(null)} onOk={async t => {
          if (t.trim() === 'מחק') { await sb.from('devices').delete().in('id', ids); setSel(new Set()); toast('נמחקו'); load() }
          setModal(null)
        }} />}
    </>
  )
}

function DeviceDetail({ d, groups, load, toast, close }) {
  const [cmds, setCmds] = useState([])
  const [name, setName] = useState(d.name || '')
  useEffect(() => {
    sb.from('commands').select('*').eq('device_id', d.id).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setCmds(data || []))
  }, [d.id, d.last_seen])
  const st = { pending: 'ממתין', sent: 'נשלח', done: 'בוצע ✓', failed: 'נכשל ✗' }
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{d.name}</h2>
        <div className="row" style={{ marginBottom: 12 }}>
          <input value={name} onChange={e => setName(e.target.value)} style={{ flex: 1 }} />
          <button onClick={async () => { await sb.from('devices').update({ name }).eq('id', d.id); toast('השם עודכן'); load() }}>שינוי שם</button>
        </div>
        <p className="muted">
          {d.manufacturer} {d.model} · אנדרואיד {d.android_version} · גרסת Tabletkeff {d.app_version}<br />
          נרשם {new Date(d.enrolled_at).toLocaleString('he-IL')} · חיבור אחרון {ago(d.last_seen)} · רשת {d.ssid || '—'}<br />
          קבוצה: {groups.find(g => g.id === d.group_id)?.name || 'ללא'} · סוללה {d.battery ?? '—'}%
          {d.lat && <> · <a href={`https://maps.google.com/?q=${d.lat},${d.lng}`} target="_blank">מיקום ({ago(d.location_at)})</a></>}
        </p>
        {d.lat && <iframe title="map" width="100%" height="220" style={{ border: 0, borderRadius: 12 }}
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${d.lng - .01},${d.lat - .006},${d.lng + .01},${d.lat + .006}&marker=${d.lat},${d.lng}`} />}
        <h3>פקודות אחרונות</h3>
        {cmds.length === 0 ? <p className="muted">אין</p> :
          <table><tbody>{cmds.map(c => (
            <tr key={c.id}><td>{c.type}</td><td>{st[c.status]}</td><td className="muted">{c.result}</td>
              <td className="muted">{ago(c.created_at)}</td></tr>))}</tbody></table>}
        <div className="row" style={{ marginTop: 14 }}><button className="ghost" onClick={close}>סגירה</button></div>
      </div>
    </div>
  )
}

function Prompt({ title, label, onOk, onCancel, multiline }) {
  const [v, setV] = useState('')
  return (
    <div className="modal-bg" onClick={onCancel}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="field"><label>{label}</label>
          {multiline ? <textarea rows={4} value={v} onChange={e => setV(e.target.value)} autoFocus />
            : <input value={v} onChange={e => setV(e.target.value)} autoFocus />}
        </div>
        <div className="row"><button disabled={!v.trim()} onClick={() => onOk(v)}>אישור</button>
          <button className="ghost" onClick={onCancel}>ביטול</button></div>
      </div>
    </div>
  )
}

// ======================= Groups =======================
function Groups({ groups, profiles, devices, load, toast }) {
  const [name, setName] = useState('')
  const [show, setShow] = useState('active')
  const [q, setQ] = useState('')
  const list = groups.filter(g => (show === 'all' || (show === 'active' ? g.active : !g.active)) && (!q || g.name.includes(q)))
  async function add() {
    if (!name.trim()) return
    const { error } = await sb.from('groups').insert({ name: name.trim(), profile_id: profiles[0]?.id || null })
    toast(error ? error.message : 'הקבוצה נוספה'); setName(''); load()
  }
  async function patch(g, p) {
    await sb.from('groups').update(p).eq('id', g.id)
    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    load()
  }
  return (
    <div className="card">
      <h2>קבוצות (בתי ספר)</h2>
      <p className="muted">כל קבוצה מקבלת פרופיל אחד. כשמשנים את הפרופיל של קבוצה, כל המכשירים שבה מתעדכנים.</p>
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="שם בית הספר / הקבוצה" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
        <button className="green" onClick={add}>+ קבוצה חדשה</button>
        <div className="spacer" />
        <input placeholder="חיפוש קבוצה…" value={q} onChange={e => setQ(e.target.value)} />
        {[['active', `פעילות (${groups.filter(g => g.active).length})`], ['inactive', `לא פעילות (${groups.filter(g => !g.active).length})`], ['all', `הכול (${groups.length})`]].map(([k, t]) =>
          <button key={k} className={show === k ? 'navy small' : 'ghost small'} onClick={() => setShow(k)}>{t}</button>)}
      </div>
      <table>
        <thead><tr><th>פעילה</th><th>שם</th><th>פרופיל</th><th>מכשירים</th><th>קבוצת ניסוי</th><th>אזור בית הספר</th><th></th></tr></thead>
        <tbody>{list.map(g => (
          <tr key={g.id} style={{ opacity: g.active ? 1 : .55 }}>
            <td><button className={g.active ? 'green small' : 'ghost small'} onClick={() => patch(g, { active: !g.active })}>{g.active ? '✓ פעילה' : 'לא פעילה'}</button></td>
            <td><input defaultValue={g.name} onBlur={e => e.target.value !== g.name && patch(g, { name: e.target.value })} />
              {g.notes && <div className="muted" style={{ fontSize: 11 }}>{g.notes}</div>}</td>
            <td><select value={g.profile_id || ''} onChange={e => patch(g, { profile_id: e.target.value || null })}>
              <option value="">ללא פרופיל</option>
              {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></td>
            <td>{devices.filter(d => d.group_id === g.id).length}</td>
            <td><input type="checkbox" checked={g.is_test} onChange={e => patch(g, { is_test: e.target.checked })} /></td>
            <td><div className="row" style={{ gap: 6 }}>
              {g.lat ? <a href={`https://maps.google.com/?q=${g.lat},${g.lng}`} target="_blank">📍 נקבע</a> : <span className="muted">לא נקבע</span>}
              <input type="number" title="רדיוס במטרים" value={g.radius_m} onChange={e => patch(g, { radius_m: +e.target.value || 300 })} style={{ width: 80 }} />
              <span className="muted">מ׳</span>
              <button className="ghost small" onClick={() => {
                const pts = devices.filter(d => d.group_id === g.id && d.lat)
                if (!pts.length) return toast('אין עדיין מיקום ממכשירי הקבוצה')
                patch(g, { lat: pts.reduce((a, d) => a + d.lat, 0) / pts.length, lng: pts.reduce((a, d) => a + d.lng, 0) / pts.length })
                toast('האזור נקבע לפי מיקום המכשירים')
              }}>קבע לפי המכשירים</button>
              <button className="ghost small" onClick={() => {
                const v = prompt('קואורדינטות (רוחב, אורך), למשל 31.77, 35.21', g.lat ? `${g.lat}, ${g.lng}` : '')
                if (!v) return
                const [la, ln] = v.split(',').map(x => parseFloat(x))
                if (isNaN(la) || isNaN(ln)) return toast('ערך לא תקין')
                patch(g, { lat: la, lng: ln })
              }}>ידני</button>
            </div></td>
            <td><button className="ghost small" onClick={async () => {
              if (!confirm(`למחוק את "${g.name}"? המכשירים יחזרו לממתינים.`)) return
              await sb.from('groups').delete().eq('id', g.id); load()
            }}>מחיקה</button></td>
          </tr>))}</tbody>
      </table>
    </div>
  )
}

// ======================= Profiles =======================
const emptyProfile = () => ({
  name: 'פרופיל חדש', apps: [], links: [],
  settings: { landscape: true, exit_code: String(Math.floor(1000 + Math.random() * 9000)), restrict_sites: false, allowed_domains: [], wallpaper_url: '', screen_timeout_sec: 0 },
  schedule: { enabled: false, days: {} },
})

function Profiles({ profiles, groups, devices, library, brands = [], load, toast }) {
  const [selId, setSelId] = useState(profiles[0]?.id || null)
  const [wq, setWq] = useState('')
  const [wf, setWf] = useState('all')
  const [draft, setDraft] = useState(null)
  const cur = profiles.find(p => p.id === selId)
  useEffect(() => { setDraft(cur ? JSON.parse(JSON.stringify(cur)) : null) }, [selId, cur?.updated_at])

  async function create(from) {
    const base = from ? { ...JSON.parse(JSON.stringify(from)), name: `${from.name} (העתק)` } : emptyProfile()
    delete base.id; delete base.created_at; delete base.updated_at
    const { data, error } = await sb.from('profiles').insert(base).select().single()
    if (error) return toast(error.message)
    await load(); setSelId(data.id)
  }
  async function save() {
    const { id, created_at, updated_at, ...rest } = draft
    const { error } = await sb.from('profiles').update(rest).eq('id', id)
    if (error) return toast(error.message)
    const gids = groups.filter(g => g.profile_id === id).map(g => g.id)
    const ids = devices.filter(d => gids.includes(d.group_id)).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: 'profile_saved', details: { profile: draft.name } })
    toast(`נשמר ונשלח ל-${ids.length} מכשירים`); load()
  }
  const set = (path, v) => setDraft(d => {
    const n = JSON.parse(JSON.stringify(d)); let o = n
    path.slice(0, -1).forEach(k => { o[k] = o[k] ?? {}; o = o[k] }); o[path.at(-1)] = v; return n
  })
  const dirty = draft && cur && JSON.stringify(draft) !== JSON.stringify(cur)

  return (
    <div className="grid2">
      <div className="card">
        <h2>פרופילים</h2>
        {profiles.map(p => (
          <div key={p.id} className={`list-item ${p.id === selId ? 'on' : ''}`} onClick={() => setSelId(p.id)}>
            <b>{p.name}</b>
            <div className="muted">{p.links.filter(l => l.show !== false).length} קישורים במסך הבית{p.links.some(l => l.show === false) ? ` + ${p.links.filter(l => l.show === false).length} מאושרים` : ''} · {p.apps.length} אפליקציות · {groups.filter(g => g.profile_id === p.id).length} קבוצות</div>
          </div>))}
        <button className="green" style={{ width: '100%' }} onClick={() => create()}>+ פרופיל חדש</button>
      </div>

      {draft ? (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <input value={draft.name} onChange={e => set(['name'], e.target.value)} style={{ fontSize: 20, fontWeight: 700, flex: 1 }} />
            <button disabled={!dirty} onClick={save}>💾 שמירה ושליחה</button>
            <button className="ghost" onClick={() => create(cur)}>שכפול</button>
            <button className="ghost" onClick={async () => {
              if (!confirm('למחוק את הפרופיל?')) return
              await sb.from('profiles').delete().eq('id', draft.id); setSelId(null); load()
            }}>מחיקה</button>
          </div>

          {library.some(x => x.kind === 'link') && <>
            <h3>📋 מהרשימה הלבנה</h3>
            <p className="muted">לכל אתר מהרשימה הלבנה בוחרים אם הוא יופיע בפרופיל הזה במסך הבית, יהיה מאושר בלבד, או לא ייכלל בכלל.</p>
            <div className="row" style={{ marginBottom: 8 }}>
              <input placeholder="חיפוש ברשימה הלבנה…" value={wq} onChange={e => setWq(e.target.value)} />
              {[['all', 'הכול'], ['in', 'בפרופיל'], ['out', 'לא בפרופיל']].map(([k, t]) =>
                <button key={k} className={wf === k ? 'navy small' : 'ghost small'} onClick={() => setWf(k)}>{t}</button>)}
            </div>
            <div style={{ maxHeight: 420, overflow: 'auto', marginBottom: 10 }}>
            <table><tbody>{library.filter(x => x.kind === 'link' && (!wq || x.title.includes(wq) || (x.url || '').includes(wq)))
              .filter(x => wf === 'all' || (wf === 'in') === draft.links.some(l => l.url === x.url)).map(x => {
              const i = draft.links.findIndex(l => l.url === x.url)
              const st = i < 0 ? 'none' : draft.links[i].show === false ? 'allow' : 'home'
              const change = v => {
                const links = draft.links.filter(l => l.url !== x.url)
                if (v !== 'none') links.push({ title: x.title, url: x.url, show: v === 'home' })
                set(['links'], links)
                if (v === 'allow') set(['settings', 'restrict_sites'], true)
              }
              return <tr key={x.id}><td><b>{x.title}</b></td><td className="muted" dir="ltr" style={{ textAlign: 'right' }}>{x.url}</td>
                <td><div className="row" style={{ gap: 4 }}>
                  {[['home', '🏠 במסך הבית'], ['allow', '✅ מאושר בלבד'], ['none', '— לא כלול']].map(([k, t]) =>
                    <button key={k} className={st === k ? (k === 'none' ? 'navy small' : 'green small') : 'ghost small'} onClick={() => change(k)}>{t}</button>)}
                </div></td></tr>
            })}</tbody></table></div>
          </>}

          <h3>🔗 קישורים בפרופיל</h3>
          <p className="muted">לכל קישור בוחרים: <b>במסך הבית</b> (אריח שהתלמידים לוחצים עליו) או <b>מאושר בלבד</b> (לא מופיע, אבל מותר להגיע אליו מתוך קישור אחר).</p>
          {draft.links.map((l, i) => (
            <div key={i} className="line-edit" style={{ gridTemplateColumns: '1fr 2fr 150px auto' }}>
              <input placeholder="כותרת" value={l.title || ''} onChange={e => set(['links', i, 'title'], e.target.value)} />
              <input placeholder="https://…" dir="ltr" value={l.url || ''} onChange={e => set(['links', i, 'url'], e.target.value)} />
              <select value={l.show === false ? 'allow' : 'home'} onChange={e => {
                set(['links', i, 'show'], e.target.value === 'home')
                if (e.target.value === 'allow') set(['settings', 'restrict_sites'], true)
              }}>
                <option value="home">🏠 במסך הבית</option>
                <option value="allow">✅ מאושר בלבד</option>
              </select>
              <button className="ghost small" onClick={() => set(['links'], draft.links.filter((_, j) => j !== i))}>✕</button>
            </div>))}
          <div className="row"><button className="ghost small" onClick={() => set(['links'], [...draft.links, { title: '', url: '' }])}>+ קישור</button>
            <LibraryPicker items={library.filter(x => x.kind === 'link')} onPick={x => set(['links'], [...draft.links, { title: x.title, url: x.url, show: x.show_default !== false }])} /></div>

          <h3>📱 אפליקציות</h3>
          {draft.settings.sf_apps?.length > 0 && <div className="card" style={{ background: '#f9eeda', boxShadow: 'none' }}>
            <b>אפליקציות שהיו בפרופיל בסקייל פיוז'ן:</b> {draft.settings.sf_apps.join(' · ')}
            <div className="muted">כדי להתקין אותן, מוסיפים כל אחת עם קישור לקובץ APK.</div></div>}
          <p className="muted">האפליקציה מותקנת בשקט מקובץ APK בקישור ישיר. מספר גרסה גבוה יותר מעדכן אותה במכשירים.</p>
          {draft.apps.map((a, i) => (
            <div key={i} className="line-edit" style={{ gridTemplateColumns: '1fr 1.3fr 2fr 80px auto' }}>
              <input placeholder="שם" value={a.name || ''} onChange={e => set(['apps', i, 'name'], e.target.value)} />
              <input placeholder="package" dir="ltr" value={a.package || ''} onChange={e => set(['apps', i, 'package'], e.target.value)} />
              <input placeholder="קישור לקובץ APK" dir="ltr" value={a.apk_url || ''} onChange={e => set(['apps', i, 'apk_url'], e.target.value)} />
              <input placeholder="גרסה" type="number" value={a.version_code || ''} onChange={e => set(['apps', i, 'version_code'], +e.target.value || 0)} />
              <button className="ghost small" onClick={() => set(['apps'], draft.apps.filter((_, j) => j !== i))}>✕</button>
            </div>))}
          <div className="row"><button className="ghost small" onClick={() => set(['apps'], [...draft.apps, { name: '', package: '', apk_url: '', version_code: 0 }])}>+ אפליקציה</button>
            <LibraryPicker items={library.filter(x => x.kind === 'app')} onPick={x => set(['apps'], [...draft.apps, { name: x.title, package: x.package, apk_url: x.apk_url, version_code: x.version_code || 0 }])} /></div>

          <h3>🎨 מיתוג</h3>
          <div className="row">
            <select value={draft.settings.brand_id || ''} onChange={e => set(['settings', 'brand_id'], e.target.value || null)}>
              <option value="">ללא מיתוג (ברירת מחדל Tabletkeff)</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            {(() => { const b = brands.find(x => x.id === draft.settings.brand_id); return b ? <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: b.header_color, color: b.text_color, padding: '6px 12px', borderRadius: 10 }}>
              {b.logo_url && <img src={b.logo_url} height={26} style={{ borderRadius: 6 }} />}<b>{b.title || b.name}</b>
              {b.wallpaper_url && <img src={b.wallpaper_url} height={26} style={{ borderRadius: 4 }} />}</div> : null })()}
          </div>

          <h3>⚙️ הגדרות</h3>
          <div className="row" style={{ gap: 18 }}>
            <label><input type="checkbox" checked={!!draft.settings.landscape} onChange={e => set(['settings', 'landscape'], e.target.checked)} /> מצב שוכב (לרוחב)</label>
            <div className="field"><label>קוד יציאה למנהל</label>
              <input value={draft.settings.exit_code || ''} onChange={e => set(['settings', 'exit_code'], e.target.value.replace(/\D/g, ''))} style={{ width: 120 }} /></div>
            <div className="field"><label>כיבוי מסך אחרי (שניות, 0 = ברירת מחדל)</label>
              <input type="number" value={draft.settings.screen_timeout_sec || 0} onChange={e => set(['settings', 'screen_timeout_sec'], +e.target.value)} style={{ width: 120 }} /></div>
          </div>
          <div className="field"><label>תמונת רקע (קישור לתמונה)</label>
            <input dir="ltr" value={draft.settings.wallpaper_url || ''} onChange={e => set(['settings', 'wallpaper_url'], e.target.value)} /></div>
          <label><input type="checkbox" checked={!!draft.settings.restrict_sites} onChange={e => set(['settings', 'restrict_sites'], e.target.checked)} /> לחסום כל אתר שלא ברשימת הקישורים (גם המוצגים וגם המאושרים בלבד)</label>
          {draft.settings.restrict_sites && <div className="field" style={{ marginTop: 8 }}><label>אתרים מותרים נוספים (מופרדים בפסיק)</label>
            <input dir="ltr" value={(draft.settings.allowed_domains || []).join(', ')}
              onChange={e => set(['settings', 'allowed_domains'], e.target.value.split(',').map(s => s.trim()).filter(Boolean))} /></div>}
          <p className="muted">לחיצה 5 פעמים על הלוגו בטאבלט פותחת את חלון קוד המנהל.</p>

          <h3>🕒 לוח זמנים לפתיחה וסגירה</h3>
          <label><input type="checkbox" checked={!!draft.schedule.enabled} onChange={e => set(['schedule', 'enabled'], e.target.checked)} /> להפעיל לוח זמנים (מחוץ לשעות המכשיר סגור)</label>
          {draft.schedule.enabled && <div className="days" style={{ marginTop: 10 }}>
            {DAYS.map((n, i) => {
              const day = draft.schedule.days?.[i]
              return <React.Fragment key={i}>
                <span>{n}</span>
                <input type="checkbox" checked={!!day} onChange={e => set(['schedule', 'days', String(i)], e.target.checked ? { open: '08:00', close: '14:00' } : undefined)} />
                {day ? <>
                  <input type="time" value={day.open} onChange={e => set(['schedule', 'days', String(i), 'open'], e.target.value)} />
                  <input type="time" value={day.close} onChange={e => set(['schedule', 'days', String(i), 'close'], e.target.value)} />
                </> : <><span className="muted">סגור כל היום</span><span /></>}
              </React.Fragment>
            })}
          </div>}
          {dirty && <div className="actions"><b>יש שינויים שלא נשמרו</b><button className="green" onClick={save}>💾 שמירה ושליחה</button>
            <button className="ghost" onClick={() => setDraft(JSON.parse(JSON.stringify(cur)))}>ביטול</button></div>}
        </div>
      ) : <div className="card"><p className="muted">בחרו פרופיל או צרו חדש.</p></div>}
    </div>
  )
}

// ======================= Enroll (QR) =======================
function Enroll({ settings }) {
  const [ssid, setSsid] = useState('')
  const [pass, setPass] = useState('')
  const [sec, setSec] = useState('WPA')
  const [img, setImg] = useState('')
  const payload = useMemo(() => {
    if (!settings) return null
    const p = {
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME': ADMIN_COMPONENT,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION': APK_URL,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': settings.agent_checksum,
      'android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED': true,
      'android.app.extra.PROVISIONING_SKIP_ENCRYPTION': true,
      'android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE': { enroll_secret: settings.enroll_secret },
    }
    if (ssid) {
      p['android.app.extra.PROVISIONING_WIFI_SSID'] = ssid
      p['android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE'] = pass ? sec : 'NONE'
      if (pass) p['android.app.extra.PROVISIONING_WIFI_PASSWORD'] = pass
    }
    return JSON.stringify(p)
  }, [settings, ssid, pass, sec])
  useEffect(() => { payload && QRCode.toDataURL(payload, { width: 420, margin: 1, errorCorrectionLevel: 'M' }).then(setImg) }, [payload])

  return (
    <div className="grid2" style={{ gridTemplateColumns: '1fr 460px' }}>
      <div className="card">
        <h2>רישום טאבלט חדש</h2>
        <ol style={{ lineHeight: 1.9 }}>
          <li>מאפסים את הטאבלט להגדרות יצרן.</li>
          <li>במסך הפתיחה הראשון ("ברוכים הבאים") מקישים <b>6 פעמים</b> באותו מקום, עד שנפתחת מצלמה לסריקת QR.</li>
          <li>סורקים את הקוד שמימין. בדגמים מסוימים צריך קודם להתחבר לוויי-פיי ידנית.</li>
          <li>הטאבלט מוריד את Tabletkeff, נרשם, ומופיע בלשונית "מכשירים" בתור <b>ממתין לשיוך</b>.</li>
          <li>מסמנים אותו ובוחרים קבוצה, והוא מקבל את הפרופיל של הקבוצה וננעל.</li>
        </ol>
        <h3>וויי-פיי בתוך הקוד (לא חובה)</h3>
        <p className="muted">ככה הטאבלט מתחבר לרשת של בית הספר כבר בסריקה.</p>
        <div className="row">
          <input placeholder="שם הרשת" value={ssid} onChange={e => setSsid(e.target.value)} />
          <input placeholder="סיסמה" value={pass} onChange={e => setPass(e.target.value)} />
          <select value={sec} onChange={e => setSec(e.target.value)}><option>WPA</option><option>WEP</option></select>
        </div>
        <p className="muted" style={{ marginTop: 18 }}>קוד רישום ידני (לבדיקות בלי איפוס): <code>{settings?.enroll_secret}</code></p>
      </div>
      <div className="card" style={{ textAlign: 'center' }}>
        {img ? <div className="qr"><img src={img} width={400} alt="QR" /></div> : <p>טוען…</p>}
        <p><button className="ghost" onClick={() => { const a = document.createElement('a'); a.href = img; a.download = 'tabletkeff-qr.png'; a.click() }}>הורדת הקוד כתמונה</button></p>
      </div>
    </div>
  )
}

// ======================= Log =======================
function Log({ settings }) {
  const [rows, setRows] = useState([])
  useEffect(() => { sb.from('audit_log').select('*').order('at', { ascending: false }).limit(150).then(({ data }) => setRows(data || [])) }, [])
  const names = { sf_import: 'ייבוא מסקייל פיוז\'ן', exit_code_failed: '⚠️ קוד יציאה שגוי', command: 'פקודה', assign_group: 'שיוך לקבוצה', force_open: 'פתיחה ידנית', force_close: 'סגירה ידנית',
    schedule_auto: 'חזרה ללוח זמנים', profile_saved: 'שמירת פרופיל', agent_published: 'גרסה חדשה של Tabletkeff' }
  return (
    <div className="card">
      <h2>יומן פעולות</h2>
      <p className="muted">גרסת Tabletkeff אחרונה: {settings?.agent_version_code || 'עדיין לא פורסמה'}</p>
      <table><thead><tr><th>מתי</th><th>פעולה</th><th>פרטים</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id}><td className="muted">{new Date(r.at).toLocaleString('he-IL')}</td>
            <td>{names[r.action] || r.action}{r.details?.type ? `: ${r.details.type}` : ''}</td>
            <td className="muted">{r.details?.devices ? `${r.details.devices.length} מכשירים` : ''}{r.details?.profile || ''}{r.details?.version ? `גרסה ${r.details.version}` : ''}{r.details?.name ? ` ${r.details.name}` : ''}{r.details?.payload?.text ? ` · "${r.details.payload.text}"` : ''}</td></tr>))}</tbody>
      </table>
    </div>
  )
}
