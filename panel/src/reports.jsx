import { MonthReportBox } from './business.jsx'
import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { shortUrl } from './profiles.jsx'

const Bars = ({ data, k, label, color = 'var(--blue)', fmt = x => x }) => {
  const max = Math.max(1, ...data.map(d => d[k]))
  return (
    <div className="bars">{data.map((d, i) => (
      <div key={i} className="bar" title={`${fmt(d[label])}: ${d[k]}`}>
        <span className="bv">{d[k]}</span>
        <i style={{ height: `${(d[k] / max) * 100}%`, background: color }} />
        <span className="bl">{fmt(d[label])}</span>
      </div>))}</div>
  )
}

export function Reports({ groups, toast }) {
  const [days, setDays] = useState(7)
  const [g, setG] = useState('')
  const [r, setR] = useState(null)
  useEffect(() => {
    setR(null)
    sb.rpc('usage_report', { p_days: days, p_group: g || null }).then(({ data, error }) => error ? toast(error.message) : setR(data))
  }, [days, g])
  function csv() {
    if (!r) return
    const rows = [['קבוצה', 'מכשירים', 'פעילים בתקופה', 'פתיחות']].concat(r.groups.map(x => [x.name, x.devices, x.active, x.opens]))
    rows.push([]); rows.push(['תוכן', 'סוג', 'פתיחות', 'מכשירים'])
    r.top.forEach(x => rows.push([x.title, x.kind === 'app' ? 'אפליקציה' : 'אתר', x.opens, x.devices]))
    const blob = new Blob(['﻿' + rows.map(x => x.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `tabletkeff-report-${days}d.csv`; a.click()
  }
  const dayFmt = d => { const x = new Date(d); return `${x.getDate()}/${x.getMonth() + 1}` }
  return (
    <>
      <div className="card">
        <div className="toolbar">
          <h2 style={{ margin: 0 }}>📊 דוחות שימוש</h2>
          <div className="spacer" />
          <div className="seg">{[[1, 'היום'], [7, 'שבוע'], [30, 'חודש'], [90, '3 חודשים']].map(([v, t]) =>
            <button key={v} className={days === v ? 'on' : ''} onClick={() => setDays(v)}>{t}</button>)}</div>
          <select value={g} onChange={e => setG(e.target.value)}><option value="">כל בתי הספר</option>{groups.filter(x => x.active).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <button className="ghost small" onClick={csv}>⬇ ייצוא לאקסל</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>הנתונים נאספים מגרסה 8 של האפליקציה בטאבלט: כל פתיחה של אתר או אפליקציה ממסך הבית. לא נאסף שום מידע אישי על התלמידים.</p>
      </div>
      <MonthReportBox groups={groups.filter(x => x.active)} toast={toast} />
      {!r?.totals ? <div className="card"><p className="muted">טוען…</p></div> : <>
        <div className="stats">
          <div className="stat" style={{ background: 'var(--navy)' }}>פתיחות של תכנים<b>{r.totals.opens}</b></div>
          <div className="stat" style={{ background: 'var(--green)' }}>טאבלטים בשימוש<b>{r.totals.devices}</b></div>
          <div className="stat" style={{ background: 'var(--blue)' }}>בתי ספר פעילים<b>{r.totals.groups}</b></div>
          <div className="stat" style={{ background: 'var(--pink)' }}>ממוצע לטאבלט<b>{r.totals.devices ? Math.round(r.totals.opens / r.totals.devices) : 0}</b></div>
        </div>
        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="card"><h3>פתיחות לפי יום</h3>{r.by_day.length ? <Bars data={r.by_day} k="opens" label="d" fmt={dayFmt} /> : <p className="muted">אין עדיין נתונים</p>}</div>
          <div className="card"><h3>שעות שימוש</h3>{r.by_hour.length ? <Bars data={r.by_hour} k="opens" label="h" color="var(--pink)" fmt={h => `${h}:00`} /> : <p className="muted">אין עדיין נתונים</p>}</div>
        </div>
        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="card"><h3>🏆 התכנים הפופולריים</h3>
            {r.top.length === 0 ? <p className="muted">אין עדיין נתונים</p> : <table><thead><tr><th>#</th><th>תוכן</th><th>פתיחות</th><th>טאבלטים</th></tr></thead>
              <tbody>{r.top.map((x, i) => <tr key={i}><td>{i + 1}</td><td><b>{x.kind === 'app' ? '📱 ' : '🔗 '}{x.title}</b><div className="muted" dir="ltr" style={{ textAlign: 'right' }}>{x.kind === 'link' ? shortUrl(x.target, 36) : x.target}</div></td><td>{x.opens}</td><td>{x.devices}</td></tr>)}</tbody></table>}
          </div>
          <div className="card"><h3>🏫 לפי בית ספר</h3>
            <table><thead><tr><th>קבוצה</th><th>טאבלטים</th><th>פעילים</th><th>פתיחות</th></tr></thead>
              <tbody>{r.groups.map(x => <tr key={x.id}><td><b>{x.name}</b></td><td>{x.devices}</td>
                <td>{x.devices ? <span className={`pill ${x.active / x.devices > .7 ? 'p-open' : x.active ? 'p-admin' : 'p-closed'}`}>{x.active}/{x.devices}</span> : '—'}</td><td>{x.opens}</td></tr>)}</tbody></table>
          </div>
        </div>
      </>}
    </>
  )
}
