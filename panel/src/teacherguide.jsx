import React, { useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'

const GUIDE = 'https://robokeff.github.io/tabletkeff/guide.html'

// base64url of the UTF-8 payload, carried after # so it never reaches any server
function b64url(s) {
  const bytes = new TextEncoder().encode(s); let bin = ''
  bytes.forEach(b => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const digits = p => String(p || '').replace(/\D/g, '')
const waPhone = p => { const d = digits(p); return d.startsWith('0') ? '972' + d.slice(1) : d }

/** Teacher install guide: preview, link, PDF, and sending by WhatsApp through the system. */
export function TeacherGuide({ payload, hasWifi, groups = [], toast }) {
  const [withQr, setWithQr] = useState(true)
  const [gid, setGid] = useState('')
  const [teachers, setTeachers] = useState([])
  const [picked, setPicked] = useState({})
  const [manual, setManual] = useState('')
  const [text, setText] = useState('')
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState([])

  const link = useMemo(() => withQr && payload ? `${GUIDE}#q=${b64url(payload)}` : GUIDE, [withQr, payload])
  const group = groups.find(g => g.id === gid)
  const defText = `שלום! 👋\nמצורף מדריך קצר להכנת הטאבלטים${group ? ` של ${group.name}` : ''} עם Tabletkeff (כ-10 דקות לטאבלט), כולל הדמיה וקוד ה-QR לסריקה:\n${link}\n\nכשהטאבלט מראה "ממתין לשיוך", כתבו לי ואחבר אותו לבית הספר.\nתודה!`
  useEffect(() => { if (!edited) setText(defText) }, [defText, edited])

  const loadLog = () => sb.from('wa_outbox').select('id,to_phone,status,error,created_at').eq('kind', 'guide').order('id', { ascending: false }).limit(15)
    .then(({ data }) => setLog(data || []))
  useEffect(() => { loadLog() }, [])
  useEffect(() => {
    setPicked({}); setTeachers([])
    if (!gid) return
    sb.from('teachers').select('id,name,phone,role,active').eq('group_id', gid).order('name').then(({ data, error }) => {
      if (error) return toast?.('לא הצלחנו לטעון את המורים: ' + error.message)
      setTeachers(data || [])
    })
  }, [gid])

  const targets = [
    ...teachers.filter(t => picked[t.id] && t.phone).map(t => ({ name: t.name, phone: t.phone })),
    ...manual.split(/[,\n]/).map(s => s.trim()).filter(s => digits(s).length >= 9).map(p => ({ name: p, phone: p })),
  ]

  async function send() {
    if (!targets.length) return toast?.('בחרו מורה עם טלפון או כתבו מספר')
    if (!text.includes('guide.html')) return toast?.('הקישור למדריך נמחק מההודעה. החזירו אותו או לחצו "איפוס הנוסח".')
    if (!confirm(`לשלוח את המדריך בוואטסאפ ל-${targets.length} נמענים?\n\n${targets.map(t => `• ${t.name}${t.name !== t.phone ? ` (${t.phone})` : ''}`).join('\n')}`)) return
    setBusy(true)
    let ok = 0; const bad = []
    for (const t of targets) {
      const { error } = await sb.rpc('wa_send', { p_phone: t.phone, p_text: text, p_kind: 'guide' })
      if (error) bad.push(`${t.name}: ${error.message}`); else ok++
    }
    setBusy(false)
    toast?.(bad.length ? `נכנסו לתור ${ok}. לא נשלח: ${bad.join(' · ')}` : `נכנס לתור לשליחה ל-${ok} נמענים ✓`)
    for (const ms of [3000, 15000, 45000]) setTimeout(loadLog, ms)
  }

  const st = { sent: '✅ נשלח', failed: '❌ נכשל', sending: '⏳ נשלח עכשיו', pending: '🕓 בתור', skipped: '⏭ דולג' }
  return <div className="card" style={{ gridColumn: '1 / -1' }}>
    <h2 style={{ marginTop: 0 }}>📘 מדריך התקנה למורים</h2>
    <p className="muted">דף הסבר מאויר עם הדמיה מונפשת של כל השלבים: איפוס, 6 הקשות, סריקה, אישורי גוגל, שיוך, נגישות, חשבון גוגל והתקנת האפליקציות. אפשר לשלוח קישור, להדפיס או לשמור כ-PDF.</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button className="green" onClick={() => window.open(link, '_blank', 'noopener')}>👁 תצוגה מקדימה</button>
      <button onClick={() => navigator.clipboard.writeText(link).then(() => toast?.('הקישור הועתק ✓'), () => toast?.('ההעתקה נכשלה. סמנו והעתיקו ידנית.'))}>📋 העתקת קישור</button>
      <button className="ghost" onClick={() => window.open(`${GUIDE}?print=1${withQr && payload ? `#q=${b64url(payload)}` : ''}`, '_blank', 'noopener')}>📄 PDF / הדפסה</button>
    </div>
    <label className="row" style={{ gap: 6, marginTop: 10 }}><input type="checkbox" style={{ width: 'auto' }} checked={withQr} disabled={!payload} onChange={e => setWithQr(e.target.checked)} />
      לצרף את קוד ה-QR לדף (המורה סורקת ישירות מהמדריך)</label>
    {withQr && <p className="note" style={{ fontSize: 13 }}>🔒 הקישור מכיל את קוד ההרשמה שלכם{hasWifi ? ' ואת סיסמת הוויי-פיי שבקוד' : ''}. שלחו אותו רק למורים של בית הספר. בלי הסימון, המדריך נשלח בלי קוד ושולחים את הקוד בנפרד.</p>}
    <p className="muted" style={{ fontSize: 13 }}>בהדפסה ל-PDF ההדמיה המונפשת לא נכללת, רק השלבים{withQr ? ' וקוד ה-QR' : ''}.</p>

    <h3>💬 שליחה בוואטסאפ דרך המערכת</h3>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <select value={gid} onChange={e => setGid(e.target.value)}>
        <option value="">בחירת בית ספר / קבוצה…</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <input placeholder="או טלפונים ידניים (מופרדים בפסיק)" value={manual} onChange={e => setManual(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
    </div>
    {gid && (teachers.length ? <div style={{ margin: '8px 0', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
      {teachers.map(t => <label key={t.id} className="row" style={{ gap: 4, opacity: t.phone ? 1 : .5 }} title={t.phone ? t.phone : 'אין טלפון: מוסיפים ב"👩‍🏫 ניהול מורים"'}>
        <input type="checkbox" style={{ width: 'auto' }} disabled={!t.phone} checked={!!picked[t.id]} onChange={e => setPicked({ ...picked, [t.id]: e.target.checked })} />
        {t.name}{t.role === 'coordinator' ? ' (רכז/ת)' : ''}{!t.phone && ' · אין טלפון'}</label>)}
    </div> : <p className="muted">אין מורים בקבוצה הזו. מוסיפים אותם ב"👩‍🏫 ניהול מורים" בעמוד הקבוצה, או כותבים טלפון ידנית.</p>)}
    <textarea rows={7} value={text} onChange={e => { setText(e.target.value); setEdited(true) }} style={{ width: '100%', marginTop: 6 }} />
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      <button className="green" disabled={busy || !targets.length} onClick={send}>{busy ? 'שולח…' : `📤 שליחה ל-${targets.length} נמענים`}</button>
      {targets.length === 1 && <button className="ghost" onClick={() => window.open(`https://wa.me/${waPhone(targets[0].phone)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')}>פתיחה בוואטסאפ שלי</button>}
      {edited && <button className="ghost small" onClick={() => setEdited(false)}>↺ איפוס הנוסח</button>}
    </div>

    <h3>היסטוריית שליחות של המדריך</h3>
    {log.length ? <table><thead><tr><th>מתי</th><th>טלפון</th><th>מצב</th></tr></thead><tbody>
      {log.map(r => <tr key={r.id}><td className="muted">{new Date(r.created_at).toLocaleString('he-IL')}</td><td dir="ltr">{r.to_phone}</td>
        <td>{st[r.status] || r.status}{r.error ? <span className="muted"> · {r.error}</span> : ''}</td></tr>)}
    </tbody></table> : <p className="muted">עוד לא נשלח מדריך.</p>}
  </div>
}
