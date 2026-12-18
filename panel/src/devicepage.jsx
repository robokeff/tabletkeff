import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { shortUrl, fav } from './profiles.jsx'
import { GroupOptions, GroupPick, activateGroup } from './App.jsx'
import { RemoteScreen } from './remote.jsx'
import { assignToGroup } from './naming.js'
import { useGoogleAccounts, deviceGoogle } from './gaccounts.jsx'
import { StoreSkips } from './storeskips.jsx'

const ONLINE_MS = 3 * 60 * 1000
const online = d => d.last_seen && Date.now() - new Date(d.last_seen) < ONLINE_MS
function ago(ts) {
  if (!ts) return 'אף פעם'
  const s = Math.round((Date.now() - new Date(ts)) / 1000)
  if (s < 60) return 'עכשיו'
  if (s < 3600) return `לפני ${Math.round(s / 60)} דק׳`
  if (s < 86400) return `לפני ${Math.round(s / 3600)} שע׳`
  return `לפני ${Math.round(s / 86400)} ימים`
}
function distM(aLat, aLng, bLat, bLng) {
  const R = 6371000, r = x => x * Math.PI / 180
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const gb = v => v == null ? '—' : `${(+v).toFixed(1)} GB`
const Info = ({ icon, label, children }) => (
  <div className="dinfo"><span className="di">{icon}</span><div><div className="muted">{label}</div><div className="dv">{children ?? '—'}</div></div></div>
)

export function DevicePage({ d, groups, profiles, brands = [], library = [], load, toast, close }) {
  const [apkPick, setApkPick] = useState(false)
  const gAcc = !!d.info?.google_account || Object.values(d.info?.play_status || {}).some(v => ['installed', 'installing', 'updated', 'updating', 'up to date'].includes(v))
  const [tab, setTab] = useState('overview')
  const [gaccs] = useGoogleAccounts()
  const gInfo = deviceGoogle(d, gaccs || [])
  const [remote, setRemote] = useState(false)
  const [wipeAsk, setWipeAsk] = useState(false)
  const [cmds, setCmds] = useState([])
  const [usage, setUsage] = useState([])
  const [name, setName] = useState(d.name || '')
  const [aq, setAq] = useState('')
  const g = groups.find(x => x.id === d.group_id)
  const p = profiles.find(x => x.id === g?.profile_id)
  const brand = brands.find(b => b.id === p?.settings?.brand_id)
  const info = d.info || {}
  const on = online(d)
  useEffect(() => {
    sb.from('commands').select('*').eq('device_id', d.id).order('created_at', { ascending: false }).limit(40).then(({ data }) => setCmds(data || []))
    sb.from('usage_events').select('kind,title,target,at').eq('device_id', d.id).order('at', { ascending: false }).limit(60).then(({ data }) => setUsage(data || []))
  }, [d.id, d.last_seen])
  useEffect(() => setName(d.name || ''), [d.name])

  async function cmd(type, payload = {}, label) {
    const { error } = await sb.rpc('send_command', { p_device_ids: [d.id], p_type: type, p_payload: payload })
    toast(error ? error.message : `${label} נשלח`); load()
  }
  async function patch(x, label) {
    const { error } = await sb.from('devices').update(x).eq('id', d.id)
    await sb.from('audit_log').insert({ action: label, details: { devices: [d.id], patch: x } })
    if (!error && ('group_id' in x || 'manual_state' in x || 'camera_mode' in x)) await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'refresh' })
    toast(error ? error.message : 'עודכן'); load()
  }
  const dist = g?.lat && d.lat ? distM(g.lat, g.lng, d.lat, d.lng) : null
  const st = { pending: '⏳ ממתין', sent: '📤 נשלח', done: '✓ בוצע', failed: '✗ נכשל' }
  const names = { message: 'הודעה', lock: 'כיבוי מסך', reboot: 'אתחול', wipe: 'איפוס', refresh: 'רענון', buzz: 'צלצול', unlock_kiosk: 'פתיחת קיוסק', relock: 'נעילת קיוסק', clear_app: 'ניקוי נתוני אפליקציה', install: 'התקנה', uninstall: 'הסרה', update_agent: 'עדכון Tabletkeff', sync_apps: 'סנכרון אפליקציות', add_google_account: 'חיבור חשבון Google', install_play: 'התקנה מחנות Play', restart_app: 'הפעלה מחדש של Tabletkeff', open_a11y: 'פתיחת מסך נגישות' }
  const homeLinks = (p?.links || []).filter(l => l.show !== false)
  const apps = (d.installed_apps || []).filter(a => !aq || `${a.name} ${a.package}`.toLowerCase().includes(aq.toLowerCase()))

  return (
    <div className="dpage">
      {wipeAsk && <WipeModal d={d} on={online(d)} close={() => setWipeAsk(false)} send={async () => {
        const { error } = await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'wipe', p_payload: {} })
        if (error) { toast(`האיפוס לא נשלח: ${error.message}`); try { window.tkReport?.('wipe_send_failed', error.message) } catch { } return false }
        toast(online(d) ? 'פקודת האיפוס נשלחה. הטאבלט יאשר "מאפס" ויתחיל להתאפס תוך כמה שניות' : 'פקודת האיפוס נשמרה וממתינה: הטאבלט לא מחובר כרגע, והיא תבוצע כשיתחבר')
        load(); return true
      }} />}
      {remote && <div className="modal-bg rmt-bg"><RemoteScreen d={d} close={() => setRemote(false)} toast={toast} /></div>}
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="ghost small" onClick={close}>→ חזרה לכל המכשירים</button>
        <span className="muted">מכשירים › {d.name}</span>
      </div>
      <div className="dgrid">
        <div className="card dcard">
          <div className={`dhead ${on ? 'on' : d.group_id ? 'off' : 'pend'}`}>
            <span style={{ fontSize: 26 }}>{d.kiosk_state === 'admin' ? '🔓' : '🔒'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <input className="dname" value={name} onChange={e => setName(e.target.value)} onBlur={() => name !== d.name && patch({ name }, 'rename')}
                onKeyDown={e => e.key === 'Enter' && e.target.blur()} title="לחיצה לשינוי שם" />
              <div>{on ? '🟢 מחובר עכשיו' : `⚪ חיבור אחרון ${ago(d.last_seen)}`}</div>
              {'test_device' in d && <label style={{ fontSize: 13, cursor: 'pointer' }} title="מכשיר בדיקה: יכולה לרוץ עליו גרסת בדיקה של Tabletkeff שלא פורסמה"><input type="checkbox" checked={!!d.test_device} onChange={e => patch({ test_device: e.target.checked }, 'test_device')} /> 🧪 מכשיר בדיקה{d.test_device && d.info?.agent_version ? ` · גרסה ${d.info.agent_version}` : ''}</label>}
            </div>
            <div className="dacts">
              <button title="שליטה מרחוק – לראות את המסך ולעבוד על הטאבלט" className="rmt-btn" onClick={() => setRemote(true)}>🖥️ שליטה מרחוק</button>
              <button title="רענון" onClick={() => cmd('refresh', {}, 'רענון')}>🔄</button>
              <button title="צלצול לאיתור" onClick={() => cmd('buzz', { seconds: 15 }, 'צלצול')}>🔔</button>
              <button title="כיבוי מסך" onClick={() => cmd('lock', {}, 'כיבוי מסך')}>🔒</button>
            </div>
          </div>
          <StoreSkips devices={[d]} groups={groups} profiles={profiles} toast={toast} deviceId={d.id} compact />
          <div className="dinfos">
            <Info icon="🏫" label="קבוצה">
              <GroupPick groups={groups} profiles={profiles} value={d.group_id} onPick={async v => {
                await activateGroup(groups, v)
                const { error, names } = await assignToGroup([d.id], groups.find(x => x.id === v))
                if (!error) { await sb.from('audit_log').insert({ action: 'assign_group', details: { devices: [d.id], patch: { group_id: v }, names } }); await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'refresh' }) }
                toast(error ? `השיוך לא נשמר: ${error.message}. נסו שוב בעוד רגע.` : names[0] ? `שויך, והשם עכשיו "${names[0].to}"` : 'עודכן'); load()
              }} /></Info>
            <Info icon="🧩" label="פרופיל">{p?.name || 'ללא'}</Info>
            <Info icon="👤" label="חשבון Google">{gAcc ? <span className="pill p-open">✅ מחובר{d.info?.google_account ? ` · ${d.info.google_account}` : ''}</span> : <span className="pill p-pending">לא מחובר / לא זוהה</span>}</Info>
            <Info icon="📧" label="חשבון ששובץ">{gInfo.assigned ? <span dir="ltr">{gInfo.assigned.email}</span> : 'עוד לא שובץ'}
              {gInfo.mismatch && <div className="warn-text" style={{ fontSize: 13 }}>⚠️ בטאבלט מחובר חשבון אחר: <span dir="ltr">{gInfo.actual}</span></div>}</Info>
            {d.info?.play_status && Object.keys(d.info.play_status).length > 0 && <Info icon="📲" label="התקנות מהחנות">
              {Object.entries(d.info.play_status).map(([k, v]) => <div key={k} style={{ fontSize: 12 }} dir="ltr">{k.split('.').slice(-1)[0]}: {({ installing: '⏳ מותקנת', installed: '✓ הותקנה', 'checking update': '⏳ בודקת עדכון', updating: '⏳ מתעדכנת', updated: '✓ עודכנה', 'up to date': '✓ מעודכנת' })[v] || (v.startsWith('failed: paid') ? '💳 בתשלום – צריך לקנות' : v.startsWith('failed') ? '✕ נכשלה' : v.includes('google') ? (v.startsWith('failed') ? '✕ אין חשבון Google בחנות' : 'מחכה לחשבון Google') : v.includes('quiet') ? '⏳ מחכה לרגע שקט במסך הבית' : v.includes('using') ? '⏳ מחכה – הטאבלט בשימוש' : v.startsWith('failed: not available') ? '✕ לא זמינה למכשיר הזה' : v.includes('accessibility') ? 'מחכה לנגישות' : v)}</div>)}</Info>}
            <Info icon="🖥️" label="שליטה מרחוק">{d.info?.remote_ready ? '✓ מוכן' : 'צריך להפעיל נגישות פעם אחת'}</Info>
            <Info icon="⚡" label="פקודות מיידיות">{d.info?.live ? "✓ מחובר – פקודות מגיעות תוך שנייה" : "לא מחובר – פקודות מגיעות בסנכרון הבא"}</Info>
            {p && <Info icon="🔑" label="קוד יציאה">{p.settings?.exit_code || "1234"}</Info>}
            {'brightness' in d && <Info icon="🔆" label="בהירות מסך">
              <select value={d.brightness ?? ''} onChange={e => patch({ brightness: e.target.value === '' ? null : +e.target.value }, 'brightness')}>
                <option value="">כמו בקבוצה{g?.brightness ? ` (${g.brightness}%)` : ' (100%)'}</option>
                {[100, 90, 80, 70, 60, 50, 40, 30].map(v => <option key={v} value={v}>{v}%</option>)}
              </select></Info>}
            {'camera_mode' in d && <Info icon="📷" label="מצלמה וגלריה">
              <select value={d.camera_mode ?? ''} onChange={e => patch({ camera_mode: e.target.value || null }, 'camera_mode')}>
                <option value="">כמו בקבוצה{g?.camera_mode === 'on' ? ' (מופעלות)' : g?.camera_mode === 'off' ? ' (חסומה)' : p?.settings?.block_camera ? ' (לפי הפרופיל: חסומה)' : ' (לפי הפרופיל)'}</option>
                <option value="on">✅ מופעלות – מצלמה וגלריה במסך הבית</option>
                <option value="off">🚫 המצלמה חסומה</option>
              </select></Info>}
            <Info icon="🔋" label="סוללה">{d.battery != null ? `${d.battery}%${d.charging ? ' ⚡ בטעינה' : ''}` : null}</Info>
            <Info icon="📶" label="וויי-פיי">{d.ssid ? `${d.ssid}${info.wifi_rssi ? ` · ${info.wifi_rssi} dBm` : ''}` : null}</Info>
            <Info icon="📱" label="דגם ומערכת">{[d.manufacturer, d.model].filter(Boolean).join(' ')} · אנדרואיד {d.android_version}</Info>
            <Info icon="🧰" label="גרסת Tabletkeff">{d.app_version}{info.agent_version ? ` (${info.agent_version})` : ''}{+info.app_updated_at > 0 && <span className="muted"> · עודכנה {new Date(+info.app_updated_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}</Info>
            <Info icon="💾" label="אחסון פנוי">{info.storage_free_gb != null ? `${gb(info.storage_free_gb)} מתוך ${gb(info.storage_total_gb)}` : null}</Info>
            <Info icon="🧠" label="זיכרון (RAM)">{info.ram_total_gb != null ? `${gb(info.ram_free_gb)} פנוי מתוך ${gb(info.ram_total_gb)}` : null}</Info>
            <Info icon="🌐" label="כתובת IP">{info.ip}</Info>
            <Info icon="🔢" label="מספר סידורי">{info.serial}</Info>
            <Info icon="🖥️" label="מסך">{info.screen ? `${info.screen}${info.screen_on === false ? ' · כבוי' : ''}` : null}</Info>
            <Info icon="⏱️" label="פועל ברציפות">{info.uptime_min != null ? (info.uptime_min > 1440 ? `${Math.round(info.uptime_min / 1440)} ימים` : `${Math.round(info.uptime_min / 60)} שעות`) : null}</Info>
            <Info icon="🛡️" label="עדכון אבטחה">{info.security_patch}</Info>
            <Info icon="🔐" label="ניהול">{info.device_owner === false ? '⚠️ לא מנהל מכשיר' : 'מנהל מכשיר (Device Owner)'}</Info>
            <Info icon="🚪" label="מצב קיוסק">{d.manual_state ? (d.manual_state === 'open' ? 'פתוח ידנית' : 'סגור ידנית') : d.kiosk_state === 'admin' ? 'מצב מנהל' : d.kiosk_state === 'closed' ? 'סגור (לוח זמנים)' : 'פתוח'}</Info>
            <Info icon="📅" label="נרשם">{new Date(d.enrolled_at).toLocaleDateString('he-IL')}</Info>
            {d.exit_fails > 0 && <Info icon="⚠️" label="ניסיונות קוד שגוי">{d.exit_fails} {d.exit_fail_at && `(אחרון ${ago(d.exit_fail_at)})`}</Info>}
          </div>
        </div>
        <div className="card dmap">
          {d.lat ? <iframe title="map" src={`https://www.openstreetmap.org/export/embed.html?bbox=${d.lng - .006},${d.lat - .004},${d.lng + .006},${d.lat + .004}&marker=${d.lat},${d.lng}`} /> :
            <div className="nomap">📍 עוד אין מיקום מהמכשיר</div>}
          <div className="row" style={{ padding: '10px 14px' }}>
            <div><b>מיקום המכשיר</b><div className="muted">דווח {ago(d.location_at)}</div></div>
            <div className="spacer" />
            {dist != null && <span className={`pill ${dist > (g.radius_m || 300) ? 'p-closed' : 'p-open'}`}>{dist > (g.radius_m || 300) ? `מחוץ לאזור (${dist > 2000 ? (dist / 1000).toFixed(1) + ' ק״מ' : Math.round(dist) + ' מ׳'})` : 'בתוך אזור בית הספר'}</span>}
            {d.lat && <a href={`https://maps.google.com/?q=${d.lat},${d.lng}`} target="_blank">Google Maps ↗</a>}
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tabs2" style={{ padding: '0 14px' }}>
          {[['overview', '🏠 מסך הבית'], ['actions', '⚡ פעולות'], ['apps', `📦 אפליקציות מותקנות${d.installed_apps ? ` (${d.installed_apps.length})` : ''}`], ['wifi', `📶 רשתות שמורות${d.wifi_saved?.length ? ` (${d.wifi_saved.length})` : ''}`], ['history', '🕘 היסטוריית פקודות'], ['usage', '📊 שימוש'], ['asset', '🏷️ מלאי ותקלות'], ['crash', '🐞 קריסות']].map(([k, t]) =>
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}
        </div>
        <div style={{ padding: '4px 18px 18px' }}>
          {tab === 'wifi' && <SavedWifi d={d} g={g} load={load} toast={toast} />}
          {tab === 'asset' && <AssetTab d={d} load={load} toast={toast} />}
          {tab === 'crash' && <CrashTab d={d} />}
          {tab === 'overview' && (!p ? <p className="muted">המכשיר לא משויך לקבוצה עם פרופיל, ולכן מוצג בו מסך "ממתין לשיוך".</p> :
            <div className="preview">
              <div className="phead" style={{ background: brand?.header_color || '#fff', color: brand?.text_color || '#1e2b3e' }}>
                <img src={brand?.logo_url || '/tabletkeff/logo.png'} /><b>{brand?.title || ''}</b><div className="spacer" /><span>{d.name}</span>
              </div>
              <div className="pbody" style={{ background: brand?.wallpaper_url || p.settings?.wallpaper_url ? `url("${p.settings?.wallpaper_url || brand.wallpaper_url}") center/cover` : 'linear-gradient(#eaf6fd,#fff)' }}>
                {homeLinks.map((l, i) => <div key={i} className="ptile" style={{ background: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'][i % 4] }} title={l.url}><img src={fav(l.url)} /><span>{l.title}</span></div>)}
                {(p.apps || []).map((a, i) => <div key={'a' + i} className="ptile" style={{ background: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'][(homeLinks.length + i) % 4] }}>{a.icon_url ? <img src={a.icon_url} /> : <b>📱</b>}<span>{a.name}</span></div>)}
              </div>
              <p className="muted">{homeLinks.length} אתרים ו-{(p.apps || []).length} אפליקציות במסך הבית · {(p.links || []).length - homeLinks.length} אתרים מאושרים בלבד · פרופיל "{p.name}"</p>
            </div>)}
          {tab === 'actions' && <DeviceState d={d} patch={patch} />}
          {apkPick && <div className="modal-bg" onClick={() => setApkPick(false)}><div className="modal tall" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <h3 style={{ marginTop: 0 }}>📦 התקנה ב-{d.name}</h3>
            <p className="muted" style={{ fontSize: 13 }}>מותקן בשקט, בלי חשבון גוגל. רק בטאבלט הזה – כדי שיותקן בכל הקבוצה מסמנים את האפליקציה בפרופיל. אפליקציה חדשה מוסיפים ב"רשימה לבנה" ← "+ אפליקציה" ← העלאת קובץ APK.</p>
            <div className="tall-list">
              {library.filter(x => x.kind === 'app' && x.apk_url).map(x => <div key={x.id} className="row" style={{ gap: 8, padding: '6px 0', borderBottom: '1px solid #eee' }}>
                <span style={{ flex: 1 }}><b>{x.title}</b> <span className="muted" dir="ltr" style={{ fontSize: 12 }}>{x.package}</span></span>
                <button className="green small" onClick={() => { cmd('install', { apk_url: x.apk_url }, `התקנת ${x.title}`); setApkPick(false) }}>התקנה</button></div>)}
              {!library.some(x => x.kind === 'app' && x.apk_url) && <p className="muted">אין עדיין אפליקציות APK ברשימה הלבנה.</p>}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="ghost" onClick={() => setApkPick(false)}>סגירה</button></div>
          </div></div>}
          {tab === 'actions' && (
            <div className="actgrid">
              {[['apk', '📦', 'התקנת אפליקציה (APK) בטאבלט הזה', () => setApkPick(true)],
                ['ram', '🧹', 'ניקוי זיכרון (סגירת אפליקציות ברקע)', () => cmd('free_ram', {}, 'ניקוי זיכרון')],
                ['special', '🛡️', 'הרשאות מיוחדות לאפליקציה (סוללה, מעל אפליקציות, קבצים)', () => {
                  const apps = library.filter(x => x.kind === 'app' && x.package)
                  const t = prompt('שם החבילה של האפליקציה (ריק = Tabletkeff עצמה, כדי לאשר "גישה לכל הקבצים")' + (apps.length ? '\n\nמהרשימה הלבנה:\n' + apps.slice(0, 15).map(x => `${x.title}: ${x.package}`).join('\n') : ''), '')
                  t !== null && cmd('special_access', { package: t.trim() }, 'הרשאות מיוחדות') }],
                ['wipemedia', '🗑️', 'מחיקת כל התמונות והסרטונים בטאבלט', () => confirm(`למחוק לצמיתות את כל התמונות, הסרטונים, צילומי המסך וההקלטות ב-${d.name}? אי אפשר לשחזר.`) && cmd('wipe_media', { downloads: confirm('למחוק גם את תיקיית ההורדות?') }, 'מחיקת תמונות')],
                ['message', '💬', 'שליחת הודעה', () => { const t = prompt('טקסט ההודעה'); t && cmd('message', { text: t }, 'הודעה') }],
                ['buzz', '🔔', 'צלצול לאיתור', () => cmd('buzz', { seconds: 15 }, 'צלצול')],
                ['lock', '🔒', 'כיבוי מסך', () => cmd('lock', {}, 'כיבוי מסך')],
                ['refresh', '🔄', 'רענון הגדרות', () => cmd('refresh', {}, 'רענון')],
                ['unlock', '🔓', 'יציאה מקיוסק ל-15 דק׳', () => cmd('unlock_kiosk', { minutes: 15 }, 'פתיחת קיוסק')],
                ['unlock60', '🔓', 'יציאה מקיוסק לשעה', () => cmd('unlock_kiosk', { minutes: 60 }, 'פתיחת קיוסק')],
                ['unlockall', '🚪', 'יציאה מקיוסק עד נעילה ידנית', () => confirm('הקיוסק יישאר פתוח עד שתלחצו "נעילת קיוסק". להמשיך?') && cmd('unlock_kiosk', { minutes: 0 }, 'יציאה מקיוסק')],
                ['restart', '♻️', 'הפעלה מחדש של Tabletkeff', () => cmd('restart_app', {}, 'הפעלה מחדש')],
                ['relock', '🔐', 'נעילת קיוסק', () => cmd('relock', {}, 'נעילת קיוסק')],
                ['apps', '📦', 'סנכרון רשימת אפליקציות', () => cmd('sync_apps', {}, 'סנכרון')],
                ['gacc', gAcc ? '✅' : '👤', gAcc ? `חשבון Google מחובר${d.info?.google_account ? ` · ${d.info.google_account}` : ''}` : 'חיבור חשבון Google', () => gAcc ? toast('חשבון Google כבר מחובר לטאבלט הזה') : cmd('add_google_account', {}, 'חשבון Google')],
                ['a11y', d.info?.remote_ready ? '✅' : '♿', d.info?.remote_ready ? 'הנגישות של Tabletkeff דלוקה' : 'פתיחת מסך נגישות (להדלקת Tabletkeff)', () => cmd('open_a11y', {}, 'מסך נגישות')],
                ['play', '📲', 'התקנת אפליקציות מהחנות', async () => {
                  // like the tablet's own button: lock the kiosk first. In admin mode the store page opens
                  // but the agent can't find the Install button (seen on "בית 32")
                  if (d.kiosk_state === 'admin') await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'relock', p_payload: {} })
                  cmd('install_play', {}, 'התקנה מהחנות')
                }],
                ['appupd', '🔃', 'עדכון אפליקציות מהחנות עכשיו', () => cmd('update_apps', {}, 'עדכון אפליקציות')],
                ['update', '⬆️', 'עדכון Tabletkeff', () => cmd('update_agent', {}, 'עדכון')],
                ['clear', '🧹', 'ניקוי נתוני אפליקציה', () => { const t = prompt('שם החבילה (package)'); t && cmd('clear_app', { package: t.trim() }, 'ניקוי') }],
                ['reboot', '🔁', 'אתחול', () => confirm('לאתחל את המכשיר?') && cmd('reboot', {}, 'אתחול')],
                ['wipe', '🧨', 'פרמוט: איפוס להגדרות יצרן', () => setWipeAsk(true)],
                ['delete', '🗑️', 'מחיקת המכשיר מהמערכת', async () => {
                  if (prompt('המכשיר יימחק מהפאנל. אם הוא עדיין מחובר, הוא יירשם מחדש כממתין לשיוך. כדי לאשר הקלידו: מחק') !== 'מחק') return
                  await sb.from('devices').delete().eq('id', d.id); await sb.from('audit_log').insert({ action: 'device_deleted', details: { name: d.name } }); toast('המכשיר נמחק'); load(); close()
                }],
              ].map(([k, i, t, f]) => <button key={k} className={`actbtn ${['wipe', 'reboot', 'delete', 'unlockall'].includes(k) ? 'danger' : ''} ${k === 'gacc' && gAcc ? 'ok' : ''}`} onClick={f}><span>{i}</span>{t}</button>)}
            </div>)}
          {tab === 'apps' && (!d.installed_apps ? <p className="muted">הרשימה עוד לא התקבלה. לחצו "סנכרון רשימת אפליקציות" בלשונית הפעולות.</p> : <>
            <div className="toolbar"><input className="search" placeholder="חיפוש אפליקציה…" value={aq} onChange={e => setAq(e.target.value)} />
              <span className="muted">עודכן {ago(d.apps_at)}</span><button className="ghost small" onClick={() => cmd('sync_apps', {}, 'סנכרון')}>🔄 סנכרון</button></div>
            <table><thead><tr><th>אפליקציה</th><th>חבילה</th><th>גרסה</th><th>סוג</th><th></th></tr></thead>
              <tbody>{apps.sort((a, b) => a.system - b.system || a.name.localeCompare(b.name)).map(a => <tr key={a.package}><td><b>{a.name}</b></td><td className="muted" dir="ltr">{a.package}</td><td className="muted">{a.version}</td>
                <td>{a.system ? <span className="pill" style={{ background: '#eef2f6' }}>מערכת</span> : <span className="pill p-pending">מותקנת</span>}</td>
                <td>{!a.system && a.package !== 'il.co.robokeff.tabletkeff' && <div className="row" style={{ gap: 4 }}>
                  <button className="ghost small" onClick={() => cmd('clear_app', { package: a.package }, 'ניקוי נתונים')}>ניקוי</button>
                  <button className="ghost small" onClick={() => confirm(`להסיר את ${a.name}?`) && cmd('uninstall', { package: a.package }, 'הסרה')}>הסרה</button></div>}</td></tr>)}</tbody></table>
          </>)}
          {tab === 'history' && (cmds.length === 0 ? <p className="muted">אין פקודות</p> :
            <table><thead><tr><th>פקודה</th><th>מצב</th><th>תוצאה</th><th>נשלחה</th><th>בוצעה</th></tr></thead>
              <tbody>{cmds.map(c => <tr key={c.id}><td>{names[c.type] || c.type}{c.payload?.text ? `: "${c.payload.text}"` : ''}</td><td>{st[c.status]}</td><td className="muted">{c.result}</td>
                <td className="muted">{ago(c.created_at)}</td><td className="muted">{c.done_at ? ago(c.done_at) : '—'}</td></tr>)}</tbody></table>)}
          {tab === 'usage' && (usage.length === 0 ? <p className="muted">עוד לא נפתחו תכנים במכשיר הזה (או שהמכשיר בגרסה ישנה).</p> :
            <table><thead><tr><th>מתי</th><th>תוכן</th><th>כתובת</th></tr></thead>
              <tbody>{usage.map((u, i) => <tr key={i}><td className="muted">{new Date(u.at).toLocaleString('he-IL')}</td><td>{u.kind === 'app' ? '📱 ' : '🔗 '}<b>{u.title}</b></td>
                <td className="muted" dir="ltr">{u.kind === 'link' ? shortUrl(u.target, 40) : u.target}</td></tr>)}</tbody></table>)}
        </div>
      </div>
    </div>
  )
}

/** Wi-Fi networks the tablet connected to (remembered with password) + the school's networks. */
function SavedWifi({ d, g, load, toast }) {
  const [show, setShow] = React.useState({})
  const saved = d.wifi_saved || []
  const school = g?.wifi_networks || []
  async function remove(ssid) {
    if (!confirm(`להסיר את "${ssid}" מהרשתות השמורות של הטאבלט?`)) return
    await sb.from('devices').update({ wifi_saved: saved.filter(n => n.ssid !== ssid) }).eq('id', d.id)
    toast('הוסר'); load()
  }
  const Row = ({ n, k, onDel }) => (
    <div className="wrow">
      <span>📶</span><b>{n.ssid}</b>
      <span className="muted" dir="ltr">{n.password ? (show[k] ? n.password : '••••••••') : 'פתוחה'}</span>
      {n.password && <button className="ghost small" onClick={() => setShow({ ...show, [k]: !show[k] })}>{show[k] ? 'הסתרה' : 'הצגה'}</button>}
      {n.password && <button className="ghost small" onClick={() => { navigator.clipboard?.writeText(n.password); toast('הסיסמה הועתקה') }}>העתקה</button>}
      {onDel && <button className="ghost small" onClick={onDel}>🗑️</button>}
    </div>)
  return (
    <div>
      <p className="muted">כשמתחברים לרשת בטאבלט (מכפתור הוויי־פיי), הרשת והסיסמה נשמרות אוטומטית – בטאבלט וגם בקבוצה שלו, כך שכל הטאבלטים בבית הספר יתחברו אליה לבד.</p>
      {d.info?.wifi_current && <div className="note"><b>מחובר עכשיו:</b> 📶 {d.info.wifi_current.ssid} · עוצמה {d.info.wifi_current.level}/4 · {d.info.wifi_current.mbps} Mbps</div>}
      <h4>רשתות ששמורות באנדרואיד בטאבלט ({d.info?.wifi_configured?.length || 0})</h4>
      <p className="muted" style={{ marginTop: -6 }}>הטאבלט מתחבר אליהן לבד כשהן בטווח. ✅ = הסיסמה ידועה ל-Tabletkeff ונשמרת גם בפאנל.</p>
      <div className="tags" style={{ gap: 6, marginBottom: 12 }}>{(d.info?.wifi_configured || []).map(n => <span key={n.ssid} className={n.has_password ? 'g' : ''}>{n.has_password ? '✅' : '📶'} {n.ssid}</span>)}
        {!d.info?.wifi_configured?.length && <span>עוד לא דווח (מתעדכן כל דקה בגרסה החדשה)</span>}</div>
      {d.info?.wifi_in_range?.length > 0 && <><h4>רשתות בטווח עכשיו</h4>
        <div className="tags" style={{ gap: 6, marginBottom: 12 }}>{d.info.wifi_in_range.map(s => <span key={s} style={{ background: '#eef2f6', color: '#1e2b3e' }}>{s}</span>)}</div></>}
      <h4>רשתות עם סיסמה שמורה ב-Tabletkeff ({saved.length})</h4>
      {saved.length ? saved.map((n, i) => <Row key={'s' + i} n={n} k={'s' + i} onDel={() => remove(n.ssid)} />) : <p className="muted">עוד אין.</p>}
      {g?.id && <><h4>רשתות של הקבוצה "{g.name}" ({school.length})</h4>
        {school.length ? school.map((n, i) => <Row key={'g' + i} n={n} k={'g' + i} />) : <p className="muted">עוד אין. אפשר להוסיף בדף הקבוצות.</p>}</>}
    </div>
  )
}


/** Inventory: asset tag, purchase, warranty, and repair tickets */
function AssetTab({ d, load, toast }) {
  const [f, setF] = useState({ asset_tag: d.asset_tag || '', purchased_at: d.purchased_at || '', warranty_until: d.warranty_until || '', asset_notes: d.asset_notes || '' })
  const [tickets, setTickets] = useState([])
  const [nt, setNt] = useState({ kind: 'תקלה', title: '', details: '' })
  const lt = () => sb.from('device_tickets').select('*').eq('device_id', d.id).order('opened_at', { ascending: false }).then(({ data }) => setTickets(data || []))
  useEffect(() => { lt() }, [d.id])
  async function save() {
    const { error } = await sb.from('devices').update({ asset_tag: f.asset_tag || null, purchased_at: f.purchased_at || null, warranty_until: f.warranty_until || null, asset_notes: f.asset_notes || null }).eq('id', d.id)
    toast(error ? error.message : 'נשמר'); load()
  }
  async function add() {
    if (!nt.title.trim()) return
    const { error } = await sb.from('device_tickets').insert({ device_id: d.id, kind: nt.kind, title: nt.title.trim(), details: nt.details || null })
    if (error) return toast(error.message)
    setNt({ kind: 'תקלה', title: '', details: '' }); lt()
  }
  const wl = f.warranty_until ? Math.ceil((new Date(f.warranty_until) - Date.now()) / 864e5) : null
  return <div>
    <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
      <div className="field"><label>מספר נכס / מדבקה</label><input value={f.asset_tag} onChange={e => setF({ ...f, asset_tag: e.target.value })} placeholder="למשל RK-0123" /></div>
      <div className="field"><label>תאריך קנייה</label><input type="date" value={f.purchased_at} onChange={e => setF({ ...f, purchased_at: e.target.value })} /></div>
      <div className="field"><label>אחריות עד {wl != null && <span className={`pill ${wl < 0 ? 'p-closed' : wl < 60 ? 'p-pending' : 'p-open'}`}>{wl < 0 ? 'פגה' : `עוד ${wl} ימים`}</span>}</label><input type="date" value={f.warranty_until} onChange={e => setF({ ...f, warranty_until: e.target.value })} /></div>
    </div>
    <div className="field"><label>הערות</label><input value={f.asset_notes} onChange={e => setF({ ...f, asset_notes: e.target.value })} placeholder="מגן מסך, כיסוי, מיקום בכיתה…" /></div>
    <div className="muted" style={{ fontSize: 13 }}>מספר סידורי: <span dir="ltr">{d.info?.serial || '—'}</span> · {d.info?.brand || d.manufacturer || ''} {d.model || ''}</div>
    <button className="green small" style={{ marginTop: 8 }} onClick={save}>שמירה</button>
    <h3 style={{ marginBottom: 6 }}>🛠️ תקלות ותיקונים</h3>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <select value={nt.kind} onChange={e => setNt({ ...nt, kind: e.target.value })}>{['תקלה', 'מסך שבור', 'סוללה', 'טעינה', 'החלפה', 'תיקון', 'אחר'].map(k => <option key={k}>{k}</option>)}</select>
      <input placeholder="מה קרה?" value={nt.title} onChange={e => setNt({ ...nt, title: e.target.value })} style={{ flex: 1, minWidth: 160 }} onKeyDown={e => e.key === 'Enter' && add()} />
      <button className="small" onClick={add}>+ פתיחה</button>
    </div>
    {tickets.length === 0 ? <p className="muted">אין תקלות רשומות.</p> : <table style={{ marginTop: 8 }}><thead><tr><th>תאריך</th><th>סוג</th><th>תיאור</th><th>מצב</th><th /></tr></thead><tbody>{tickets.map(t => (
      <tr key={t.id}><td>{new Date(t.opened_at).toLocaleDateString('he-IL')}</td><td>{t.kind}</td><td>{t.title}</td>
        <td>{t.status === 'open' ? <span className="pill p-pending">פתוחה</span> : <span className="pill p-open">טופלה {t.closed_at ? new Date(t.closed_at).toLocaleDateString('he-IL') : ''}</span>}</td>
        <td>{t.status === 'open' ? <button className="ghost small" onClick={async () => { await sb.from('device_tickets').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', t.id); lt() }}>✓ טופלה</button> : null}</td></tr>))}</tbody></table>}
  </div>
}

/** Crash reports sent by the tablet */
function CrashTab({ d }) {
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(null)
  useEffect(() => { sb.from('crash_reports').select('*').eq('device_id', d.id).order('at', { ascending: false }).limit(30).then(({ data }) => setList(data || [])) }, [d.id])
  if (!list) return <p className="muted">טוען…</p>
  if (!list.length) return <p className="muted">✅ אין קריסות מהמכשיר הזה (מגרסה 0.1.66 ואילך הטאבלט מדווח עליהן).</p>
  return <div className="tlinks">{list.map(c => (
    <div key={c.id} className="tlink" style={{ display: 'block', cursor: 'pointer' }} onClick={() => setOpen(open === c.id ? null : c.id)}>
      <b>🐞 {new Date(c.at).toLocaleString('he-IL')} · v{c.version}</b>
      <div dir="ltr" style={{ fontSize: 13, textAlign: 'left' }}>{c.message}</div>
      {open === c.id && <pre dir="ltr" style={{ fontSize: 11, whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto', background: '#f3f8fc', padding: 8, borderRadius: 8 }}>{c.stack}</pre>}
    </div>))}</div>
}

/** One tablet: open / closed / by the hours, now or until a time */
function DeviceState({ d, patch }) {
  const pad = n => String(n).padStart(2, '0')
  const [until, setUntil] = useState(() => { const t = new Date(Date.now() + 3600e3); return `${pad(t.getHours())}:${pad(t.getMinutes())}` })
  const untilDate = () => { const [h, m] = until.split(':').map(Number); const t = new Date(); t.setHours(h, m, 0, 0); if (t <= new Date()) t.setDate(t.getDate() + 1); return t.toISOString() }
  const mode = d.manual_state === 'open' ? 'open' : d.manual_state === 'closed' ? 'closed' : 'sched'
  const hhmm = iso => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
  const set = (state, iso, label) => patch({ manual_state: state, manual_until: iso || null }, label)
  return <div style={{ marginBottom: 14 }}>
    <h4 style={{ margin: '0 0 6px' }}>מצב הטאבלט {d.manual_until && mode !== 'sched' ? <span className="muted" style={{ fontWeight: 400 }}>· עד {hhmm(d.manual_until)}</span> : ''}</h4>
    <div className="tri">
      {[['open', '🔓', 'פתוח', 'בלי שעות'], ['closed', '🔒', 'סגור', 'עד שפותחים'], ['sched', '⏰', 'לפי השעות', 'של הקבוצה / הפרופיל']].map(([k, ic, t, sub]) =>
        <button key={k} className={mode === k ? 'on ' + k : ''} onClick={() => set(k === 'sched' ? null : k, null, k === 'open' ? 'force_open' : k === 'closed' ? 'force_close' : 'schedule_auto')}><span>{ic}</span><b>{t}</b><small>{sub}</small></button>)}
    </div>
    <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span className="muted">לזמן קצוב – עד</span><input type="time" value={until} onChange={e => setUntil(e.target.value)} style={{ width: 'auto' }} />
      <button className="green small" onClick={() => set('open', untilDate(), 'force_open')}>🔓 פתיחה עד {until}</button>
      <button className="pink small" onClick={() => set('closed', untilDate(), 'force_close')}>🔒 סגירה עד {until}</button>
      {[30, 60, 120].map(m => <button key={m} className="ghost small" onClick={() => set('open', new Date(Date.now() + m * 60e3).toISOString(), 'force_open')}>🔓 {m < 60 ? m + ' דק׳' : m / 60 + ' שע׳'}</button>)}
    </div>
  </div>
}

// factory reset: an in-page window (not the browser's prompt(), which some browsers block or close silently),
// with a clear message when the confirmation word is wrong and the tablet's connection state up front
export const wipeWord = t => (t || '').replace(/[\u0591-\u05C7\s"'״׳.]/g, '')
function WipeModal({ d, on, close, send }) {
  const [v, setV] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function ok() {
    if (wipeWord(v) !== 'איפוס') { setErr(`כדי לאשר צריך להקליד את המילה איפוס (הוקלד: "${v.trim()}")`); return }
    setBusy(true); const done = await send(); setBusy(false); if (done) close()
  }
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <h2>🧨 איפוס להגדרות יצרן: {d.name}</h2>
        <p>זה מוחק הכול בטאבלט ומוציא אותו מהניהול. אי אפשר לבטל אחרי שהטאבלט קיבל את הפקודה.</p>
        <p className={on ? '' : 'warn'}>{on ? '🟢 הטאבלט מחובר עכשיו, הפקודה תגיע אליו תוך כמה שניות.' : '⚪ הטאבלט לא מחובר כרגע. הפקודה תחכה ותבוצע ברגע שיתחבר.'}</p>
        <div className="field"><label>כדי לאשר, הקלידו: איפוס</label>
          <input value={v} autoFocus onChange={e => { setV(e.target.value); setErr('') }} onKeyDown={e => e.key === 'Enter' && ok()} /></div>
        {err && <p className="warn">{err}</p>}
        <div className="row"><button className="danger" disabled={!v.trim() || busy} onClick={ok}>{busy ? 'שולח…' : 'איפוס הטאבלט'}</button>
          <button className="ghost" onClick={close}>ביטול</button></div>
      </div>
    </div>
  )
}
