import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'

// Store apps a tablet failed to install. The server stops the tablet from trying them again by itself
// (device_store_skips); here the admin sees them and decides: try again, or take the app out of the profile.

const when = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
export function skipReason(s = '') {
  if (s.startsWith('failed: paid')) return '💳 אפליקציה בתשלום – צריך לקנות אותה בחשבון'
  if (s.startsWith('failed: not available')) return '✕ החנות אומרת שהיא לא זמינה למכשיר הזה'
  if (s.startsWith('failed: cancelled')) return '✕ ההתקנה בוטלה בטאבלט (נגעו במסך באמצע)'
  if (s.includes("didn't finish in 20 min")) return '✕ ההורדה התחילה ולא הסתיימה תוך 20 דקות'
  if (s.includes('install button not found')) return '✕ בדף החנות לא נמצא כפתור "התקנה"'
  if (s.includes('pressed install, nothing happened')) return '✕ נלחץ "התקנה" ולא קרה כלום'
  if (s.startsWith('failed: timeout')) return '✕ ההתקנה לא הסתיימה בזמן'
  return '✕ ההתקנה נכשלה'
}
const errText = e => e?.code === '42P01' || e?.message?.includes('device_store_skips')
  ? 'הרשימה עוד לא פעילה בשרת (חסר עדכון למסד הנתונים).'
  : e?.message?.includes('permission') || e?.code === '42501' ? 'אין הרשאה לפעולה הזו. צריך להיות מחובר כמנהל.' : (e?.message || 'משהו השתבש')

export function useStoreSkips(on, deviceId) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    let q = sb.from('device_store_skips').select('*').order('last_at', { ascending: false }).limit(1000)
    if (deviceId) q = q.eq('device_id', deviceId)
    const { data, error } = await q
    if (error) { setErr(errText(error)); setRows([]); return }
    setErr(''); setRows(data || [])
  }, [deviceId])
  useEffect(() => { if (!on) return; load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [on, load])
  return [rows, err, load]
}

export function StoreSkips({ devices = [], groups = [], profiles = [], toast, deviceId, compact }) {
  const [rows, err, reload] = useStoreSkips(true, deviceId)
  const [busy, setBusy] = useState('')
  const dev = useMemo(() => Object.fromEntries(devices.map(d => [d.id, d])), [devices])
  const profileOf = d => profiles.find(p => p.id === groups.find(g => g.id === d?.group_id)?.profile_id)
  const appName = (pkg, d) => profileOf(d)?.apps?.find(a => a.package === pkg)?.name || pkg.split('.').slice(-1)[0]

  async function retry(r) {
    setBusy(r.device_id + r.package)
    const d = dev[r.device_id]
    // the server takes the app off the stop list when this command arrives; the tablet tries it once more
    if (d?.kiosk_state === 'admin') await sb.rpc('send_command', { p_device_ids: [r.device_id], p_type: 'relock', p_payload: {} })
    const { error } = await sb.rpc('send_command', { p_device_ids: [r.device_id], p_type: 'install_play', p_payload: { only: r.package } })
    setBusy('')
    toast?.(error ? `לא נשלח: ${errText(error)}` : `נשלח לטאבלט: ניסיון אחד נוסף להתקין את "${appName(r.package, d)}". אם ייכשל שוב, הוא יחזור לרשימה ולא ינסה לבד`)
    reload()
  }
  async function removeFromProfile(r) {
    const d = dev[r.device_id], p = profileOf(d)
    if (!p) { toast?.('לא נמצא פרופיל לטאבלט הזה'); return }
    const name = appName(r.package, d)
    if (!confirm(`להסיר את "${name}" מהפרופיל "${p.name}"?\nזה יחול על כל הטאבלטים בפרופיל הזה.`)) return
    setBusy(r.device_id + r.package)
    const { error } = await sb.from('profiles').update({ apps: (p.apps || []).filter(a => a.package !== r.package), updated_at: new Date().toISOString() }).eq('id', p.id)
    if (!error) {
      await sb.from('device_store_skips').delete().eq('package', r.package).in('device_id', devices.filter(x => profileOf(x)?.id === p.id).map(x => x.id))
      await sb.from('audit_log').insert({ action: 'app_removed_after_failed_install', details: { profile: p.id, package: r.package } })
    }
    setBusy('')
    toast?.(error ? `לא נשמר: ${errText(error)}` : `"${name}" הוסרה מהפרופיל "${p.name}"`)
    reload()
  }
  if (rows === null) return compact ? null : <div className="card muted">טוען…</div>
  if (err) return compact ? null : <div className="card warn-text">{err}</div>
  if (!rows.length) return compact ? null : <div className="card"><b>✓ אין אפליקציות שנכשלו בהתקנה.</b><div className="muted">כשהתקנה מהחנות נכשלת בטאבלט, היא תופיע כאן והטאבלט לא ינסה אותה שוב לבד.</div></div>

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>⚠️ אפליקציות שלא הותקנו ({rows.length})</h3>
      <div className="muted" style={{ marginBottom: 8 }}>הטאבלט לא מנסה להתקין אותן שוב לבד. אפשר לנסות שוב פעם אחת, או להסיר אותן מהפרופיל.</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {rows.map(r => {
          const d = dev[r.device_id]
          const k = r.device_id + r.package
          return <div key={k} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderBottom: '1px solid #eee', paddingBottom: 6 }}>
            <div style={{ flex: '1 1 240px' }}>
              <b>{appName(r.package, d)}</b>{!deviceId && <> · {d?.name || 'טאבלט'}</>}
              <div style={{ fontSize: 13 }}>{skipReason(r.status)}</div>
              <div className="muted" style={{ fontSize: 12 }}>{r.fails > 1 ? `נכשלה ${r.fails} פעמים · ` : ''}לאחרונה {when(r.last_at)} · <span dir="ltr">{r.package}</span></div>
            </div>
            <button disabled={busy === k || !d} onClick={() => retry(r)}>🔄 לנסות שוב</button>
            <button className="danger" disabled={busy === k || !d} onClick={() => removeFromProfile(r)}>🗑 הסרה מהפרופיל</button>
          </div>
        })}
      </div>
    </div>
  )
}
