import React, { useState } from 'react'
import { sb } from './supabase.js'

// header names we understand (Hebrew / English)
const COLS = {
  name: ['שם', 'קבוצה', 'בית ספר', 'שם בית הספר', 'name', 'group', 'school'],
  profile: ['פרופיל', 'profile'],
  ssid: ['רשת', 'וויפי', 'ויי פיי', 'wifi', 'ssid', 'שם רשת'],
  password: ['סיסמה', 'סיסמא', 'password', 'סיסמת רשת'],
  code: ['קוד', 'קוד יציאה', 'exit code', 'code'],
  active: ['פעילה', 'פעיל', 'active'],
  notes: ['הערות', 'notes', 'כתובת', 'עיר'],
}
const norm = s => String(s ?? '').trim().toLowerCase().replace(/["'״׳\-_]/g, ' ').replace(/\s+/g, ' ')
const pick = (row, key) => { const k = Object.keys(row).find(h => COLS[key].some(c => norm(h) === norm(c))); return k ? String(row[k] ?? '').trim() : '' }

/** Create / update groups (schools) from an Excel or CSV file. */
export function GroupImport({ groups, profiles, close, load, toast }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)

  async function readFile(f) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
    const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })
    const out = data.map(r => ({ name: pick(r, 'name'), profile: pick(r, 'profile'), ssid: pick(r, 'ssid'), password: pick(r, 'password'), code: pick(r, 'code').replace(/\D/g, ''), active: pick(r, 'active'), notes: pick(r, 'notes') }))
      .filter(r => r.name)
    setRows(out)
    if (!out.length) toast('לא נמצאו שורות. העמודה הראשונה צריכה להיקרא "שם" או "בית ספר".')
  }
  function template() {
    const csv = '﻿שם,פרופיל,רשת,סיסמה,קוד יציאה,פעילה,הערות\nבית ספר אורות,tab12,Orot-WiFi,12345678,4821,כן,רחוב הדוגמה 1\n'
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'tabletkeff-groups.csv'; a.click()
  }
  const profOf = n => profiles.find(p => norm(p.name) === norm(n))
  const exists = n => groups.find(g => norm(g.name) === norm(n))

  async function run() {
    setBusy(true)
    let added = 0, updated = 0
    for (const r of rows) {
      const g = exists(r.name)
      const p = r.profile ? profOf(r.profile) : null
      const patch = {}
      if (p) patch.profile_id = p.id
      if (r.code) patch.exit_code = r.code
      if (r.notes) patch.notes = r.notes
      if (r.active) patch.active = !/^(לא|no|false|0)$/i.test(r.active)
      if (r.ssid) {
        const nets = (g?.wifi_networks || []).filter(n => n.ssid !== r.ssid)
        patch.wifi_networks = [{ ssid: r.ssid, password: r.password }, ...nets]
      }
      if (g) { if (Object.keys(patch).length) { await sb.from('groups').update(patch).eq('id', g.id); updated++ } }
      else { await sb.from('groups').insert({ name: r.name, active: true, ...patch }); added++ }
    }
    setBusy(false)
    toast(`נוספו ${added} קבוצות, עודכנו ${updated}`); load(); close()
  }

  return (
    <div className="modal-bg" onClick={close}><div className="modal wide" onClick={e => e.stopPropagation()}>
      <div className="row"><h3 style={{ margin: 0, flex: 1 }}>📥 ייבוא קבוצות מאקסל</h3><button className="ghost small" onClick={close}>✕</button></div>
      <p className="muted">קובץ Excel או CSV, שורה לכל בית ספר. עמודות: <b>שם</b> (חובה), פרופיל, רשת, סיסמה, קוד יציאה, פעילה, הערות. קבוצה שכבר קיימת בשם הזה – מתעדכנת.</p>
      <div className="row" style={{ gap: 8 }}>
        <label className="btnlike green">📂 בחירת קובץ<input type="file" accept=".xlsx,.xls,.csv" hidden onChange={e => e.target.files[0] && readFile(e.target.files[0])} /></label>
        <button className="ghost" onClick={template}>⬇ הורדת קובץ דוגמה</button>
      </div>
      {rows && rows.length > 0 && <>
        <div style={{ maxHeight: 340, overflow: 'auto', marginTop: 12 }}>
          <table><thead><tr><th></th><th>שם</th><th>פרופיל</th><th>רשת</th><th>קוד</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>
              <td>{exists(r.name) ? <span className="pill p-pending">עדכון</span> : <span className="pill p-open">חדש</span>}</td>
              <td>{r.name}</td>
              <td>{r.profile ? (profOf(r.profile) ? r.profile : <span style={{ color: 'var(--red)' }}>{r.profile} – לא נמצא</span>) : '—'}</td>
              <td>{r.ssid ? `📶 ${r.ssid}` : '—'}</td><td>{r.code || '—'}</td></tr>)}</tbody></table>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
          <button className="green" disabled={busy} onClick={run}>{busy ? 'מייבא…' : `ייבוא ${rows.length} שורות`}</button></div>
      </>}
    </div></div>
  )
}
