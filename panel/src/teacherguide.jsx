import React, { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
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


// ---------- install card: one picture with the QR, the install email and its password ----------
// The password is typed here for this card only: it is never saved (not in the database, the send history or the browser).
function wrapLines(ctx, text, max) {
  const out = []; let line = ''
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > max && line) { out.push(line); line = w } else line = t }
  if (line) out.push(line); return out
}
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src })

async function drawCard({ payload, email, password, school }) {
  const W = 1080, H = 1560, c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d'); x.direction = 'rtl'; x.textAlign = 'center'
  const F = (w, size) => `${w} ${size}px Rubik, Arial, sans-serif`
  try { await document.fonts?.load(F(800, 40)) } catch {}
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H)
  x.fillStyle = '#1e2b3e'; x.fillRect(0, 0, W, 190)
  try { const logo = await loadImg(import.meta.env.BASE_URL + 'logo.png'); const h = 130, w = logo.width * h / logo.height; x.drawImage(logo, W - w - 40, 30, w, h) } catch {}
  x.fillStyle = '#fff'; x.textAlign = 'right'; x.font = F(800, 58); x.fillText('כרטיס התקנת טאבלט', W - 230, 98)
  x.font = F(400, 34); x.fillStyle = '#9fd8f5'; x.fillText(school ? `Tabletkeff · ${school}` : 'Tabletkeff · רובוכיף', W - 230, 150)
  x.textAlign = 'center'
  const qr = await loadImg(await QRCode.toDataURL(payload, { width: 640, margin: 3, errorCorrectionLevel: 'L' }))
  x.drawImage(qr, (W - 640) / 2, 220, 640, 640)
  x.fillStyle = '#1e2b3e'; x.font = F(600, 34); x.fillText('📷 סורקים את הקוד אחרי 6 הקשות במסך הפתיחה', W / 2, 905)
  const box = (y, label, value) => {
    x.fillStyle = '#eef5fb'; x.beginPath(); x.roundRect(70, y, W - 140, 150, 26); x.fill()
    x.fillStyle = '#6b7a8f'; x.font = F(400, 30); x.fillText(label, W / 2, y + 48)
    x.fillStyle = '#1e2b3e'; x.font = F(800, 50); x.direction = 'ltr'; x.fillText(value, W / 2, y + 115); x.direction = 'rtl'
  }
  box(950, 'אימייל Google להתקנה', email)
  box(1125, 'סיסמה', password)
  x.fillStyle = '#1e2b3e'; x.font = F(400, 30)
  const steps = 'איפוס ← 6 הקשות ← סריקה ← אישור ← מחכים לשיוך ← מדליקים את Tabletkeff בנגישות ← מקלידים את הסיסמה בחלון של Google'
  wrapLines(x, steps, W - 160).forEach((l, i) => x.fillText(l, W / 2, 1335 + i * 42))
  x.fillStyle = '#d85984'; x.font = F(600, 28); x.fillText('🔒 הכרטיס אישי לבית הספר. לא מעבירים אותו הלאה.', W / 2, 1450)
  x.fillStyle = '#5ab9e9'; x.font = F(400, 26); x.direction = 'ltr'; x.fillText('המדריך המלא: robokeff.github.io/tabletkeff/guide.html', W / 2, 1505)
  return c
}

function InstallCard({ payload, groups, toast, email, setEmail, message, phone }) {
  const [accounts, setAccounts] = useState([])
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [gid, setGid] = useState('')
  const [url, setUrl] = useState('')
  const blobRef = useRef(null)
  useEffect(() => {
    sb.from('google_accounts').select('id,email,active').eq('active', true).order('created_at').then(({ data, error }) => {
      if (error) return toast?.('לא הצלחנו לטעון את חשבונות Google: ' + error.message)
      setAccounts(data || []); if (data?.length === 1) setEmail(data[0].email)
    })
  }, [])
  // forget the picture (which holds the password) whenever anything changes or the page is left
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => { setUrl(''); blobRef.current = null }, [email, password, gid, payload])
  const school = groups.find(g => g.id === gid)?.name
  const ready = payload && email && password

  async function make() {
    if (!payload) return toast?.('קוד ה-QR עוד נטען. נסו שוב בעוד רגע.')
    if (!email) return toast?.('בחרו את אימייל ההתקנה')
    if (!password) return toast?.('הקלידו את הסיסמה של אימייל ההתקנה')
    try {
      const c = await drawCard({ payload, email, password, school })
      const blob = await new Promise(r => c.toBlob(r, 'image/png'))
      blobRef.current = blob; setUrl(URL.createObjectURL(blob))
      return blob
    } catch (e) { toast?.('לא הצלחנו ליצור את הכרטיס: ' + (e?.message || e)) }
  }
  // "new joiner": the guide message and the card picture go out together, in one WhatsApp message
  async function newJoiner() {
    const blob = blobRef.current || await make()
    if (!blob) return
    if (!message?.includes('guide.html')) return toast?.('הקישור למדריך חסר בנוסח ההודעה למטה. לחצו "איפוס הנוסח" ונסו שוב.')
    const file = new File([blob], fname(), { type: 'image/png' })
    if (navigator.canShare?.({ files: [file], text: message })) {
      try { await navigator.share({ files: [file], text: message }) ; toast?.('בחרו את המורה בוואטסאפ ושלחו. התמונה והמדריך יוצאים יחד.') }
      catch (e) { if (e?.name !== 'AbortError') toast?.('השיתוף נכשל: ' + e.message) }
      return
    }
    // computer: put the picture on the clipboard and open the chat with the guide text ready
    let copied = false
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copied = true } catch {}
    const to = phone ? waPhone(phone) : ''
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(message)}`, '_blank', 'noopener')
    toast?.(copied ? 'נפתח וואטסאפ עם המדריך. מדביקים את התמונה (Ctrl+V) ושולחים, והכול יוצא בהודעה אחת.' : 'נפתח וואטסאפ עם המדריך. הדפדפן לא העתיק את התמונה, אז מורידים אותה (⬇) ומצרפים.')
  }
  const fname = () => `כרטיס-התקנה${school ? '-' + school : ''}.png`
  function download() { const a = document.createElement('a'); a.href = url; a.download = fname(); a.click() }
  async function share() {
    const file = new File([blobRef.current], fname(), { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'כרטיס התקנת טאבלט' }) } catch (e) { if (e?.name !== 'AbortError') toast?.('השיתוף נכשל: ' + e.message) }
    } else toast?.('בדפדפן הזה אין שיתוף ישיר. הורידו את התמונה או העתיקו אותה, ושלחו בוואטסאפ.')
  }
  async function copy() {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobRef.current })]); toast?.('התמונה הועתקה. מדביקים בצ׳אט בוואטסאפ (Ctrl+V).') }
    catch { toast?.('הדפדפן לא מאפשר להעתיק תמונה. הורידו אותה ושלחו מהקובץ.') }
  }
  function pdf() {
    const w = window.open('', '_blank')
    if (!w) return toast?.('הדפדפן חסם חלון חדש. אפשרו חלונות קופצים לאתר ונסו שוב.')
    w.document.write(`<!doctype html><html dir="rtl"><head><title>כרטיס התקנה</title><style>@page{margin:10mm}body{margin:0;text-align:center}img{max-width:100%;max-height:96vh}</style></head><body><img src="${url}" onload="setTimeout(()=>print(),300)"></body></html>`)
    w.document.close()
  }

  return <div className="note" style={{ marginTop: 14 }}>
    <b>🎫 כרטיס התקנה למורה: תמונה אחת עם הברקוד, אימייל ההתקנה והסיסמה</b>
    <p className="muted" style={{ fontSize: 13, margin: '4px 0 8px' }}>הסיסמה משמשת רק ליצירת התמונה כאן בדפדפן. היא לא נשמרת במערכת, לא בהיסטוריה ולא בקישור למדריך.</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <select value={email} onChange={e => setEmail(e.target.value)}>
        <option value="">אימייל ההתקנה…</option>
        {accounts.map(a => <option key={a.id} value={a.email}>{a.email}</option>)}
      </select>
      <input type={show ? 'text' : 'password'} autoComplete="new-password" name="tk-card-pass" placeholder="הסיסמה של האימייל" value={password} onChange={e => setPassword(e.target.value)} style={{ minWidth: 180 }} />
      <button className="ghost small" onClick={() => setShow(!show)}>{show ? '🙈 הסתרה' : '👁 הצגה'}</button>
      <select value={gid} onChange={e => setGid(e.target.value)}>
        <option value="">בית ספר על הכרטיס (לא חובה)</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <button className="ghost" disabled={!ready} onClick={make}>🎫 יצירת הכרטיס</button>
    </div>
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
      <button className="green" disabled={!ready} onClick={newJoiner}>👋 מצטרף חדש: שליחת המדריך + כרטיס ההתקנה</button>
      <span className="muted" style={{ fontSize: 12 }}>{phone ? `נשלח ל-${phone}` : 'בוחרים את המורה בוואטסאפ'} · הנוסח לקוח מההודעה למטה</span>
    </div>
    {!accounts.length && <p className="muted" style={{ fontSize: 13 }}>אין חשבונות Google פעילים. מוסיפים אותם בלשונית חשבונות Google.</p>}
    {url && <div style={{ marginTop: 10, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <img src={url} alt="כרטיס התקנה" style={{ width: 240, borderRadius: 12, border: '1px solid #e3eaf2' }} />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', flexDirection: 'column', alignItems: 'stretch' }}>
        <button onClick={share}>📤 שיתוף לוואטסאפ (בטלפון)</button>
        <button onClick={copy}>📋 העתקת התמונה (לוואטסאפ ווב)</button>
        <button className="ghost" onClick={download}>⬇ הורדת תמונה</button>
        <button className="ghost" onClick={pdf}>📄 PDF / הדפסה</button>
        <button className="ghost small" onClick={() => { setPassword(''); setUrl('') }}>🧹 ניקוי הסיסמה והכרטיס</button>
      </div>
    </div>}
    <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>שליחה דרך המערכת שולחת רק טקסט (המדריך והאימייל), כי וואטסאפ של המערכת לא שולח תמונות, ושם כל הודעה נשמרת בהיסטוריה. לכן "מצטרף חדש" שולח את המדריך והכרטיס יחד מהוואטסאפ שלכם: בטלפון בשיתוף ישיר, ובמחשב בוואטסאפ ווב עם הדבקת התמונה.</p>
  </div>
}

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
  const [email, setEmail] = useState('')   // install email (the password is never kept here)

  const link = useMemo(() => withQr && payload ? `${GUIDE}#q=${b64url(payload)}` : GUIDE, [withQr, payload])
  const group = groups.find(g => g.id === gid)
  const defText = `שלום! 👋\nמצורף מדריך קצר להכנת הטאבלטים${group ? ` של ${group.name}` : ''} עם Tabletkeff (כ-10 דקות לטאבלט), כולל הדמיה וקוד ה-QR לסריקה:\n${link}\n\nכרטיס ההתקנה, עם הברקוד, אימייל ההתקנה והסיסמה, מגיע כתמונה.${email ? `\nאימייל ההתקנה: ${email}` : ''}\nכשהטאבלט מראה "ממתין לשיוך", כתבו לי ואחבר אותו לבית הספר.\nתודה!`
  useEffect(() => { if (!edited) setText(defText) }, [defText, edited])

  const loadLog = () => sb.from('wa_outbox').select('id,to_phone,text,status,error,created_at').eq('kind', 'guide').order('id', { ascending: false }).limit(15)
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
    <InstallCard payload={payload} groups={groups} toast={toast} email={email} setEmail={setEmail} message={text} phone={targets.length === 1 ? targets[0].phone : ''} />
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
    {log.length ? <table><thead><tr><th>מתי</th><th>טלפון</th><th>אימייל התקנה</th><th>מצב</th></tr></thead><tbody>
      {log.map(r => <tr key={r.id}><td className="muted">{new Date(r.created_at).toLocaleString('he-IL')}</td><td dir="ltr">{r.to_phone}</td><td dir="ltr" className="muted">{(r.text || '').match(/אימייל ההתקנה: (\S+)/)?.[1] || '—'}</td>
        <td>{st[r.status] || r.status}{r.error ? <span className="muted"> · {r.error}</span> : ''}</td></tr>)}
    </tbody></table> : <p className="muted">עוד לא נשלח מדריך.</p>}
  </div>
}
