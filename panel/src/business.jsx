import React, { useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'

const fmtDate = d => d ? new Date(d).toLocaleDateString('he-IL') : '—'
const daysLeft = d => d ? Math.ceil((new Date(d + 'T23:59:59') - Date.now()) / 864e5) : null
const ago = t => { if (!t) return 'אף פעם'; const m = (Date.now() - new Date(t)) / 6e4; return m < 2 ? 'עכשיו' : m < 60 ? `לפני ${Math.round(m)} דק'` : m < 1440 ? `לפני ${Math.round(m / 60)} שע'` : `לפני ${Math.round(m / 1440)} ימים` }
const monthStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return monthStr(d) }

/** contracts that end soon (or already ended) – used by the alerts badge */
export function contractAlerts(contracts = []) {
  return contracts.filter(c => { const n = daysLeft(c.end_date); return n != null && n <= (c.remind_days ?? 30) })
}

// Hebrew school years: תשפ"ז = Sep 2026 – Aug 2027
const HEB_YEARS = { 2026: 'תשפ״ז', 2027: 'תשפ״ח', 2028: 'תשפ״ט', 2029: 'תש״צ', 2030: 'תשצ״א' }
function periodPresets() {
  const now = new Date(); const y0 = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1
  const iso = d => d.toISOString().slice(0, 10)
  const today = iso(now), addM = m => { const d = new Date(now); d.setMonth(d.getMonth() + m); d.setDate(d.getDate() - 1); return iso(d) }
  const out = []
  for (let k = 0; k < 3; k++) { const y = y0 + k; out.push({ t: `שנת לימודים ${HEB_YEARS[y] || y + '/' + (y + 1)}`, s: `${y}-09-01`, e: `${y + 1}-08-31` }) }
  out.push({ t: `3 שנים (${HEB_YEARS[y0] || y0}–${HEB_YEARS[y0 + 2] || y0 + 2})`, s: `${y0}-09-01`, e: `${y0 + 3}-08-31` })
  out.push({ t: 'שנה מהיום', s: today, e: addM(12) }, { t: 'חצי שנה', s: today, e: addM(6) }, { t: 'חודש', s: today, e: addM(1) })
  return out
}
const ACTIONS = [['block', '🔒 חסימת הטאבלטים', 'בסיום החוזה הטאבלטים של הקבוצה מציגים חלון "המנוי הסתיים – נא להסדיר תשלום"'], ['warn', '🔔 תזכורת בלבד', 'הטאבלטים ממשיכים לעבוד, ופעם ביום קופצת תזכורת'], ['none', '— בלי פעולה', 'רק התראה אצלך בפאנל']]

function SubPreview({ text, phone }) {
  return <div className="subprev">
    <img src="/tabletkeff/logo.png" alt="" />
    <b>🔒 המנוי של בית הספר הסתיים</b>
    <p>{text || 'כדי להמשיך ליהנות מעמדת הטאבלטים, מהתכנים ומערוץ הסרטונים – נא לחדש את המנוי.'}</p>
    <span className="pay">💳 נא להסדיר את התשלום מול רובוכיף</span>
    <span className="ph">📞 {phone || '054-9985605'}</span>
    <small>✨ אחרי החידוש הטאבלטים נפתחים מחדש לבד</small>
  </div>
}

export function BillingBox({ settings, load, toast }) {
  const [t, setT] = useState(settings?.billing_text || '')
  const [ph, setPh] = useState(settings?.billing_phone || '054-9985605')
  const [open, setOpen] = useState(false)
  async function save() {
    const { error } = await sb.from('settings_global').update({ billing_text: t.trim() || null, billing_phone: ph.trim() || null }).eq('id', 1)
    toast(error ? error.message : 'נשמר'); load()
  }
  return <div className="card">
    <div className="row"><h3 style={{ margin: 0, flex: 1 }}>💳 חלון "המנוי הסתיים" בטאבלט</h3><button className="ghost small" onClick={() => setOpen(!open)}>{open ? 'סגירה' : 'עריכה ותצוגה'}</button></div>
    {open && <div className="billing">
      <div>
        <div className="field"><label>הנוסח</label><textarea rows="3" value={t} onChange={e => setT(e.target.value)} placeholder="כדי להמשיך ליהנות מעמדת הטאבלטים, מהתכנים ומערוץ הסרטונים – נא לחדש את המנוי." /></div>
        <div className="field"><label>טלפון לתשלום</label><input dir="ltr" value={ph} onChange={e => setPh(e.target.value)} /></div>
        <button className="green" onClick={save}>שמירה</button>
      </div>
      <SubPreview text={t} phone={ph} />
    </div>}
  </div>
}

// ======================= Contracts & licenses =======================
export function Contracts({ contracts = [], groups = [], devices = [], settings, load, toast }) {
  const [edit, setEdit] = useState(null)
  const [q, setQ] = useState('')
  const gName = id => groups.find(g => g.id === id)?.name || '—'
  const list = contracts.filter(c => !q || `${c.name} ${gName(c.group_id)} ${c.notes || ''}`.includes(q))
    .sort((a, b) => (a.end_date || '9999') .localeCompare(b.end_date || '9999'))
  const soon = contractAlerts(contracts)
  const total = contracts.filter(c => (daysLeft(c.end_date) ?? 1) >= 0).reduce((n, c) => n + (+c.price || 0), 0)
  async function save() {
    if (!edit.name?.trim()) return toast('צריך שם לחוזה')
    const row = { name: edit.name.trim(), group_id: edit.group_id || null, start_date: edit.start_date || null, end_date: edit.end_date || null,
      tablets: edit.tablets === '' || edit.tablets == null ? null : +edit.tablets, price: edit.price === '' || edit.price == null ? null : +edit.price,
      notes: edit.notes || null, remind_days: +edit.remind_days || 30, expire_action: edit.expire_action || 'block', grace_days: +edit.grace_days || 0 }
    const { error } = edit.id ? await sb.from('contracts').update(row).eq('id', edit.id) : await sb.from('contracts').insert(row)
    if (error) return toast(error.message)
    setEdit(null); toast('נשמר'); load()
  }
  async function del(c) {
    if (!confirm(`למחוק את החוזה "${c.name}"?`)) return
    await sb.from('contracts').delete().eq('id', c.id); load()
  }
  const status = c => {
    const n = daysLeft(c.end_date)
    if (n == null) return <span className="pill">ללא תאריך סיום</span>
    if (n < 0) return <span className="pill p-closed">הסתיים לפני {-n} ימים</span>
    if (n <= (c.remind_days ?? 30)) return <span className="pill p-pending">מסתיים בעוד {n} ימים</span>
    return <span className="pill p-open">פעיל · עוד {n} ימים</span>
  }
  return (
    <>
      <div className="card">
        <div className="toolbar">
          <h2 style={{ margin: 0 }}>📑 חוזים ורישיונות</h2>
          <div className="spacer" />
          <input className="search" placeholder="חיפוש חוזה או בית ספר…" value={q} onChange={e => setQ(e.target.value)} />
          <button className="green" onClick={() => setEdit({ name: '', remind_days: 30, expire_action: 'block', grace_days: 7 })}>+ חוזה חדש</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>לכל בית ספר: תקופה, מספר טאבלטים ומחיר. לפני שחוזה מסתיים מופיעה התראה בפאנל, וכשהוא מסתיים – הטאבלטים של הקבוצה מציגים חלון "המנוי הסתיים".</p>
      </div>
      <BillingBox settings={settings} load={load} toast={toast} />
      <div className="stats">
        <div className="stat" style={{ background: 'var(--navy)' }}>חוזים<b>{contracts.length}</b></div>
        <div className="stat" style={{ background: 'var(--pink)' }}>מסתיימים בקרוב<b>{soon.length}</b></div>
        <div className="stat" style={{ background: 'var(--green)' }}>טאבלטים בחוזים פעילים<b>{contracts.filter(c => (daysLeft(c.end_date) ?? 1) >= 0).reduce((n, c) => n + (+c.tablets || 0), 0)}</b></div>
        <div className="stat" style={{ background: 'var(--blue)' }}>היקף חוזים פעילים<b>₪{total.toLocaleString('he-IL')}</b></div>
      </div>
      <div className="card">
        {list.length === 0 ? <p className="muted">עוד אין חוזים. הוסיפו את הראשון.</p> :
          <table><thead><tr><th>חוזה</th><th>בית ספר</th><th>תקופה</th><th>טאבלטים</th><th>מחיר</th><th>מצב</th><th /></tr></thead>
            <tbody>{list.map(c => {
              const inGroup = c.group_id ? devices.filter(d => d.group_id === c.group_id).length : null
              return <tr key={c.id}>
                <td><b>{c.name}</b>{c.notes && <div className="muted" style={{ fontSize: 12 }}>{c.notes}</div>}</td>
                <td>{gName(c.group_id)}</td>
                <td>{fmtDate(c.start_date)} – {fmtDate(c.end_date)}</td>
                <td>{c.tablets ?? '—'}{inGroup != null && c.tablets != null && inGroup !== c.tablets && <div className="muted" style={{ fontSize: 12 }}>רשומים בפועל: {inGroup}</div>}</td>
                <td>{c.price != null ? `₪${(+c.price).toLocaleString('he-IL')}` : '—'}</td>
                <td>{status(c)}<div className="muted" style={{ fontSize: 12 }}>{c.group_id ? ACTIONS.find(a => a[0] === (c.expire_action || 'block'))?.[1] : 'לא מקושר לקבוצה'}</div></td>
                <td style={{ whiteSpace: 'nowrap' }}><button className="ghost small" onClick={() => setEdit({ ...c })}>✏️</button> <button className="ghost small" onClick={() => del(c)}>🗑</button></td>
              </tr>
            })}</tbody></table>}
      </div>
      {edit && <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <h2 style={{ marginTop: 0 }}>{edit.id ? 'עריכת חוזה' : 'חוזה חדש'}</h2>
        <div className="field"><label>שם החוזה</label><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="למשל: עמדת טאבלטים – שנת תשפ״ז" autoFocus /></div>
        <div className="field"><label>בית ספר (קבוצה)</label><select value={edit.group_id || ''} onChange={e => setEdit({ ...edit, group_id: e.target.value })}>
          <option value="">— בלי קבוצה —</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
        <div className="field"><label>תקופה מהירה</label><div className="tpick" style={{ marginTop: 0 }}>{periodPresets().map(x =>
          <button key={x.t} type="button" className={edit.start_date === x.s && edit.end_date === x.e ? 'on' : ''} onClick={() => setEdit({ ...edit, start_date: x.s, end_date: x.e, name: edit.name || `${groups.find(g => g.id === edit.group_id)?.name || 'עמדת טאבלטים'} – ${x.t}` })}>{x.t}</button>)}</div></div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>תחילה</label><input type="date" value={edit.start_date || ''} onChange={e => setEdit({ ...edit, start_date: e.target.value })} /></div>
          <div className="field"><label>סיום</label><input type="date" value={edit.end_date || ''} onChange={e => setEdit({ ...edit, end_date: e.target.value })} /></div>
          <div className="field"><label>תזכורת לפני (ימים)</label><input type="number" value={edit.remind_days ?? 30} onChange={e => setEdit({ ...edit, remind_days: e.target.value })} style={{ width: 90 }} /></div>
        </div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field"><label>מספר טאבלטים</label><input type="number" value={edit.tablets ?? ''} onChange={e => setEdit({ ...edit, tablets: e.target.value })} style={{ width: 110 }} /></div>
          <div className="field"><label>מחיר (₪)</label><input type="number" value={edit.price ?? ''} onChange={e => setEdit({ ...edit, price: e.target.value })} style={{ width: 130 }} /></div>
        </div>
        <div className="field"><label>כשהחוזה מסתיים</label><div className="cf-opts">{ACTIONS.map(([k, t, d]) =>
          <label key={k} className={`cf-opt ${(edit.expire_action || 'block') === k ? 'on' : ''}`}><input type="radio" checked={(edit.expire_action || 'block') === k} onChange={() => setEdit({ ...edit, expire_action: k })} /><b>{t}</b><span className="muted">{d}</span></label>)}</div>
          {!edit.group_id && <span className="muted" style={{ fontSize: 13 }}>⚠️ כדי שהחוזה ישלוט בטאבלטים, בחרו למעלה את הקבוצה.</span>}</div>
        {(edit.expire_action || 'block') !== 'none' && <div className="field"><label>ימי חסד אחרי הסיום</label><input type="number" min="0" value={edit.grace_days ?? 0} onChange={e => setEdit({ ...edit, grace_days: e.target.value })} style={{ width: 90 }} /></div>}
        <div className="field"><label>הערות</label><textarea rows="2" value={edit.notes || ''} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></div>
        <div className="row"><button className="green" onClick={save}>שמירה</button><button className="ghost" onClick={() => setEdit(null)}>ביטול</button></div>
      </div></div>}
    </>
  )
}

// ======================= Monthly report (printable) =======================
export function openMonthReport(r) {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const [y, m] = r.month.split('-')
  const max = Math.max(1, ...r.by_day.map(x => x.opens))
  const hmax = Math.max(1, ...r.by_hour.map(x => x.opens))
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>דוח חודשי – ${esc(r.group?.name)} – ${m}/${y}</title>
<style>body{font-family:Rubik,Arial,sans-serif;color:#1e2b3e;margin:28px;max-width:900px}h1{margin:0;font-size:26px}h2{font-size:18px;margin:26px 0 8px;border-bottom:2px solid #5ab9e9;padding-bottom:4px}
.top{display:flex;align-items:center;gap:16px}.top img{height:56px}.muted{color:#6b7a90}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}
.k div{background:#f3f8fc;border-radius:12px;padding:12px;text-align:center}.k b{display:block;font-size:26px;color:#1B7DE1}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:6px 8px;border-bottom:1px solid #e3eaf2;text-align:right}th{background:#f3f8fc}
.bars{display:flex;align-items:flex-end;gap:3px;height:120px}.bars i{flex:1;background:#5ab9e9;border-radius:3px 3px 0 0;min-height:2px}.lbl{display:flex;gap:3px;font-size:9px;color:#6b7a90}.lbl span{flex:1;text-align:center}
.btn{position:fixed;top:12px;left:12px;background:#8eb946;color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:15px;cursor:pointer}@media print{.btn{display:none}body{margin:10mm}}</style></head><body>
<button class="btn" onclick="print()">🖨️ הדפסה / שמירה כ-PDF</button>
<div class="top"><img src="https://robokeff.github.io/tabletkeff/logo.png"><div><h1>דוח שימוש חודשי – ${esc(r.group?.name)}</h1><div class="muted">חודש ${m}/${y} · הופק ${new Date().toLocaleDateString('he-IL')} · Tabletkeff של רובוכיף</div></div></div>
<div class="k"><div>טאבלטים<b>${r.devices}</b></div><div>טאבלטים בשימוש<b>${r.active}</b></div><div>פתיחות של תכנים<b>${r.opens}</b></div><div>ימי פעילות<b>${r.days}</b></div></div>
<h2>שימוש לפי יום</h2>${r.by_day.length ? `<div class="bars">${r.by_day.map(x => `<i style="height:${Math.round(x.opens / max * 100)}%" title="${x.opens}"></i>`).join('')}</div><div class="lbl">${r.by_day.map(x => `<span>${new Date(x.d).getDate()}</span>`).join('')}</div>` : '<p class="muted">אין נתונים בחודש הזה</p>'}
<h2>שעות השימוש</h2>${r.by_hour.length ? `<div class="bars" style="height:80px">${r.by_hour.map(x => `<i style="height:${Math.round(x.opens / hmax * 100)}%;background:#d85984"></i>`).join('')}</div><div class="lbl">${r.by_hour.map(x => `<span>${x.h}</span>`).join('')}</div>` : '<p class="muted">אין נתונים</p>'}
<h2>התכנים הפופולריים</h2>${r.top.length ? `<table><tr><th>#</th><th>תוכן</th><th>סוג</th><th>פתיחות</th><th>טאבלטים</th></tr>${r.top.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.title)}</td><td>${x.kind === 'app' ? 'אפליקציה' : 'אתר'}</td><td>${x.opens}</td><td>${x.devices}</td></tr>`).join('')}</table>` : '<p class="muted">אין נתונים</p>'}
<h2>הטאבלטים</h2><table><tr><th>טאבלט</th><th>פתיחות בחודש</th><th>סוללה</th><th>חיבור אחרון</th></tr>${r.tablets.map(x => `<tr><td>${esc(x.name)}</td><td>${x.opens}</td><td>${x.battery ?? '—'}%</td><td>${x.last_seen ? new Date(x.last_seen).toLocaleString('he-IL') : '—'}</td></tr>`).join('')}</table>
<p class="muted" style="margin-top:24px;font-size:12px">הנתונים כוללים פתיחות של אתרים ואפליקציות ממסך הבית. לא נאסף מידע אישי על תלמידים.</p></body></html>`
  const w = window.open('', '_blank')
  if (!w) return alert('הדפדפן חסם את החלון. אפשרו חלונות קופצים לאתר.')
  w.document.write(html); w.document.close()
}

export function MonthReportBox({ groups = [], toast }) {
  const [month, setMonth] = useState(lastMonth())
  const [g, setG] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!g && groups.length) setG(groups[0].id) }, [groups.length])
  async function go() {
    if (!g) return
    setBusy(true)
    const { data, error } = await sb.rpc('month_report', { p_month: month + '-01', p_group: g })
    setBusy(false)
    if (error) return toast(error.message)
    openMonthReport(data)
  }
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>📄 דוח חודשי לבית ספר</h3>
      <p className="muted" style={{ marginTop: 0 }}>דוח מעוצב עם לוגו, מוכן להדפסה או לשמירה כ-PDF ולשליחה לבית הספר.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input type="month" value={month} max={monthStr()} onChange={e => setMonth(e.target.value)} />
        <select value={g} onChange={e => setG(e.target.value)}>{groups.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <button className="green" disabled={busy || !g} onClick={go}>{busy ? 'מכין…' : '📄 הפקת דוח'}</button>
      </div>
    </div>
  )
}

// ======================= School managers (admin side) =======================
export function ManagersBox({ groups = [], toast }) {
  const [list, setList] = useState([])
  const [edit, setEdit] = useState(null)
  const [gq, setGq] = useState('')
  const load = () => sb.from('school_managers').select('*').order('created_at').then(({ data }) => setList(data || []))
  useEffect(() => { load() }, [])
  async function save() {
    const email = (edit.email || '').trim().toLowerCase()
    if (!email.includes('@')) return toast('צריך כתובת מייל')
    if (!edit.group_ids?.length) return toast('בחרו לפחות בית ספר אחד')
    const row = { email, name: edit.name || null, group_ids: edit.group_ids, can_command: edit.can_command !== false }
    const { error } = edit.id ? await sb.from('school_managers').update(row).eq('id', edit.id) : await sb.from('school_managers').insert(row)
    if (error) return toast(error.message.includes('duplicate') ? 'המייל הזה כבר קיים' : error.message)
    setEdit(null); load(); toast('נשמר')
  }
  async function del(m) { if (!confirm(`להסיר את ${m.email}?`)) return; await sb.from('school_managers').delete().eq('id', m.id); load() }
  const gName = id => groups.find(g => g.id === id)?.name
  const shownGroups = groups.filter(g => !gq || g.name.includes(gq))
  return (
    <div className="card">
      <div className="row"><h2 style={{ margin: 0 }}>🏫 מנהלי בתי ספר</h2><div className="spacer" /><button className="green small" onClick={() => setEdit({ email: '', name: '', group_ids: [], can_command: true })}>+ מנהל</button></div>
      <p className="muted">מנהל בית ספר נכנס לאותו אתר עם המייל שלו ורואה רק את הטאבלטים של בית הספר שלו: מצב, סוללה וחיבור אחרון, דוח חודשי, ופקודות בסיסיות (רענון, הודעה, צלצול, נעילה). הוא לא רואה בתי ספר אחרים ולא משנה פרופילים.</p>
      <p className="muted" style={{ fontSize: 13 }}>איך מצטרפים: מוסיפים כאן את המייל, והמנהל לוחץ באתר "יצירת חשבון" עם אותו מייל ומאשר את המייל שמגיע אליו.</p>
      {list.length > 0 && <table><thead><tr><th>מנהל</th><th>בתי ספר</th><th>פקודות</th><th /></tr></thead><tbody>{list.map(m =>
        <tr key={m.id}><td><b>{m.name || m.email}</b><div className="muted" dir="ltr" style={{ textAlign: 'right' }}>{m.email}</div></td>
          <td>{m.group_ids.map(gName).filter(Boolean).join(', ') || '—'}</td><td>{m.can_command ? '✅' : '—'}</td>
          <td style={{ whiteSpace: 'nowrap' }}><button className="ghost small" onClick={() => setEdit({ ...m })}>✏️</button> <button className="ghost small" onClick={() => del(m)}>🗑</button></td></tr>)}</tbody></table>}
      {edit && <div className="modal-bg" onClick={() => setEdit(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <h2 style={{ marginTop: 0 }}>{edit.id ? 'עריכת מנהל' : 'מנהל בית ספר חדש'}</h2>
        <div className="field"><label>מייל</label><input type="email" dir="ltr" value={edit.email} onChange={e => setEdit({ ...edit, email: e.target.value })} /></div>
        <div className="field"><label>שם</label><input value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="למשל: רחל, מנהלת בית ספר אורות" /></div>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={edit.can_command !== false} onChange={e => setEdit({ ...edit, can_command: e.target.checked })} /> יכול לשלוח פקודות בסיסיות לטאבלטים</label>
        <div className="field" style={{ marginTop: 10 }}><label>בתי ספר ({edit.group_ids.length} נבחרו)</label>
          <input className="search" placeholder="חיפוש בית ספר…" value={gq} onChange={e => setGq(e.target.value)} />
          <div className="wchecks" style={{ maxHeight: 240, overflow: 'auto', marginTop: 6 }}>{shownGroups.map(g => {
            const on = edit.group_ids.includes(g.id)
            return <label key={g.id} className={`wcheck ${on ? 'on' : ''}`}><input type="checkbox" checked={on} onChange={e => setEdit({ ...edit, group_ids: e.target.checked ? [...edit.group_ids, g.id] : edit.group_ids.filter(x => x !== g.id) })} />{g.name}</label>
          })}</div></div>
        <div className="row"><button className="green" onClick={save}>שמירה</button><button className="ghost" onClick={() => setEdit(null)}>ביטול</button></div>
      </div></div>}
    </div>
  )
}

// ======================= School manager's own panel =======================
export function ManagerApp({ toast }) {
  const [o, setO] = useState(null)
  const [g, setG] = useState('all')
  const [msg, setMsg] = useState('')
  const load = () => sb.rpc('manager_overview').then(({ data }) => setO(data))
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [])
  const devs = useMemo(() => (o?.devices || []).filter(d => g === 'all' || d.group_id === g), [o, g])
  if (!o) return null
  const online = d => d.last_seen && Date.now() - new Date(d.last_seen) < 10 * 60e3
  async function cmd(type, payload = {}, ids = devs.map(d => d.id)) {
    if (!ids.length) return
    const { data, error } = await sb.rpc('manager_command', { p_device_ids: ids, p_type: type, p_payload: payload })
    toast(error ? error.message : `נשלח ל-${data} טאבלטים`)
  }
  return (
    <>
      <div className="top"><img src="/tabletkeff/logo.png" alt="Tabletkeff" /><b style={{ flex: 1 }}>שלום {o.name || o.email}</b>
        <button className="ghost small" onClick={() => sb.auth.signOut()}>יציאה</button></div>
      <main>
        <div className="card">
          <div className="toolbar"><h2 style={{ margin: 0 }}>📱 הטאבלטים שלי</h2><div className="spacer" />
            {o.groups.length > 1 && <select value={g} onChange={e => setG(e.target.value)}><option value="all">כל בתי הספר שלי</option>{o.groups.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
          <div className="stats">
            <div className="stat" style={{ background: 'var(--navy)' }}>טאבלטים<b>{devs.length}</b></div>
            <div className="stat" style={{ background: 'var(--green)' }}>מחוברים עכשיו<b>{devs.filter(online).length}</b></div>
            <div className="stat" style={{ background: 'var(--pink)' }}>סוללה חלשה<b>{devs.filter(d => d.battery != null && d.battery < 20).length}</b></div>
          </div>
          {o.can_command && <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <button className="ghost small" onClick={() => cmd('refresh')}>🔄 רענון לכולם</button>
            <button className="ghost small" onClick={() => confirm('לנעול את המסך בכל הטאבלטים?') && cmd('lock')}>🔒 נעילת מסך לכולם</button>
            <input placeholder="הודעה שתופיע על המסך…" value={msg} onChange={e => setMsg(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
            <button className="green small" disabled={!msg.trim()} onClick={() => { cmd('message', { text: msg.trim() }); setMsg('') }}>💬 שליחה</button>
          </div>}
        </div>
        <div className="card">
          {devs.length === 0 ? <p className="muted">אין עדיין טאבלטים בבית הספר.</p> :
            <table><thead><tr><th>טאבלט</th><th>מצב</th><th>סוללה</th><th>חיבור אחרון</th>{o.can_command && <th />}</tr></thead>
              <tbody>{devs.map(d => <tr key={d.id}><td><b>{d.name}</b><div className="muted" style={{ fontSize: 12 }}>{o.groups.find(x => x.id === d.group_id)?.name}</div></td>
                <td>{online(d) ? <span className="pill p-open">מחובר</span> : <span className="pill p-closed">לא מחובר</span>}</td>
                <td>{d.battery != null ? `${d.battery}%${d.charging ? ' ⚡' : ''}` : '—'}</td><td>{ago(d.last_seen)}</td>
                {o.can_command && <td><button className="ghost small" title="צלצול לאיתור הטאבלט" onClick={() => cmd('buzz', {}, [d.id])}>🔔</button></td>}</tr>)}</tbody></table>}
        </div>
        <MonthReportBox groups={o.groups} toast={toast} />
      </main>
    </>
  )
}
