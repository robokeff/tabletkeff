import React, { useEffect, useMemo, useState, useCallback } from 'react'
import QRCode from 'qrcode'
import { sb, APK_URL, ADMIN_COMPONENT, setRemember, loginExpired } from './supabase.js'
import { Profiles } from './profiles.jsx'
import { AppsCenter } from './appscenter.jsx'
import Landing from './landing.jsx'
import { GlobalSearch } from './search.jsx'
import { Reports } from './reports.jsx'
import { Videos } from './videos.jsx'
import { KioskUpdate } from './kioskupdate.jsx'
import { GroupLock } from './grouplock.jsx'
import { downloadAdbInstaller, downloadAdbInstallerMac } from './adbkit.js'
import { WifiForm } from './wifiform.jsx'
import { PlacePicker } from './placepick.jsx'
import { GroupImport } from './groupimport.jsx'
import { DevicePage } from './devicepage.jsx'
import { Automations } from './automations.jsx'
import { computeAlerts, Alerts, DeviceMap, Library, SettingsTab, MfaPrompt, LibraryPicker } from './extra.jsx'
import { Brands } from './brands.jsx'
import { Contracts, contractAlerts, ManagerApp } from './business.jsx'
import { TeacherPage, TeacherLogin } from './sched.jsx'
import { ErrorLog, useOpenErrors } from './errorlog.jsx'
import { Backups } from './backups.jsx'
import { assignToGroup, planGroupRename } from './naming.js'
import { MediaLibrary, GroupScreensaver } from './media.jsx'
import { GoogleAccounts } from './gaccounts.jsx'
import { StoreSkips, useStoreSkips } from './storeskips.jsx'
import { Compete } from './compete.jsx'
import { Promo } from './promo.jsx'
import { TeacherGuide } from './teacherguide.jsx'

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
const NAV = [
  ['ראשי', [['devices', '📱', 'מכשירים'], ['alerts', '🔔', 'התראות'], ['map', '🗺️', 'מפה'], ['reports', '📊', 'דוחות']]],
  ['ניהול', [['groups', '🏫', 'קבוצות'], ['profiles', '🧩', 'פרופילים'], ['auto', '⚡', 'אוטומציות'], ['compete', '🏆', 'תחרות שבועית']]],
  ['תוכן', [['apps', '📲', 'אפליקציות'], ['library', '✅', 'רשימה לבנה'], ['videos', '🎬', 'סרטונים'], ['brands', '🎨', 'מיתוג'], ['promo', '🎞️', 'סרטוני הלוגו'], ['media', '🖼️', 'ספריית מדיה']]],
  ['מערכת', [['enroll', '➕', 'רישום מכשיר'], ['gaccounts', '👤', 'חשבונות Google'], ['contracts', '📄', 'חוזים'], ['log', '📜', 'יומן'], ['errors', '🐞', 'יומן שגיאות'], ['storeskips', '📲', 'אפליקציות שלא הותקנו'], ['backups', '💾', 'גיבויים'], ['settings', '⚙️', 'הגדרות']]],
]

export default function App() {
  // teacher pages live on the address (#/teacher, #/t/…): follow it
  const [hash, setHash] = useState(location.hash)
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [isAdmin, setIsAdmin] = useState(null)
  const [tab, setTab] = useState('devices')
  const [menu, setMenu] = useState(false)
  const [focus, setFocus] = useState(null)
  useMobileTables()
  const [toast, showToast] = useToast()
  const [data, setData] = useState({ devices: [], groups: [], profiles: [], settings: null, library: [], brands: [], contracts: [] })
  const [isManager, setIsManager] = useState(null)
  const openErrors = useOpenErrors(isAdmin === true)
  const [skipRows] = useStoreSkips(isAdmin === true)

  useEffect(() => {
    sb.auth.getSession().then(async ({ data }) => {
      if (data.session && loginExpired()) { await sb.auth.signOut(); setSession(null) } else setSession(data.session)
      setReady(true)
    })
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const [needMfa, setNeedMfa] = useState(false)
  useEffect(() => {
    if (!session) return
    sb.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') { setNeedMfa(true); return }
      setNeedMfa(false)
      sb.rpc('claim_admin').then(async ({ data, error }) => {
        const admin = error ? false : !!data
        if (!admin) { const r = await sb.rpc('manager_overview'); setIsManager(!!r.data) }
        setIsAdmin(admin)
      })
    })
  }, [session])

  const load = useCallback(async () => {
    const [d, g, p, s, l, b, c, po] = await Promise.all([
      sb.from('devices').select('*').order('enrolled_at', { ascending: false }),
      sb.from('groups').select('*').order('name'),
      sb.from('profiles').select('*').order('name'),
      sb.from('settings_global').select('*').single(),
      sb.from('library').select('*').order('title'),
      sb.from('brands').select('*').order('name'),
      sb.from('contracts').select('*').order('end_date'),
      sb.from('profile_order').select('profile_id,pos'),
    ])
    // profiles in the order the admin set (profiles with no place yet come last, by name)
    const pos = Object.fromEntries((po.data || []).map(r => [r.profile_id, r.pos]))
    const profs = [...(p.data || [])].sort((a, b) => (pos[a.id] ?? 1e9) - (pos[b.id] ?? 1e9) || a.name.localeCompare(b.name, 'he'))
    setData({ devices: d.data || [], groups: g.data || [], profiles: profs, settings: s.data, library: l.data || [], brands: b.data || [], contracts: c.data || [] })
  }, [])

  // only the devices table changes often (every tablet report), so a live change reloads just that table,
  // at most once every 8 seconds; the full reload runs once a minute and only while this tab is visible.
  // (Before: every tablet report reloaded all 8 tables in every open tab, which used up the database Disk IO budget.)
  const loadDevices = useCallback(async () => {
    const { data: d, error } = await sb.from('devices').select('*').order('enrolled_at', { ascending: false })
    if (!error && d) setData(x => ({ ...x, devices: d }))
  }, [])
  useEffect(() => {
    if (!isAdmin) return
    load()
    let timer = null, last = 0
    const soon = () => {
      if (document.hidden || timer) return
      const wait = Math.max(0, 8000 - (Date.now() - last))
      timer = setTimeout(() => { timer = null; last = Date.now(); loadDevices() }, wait)
    }
    const t = setInterval(() => { if (!document.hidden) load() }, 60000)
    const onVis = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onVis)
    const ch = sb.channel('live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commands' }, soon)
      .subscribe()
    return () => { clearInterval(t); clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); sb.removeChannel(ch) }
  }, [isAdmin, load, loadDevices])

  const wf = hash.match(/^#\/wifi\/([0-9a-f]{30,})/)
  if (wf) return <WifiForm token={wf[1]} />
  if (/^#\/teacher/.test(hash)) return <TeacherLogin />
  const teacher = hash.match(/^#\/t\/((?:S\.)?[\w-]{20,})(\/links)?/)
  if (teacher) return <TeacherPage key={teacher[1]} token={teacher[1]} start={teacher[2] ? 'links' : null} />
  if (!ready) return null
  if (!session) return <><Landing loginForm={<Login />} /><Banners /></>
  if (needMfa) return <MfaPrompt />
  if (isAdmin === false && isManager) return <><ManagerApp toast={showToast} />{toast && <div className="toast">{toast}</div>}</>
  if (isAdmin === false) return (
    <div className="login card"><img src="/tabletkeff/logo.png" /><p>למשתמש הזה אין הרשאת ניהול.</p>
      <button onClick={() => sb.auth.signOut()}>יציאה</button></div>
  )
  if (isAdmin === null) return null

  const ctx = { ...data, load, toast: showToast, focus }
  const pending = data.devices.filter(d => !d.group_id).length
  const alertCount = computeAlerts(data.devices, data.groups, data.settings).length + contractAlerts(data.contracts).length
  return (
    <>
      <div className={`shell ${menu ? 'nav-open' : ''}`}>
        <aside className="sidenav" onClick={() => setMenu(false)}>
          <div className="sn-logo"><img src="/tabletkeff/logo.png" alt="Tabletkeff" /></div>
          <nav>
            {NAV.map(([sec, items]) => <div key={sec} className="sn-sec">
              <div className="sn-h">{sec}</div>
              {items.map(([k, ic, t]) => {
                const badge = k === 'devices' ? pending : k === 'alerts' ? alertCount : k === 'errors' ? openErrors : k === 'storeskips' ? (skipRows?.length || 0) : 0
                return <button key={k} className={`sn-i ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); window.scrollTo(0, 0) }}>
                  <span className="sn-ic">{ic}</span><span className="sn-t">{t}</span>
                  {badge > 0 && <span className={`sn-b ${k === 'alerts' || k === 'errors' || k === 'storeskips' ? 'warn' : ''}`}>{badge}</span>}</button>
              })}
            </div>)}
          </nav>
          <div className="sn-foot">
            <div className="sn-user" title={session.user.email}><span className="sn-av">{(session.user.email || '?')[0].toUpperCase()}</span><span className="sn-mail">{session.user.email}</span></div>
            <button className="ghost small" onClick={() => sb.auth.signOut()}>יציאה ↩</button>
          </div>
          <button className="sn-upd" onClick={e => { e.stopPropagation(); refreshPanel() }} title="טעינה מחדש של הפאנל בגרסה האחרונה">🔄 עדכון הפאנל · {typeof __BUILD__ !== 'undefined' ? new Date(+__BUILD__).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</button>
        </aside>
        <div className="sn-dim" onClick={() => setMenu(false)} />
        <div className="shell-main">
          <header className="topbar">
            <button className="burger2" aria-label="תפריט" onClick={() => setMenu(!menu)}>☰</button>
            <img className="topbar-logo" src="/tabletkeff/logo.png" alt="Tabletkeff" />
            <h1 className="topbar-title">{NAV.flatMap(x => x[1]).find(x => x[0] === tab)?.slice(1).join(' ')}</h1>
            <GlobalSearch {...data} onPick={r => { setFocus({ ...r, at: Date.now() }); setTab({ device: 'devices', group: 'groups', profile: 'profiles', library: 'library' }[r.type]); window.scrollTo(0, 0) }} />
            <KioskUpdate {...ctx} />
          </header>
          <main>
        {tab === 'devices' && <Devices {...ctx} />}
        {tab === 'groups' && <Groups {...ctx} />}
        {tab === 'profiles' && <Profiles {...ctx} />}
        {tab === 'enroll' && <Enroll {...ctx} />}
        {tab === 'log' && <Log {...ctx} />}
        {tab === 'errors' && <ErrorLog {...ctx} />}
        {tab === 'storeskips' && <StoreSkips {...ctx} />}
        {tab === 'backups' && <Backups {...ctx} />}
        {tab === 'alerts' && <Alerts {...ctx} />}
        {tab === 'reports' && <Reports {...ctx} />}
        {tab === 'auto' && <Automations {...ctx} />}
        {tab === 'compete' && <Compete {...ctx} />}
        {tab === 'promo' && <Promo {...ctx} />}
        {tab === 'map' && <DeviceMap {...ctx} />}
        {tab === 'library' && <Library {...ctx} />}
        {tab === 'apps' && <AppsCenter {...ctx} />}
        {tab === 'videos' && <Videos {...ctx} />}
        {tab === 'brands' && <Brands {...ctx} />}
        {tab === 'media' && <MediaLibrary {...ctx} />}
        {tab === 'gaccounts' && <GoogleAccounts {...ctx} />}
        {tab === 'contracts' && <Contracts {...ctx} />}
        {tab === 'settings' && <SettingsTab {...ctx} session={session} />}
          </main>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
      <Banners />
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
  const [rem, setRem] = useState(true)
  async function go(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    setRemember(rem)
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
      <label className="remember"><input type="checkbox" checked={rem} onChange={e => setRem(e.target.checked)} /> להישאר מחובר 30 יום במכשיר הזה</label>
      {err && <div className="err">{err}</div>}
      <button disabled={busy}>{mode === 'login' ? 'כניסה' : 'יצירת חשבון'}</button>
      <p className="muted" style={{ cursor: 'pointer' }} onClick={async () => {
        if (!email) return setErr('הקלידו קודם את האימייל')
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/tabletkeff/' })
        setErr(error ? error.message : 'נשלח מייל לאיפוס הסיסמה')
      }}>שכחתי סיסמה</p>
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

function GroupsOverview({ list, groups, profOf, onOpen }) {
  const by = new Map()
  list.forEach(d => { const k = d.group_id || 'none'; if (!by.has(k)) by.set(k, []); by.get(k).push(d) })
  const rows = [...by.entries()].map(([k, ds]) => ({ k, ds, g: groups.find(g => g.id === k) }))
    .sort((a, b) => (a.k === 'none' ? -1 : b.k === 'none' ? 1 : (a.g?.name || '').localeCompare(b.g?.name || '', 'he')))
  if (!rows.length) return <p className="muted">אין מכשירים שמתאימים לסינון.</p>
  return <div className="govw">{rows.map(({ k, ds, g }) => {
    const on = ds.filter(online).length, low = ds.filter(d => d.battery != null && d.battery < 20).length
    const closed = ds.filter(d => (d.manual_state || d.kiosk_state) === 'closed').length
    return <button key={k} className={`govw-i ${k === 'none' ? 'pend' : ''}`} onClick={() => onOpen(k)}>
      <span className="govw-ic">{k === 'none' ? '⏳' : '🏫'}</span>
      <span className="govw-main"><b>{k === 'none' ? 'ממתינים לשיוך' : g?.name || 'קבוצה'}</b>
        <span className="muted">{k === 'none' ? 'לחצו כדי לשייך' : profOf(ds[0])?.name || ''}</span></span>
      <span className="govw-stats">
        <span className="govw-n">{ds.length} <small>טאבלטים</small></span>
        <span className="pill p-open">🟢 {on}</span>
        {closed > 0 && <span className="pill p-pending">🔒 {closed}</span>}
        {low > 0 && <span className="pill" style={{ background: '#fde8ee', color: '#c0335a' }}>🔋 {low}</span>}
      </span><span className="govw-go">‹</span></button>
  })}</div>
}

function Devices({ devices, groups, profiles = [], brands = [], library = [], load, toast, focus }) {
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
  const [actOpen, setActOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 900)
  const PER = 50
  // by-groups view: one line per school, click → its tablets
  const [byGroup, setByGroup] = useState(() => { try { return localStorage.getItem('tk_dev_bygroup') !== '0' } catch { return true } })
  useEffect(() => { try { localStorage.setItem('tk_dev_bygroup', byGroup ? '1' : '0') } catch {} }, [byGroup])
  const profOf = d => profiles.find(p => p.id === groups.find(g => g.id === d.group_id)?.profile_id)
  const models = [...new Set(devices.map(d => d.model).filter(Boolean))].sort()
  const versions = [...new Set(devices.map(d => d.android_version).filter(Boolean))].sort()
  const [sel, setSel] = useState(new Set())
  const [detail, setDetail] = useState(null)
  useEffect(() => { if (focus?.type === 'device') { const d = devices.find(x => x.id === focus.id); if (d) setDetail(d) } }, [focus?.at])
  const [modal, setModal] = useState(null)
  const [showUnf, setShowUnf] = useState(false)
  const gName = id => groups.find(g => g.id === id)?.name

  const list = useMemo(() => devices.filter(d => {
    if (!d.group_id && !Object.keys(d.info || {}).length && d.last_seen && d.enrolled_at && Math.abs(new Date(d.last_seen) - new Date(d.enrolled_at)) < 5000 && Date.now() - new Date(d.enrolled_at) > 10 * 60e3) return false
    if (q) {
      // every word must appear somewhere: name, model, network, serial, IP, MAC, the short code, group or profile
      const hay = `${d.name} ${d.model} ${d.ssid} ${d.info?.serial || ''} ${d.info?.ip || ''} ${d.info?.mac || ''} ${d.id.slice(0, 4)} ${gName(d.group_id) || 'ממתינים לשיוך'} ${profOf(d)?.name || ''}`.toLowerCase()
      if (!q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))) return false
    }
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
  // assigning several tablets: each one is named "<group> <n>" with the lowest free number
  async function assignMany(v) {
    const g = groups.find(x => x.id === v)
    const { error, names } = await assignToGroup(ids, g)
    if (error) { toast(`השיוך לא נשמר${names.length ? ` (${names.length} מתוך ${ids.length} כבר שויכו)` : ''}: ${error.message}. נסו שוב בעוד רגע.`); load(); return }
    await sb.from('audit_log').insert({ action: 'assign_group', details: { devices: ids, patch: { group_id: v }, names } })
    const sent = !(await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })).error
    toast(`${ids.length} שויכו ל-${g?.name || 'ללא קבוצה'}${sent ? '' : '. הרענון לטאבלטים לא נשלח, והם יתעדכנו בסנכרון הבא.'}`); load()
  }
  async function update(patch, label) {
    const { error } = await sb.from('devices').update(patch).in('id', ids)
    if (error) { toast(`השינוי לא נשמר (${ids.length} מכשירים): ${error.message}. נסו שוב בעוד רגע.`); load(); return }
    await sb.from('audit_log').insert({ action: label, details: { devices: ids, patch } })
    let sent = true
    if ('manual_state' in patch || 'group_id' in patch) sent = !(await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })).error
    toast(sent ? 'עודכן' : 'נשמר, אבל הרענון לטאבלטים לא נשלח. הם יתעדכנו בסנכרון הבא.'); load()
  }

  if (detail) return <DevicePage d={devices.find(x => x.id === detail.id) || detail} groups={groups} profiles={profiles} brands={brands} library={library} load={load} toast={toast} close={() => setDetail(null)} />
  const on = devices.filter(online).length
  const low = devices.filter(d => d.battery != null && d.battery < 20).length
  // an enrollment that never finished: the tablet got no answer (slow server) and enrolled again, so this row was never used
  const unfinished = devices.filter(d => !d.group_id && !Object.keys(d.info || {}).length && d.last_seen && d.enrolled_at &&
    Math.abs(new Date(d.last_seen) - new Date(d.enrolled_at)) < 5000 && Date.now() - new Date(d.enrolled_at) > 10 * 60e3)
  const unfinishedIds = new Set(unfinished.map(d => d.id))
  // the same tablet (same serial number) listed more than once
  const bySerial = {}
  devices.forEach(d => { if (d.status === 'retired') return; const s = d.info?.serial; if (s && s !== 'unknown') (bySerial[s] = bySerial[s] || []).push(d) })
  const dupSerials = Object.entries(bySerial).filter(([, ds]) => ds.length > 1)
  async function removeUnfinished() {
    const names = unfinished.map(d => d.name).join(', ')
    if (!confirm(`למחוק ${unfinished.length} רישומים שלא הושלמו?\n\n${names}\n\nאלה שורות שנוצרו כשהטאבלט נרשם ולא קיבל תשובה מהשרת, ואף טאבלט לא מחובר אליהן. הטאבלטים עצמם לא מושפעים.`)) return
    const ids = unfinished.map(d => d.id)
    const { error } = await sb.from('devices').delete().in('id', ids)
    if (error) return toast(`המחיקה נכשלה: ${error.message}`)
    await sb.from('audit_log').insert({ action: 'unfinished_enrollments_deleted', details: { devices: ids, names } })
    toast(`נמחקו ${ids.length} רישומים שלא הושלמו`); load()
  }
  const pending = devices.filter(d => !d.group_id && !unfinishedIds.has(d.id)).length

  return (
    <>
      {unfinished.length > 0 && <div className="card" style={{ borderRight: '4px solid var(--pink)' }}>
        <b>⚠️ {unfinished.length} רישומים שלא הושלמו</b>
        <p className="muted" style={{ margin: '6px 0' }}>טאבלט נרשם, לא קיבל תשובה מהשרת ונרשם שוב, ולכן נוצרה שורה שאף טאבלט לא מחובר אליה. הן לא נספרות כממתינות לשיוך.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost small" onClick={() => setShowUnf(!showUnf)}>{showUnf ? 'הסתרה' : 'הצגת הרשימה'}</button>
          <button className="pink small" onClick={removeUnfinished}>🗑️ מחיקת {unfinished.length} הרישומים</button></div>
        {showUnf && <div className="muted" style={{ marginTop: 6 }}>{unfinished.map(d => `${d.name} (${new Date(d.enrolled_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })})`).join(' · ')}</div>}
      </div>}
      {dupSerials.length > 0 && <div className="card" style={{ borderRight: '4px solid var(--pink)' }}>
        <b>⚠️ אותו טאבלט מופיע יותר מפעם אחת (לפי המספר הסידורי)</b>
        {dupSerials.map(([s, ds]) => <div key={s} style={{ marginTop: 6 }}>
          <span className="muted">{s}: </span>
          {ds.sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen))).map((d, i) =>
            <a key={d.id} href="#" style={{ marginInlineEnd: 10 }} onClick={e => { e.preventDefault(); setDetail(d) }}>{d.name}{i === 0 ? ' (מחובר אחרון)' : ` (${ago(d.last_seen)})`}</a>)}
        </div>)}
        <p className="muted" style={{ margin: '6px 0 0' }}>הרשומה שמחוברת אחרונה היא הפעילה. אפשר לפתוח את הישנה ולמחוק אותה מתוך עמוד המכשיר.</p>
      </div>}
      <div className="stats">
        <div className="stat" style={{ background: 'var(--navy)' }}>סה״כ מכשירים<b>{devices.length}</b></div>
        <div className="stat" style={{ background: 'var(--green)' }}>מחוברים עכשיו<b>{on}</b></div>
        <div className="stat" style={{ background: 'var(--blue)', cursor: 'pointer' }} title="הצגת הממתינים בלבד" onClick={() => setFg(fg === 'none' ? 'all' : 'none')}>ממתינים לשיוך{fg === 'none' ? ' ✓' : ''}<b>{pending}</b></div>
        <div className="stat" style={{ background: 'var(--pink)' }}>סוללה חלשה<b>{low}</b></div>
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="search" placeholder={fg === 'none' ? '🔍 חיפוש בממתינים לשיוך: שם, דגם, מספר סידורי, רשת…' : '🔍 חיפוש לפי שם, דגם, מספר סידורי, רשת או קבוצה…'} value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
          <select value={fg} onChange={e => setFg(e.target.value)}>
            <option value="all">כל הקבוצות</option>
            <option value="none">ממתינים לשיוך</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          {(q || fg !== 'all') && list.length > 0
            ? <button className="small" onClick={() => setSel(new Set([...sel, ...list.map(d => d.id)]))}>☑ בחירת כל {list.length} התוצאות</button>
            : <button className="ghost small" onClick={() => setSel(new Set(devices.filter(d => d.group_id).map(d => d.id)))}>בחירת כל המכשירים המשויכים</button>}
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
          <button className={byGroup ? 'small' : 'ghost small'} onClick={() => setByGroup(!byGroup)}>🗂️ לפי קבוצות</button>
          <button className="ghost small" onClick={csv}>⬇ ייצוא לאקסל</button>
          <span className="muted">{list.length} מכשירים</span>
        </div>
        {fg !== 'all' && byGroup && <div className="row" style={{ marginBottom: 10 }}>
          <button className="ghost small" onClick={() => setFg('all')}>→ כל הקבוצות</button>
          <b style={{ fontSize: 18 }}>{fg === 'none' ? 'ממתינים לשיוך' : gName(fg)}</b></div>}
        {byGroup && fg === 'all' && devices.length > 0 ? <GroupsOverview list={list} groups={groups} profOf={profOf} onOpen={setFg} /> :
        devices.length === 0 ? <p className="muted">אין עדיין מכשירים. עברו ללשונית "רישום מכשיר" כדי לחבר את הטאבלט הראשון.</p> :
          <div className="devtable">
            <table>
              <thead><tr>
                <th><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(list.map(d => d.id)))} title="בחירת כל המסוננים" /></th>
                <Th k="name">מכשיר</Th><Th k="group">קבוצה</Th><Th k="profile">פרופיל</Th><Th k="kiosk_state">מצב</Th><Th k="battery">סוללה</Th><Th k="last_seen">חיבור אחרון</Th><th>מיקום</th><Th k="ssid">רשת</Th><Th k="app_version">גרסה</Th><Th k="enrolled_at">נרשם</Th>
              </tr></thead>
              <tbody>
                {shown.map(d => (
                  <tr key={d.id} className={sel.has(d.id) ? 'sel' : ''}>
                    <td><input type="checkbox" checked={sel.has(d.id)} onChange={() => toggle(d.id)} /></td>
                    <td><a href="#" onClick={e => { e.preventDefault(); setDetail(d) }}><b>{d.name}</b></a>{d.test_device && <span className="pill" title={`מכשיר בדיקה · Tabletkeff ${d.info?.agent_version || ''}`} style={{ marginInlineStart: 6, fontSize: 11 }}>🧪 בדיקה</span>}
                      <div className="muted">{d.manufacturer} {d.model} · אנדרואיד {d.android_version}</div></td>
                    <td><GroupPick groups={groups} profiles={profiles} value={d.group_id} onPick={async v => {
                      await activateGroup(groups, v)
                      const { error, names } = await assignToGroup([d.id], groups.find(x => x.id === v))
                      if (!error) { await sb.from('audit_log').insert({ action: 'assign_group', details: { devices: [d.id], patch: { group_id: v }, names } }); await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'refresh' }) }
                      toast(error ? `השיוך של "${d.name}" לא נשמר: ${error.message}. נסו שוב בעוד רגע.` : `שויך ל-${gName(v) || 'ללא קבוצה'}${names[0] ? ` בשם "${names[0].to}"` : ''}`); load()
                    }} /></td>
                    <td className="muted">{profOf(d)?.name || '—'}</td>
                    <td><StatePill d={d} /></td>
                    <td><Battery v={d.battery} charging={d.charging} /></td>
                    <td><span className={`dot ${online(d) ? 'on-line' : 'off-line'}`} />{ago(d.last_seen)}</td>
                    <td>{d.lat ? <a href={`https://maps.google.com/?q=${d.lat},${d.lng}`} target="_blank">מפה 📍</a> : <span className="muted">—</span>}</td>
                    <td className="muted" title={(d.info?.wifi_configured || []).map(n => n.ssid).join(', ')}>
                      {d.info?.wifi_current ? <span className="wcur">{'▂▄▆█'.slice(0, Math.max(1, d.info.wifi_current.level || 1))} {d.info.wifi_current.ssid}</span> : (d.ssid || '—')}
                      {d.info?.wifi_configured?.length > 0 && <div style={{ fontSize: 11 }}>{d.info.wifi_configured.length} רשתות שמורות</div>}</td>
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
        {ids.length > 0 && <div className="actions-room" />}
        {ids.length > 0 && (
          <div className="actions assign-only">
            <b>{ids.length} נבחרו</b>
            <button className="assign-big" onClick={() => setModal({ type: 'assign' })}>📂 שיוך לקבוצה</button>
            <button className="ghost small act-toggle" onClick={() => setSel(new Set())}>ביטול הבחירה ✕</button>
          </div>
        )}
        {/* the device actions (message, open/close, lock…) are done from the groups page; kept here, hidden */}
        {SHOW_DEVICE_ACTIONS && ids.length > 0 && (
          <div className={`actions ${actOpen ? '' : 'shut'}`}>
            <b>{ids.length} נבחרו:</b>
            <button className="ghost small act-toggle" onClick={() => setActOpen(!actOpen)}>{actOpen ? 'הסתרת הפעולות ▾' : 'הצגת הפעולות ▴'}</button>
            <button className="ghost small act-toggle" onClick={() => setSel(new Set())}>ביטול הבחירה ✕</button>
            <GroupPick groups={groups} profiles={profiles} value={null} placeholder="שיוך לקבוצה…" onPick={async v => { await activateGroup(groups, v); assignMany(v) }} />
            <button className="yellow" onClick={() => setModal({ type: 'message' })}>💬 הודעה</button>
            <button className="green" onClick={() => update({ manual_state: 'open' }, 'force_open')}>פתיחה</button>
            <button className="pink" onClick={() => update({ manual_state: 'closed' }, 'force_close')}>סגירה</button>
            <button className="ghost" onClick={() => update({ manual_state: null }, 'schedule_auto')}>לפי לוח זמנים</button>
            <button className="ghost" onClick={() => cmd('lock', {}, 'נעילת מסך')}>🔒 כיבוי מסך</button>
            <button className="ghost" onClick={() => cmd('buzz', { seconds: 15 }, 'צלצול')}>🔔 צלצול לאיתור</button>
            <button className="ghost" onClick={() => cmd('unlock_kiosk', { minutes: 15 }, 'פתיחת קיוסק למנהל')}>🔓 יציאה מקיוסק (15 דק׳)</button>
            <button className="ghost" onClick={() => cmd('restart_app', {}, 'הפעלה מחדש')}>♻️ הפעלה מחדש</button>
            <button className="ghost" onClick={() => cmd('relock', {}, 'נעילת קיוסק')}>🔐 נעילת קיוסק</button>
            <button className="ghost" onClick={() => cmd('refresh', {}, 'רענון')}>🔄 רענון</button>
            <button className="ghost" onClick={() => confirm(`לאתחל ${ids.length} מכשירים?`) && cmd('reboot', {}, 'אתחול')}>🔁 אתחול</button>
            <button className="ghost" onClick={() => setModal({ type: 'install' })}>📦 התקנת אפליקציה</button>
            <button className="ghost" onClick={() => setModal({ type: 'clear' })}>ניקוי נתוני אפליקציה</button>
            <button className="ghost" onClick={() => cmd('update_agent', {}, 'עדכון Tabletkeff')}>⬆ עדכון</button>
            <button className="danger" onClick={() => setModal({ type: 'wipe' })}>🧨 פרמוט (איפוס יצרן)</button>
            <button className="danger" onClick={() => setModal({ type: 'delete' })}>🗑️ מחיקת מכשיר</button>
          </div>
        )}
      </div>



      {modal?.type === 'assign' && <AssignWindow n={ids.length} groups={groups} profiles={profiles} onClose={() => setModal(null)}
        onPick={async v => { setModal(null); await activateGroup(groups, v); assignMany(v) }} />}
      {modal?.type === 'install' && <div className="modal-bg" onClick={() => setModal(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <h2>התקנת אפליקציה על {ids.length} מכשירים</h2>
        <p className="muted">אפליקציות עם קובץ APK מותקנות מיד. אפליקציות מהחנות יותקנו אחרי החיבור ל-Android Management. כדי שהאפליקציה תופיע גם במסך הבית, מוסיפים אותה לפרופיל.</p>
        <div className="appgrid">{library.filter(x => x.kind === 'app').map(x => (
          <div key={x.id} className="appcard pick" onClick={() => {
            if (!x.apk_url) return toast('לאפליקציה הזאת אין קובץ APK. היא תותקן מהחנות אחרי החיבור ל-Android Management.')
            cmd('install', { apk_url: x.apk_url, package: x.package }, `התקנת ${x.title}`); setModal(null)
          }}>{x.icon_url ? <img src={x.icon_url} /> : <span className="noicon">📱</span>}
            <div className="lmain"><b>{x.title}</b><span className="muted">{x.apk_url ? 'APK · התקנה מיידית' : 'Google Play'}</span></div></div>))}</div>
        {library.filter(x => x.kind === 'app').length === 0 && <p>אין עדיין אפליקציות. מוסיפים אותן בעורך הפרופיל, בלשונית "אפליקציות".</p>}
        <div className="row" style={{ marginTop: 12 }}><button className="ghost" onClick={() => setModal(null)}>סגירה</button></div>
      </div></div>}
      {modal?.type === 'message' && <Prompt title="הודעה למכשירים" label="טקסט ההודעה" multiline
        onCancel={() => setModal(null)} onOk={t => { cmd('message', { text: t }, 'ההודעה'); setModal(null) }} />}
      {modal?.type === 'clear' && <Prompt title="ניקוי נתוני אפליקציה" label="שם החבילה (package), למשל com.example.app"
        onCancel={() => setModal(null)} onOk={t => { cmd('clear_app', { package: t.trim() }, 'ניקוי'); setModal(null) }} />}
      {modal?.type === 'wipe' && <Prompt title={`איפוס ${ids.length} מכשירים למצב יצרן`} label='זה מוחק הכול במכשיר. כדי לאשר, הקלידו "איפוס"'
        onCancel={() => setModal(null)} onOk={t => { if (t.replace(/[\u0591-\u05C7\s"'״׳.]/g, '') === 'איפוס') cmd('wipe', {}, 'איפוס'); else toast(`האיפוס לא נשלח: צריך להקליד את המילה איפוס (הוקלד: "${t.trim()}")`); setModal(null) }} />}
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

// group <option>s: active groups first, inactive ones marked; profile shown to tell same-named groups apart
export function GroupOptions({ groups, profiles = [] }) {
  const pn = g => profiles.find(p => p.id === g.profile_id)?.name
  const label = g => `${g.name}${pn(g) ? ` · ${pn(g)}` : ''}${g.active ? '' : ' (לא פעילה)'}`
  const sorted = [...groups].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'he'))
  return sorted.map(g => <option key={g.id} value={g.id}>{label(g)}</option>)
}
// devices page: selecting tablets offers only "assign to a group" (other actions live in the groups page)
const SHOW_DEVICE_ACTIONS = false
// big window for assigning the selected tablets: search + a scrolling list of groups, most of the screen
function AssignWindow({ n, groups, profiles = [], onPick, onClose }) {
  const [q, setQ] = useState('')
  const pn = g => profiles.find(p => p.id === g.profile_id)?.name
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = [...groups].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'he'))
    .filter(g => words.every(w => (g.name + ' ' + (pn(g) || '')).toLowerCase().includes(w)))
  return (
    <div className="modal-bg" onClick={onClose}><div className="modal tall assign-win" onClick={e => e.stopPropagation()}>
      <h2>שיוך {n} מכשירים לקבוצה</h2>
      <input autoFocus className="assign-search" placeholder="🔍 חיפוש קבוצה / בית ספר / פרופיל" value={q} onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && list.length === 1) onPick(list[0].id); if (e.key === 'Escape') onClose() }} />
      <div className="tall-list assign-list">
        {list.map(g => <button key={g.id} type="button" className="assign-item" onClick={() => onPick(g.id)}>
          <b>{g.name}</b>{pn(g) && <span className="muted"> · {pn(g)}</span>}{!g.active && <span className="muted"> (לא פעילה)</span>}</button>)}
        {!list.length && <div className="muted" style={{ padding: 12 }}>לא נמצאה קבוצה בשם הזה</div>}
      </div>
      <div className="row" style={{ marginTop: 10 }}><button className="ghost" onClick={onClose}>סגירה</button></div>
    </div></div>)
}
// group chooser with search: a button that opens a list you can type into
export function GroupPick({ groups, profiles = [], value, onPick, placeholder = 'ממתין לשיוך', allowNone = true, className = '' }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const pn = g => profiles.find(p => p.id === g.profile_id)?.name
  const cur = groups.find(g => g.id === value)
  const list = [...groups].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'he'))
    .filter(g => !q || (g.name + ' ' + (pn(g) || '')).toLowerCase().includes(q.toLowerCase()))
  const pick = id => { setOpen(false); setQ(''); if (id) try { const u = JSON.parse(localStorage.getItem('tk_g_used') || '{}'); u[id] = Date.now(); localStorage.setItem('tk_g_used', JSON.stringify(u)) } catch {} onPick(id) }
  return (
    <span className={`gpick ${className}`} onClick={e => e.stopPropagation()}>
      <button type="button" className={`gsel ${cur ? '' : 'none'}`} onClick={() => setOpen(!open)}>{cur ? cur.name : placeholder} ▾</button>
      {open && <div className="gpick-pop">
        <input autoFocus placeholder="🔍 חיפוש קבוצה / בית ספר" value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && list[0]) pick(list[0].id); if (e.key === 'Escape') setOpen(false) }} />
        <div className="gpick-list">
          {list.map(g => <div key={g.id} className={`gpick-item ${g.id === value ? 'on' : ''}`} onClick={() => pick(g.id)}>
            <b>{g.name}</b>{pn(g) && <span className="muted"> · {pn(g)}</span>}{!g.active && <span className="muted"> (לא פעילה)</span>}</div>)}
          {!list.length && <div className="muted" style={{ padding: 8 }}>לא נמצאה קבוצה</div>}
          {allowNone && <div className="gpick-item muted" onClick={() => pick(null)}>ללא קבוצה</div>}
        </div></div>}
    </span>)
}
// assigning a device to an inactive group turns the group on
export async function activateGroup(groups, id) {
  const g = groups.find(x => x.id === id)
  if (g && !g.active) await sb.from('groups').update({ active: true }).eq('id', id)
}

// ======================= Groups =======================
/** Pick tablets (searchable, waiting-for-assignment first) and put them in a group. */
function AddDevices({ g, groups, devices, close, load, toast }) {
  const [q, setQ] = useState('')
  const [only, setOnly] = useState(devices.some(d => !d.group_id))
  const [sel, setSel] = useState(new Set())
  const gName = id => groups.find(x => x.id === id)?.name
  const list = devices.filter(d => d.group_id !== g.id && (!only || !d.group_id) &&
      (!q || `${d.name} ${d.model || ''} ${d.ssid || ''} ${gName(d.group_id) || ''}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (!!a.group_id - !!b.group_id) || String(b.enrolled_at || '').localeCompare(String(a.enrolled_at || '')))
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const [saving, setSaving] = useState(false)
  async function save() {
    const ids = [...sel]
    if (!ids.length) return
    setSaving(true)
    // same as assigning from the devices list: the tablet becomes active and an inactive group is turned on
    await activateGroup(groups, g.id)
    const { error, names } = await assignToGroup(ids, g)
    setSaving(false)
    if (error) { toast(`הטאבלטים לא נוספו ל"${g.name}"${names.length ? ` (${names.length} כבר נוספו)` : ''}: ${error.message}. נסו שוב בעוד רגע.`); load(); return }
    await sb.from('audit_log').insert({ action: 'assign_group', details: { group: g.name, devices: ids, names } })
    await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    toast(`${ids.length} טאבלטים נוספו ל"${g.name}"`); load(); close()
  }
  return <div className="modal-bg" onClick={close}><div className="modal tall" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
    <h3 style={{ marginTop: 0 }}>➕ הוספת טאבלטים ל"{g.name}"</h3>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <input autoFocus placeholder="חיפוש לפי שם, דגם, רשת או קבוצה…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
      <label className="row" style={{ gap: 4 }}><input type="checkbox" style={{ width: 'auto' }} checked={only} onChange={e => setOnly(e.target.checked)} /> רק ממתינים לשיוך</label>
    </div>
    <div className="tall-list" style={{ margin: '10px 0' }}>
      {list.length === 0 && <p className="muted">{only ? 'אין טאבלטים שממתינים לשיוך. בטלו את הסימון כדי לראות את כולם.' : 'לא נמצאו טאבלטים.'}</p>}
      {list.length > 1 && <label className="row" style={{ gap: 6, padding: '4px 0' }}><input type="checkbox" style={{ width: 'auto' }}
        checked={list.every(d => sel.has(d.id))} onChange={e => setSel(e.target.checked ? new Set(list.map(d => d.id)) : new Set())} /> <b>סימון הכול ({list.length})</b></label>}
      {list.map(d => <label key={d.id} className="row" style={{ gap: 8, padding: '6px 0', borderBottom: '1px solid #eee' }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={sel.has(d.id)} onChange={() => toggle(d.id)} />
        <span style={{ flex: 1 }}><b>{d.name}</b> <span className="muted" style={{ fontSize: 13 }}>{d.model || ''}{d.enrolled_at ? ' · נרשם ' + new Date(d.enrolled_at).toLocaleDateString('he-IL') : ''}</span></span>
        {d.group_id ? <span className="pill">{gName(d.group_id)}</span> : <span className="pill p-pending">ממתין לשיוך</span>}
      </label>)}
    </div>
    <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
      <button className="ghost" onClick={close}>ביטול</button>
      <button className="green" disabled={!sel.size} onClick={save}>הוספה לקבוצה ({sel.size})</button>
    </div>
  </div></div>
}

function Groups({ groups, profiles, devices, library = [], brands = [], load, toast, focus }) {
  const [name, setName] = useState('')
  const [show, setShow] = useState('active')
  const [wifiFor, setWifiFor] = useState(null)
  const [placeFor, setPlaceFor] = useState(null)
  const [lockFor, setLockFor] = useState(null)
  const [importing, setImporting] = useState(false)
  const [q, setQ] = useState('')
  const [openG, setOpenG] = useState(new Set())
  const [addFor, setAddFor] = useState(null)
  const [ssFor, setSsFor] = useState(null)
  // quick delete: the group is hidden at once and deleted after a few seconds, so "בטל" can bring it back
  const [delPend, setDelPend] = useState(null)
  const DEL_SEC = 8
  function askDelete(g) {
    const n = devices.filter(d => d.group_id === g.id).length
    if (!confirm(`למחוק את הקבוצה "${g.name}"?\n\n` + (n ? `${n} טאבלטים משויכים אליה. הם יחזרו ל"ממתינים לשיוך" ויפסיקו לקבל את הפרופיל שלה.` : 'אין בה טאבלטים.') +
      '\nגם המורים, השעות והמיתוג של הקבוצה יימחקו.\n\nאחרי האישור יש ' + DEL_SEC + ' שניות לביטול.')) return
    if (delPend) { clearTimeout(delPend.timer); doDelete(delPend.g) }
    const timer = setTimeout(() => { doDelete(g); setDelPend(null) }, DEL_SEC * 1000)
    setDelPend({ g, n, timer })
  }
  async function doDelete(g) {
    // keep a copy of the group and its teachers in the log, so it can be restored by hand if needed
    const { data: teachers } = await sb.from('teachers').select('*').eq('group_id', g.id)
    const devs = devices.filter(d => d.group_id === g.id).map(d => ({ id: d.id, name: d.name }))
    await sb.from('audit_log').insert({ action: 'groups_delete_quick', details: { group: g, teachers: teachers || [], devices: devs } })
    const { error } = await sb.from('groups').delete().eq('id', g.id)
    toast(error ? `המחיקה של "${g.name}" נכשלה: ${error.message}` : `הקבוצה "${g.name}" נמחקה`); load()
  }
  function undoDelete() { if (!delPend) return; clearTimeout(delPend.timer); toast(`המחיקה של "${delPend.g.name}" בוטלה`); setDelPend(null) }
  // automatic names for the tablets already in a group, with a preview first
  async function autoNames(g, ds) {
    const plan = planGroupRename(g, ds, groups.map(x => x.name))
    if (!plan.length) return toast(`כל הטאבלטים ב"${g.name}" כבר בשם הקבוצה עם מספר, או בשם שנתתם להם`)
    if (!confirm(`שמות אוטומטיים ל"${g.name}":\n\n${plan.map(p => `${p.from} ← ${p.to}`).join('\n')}\n\nלשנות?`)) return
    for (const p of plan) {
      const { error } = await sb.from('devices').update({ name: p.to }).eq('id', p.id)
      if (error) { toast(`שינוי השם של "${p.from}" נכשל: ${error.message}`); return load() }
    }
    await sb.from('audit_log').insert({ action: 'auto_names', details: { group: g.name, changes: plan } })
    toast(`${plan.length} שמות עודכנו`); load()
  }
  const pendingCount = devices.filter(d => !d.group_id).length
  const toggleG = id => setOpenG(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  useEffect(() => { if (focus?.type === 'group') { const g = groups.find(x => x.id === focus.id); if (g) { setQ(g.name); setShow('all'); setOpenG(new Set([g.id])) } } }, [focus?.at])
  // order: groups used last first (default), or A–Z. Usage is read once when the tab opens, so cards don't jump while working
  const [gsort, setGsort] = useState(() => { try { return localStorage.getItem('tk_gsort') || 'recent' } catch { return 'recent' } })
  useEffect(() => { try { localStorage.setItem('tk_gsort', gsort) } catch {} }, [gsort])
  const [usedSnap] = useState(() => { try { return JSON.parse(localStorage.getItem('tk_g_used') || '{}') } catch { return {} } })
  const touchG = id => { try { const u = JSON.parse(localStorage.getItem('tk_g_used') || '{}'); u[id] = Date.now(); localStorage.setItem('tk_g_used', JSON.stringify(u)) } catch {} }
  const created = g => new Date(g.created_at || 0).getTime()
  // search: every word must appear in the group's name, its profile's name or its notes (any order, no case, extra spaces ignored)
  const norm = s => String(s || '').toLowerCase().replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim()
  const qWords = norm(q).split(' ').filter(Boolean)
  const profName = g => profiles.find(p => p.id === g.profile_id)?.name || ''
  const hit = g => !qWords.length || qWords.every(w => norm(`${g.name} ${profName(g)} ${g.notes || ''}`).includes(w))
  const inShow = (g, k) => k === 'all' || (k === 'active' ? g.active : !g.active)
  const found = groups.filter(hit)
  const cnt = k => found.filter(g => inShow(g, k)).length
  const list = found.filter(g => inShow(g, show) && g.id !== delPend?.g.id)
    .sort((a, b) => gsort === 'az' ? a.name.localeCompare(b.name, 'he')
      : ((usedSnap[b.id] || 0) - (usedSnap[a.id] || 0)) || (created(b) - created(a)))
  async function add() {
    if (!name.trim()) return
    if (groups.some(g => g.name.trim() === name.trim()) && !confirm(`כבר יש קבוצה בשם "${name.trim()}". ליצור עוד אחת?`)) return
    const { error } = await sb.from('groups').insert({ name: name.trim(), profile_id: profiles[0]?.id || null, active: true })
    toast(error ? error.message : 'הקבוצה נוספה'); setName(''); if (!error) { setShow('active'); setQ('') } load()
  }
  async function patch(g, p) {
    const { error } = await sb.from('groups').update(p).eq('id', g.id)
    if (error) return toast(`שגיאה: ${error.message}`)
    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    toast('profile_id' in p ? `הפרופיל של "${g.name}" עודכן${ids.length ? ` ונשלח ל-${ids.length} מכשירים` : ''}`
      : 'compete_on' in p ? `${p.compete_on ? '🏆 מצב התחרות הופעל' : '⏸️ מצב התחרות כובה'} ב"${g.name}"${ids.length ? ` · ${ids.length} טאבלטים יתעדכנו עכשיו` : ''}`
      : 'search_on' in p ? `${p.search_on ? '🔍 החיפוש נוסף למסך הבית' : 'החיפוש הוסר מהמסך הבית'} ב"${g.name}"${ids.length ? ` · ${ids.length} טאבלטים יתעדכנו עכשיו` : ''}` : 'נשמר ✓')
    load()
  }
  return (
    <div className="card">
      <h2>קבוצות (בתי ספר)</h2>
      <p className="muted">כל קבוצה מקבלת פרופיל אחד. כשמשנים את הפרופיל של קבוצה, כל המכשירים שבה מתעדכנים.</p>
      <div className="row" style={{ marginBottom: 14 }}>
        <input placeholder="שם בית הספר / הקבוצה" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
        <button className="green" onClick={add}>+ קבוצה חדשה</button>
        <button className="ghost" onClick={() => setImporting(true)}>📥 ייבוא מאקסל</button>
        <div className="spacer" />
        <input placeholder="חיפוש קבוצה…" value={q} onChange={e => setQ(e.target.value)} />
        {[['active', `פעילות (${cnt('active')})`], ['inactive', `לא פעילות (${cnt('inactive')})`], ['all', `הכול (${cnt('all')})`]].map(([k, t]) =>
          <button key={k} className={show === k ? 'navy small' : 'ghost small'} onClick={() => setShow(k)}>{t}</button>)}
        <select value={gsort} onChange={e => setGsort(e.target.value)} title="מיון">
          <option value="recent">🕘 בשימוש אחרון</option><option value="az">א–ב</option></select>
      </div>
      {qWords.length > 0 && !list.length && <div className="muted" style={{ margin: '0 0 12px' }}>
        {found.length ? <>אין תוצאות ב"{show === 'active' ? 'פעילות' : 'לא פעילות'}" עבור "{q}", אבל נמצאו {found.length} בקטגוריה האחרת. <button className="ghost small" onClick={() => setShow('all')}>הצגת הכול</button></>
          : <>לא נמצאה קבוצה עבור "{q}". אפשר לחפש לפי חלק מהשם, שם הפרופיל או ההערות.</>}</div>}
      <div className="gcards">{list.map(g => {
        const ds = devices.filter(d => d.group_id === g.id)
        const online = ds.filter(d => d.last_seen && Date.now() - new Date(d.last_seen) < 10 * 60e3).length
        const prof = profiles.find(p => p.id === g.profile_id)
        const lesson = g.lesson?.target && new Date(g.lesson.until) > new Date()
        const locked = ds.some(d => d.manual_state === 'closed')
        const isOpen = openG.has(g.id)
        return <div key={g.id} className={`gcard ${isOpen ? 'open' : ''} ${g.active ? '' : 'off'}`} onClickCapture={() => touchG(g.id)}>
          <button className="gcard-h" onClick={() => toggleG(g.id)} aria-expanded={isOpen}>
            <span className="gcard-ic">🏫</span>
            <span className="gcard-t"><b>{g.name}</b><small>{prof ? `📋 ${prof.name}` : 'ללא פרופיל'}{g.notes ? ` · ${g.notes}` : ''}</small></span>
            <span className="gcard-tags">
              <span className="pill" title="מחוברים / סך הכול">📟 {online}/{ds.length}</span>
              {!g.active && <span className="pill p-pending">לא פעילה</span>}
              {g.is_test && <span className="pill p-admin">🧪 ניסוי</span>}
              {lesson && <span className="pill p-open">🎯 שיעור</span>}
              {locked && <span className="pill p-closed">🔒 נעול</span>}
              {g.schedule?.enabled && <span className="pill">⏰ שעות</span>}
              {g.brand_id && <span className="pill" title="מיתוג משלה">🎨 {brands.find(b => b.id === g.brand_id)?.name || 'מיתוג'}</span>}
              {g.teacher_token && <span className="pill">👩‍🏫 מורה</span>}
              {g.compete_on && <span className="pill" title="מצב תחרות דלוק">🏆 תחרות</span>}
              {(g.search_on || prof?.settings?.home_search) && <span className="pill" title="חיפוש משחקים במסך הבית">🔍 חיפוש</span>}
            </span>
            <span className="gcard-del" role="button" tabIndex={0} title={`מחיקת הקבוצה "${g.name}"`}
              onClick={e => { e.stopPropagation(); askDelete(g) }} onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); askDelete(g) } }}>🗑️</span>
            <span className="gcard-chev">{isOpen ? '▲' : '▼'}</span>
          </button>
          {isOpen && <div className="gcard-b">
            <div className="gfield"><label>מכשירים בקבוצה ({ds.length})</label>
              <button className="green small" onClick={() => setAddFor(g)}>➕ הוספת טאבלטים{pendingCount ? ` · ${pendingCount} ממתינים` : ''}</button></div>
            {ds.length > 0 && <div className="gfield"><label>שמות הטאבלטים</label>
              <button className="ghost small" onClick={() => autoNames(g, ds)} title="שם הקבוצה ומספר, למשל ‏פסגות 3">🔢 שמות אוטומטיים</button></div>}
            <div className="gfield"><label>🖼️ שומר מסך</label>
              <button className={g.screensaver?.enabled ? 'green small' : 'ghost small'} onClick={() => setSsFor(g)}>
                {g.screensaver == null ? 'לפי הפרופיל' : g.screensaver.enabled === false ? 'כבוי' : `${(g.screensaver.items || []).length} קבצים`}</button></div>
            <div className="gfield"><label>שם</label><input defaultValue={g.name} onBlur={e => e.target.value !== g.name && patch(g, { name: e.target.value })} /></div>
            <div className="gfield"><label>פרופיל</label><select value={g.profile_id || ''} onChange={e => patch(g, { profile_id: e.target.value || null })}>
              <option value="">ללא פרופיל</option>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div className="gfield"><label>מיתוג</label><select value={g.brand_id || ''} onChange={e => patch(g, { brand_id: e.target.value || null })}>
              <option value="">לפי הפרופיל{(() => { const b = brands.find(b => b.id === prof?.settings?.brand_id); return b ? ` (${b.name})` : '' })()}</option>
              {brands.map(b => <option key={b.id} value={b.id}>🎨 {b.name}</option>)}</select></div>
            <div className="gfield"><label>מצב</label><div className="row" style={{ gap: 6 }}>
              <button className={g.active ? 'green small' : 'ghost small'} onClick={() => patch(g, { active: !g.active })}>{g.active ? '✓ פעילה' : 'לא פעילה'}</button>
              <label className="row" style={{ gap: 4 }}><input type="checkbox" style={{ width: 'auto' }} checked={g.is_test} onChange={e => patch(g, { is_test: e.target.checked })} /> קבוצת ניסוי</label></div></div>
            <div className="gfield"><label>🏆 מצב תחרות שבועית</label><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button className={g.compete_on ? 'green small' : 'ghost small'} onClick={() => patch(g, { compete_on: !g.compete_on })}>{g.compete_on ? '✓ דלוק' : 'כבוי'}</button>
              <small className="muted">{g.compete_on ? 'האייקון "🏆 תחרות השבוע" במסך הבית, והילדים צוברים נקודות' : 'בלי אייקון ובלי צבירת נקודות'}</small></div></div>
            <div className="gfield"><label>🔍 חיפוש משחקים במסך הבית</label><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {prof?.settings?.home_search
                ? <><button className="green small" disabled>✓ דלוק לכל הפרופיל</button><small className="muted">דלוק בפרופיל "{prof.name}", ולכן בכל הקבוצות שלו. מכבים בפרופיל ← 📁 תיקיות.</small></>
                : <><button className={g.search_on ? 'green small' : 'ghost small'} onClick={() => patch(g, { search_on: !g.search_on })}>{g.search_on ? '✓ דלוק' : 'כבוי'}</button>
                  <small className="muted">{g.search_on ? 'אריח "🔍 חיפוש משחקים" ראשון במסך הבית: מחפש במסך הבית, בתיקיות ובכל מה שמאושר לצפייה' : 'בלי אריח חיפוש במסך הבית'}</small></>}
            </div></div>
            <div className="gfield"><label>נעילה, שעות, שיעור וקישור למורים</label>
              <button className={g.exit_code || g.schedule?.enabled || locked ? 'yellow small' : 'ghost small'} onClick={() => setLockFor(g)}>
                {lesson ? '🎯 שיעור פעיל' : <>⏰ {locked ? 'נעול' : g.schedule?.enabled ? 'שעות פעילות' : 'הגדרה'}</>}{g.exit_code ? ' · 🔑 קוד' : ''}</button></div>
            <div className="gfield"><label>⏱ נעילה אוטומטית בקוד</label>
              <button className={+(g.app_lock?.all ?? 0) > 0 ? 'yellow small' : 'ghost small'} onClick={() => { setLockFor(g); setTimeout(() => document.getElementById('applock-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350) }}>
                {+(g.app_lock?.all ?? 0) > 0 ? `כל ${g.app_lock.all} דק׳` : 'כבויה'}{g.lock_code ? ` · 🔐 ${g.lock_code}` : ''}</button>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                {[['code_lock', '🔒 נעילת מסך', 'yellow'], ['code_unlock', '🔓 פתיחת מסך', 'green'], ['free_ram', '🧹 ניקוי זיכרון', 'ghost'], ['wipe_media', '🗑️ מחיקת תמונות', 'ghost'], ['update_apps', '🔃 עדכון אפליקציות', 'ghost'], ['open_a11y', '♿ פתיחת מסך נגישות', 'ghost']].map(([t, label, cls]) =>
                  <button key={t} className={`${cls} small`} onClick={async () => {
                    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
                    if (!ids.length) return toast('אין טאבלטים בקבוצה')
                    if (t === 'wipe_media' && !confirm(`למחוק לצמיתות את כל התמונות, הסרטונים, צילומי המסך וההקלטות ב-${ids.length} הטאבלטים של "${g.name}"?\nאי אפשר לשחזר.`)) return
                    const { error } = await sb.rpc('send_command', { p_device_ids: ids, p_type: t, p_payload: t === 'wipe_media' ? { downloads: false } : {} })
                    toast(error ? error.message : `${label} נשלחה ל-${ids.length} טאבלטים${t === 'code_lock' ? ` · נפתח עם הקוד ${g.lock_code || ''}` : ''}`)
                  }}>{label}</button>)}
              </div></div>
            <div className="gfield"><label>😴 כיבוי מסך (מצב שינה)</label>
              <select value={g.screen_timeout_sec ?? 300} onChange={e => { patch(g, { screen_timeout_sec: +e.target.value }); toast('נשמר · הטאבלטים בקבוצה יתעדכנו בסנכרון הבא (עד דקה)') }} style={{ maxWidth: 220 }}>
                {[[60, 'אחרי דקה'], [120, 'אחרי 2 דקות'], [300, 'אחרי 5 דקות (ברירת מחדל)'], [600, 'אחרי 10 דקות'], [1800, 'אחרי 30 דקות'], [3600, 'אחרי שעה'], [2147483, '☀️ תמיד דולק']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                {![60, 120, 300, 600, 1800, 3600, 2147483].includes(g.screen_timeout_sec ?? 300) && <option value={g.screen_timeout_sec}>{g.screen_timeout_sec} שניות</option>}
              </select></div>
            {'brightness' in g && <div className="gfield"><label>🔆 בהירות מסך</label>
              <select value={g.brightness ?? ''} onChange={e => { patch(g, { brightness: e.target.value === '' ? null : +e.target.value }); toast('נשמר · הטאבלטים בקבוצה יתעדכנו בסנכרון הבא (עד דקה)') }} style={{ maxWidth: 220 }}>
                <option value="">100% (ברירת מחדל)</option>
                {[90, 80, 70, 60, 50, 40, 30].map(v => <option key={v} value={v}>{v}%</option>)}
              </select></div>}
            <div className="gfield"><label>מורים (כניסה עם שם וקוד)</label>
              <button className="small" onClick={() => { setLockFor(g); setTimeout(() => document.getElementById('teachers-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350) }}>👩‍🏫 ניהול מורים</button></div>
            <div className="gfield"><label>וויי-פיי של בית הספר</label>
              <button className={g.wifi_networks?.length ? 'green small' : 'ghost small'} onClick={() => setWifiFor(g)}>📶 {g.wifi_networks?.length ? g.wifi_networks.map(n => n.ssid).join(', ') : 'הגדרה'}</button></div>
            <div className="gfield"><label>אזור בית הספר</label><div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button className={g.lat ? 'green small' : 'yellow small'} onClick={() => setPlaceFor(g)}>📍 {g.lat ? 'נקבע · שינוי' : 'חיפוש כתובת במפה'}</button>
              {g.lat && <a href={`https://maps.google.com/?q=${g.lat},${g.lng}`} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 13 }}>גוגל מפות ↗</a>}
              <input type="number" title="רדיוס במטרים" value={g.radius_m} onChange={e => patch(g, { radius_m: +e.target.value || 300 })} style={{ width: 80 }} /><span className="muted">מ׳</span>
              <button className="ghost small" onClick={() => {
                const pts = ds.filter(d => d.lat)
                if (!pts.length) return toast('אין עדיין מיקום ממכשירי הקבוצה')
                patch(g, { lat: pts.reduce((a, d) => a + d.lat, 0) / pts.length, lng: pts.reduce((a, d) => a + d.lng, 0) / pts.length })
                toast('האזור נקבע לפי מיקום המכשירים')
              }}>לפי המכשירים</button>
              <button className="ghost small" onClick={() => {
                const v = prompt('קואורדינטות (רוחב, אורך), למשל 31.77, 35.21', g.lat ? `${g.lat}, ${g.lng}` : '')
                if (!v) return
                const [la, ln] = v.split(',').map(x => parseFloat(x))
                if (isNaN(la) || isNaN(ln)) return toast('ערך לא תקין')
                patch(g, { lat: la, lng: ln })
              }}>ידני</button></div></div>
            <div className="gfield wide"><label>מכשירים ({ds.length})</label>
              {ds.length ? <div className="gdevs">{ds.map(d => <span key={d.id} className={`pill ${d.last_seen && Date.now() - new Date(d.last_seen) < 10 * 60e3 ? 'p-open' : ''}`}>{d.name}{d.battery != null ? ` · ${d.battery}%` : ''}</span>)}</div> : <span className="muted">אין עדיין מכשירים בקבוצה</span>}</div>
            <div className="gfield wide" style={{ alignItems: 'flex-end' }}><button className="ghost small danger" onClick={() => askDelete(g)}>🗑 מחיקת הקבוצה</button></div>
          </div>}
        </div>
      })}</div>
      {importing && <GroupImport groups={groups} profiles={profiles} close={() => setImporting(false)} load={load} toast={toast} />}
      {ssFor && <GroupScreensaver g={groups.find(x => x.id === ssFor.id) || ssFor} close={() => setSsFor(null)} load={load} toast={toast} />}
      {delPend && <div className="undo-bar">🗑️ הקבוצה "{delPend.g.name}" תימחק בעוד כמה שניות{delPend.n ? ` · ${delPend.n} טאבלטים יחזרו לממתינים` : ''}
        <button className="small" onClick={undoDelete}>↩ בטל</button></div>}
      {addFor && <AddDevices g={addFor} groups={groups} devices={devices} close={() => setAddFor(null)} load={load} toast={toast} />}
      {lockFor && <GroupLock g={groups.find(x => x.id === lockFor.id) || lockFor} devices={devices} profiles={profiles} library={library} close={() => setLockFor(null)} load={load} toast={toast} />}
      {placeFor && <PlacePicker g={placeFor} close={() => setPlaceFor(null)} save={async v => { await patch(placeFor, v); toast('המיקום נשמר'); setPlaceFor(null) }} />}
      {wifiFor && <GroupWifi g={wifiFor} devices={devices} close={() => setWifiFor(null)} load={load} toast={toast} />}
    </div>
  )
}

// ======================= Enroll (QR) =======================
function Enroll({ settings, groups = [], load, toast }) {
  // the fixed installation network (e.g. home): kept only in this browser, filled in by itself next time
  const saved = (() => { try { return JSON.parse(localStorage.getItem('tk_install_wifi') || 'null') } catch { return null } })()
  const [ssid, setSsid] = useState(saved?.ssid || '')
  const [pass, setPass] = useState(saved?.pass || '')
  const [keepWifi, setKeepWifi] = useState(!!saved)
  useEffect(() => { try { keepWifi && ssid ? localStorage.setItem('tk_install_wifi', JSON.stringify({ ssid, pass })) : localStorage.removeItem('tk_install_wifi') } catch {} }, [keepWifi, ssid, pass])
  const [sec, setSec] = useState('WPA')
  const [img, setImg] = useState('')
  const [full, setFull] = useState(false)
  const [compact, setCompact] = useState(true)
  const payload = useMemo(() => {
    if (!settings) return null
    const p = {
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME': ADMIN_COMPONENT,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION': compact ? 'https://robokeff.github.io/tabletkeff/t.apk' : APK_URL,
      'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': settings.agent_checksum,
      'android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED': true,
      'android.app.extra.PROVISIONING_SKIP_EDUCATION_SCREENS': true,
      'android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE': { enroll_secret: settings.enroll_secret },
    }
    // the short code leaves out what the tablet sets by itself (language is chosen on the welcome screen, time zone by Tabletkeff)
    if (!compact) Object.assign(p, {
      'android.app.extra.PROVISIONING_SKIP_ENCRYPTION': true,
      'android.app.extra.PROVISIONING_LOCALE': 'iw_IL',
      'android.app.extra.PROVISIONING_TIME_ZONE': 'Asia/Jerusalem',
      'android.app.extra.PROVISIONING_USE_MOBILE_DATA': false,
    })
    if (ssid) {
      p['android.app.extra.PROVISIONING_WIFI_SSID'] = ssid
      p['android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE'] = pass ? sec : 'NONE'
      if (pass) p['android.app.extra.PROVISIONING_WIFI_PASSWORD'] = pass
    }
    return JSON.stringify(p)
  }, [settings, ssid, pass, sec, compact])
  // low error correction = fewer, bigger squares; a wide white border helps the camera lock on
  useEffect(() => { payload && QRCode.toDataURL(payload, { width: 720, margin: 4, errorCorrectionLevel: 'L' }).then(setImg) }, [payload])

  return (
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 640px) 380px', maxWidth: 1060, margin: '0 auto', justifyContent: 'center' }}>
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
        {groups.some(g => g.wifi_networks?.length) && <div className="row" style={{ marginBottom: 8 }}>
          <select defaultValue="" onChange={e => { const g = groups.find(x => x.id === e.target.value); const n = g?.wifi_networks?.[0]; if (n) { setSsid(n.ssid); setPass(n.password || '') } }}>
            <option value="">מילוי לפי הוויי-פיי של קבוצה…</option>
            {groups.filter(g => g.wifi_networks?.length).map(g => <option key={g.id} value={g.id}>{g.name} ({g.wifi_networks[0].ssid})</option>)}
          </select></div>}
        <div className="row">
          <input placeholder="שם הרשת" value={ssid} onChange={e => setSsid(e.target.value)} />
          <input placeholder="סיסמה" value={pass} onChange={e => setPass(e.target.value)} />
          <select value={sec} onChange={e => setSec(e.target.value)}><option>WPA</option><option>WEP</option></select>
        </div>
        <label className="row" style={{ gap: 6, marginTop: 6, fontSize: 14 }}><input type="checkbox" checked={keepWifi} onChange={e => setKeepWifi(e.target.checked)} />
          ⭐ רשת קבועה להתקנה – תמולא לבד בפעם הבאה, נכנסת לברקוד ולקובץ הכבל (הטאבלט מתחבר לבד)</label>
        <div className="note" style={{ marginTop: 18 }}>
          <b>🔌 התקנה בכבל מהמחשב (בלי ברקוד / בלי מצלמה)</b>
          <p className="muted" style={{ margin: '4px 0', fontSize: 13 }}>עוקף את החסימה של Google Play Protect. אחרי ההתקנה הטאבלט מנוהל בדיוק כמו בברקוד, ואת הכבל צריך רק פעם אחת.</p>
          <b style={{ fontSize: 14 }}>א. הכנת הטאבלט</b>
          <ol style={{ margin: '4px 0 8px', lineHeight: 1.8, fontSize: 14 }}>
            <li>איפוס להגדרות יצרן.</li>
            <li>במסך הפתיחה: מתחברים ל<b>וויי-פיי</b>, ובכל מקום שמבקשים חשבון גוגל לוחצים <b>"דלג"</b>. לא מוסיפים חשבון!</li>
            <li>בהגדרות, בשורת החיפוש למעלה, כותבים <b>build</b> (או "מספר גרסה") ונכנסים לתוצאה.</li>
            <li>לוחצים <b>7 פעמים ברצף</b> על "מספר Build", עד שמופיע "אתה מפתח עכשיו".</li>
            <li>שוב בחיפוש בהגדרות כותבים <b>USB</b>, ומדליקים <b>"ניפוי באגים ב-USB"</b>.</li>
          </ol>
          <b style={{ fontSize: 14 }}>ב. במחשב</b>
          <ol style={{ margin: '4px 0 8px', lineHeight: 1.8, fontSize: 14 }}>
            <li>מורידים את קובץ ההתקנה (פעם אחת) – כפתור Windows או מק למטה.</li>
            <li>מפעילים אותו (הסבר והפקודה להעתקה למטה). בפעם הראשונה הוא מוריד לבד כלים של גוגל.</li>
            <li>כשכתוב <b>Connect a screen with a USB cable</b> – מחברים את הטאבלט בכבל (כבל נתונים, לא רק טעינה).</li>
            <li>בטאבלט קופצת השאלה <b>"לאפשר ניפוי באגים?"</b> – מסמנים "אפשר תמיד" ולוחצים אישור.</li>
            <li>מחכים ל-<b>DONE</b>. מנתקים, ואפשר לחבר את הטאבלט הבא – החלון ממשיך לבד.</li>
          </ol>
          <b style={{ fontSize: 14 }}>ג. בפאנל</b>
          <ol style={{ margin: '4px 0 8px', lineHeight: 1.8, fontSize: 14 }}>
            <li>תוך דקה הטאבלט מופיע ב"מכשירים" כ<b>ממתין לשיוך</b>.</li>
            <li>ב"קבוצות" פותחים את בית הספר ולוחצים <b>➕ הוספת טאבלטים</b>.</li>
            <li>אם בטאבלט כתוב "אין אינטרנט" – מחברים אותו לוויי-פיי עם הפקודה השנייה למטה.</li>
          </ol>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className={ssid ? 'pill p-open' : 'pill p-pending'} style={{ fontSize: 13 }}>{ssid ? `📶 בקובץ: ${ssid}` : '📶 בלי וויי-פיי – ממלאים רשת למעלה ואז מורידים'}</span>
            <button className="small" disabled={!settings?.enroll_secret} onClick={() => downloadAdbInstaller(settings.enroll_secret, { ssid, pass })}>🪟 הורדה ל-Windows</button>
            <button className="small" disabled={!settings?.enroll_secret} onClick={() => downloadAdbInstallerMac(settings.enroll_secret, { ssid, pass })}>🍎 הורדה למק</button>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '6px 0' }}><b>Windows:</b> לוחצים פעמיים על הקובץ שהורד. <b>מק:</b> פותחים <b>Terminal</b> (⌘+רווח, כותבים Terminal, Enter), מדביקים את השורה ולוחצים Enter:</p>
          {[['הפעלת ההתקנה (מק)', 'bash ~/Downloads/Tabletkeff-USB-install*.command'],
            ['חיבור הטאבלט לוויי-פיי מהמחשב (אם כתוב "אין אינטרנט" – מחליפים שם וסיסמה)', '~/Tabletkeff/platform-tools/adb shell cmd wifi connect-network "שם-הרשת" wpa2 "הסיסמה"']].map(([t, c]) =>
            <div key={t} style={{ margin: '6px 0' }}><div className="muted" style={{ fontSize: 12 }}>{t}</div>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <code dir="ltr" style={{ flex: 1, background: '#1E2B3E', color: '#d6f5ff', padding: '8px 10px', borderRadius: 8, fontSize: 13, overflowX: 'auto', whiteSpace: 'nowrap', textAlign: 'left' }}>{c}</code>
                <button className="small" onClick={() => navigator.clipboard.writeText(c).then(() => toast?.('הועתק ✓'))}>📋 העתקה</button></div></div>)}
          <p className="muted" style={{ fontSize: 12, margin: '4px 0' }}>כשמופיע <b>DONE</b> מנתקים את הכבל – מכאן הכול דרך הוויי-פיי.</p>
          <span className="muted" style={{ fontSize: 13, marginInlineStart: 8 }}>בפעם הראשונה הקובץ מוריד לבד את כלי האנדרואיד של גוגל (כ-10MB). קוד הרישום שלכם כבר בתוכו, אז לא משתפים אותו.</span>
        </div>
        <p className="muted" style={{ marginTop: 18 }}>קוד רישום ידני (לבדיקות בלי איפוס): <code>{settings?.enroll_secret}</code></p>
        <h3>✅ אישורים בהתקנה</h3>
        <p className="muted">בסריקת ה-QR, Tabletkeff הופכת למנהלת המכשיר ומקבלת לבד את כל ההרשאות: מיקום, טלפון, התקנה והסרה של אפליקציות, נעילה ואיפוס. הקוד גם מדלג על מסכי ההסבר של גוגל, ו-Tabletkeff קובעת לבד אזור זמן ישראל, כך שבמכשיר נשארים רק אישור התנאים של גוגל ומסך "המכשיר הזה שייך לארגון".</p>
        <div className="note" style={{ marginTop: 18 }}>
          <b>🔄 מעבר מסקייל פיוז'ן בלי איפוס (מצב ביניים)</b>
          <p style={{ margin: '6px 0' }}>אפשר לשלוח את Tabletkeff דרך סקייל פיוז'ן ולהגדיר אותה שם כאפליקציית הקיוסק. כך הטאבלט מציג את מסך הבית של Tabletkeff עם הקישורים, לוח הזמנים, ההודעות והמיתוג, ומדווח סוללה ומיקום, עוד לפני איפוס.</p>
          <p className="muted" style={{ margin: '6px 0' }}>במצב הזה הנעילה, ההתקנות, האתחול והאיפוס נשארים בשליטת סקייל פיוז'ן, כי באנדרואיד יש רק מנהל מכשיר אחד. כדי לקבל שליטה מלאה מאפסים את הטאבלט וסורקים את ה-QR.</p>
          <ol style={{ lineHeight: 1.8, margin: '6px 0' }}>
            <li>מפעילים כאן "הרשמה פתוחה".</li>
            <li>מורידים את <a href={APK_URL}>קובץ Tabletkeff</a> ומעלים אותו בסקייל פיוז'ן ל-Enterprise Store.</li>
            <li>בפרופיל של סקייל פיוז'ן מוסיפים את Tabletkeff ומגדירים אותה כאפליקציה שנפתחת אוטומטית (Auto-launch / Single App).</li>
            <li>הטאבלטים מופיעים כאן בלשונית "מכשירים" כממתינים לשיוך. אחרי שכל הטאבלטים נרשמו, מכבים את ההרשמה הפתוחה.</li>
          </ol>
          <label className="row" style={{ gap: 8 }}><Switch2 on={settings?.open_enrollment} onChange={async v => {
            const { error } = await sb.from('settings_global').update({ open_enrollment: v }).eq('id', 1)
            toast?.(error ? error.message : v ? 'ההרשמה הפתוחה הופעלה' : 'ההרשמה הפתוחה כובתה'); load?.()
          }} /><b>הרשמה פתוחה {settings?.open_enrollment ? '(פעילה)' : '(כבויה)'}</b></label>
        </div>
      </div>
      <div className="card" style={{ textAlign: 'center' }}>
        {img ? <div className="qr" onClick={() => setFull(true)} style={{ cursor: 'zoom-in' }}><img src={img} alt="QR" style={{ width: '100%', maxWidth: 420, imageRendering: 'pixelated' }} /></div> : <p>טוען…</p>}
        <p className="muted" style={{ fontSize: 13, margin: '6px 0' }}>{payload?.length} תווים בקוד{ssid ? ' · הוויי-פיי מוסיף צפיפות' : ''}</p>
        <div className="row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="green" onClick={() => setFull(true)}>⛶ מסך מלא לסריקה</button>
          <button className="ghost" onClick={() => { const a = document.createElement('a'); a.href = img; a.download = 'tabletkeff-qr.png'; a.click() }}>הורדת הקוד כתמונה</button></div>
        <label className="row" style={{ justifyContent: 'center', gap: 6, marginTop: 10 }}><input type="checkbox" style={{ width: 'auto' }} checked={compact} onChange={e => setCompact(e.target.checked)} /> קוד קצר ופחות צפוף (מומלץ)</label>
        <p className="muted" style={{ fontSize: 12 }}>טיפים לסריקה: בהירות מסך מלאה, מרחק של כ-20–30 ס״מ, בלי השתקפות. וויי-פיי בתוך הקוד הופך אותו לצפוף יותר – אפשר גם להתחבר ידנית לפני הסריקה.</p>
        {full && <div className="qrfull" onClick={() => setFull(false)}><img src={img} alt="QR" /><span>לחיצה לסגירה</span></div>}
      </div>
      <TeacherGuide payload={payload} hasWifi={!!(ssid && pass)} groups={groups} toast={toast} />
    </div>
  )
}

// ======================= Log =======================
function Log({ settings }) {
  const [rows, setRows] = useState([])
  useEffect(() => { sb.from('audit_log').select('*').order('at', { ascending: false }).limit(150).then(({ data }) => setRows(data || [])) }, [])
  const names = { automation: '⚙️ אוטומציה', tkl_import: 'ייבוא קישורים מהאתר המשלים', sf_import: 'ייבוא מסקייל פיוז\'ן', exit_code_failed: '⚠️ קוד יציאה שגוי', command: 'פקודה', assign_group: 'שיוך לקבוצה', force_open: 'פתיחה ידנית', force_close: 'סגירה ידנית',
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

async function refreshPanel() {
  try { const rs = await navigator.serviceWorker?.getRegistrations(); await Promise.all((rs || []).map(r => r.update())) } catch {}
  try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))) } catch {}
  location.reload()
}

// cookie notice + "new version" prompt
function Banners() {
  const [cookie, setCookie] = useState(() => { try { return !localStorage.getItem('tk_cookie_ok') } catch { return false } })
  const [update, setUpdate] = useState(false)
  useEffect(() => {
    const mine = typeof __BUILD__ !== 'undefined' ? __BUILD__ : ''
    const check = () => fetch('/tabletkeff/version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.json()).then(v => { if (mine && v.build !== mine) setUpdate(true) }).catch(() => {})
    const t = setInterval(check, 45 * 1000); check()
    window.tkCheckUpdate = check
    return () => clearInterval(t)
  }, [])
  // a new panel version refreshes by itself once nobody is typing or has a window open (20 s without touching)
  useEffect(() => {
    if (!update) return
    let last = Date.now()
    const touch = () => { last = Date.now() }
    ;['mousemove', 'keydown', 'touchstart', 'scroll'].forEach(e => addEventListener(e, touch, { passive: true }))
    const t = setInterval(() => {
      const busy = document.querySelector('.modal-bg') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      if (!busy && Date.now() - last > 20000) refreshPanel()
    }, 5000)
    return () => { clearInterval(t); ['mousemove', 'keydown', 'touchstart', 'scroll'].forEach(e => removeEventListener(e, touch)) }
  }, [update])
  if (update) return <div className="banner"><span>🎉 יש גרסה חדשה של הפאנל.</span><div className="spacer" />
    <button className="green" onClick={refreshPanel}>רענון עכשיו</button></div>
  if (cookie) return <div className="banner"><span>🍪 האתר משתמש בעוגיות ובאחסון מקומי חיוניים בלבד, לצורך התחברות ושמירת העדפות. אין עוגיות פרסום או מעקב.</span>
    <button className="yellow" onClick={() => { try { localStorage.setItem('tk_cookie_ok', '1') } catch {} setCookie(false) }}>הבנתי</button></div>
  return null
}

// on phones every table turns into cards; each cell gets its column title as a label
function useMobileTables() {
  useEffect(() => {
    const label = () => document.querySelectorAll('table').forEach(t => {
      const hs = [...t.querySelectorAll('thead th')].map(h => h.innerText.replace(/[▲▼]/g, '').trim())
      t.classList.add('resp')
      t.querySelectorAll('tbody tr').forEach(r => [...r.children].forEach((td, i) => { if (hs[i] !== undefined && td.dataset.label !== hs[i]) td.dataset.label = hs[i] }))
    })
    label()
    const mo = new MutationObserver(() => label())
    mo.observe(document.body, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
}

function GroupWifi({ g, devices, close, load, toast }) {
  const [list, setList] = useState(g.wifi_networks?.length ? g.wifi_networks : [{ ssid: '', password: '' }])
  const [show, setShowPw] = useState(false)
  // saved by itself when a field is left (and with the button); the tablets get it right away
  const savedRef = React.useRef(JSON.stringify(g.wifi_networks || []))
  async function autosave(l = list) {
    const clean = l.filter(n => n.ssid.trim()).map(n => ({ ssid: n.ssid.trim(), password: n.password || '' }))
    const js = JSON.stringify(clean)
    if (js === savedRef.current) return
    const { error } = await sb.from('groups').update({ wifi_networks: clean }).eq('id', g.id)
    if (error) return toast(error.message)
    savedRef.current = js
    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: 'group_wifi', details: { group: g.name, networks: clean.map(n => n.ssid) } })
    toast(`✓ נשמר אוטומטית · נשלח ל-${ids.length} מכשירים`); load()
  }
  async function save() {
    const clean = list.filter(n => n.ssid.trim()).map(n => ({ ssid: n.ssid.trim(), password: n.password || '' }))
    const { error } = await sb.from('groups').update({ wifi_networks: clean }).eq('id', g.id)
    if (error) return toast(error.message)
    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: 'group_wifi', details: { group: g.name, networks: clean.map(n => n.ssid) } })
    toast(`נשמר ונשלח ל-${ids.length} מכשירים`); load(); close()
  }
  return (
    <div className="modal-bg" onClick={close}><div className="modal" onClick={e => e.stopPropagation()}>
      <h2>📶 וויי-פיי של "{g.name}"</h2>
      <p className="muted">הטאבלטים בקבוצה שומרים את הרשתות האלה, מתחברים אליהן לבד, ומתחברים מחדש אם החיבור נופל. אחרי החיבור הראשון לא צריך לעשות כלום.</p>
      {list.map((n, i) => (
        <div key={i} className="row" style={{ marginBottom: 8 }}>
          <input placeholder="שם הרשת (SSID)" value={n.ssid} onChange={e => setList(list.map((x, j) => j === i ? { ...x, ssid: e.target.value } : x))} onBlur={() => autosave()} style={{ flex: 1 }} />
          <input placeholder="סיסמה (ריק = רשת פתוחה)" type={show ? 'text' : 'password'} value={n.password} onChange={e => setList(list.map((x, j) => j === i ? { ...x, password: e.target.value } : x))} onBlur={() => autosave()} style={{ flex: 1 }} />
          <button className="icon" title="מחיקת הרשת" onClick={() => { const l = list.filter((_, j) => j !== i); setList(l); autosave(l) }}>✕</button>
        </div>))}
      <div className="row"><button className="ghost small" onClick={() => setList([...list, { ssid: '', password: '' }])}>+ רשת נוספת</button>
        <label className="muted"><input type="checkbox" checked={show} onChange={e => setShowPw(e.target.checked)} /> הצגת סיסמאות</label></div>
      <div className="note" style={{ margin: '10px 0' }}>
        <b>📨 שהרכז ימלא בעצמו</b>
        <p className="muted" style={{ margin: '4px 0', fontSize: 13 }}>קישור לטופס קצר: הרכז כותב שם רשת וסיסמה, וזה מתעדכן כאן ובכל הטאבלטים של הקבוצה לבד.</p>
        <div className="row">
          <button className="small" onClick={async () => { const { data, error } = await sb.rpc('wa_send_wifi_form', { p_group: g.id, p_base: location.origin + location.pathname }); toast(error ? error.message : data ? `נשלח בוואטסאפ ל-${data} רכזים` : 'אין לקבוצה רכז עם טלפון (👩‍🏫 ניהול מורים)') }}>💬 שליחה לרכזים בוואטסאפ</button>
          <button className="ghost small" onClick={() => { navigator.clipboard.writeText(location.origin + location.pathname + '#/wifi/' + g.wifi_token); toast('הקישור הועתק') }}>🔗 העתקת קישור</button>
        </div></div>
      <p className="muted">טיפ: אפשר להוסיף גם רשת גיבוי (למשל נקודה חמה של המורה), והטאבלט יעבור אליה אם הרשת הראשית לא זמינה.</p>
      <div className="row" style={{ position: 'sticky', bottom: 0, background: '#fff', paddingTop: 8 }}><button className="green" onClick={save}>💾 שמירה ושליחה</button><button className="ghost" onClick={() => { autosave(); close() }}>סגירה</button>
        <span className="muted" style={{ fontSize: 13 }}>נשמר גם לבד כשיוצאים משדה</span></div>
    </div></div>
  )
}

const Switch2 = ({ on, onChange }) => <label className="switch"><input type="checkbox" checked={!!on} onChange={e => onChange(e.target.checked)} /><span /></label>
