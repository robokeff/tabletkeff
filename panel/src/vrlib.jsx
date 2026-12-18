import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'
import { reportError } from './errlog.js'

// ספריית עולמות VR כיף בטאבלטים (18.12, ברוך: "ספריית עולמות של vr keff עם אפשרות צפיה תופיע גם בטאבלטים לקבוצה שאני משייך").
// הדף עצמו נמצא באתר VR כיף (robokeff-vr/lib/) ופותח כל עולם בתצוגת המורה של עורך העולמות: תלת מימד, ו-AR במכשיר שתומך.
// כאן משייכים קבוצות: שיוך = קישור אחד ב-extra_links של הקבוצה, שמופיע במסך הבית של הטאבלטים שלה (merge_links בשרת).
// הקישור עצמו מכניס את robokeff.github.io לרשימה הלבנה של הקבוצה, ולכן אין צורך בדומיין נוסף.

export const VRLIB_URL = 'https://robokeff.github.io/robokeff-vr/lib/'
export const VRLIB_TITLE = 'ספריית עולמות VR כיף'
const VRLIB_ICON = 'https://robokeff.github.io/robokeff-vr/assets/icon-512.png' // PNG: הסוכן לא מציג SVG
const VRKEFF_ADMIN = 'https://robokeff.github.io/robokeff-vr/'
const key = u => String(u || '').trim().replace(/^https?:\/\/(www\.)?/i, '').split(/[?#]/)[0].replace(/\/+$/, '')
export const isVrLib = l => key(l?.url) === key(VRLIB_URL)
const when = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
const errText = e => {
  const m = e?.message || String(e || '')
  if (e?.code === '42501' || /permission|row-level security/i.test(m)) return 'אין הרשאה. צריך להיות מחובר כמנהל.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב.'
  return m || 'משהו השתבש. נסו שוב.'
}

export function VrLib({ groups = [], profiles = [], devices = [], load, toast }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [errs, setErrs] = useState(null)
  const [q, setQ] = useState('')
  const devOf = useCallback(g => devices.filter(d => d.group_id === g.id), [devices])
  const profName = g => profiles.find(p => p.id === g.profile_id)?.name || 'בלי פרופיל'
  const list = useMemo(() => groups.filter(g => !q.trim() || (g.name || '').includes(q.trim()))
    .sort((a, b) => (b.extra_links || []).some(isVrLib) - (a.extra_links || []).some(isVrLib) || (b.is_test ? 1 : 0) - (a.is_test ? 1 : 0) || (a.name || '').localeCompare(b.name || '', 'he')), [groups, q])
  const onCount = groups.filter(g => (g.extra_links || []).some(isVrLib)).length

  const loadErrs = useCallback(async () => {
    const { data, error } = await sb.from('site_errors').select('id,source,area,message,url,device_id,count,last_at')
      .eq('resolved', false).or('url.ilike.*robokeff-vr*,area.ilike."*VR כיף*",message.ilike.*robokeff-vr*').order('last_at', { ascending: false }).limit(20)
    setErrs(error ? [] : data || [])
  }, [])
  useEffect(() => { loadErrs() }, [loadErrs])

  async function setOn(g, on) {
    setBusy(g.id); setErr('')
    try {
      // קוראים את הרשימה העדכנית מהמסד, כדי לא לדרוס קישורים שמורה הוסיף בינתיים
      const { data: cur, error: e1 } = await sb.from('groups').select('extra_links').eq('id', g.id).single()
      if (e1) throw e1
      const links = (cur?.extra_links || []).filter(l => !isVrLib(l))
      if (on) links.push({ title: VRLIB_TITLE, url: VRLIB_URL, icon: VRLIB_ICON, show: true, by: 'vrkeff' })
      const { error: e2 } = await sb.from('groups').update({ extra_links: links }).eq('id', g.id)
      if (e2) throw e2
      await sb.from('audit_log').insert({ action: on ? 'vrlib_assign' : 'vrlib_unassign', details: { group: g.id, name: g.name } }).then(() => {}, () => {})
      const ids = devOf(g).map(d => d.id)
      const sent = !ids.length || !(await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })).error
      toast?.(`${on ? 'הספרייה נוספה' : 'הספרייה הוסרה'} בקבוצה "${g.name}".${ids.length ? sent ? ` ${ids.length} טאבלטים יתעדכנו כשיתחברו.` : ' לא הצלחתי לשלוח רענון לטאבלטים, הם יתעדכנו בסנכרון הבא.' : ''}`)
      await load?.()
    } catch (e) {
      reportError('ספריית VR כיף: שיוך קבוצה', e, { group: g.id, on })
      setErr(`לא הצלחתי ${on ? 'להוסיף' : 'להסיר'} את הספרייה בקבוצה "${g.name}": ${errText(e)}`)
    } finally { setBusy('') }
  }
  async function clearErrs(ids) {
    const { error } = await sb.from('site_errors').update({ resolved: true, resolved_at: new Date().toISOString() }).in('id', ids)
    if (error) setErr('לא הצלחתי לנקות את השגיאות: ' + errText(error)); else { toast?.('השגיאות סומנו כטופלו'); loadErrs() }
  }

  return <div className="card">
    <h2>🥽 ספריית עולמות VR כיף</h2>
    <p className="muted">כל העולמות של הספרייה הכללית ב-VR כיף, עם חיפוש לפי מקצוע וכיתה. נגיעה בעולם פותחת אותו בתצוגה בתלת מימד, כמו בתצוגת המורה בעורך העולמות. הספרייה מופיעה במסך הבית רק בקבוצות שמשויכות כאן.{' '}
      <a href={VRLIB_URL} target="_blank" rel="noopener">פתיחת הספרייה ▸</a></p>
    <p className="muted">📱 מציאות רבודה (AR): הדפדפן של אפליקציית הטאבלט בגרסה 100 לא תומך ב-AR ובמצלמה, ולכן בטאבלטים רואים תלת מימד. AR יתווסף בגרסת האפליקציה הבאה, אחרי אישור Google. בטלפון אנדרואיד עם Chrome ובמשקפת AR כבר עובד.</p>
    {err && <p className="err" role="alert">⚠️ {err} <button className="ghost small" onClick={() => setErr('')}>✕</button></p>}
    <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input placeholder="🔎 חיפוש קבוצה" value={q} onChange={e => setQ(e.target.value)} style={{ minWidth: 200 }} />
      <span className="muted">משויכות: {onCount} מתוך {groups.length} קבוצות</span>
    </div>
    {!groups.length ? <p className="muted">עוד אין קבוצות.</p> :
      <table style={{ marginTop: 12 }}><thead><tr><th>קבוצה</th><th>פרופיל</th><th>טאבלטים</th><th>מצב</th><th></th></tr></thead>
        <tbody>{list.map(g => { const on = (g.extra_links || []).some(isVrLib), n = devOf(g).length
          return <tr key={g.id}>
            <td><b>{g.name}</b>{g.is_test && <> <span className="pill p-pending">🧪 ניסוי</span></>}{g.active === false && <> <span className="pill p-closed">לא פעילה</span></>}</td>
            <td>{profName(g)}</td>
            <td>{n}</td>
            <td>{on ? <span className="pill p-open">✅ מופיעה במסך הבית</span> : <span className="muted">לא משויכת</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{on
              ? <button className="ghost small" disabled={!!busy} onClick={() => confirm(`להסיר את ספריית VR כיף ממסך הבית של "${g.name}"?`) && setOn(g, false)}>{busy === g.id ? 'מסיר…' : '✕ הסרה'}</button>
              : <button className="small" disabled={!!busy} onClick={() => setOn(g, true)}>{busy === g.id ? 'משייך…' : '＋ שיוך'}</button>}</td>
          </tr> })}</tbody></table>}
    <h3 style={{ marginTop: 18 }}>🐞 שגיאות של הספרייה בטאבלטים</h3>
    {errs === null ? <p className="muted">טוען…</p> : !errs.length ? <p className="muted">אין שגיאות פתוחות. שגיאות טעינה בתוך דף הספרייה עצמו נרשמות גם ביומן השגיאות של <a href={VRKEFF_ADMIN} target="_blank" rel="noopener">VR כיף ▸</a></p> : <>
      <table><thead><tr><th>מתי</th><th>מקור</th><th>הודעה</th><th>פעמים</th><th></th></tr></thead>
        <tbody>{errs.map(r => <tr key={r.id}><td>{when(r.last_at)}</td><td>{r.area || r.source}</td><td>{r.message}</td><td>{r.count}</td>
          <td><button className="ghost small" onClick={() => clearErrs([r.id])}>✓ טופל</button></td></tr>)}</tbody></table>
      <button className="ghost small" onClick={() => clearErrs(errs.map(r => r.id))}>✓ ניקוי כל השגיאות ({errs.length})</button></>}
  </div>
}
