import React, { useState, useEffect } from 'react'
import { sb } from './supabase.js'

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
const CMDS = [['message', '💬 שליחת הודעה'], ['reboot', '🔁 אתחול'], ['lock', '🔒 כיבוי מסך'], ['refresh', '🔄 רענון'], ['buzz', '🔔 צלצול'],
  ['relock', '🔐 נעילת קיוסק'], ['update_agent', '⬆️ עדכון Tabletkeff'], ['sync_apps', '📦 סנכרון אפליקציות'], ['alert_only', '🚨 התראה בלבד (בלי פקודה)']]
const RULES = [['battery_below', 'סוללה מתחת ל-', '%'], ['offline_hours', 'לא מחובר יותר מ-', 'שעות']]

function Editor({ a, groups, onClose, load, toast }) {
  const [f, setF] = useState(a.id ? { ...a, at_time: (a.at_time || '').slice(0, 5) } : { name: '', kind: 'schedule', days: [0, 1, 2, 3, 4], at_time: '07:30', rule: 'battery_below', rule_value: 20, command: 'reboot', payload: {}, target_groups: [], enabled: true })
  const set = (k, v) => setF({ ...f, [k]: v })
  async function save() {
    if (!f.name.trim()) return toast('תנו שם לאוטומציה')
    const { id, created_at, last_run, ...rest } = f
    const { error } = id ? await sb.from('automations').update(rest).eq('id', id) : await sb.from('automations').insert(rest)
    if (error) return toast(error.message)
    toast('נשמר'); load(); onClose()
  }
  const active = groups.filter(g => g.active)
  return (
    <div className="modal-bg" onClick={onClose}><div className="modal" onClick={e => e.stopPropagation()}>
      <h2>{f.id ? 'עריכת אוטומציה' : 'אוטומציה חדשה'}</h2>
      <div className="field"><label>שם</label><input value={f.name} onChange={e => set('name', e.target.value)} placeholder="למשל: אתחול כל בוקר" /></div>
      <div className="kmodes" style={{ marginBottom: 12 }}>
        <div className={`kmode ${f.kind === 'schedule' ? 'on' : ''}`} onClick={() => set('kind', 'schedule')}><span>🕒</span><b>לפי זמן</b><p>פעולה קבועה בימים ובשעה שבוחרים</p></div>
        <div className={`kmode ${f.kind === 'rule' ? 'on' : ''}`} onClick={() => set('kind', 'rule')}><span>⚡</span><b>לפי מצב</b><p>כשמשהו קורה במכשיר (סוללה, ניתוק)</p></div>
      </div>
      {f.kind === 'schedule' ? <>
        <div className="field"><label>ימים</label><div className="row" style={{ gap: 4 }}>{DAYS.map((d, i) =>
          <button key={i} className={f.days.includes(i) ? 'navy small' : 'ghost small'} onClick={() => set('days', f.days.includes(i) ? f.days.filter(x => x !== i) : [...f.days, i].sort())}>{d}</button>)}</div></div>
        <div className="field"><label>שעה</label><input type="time" value={f.at_time} onChange={e => set('at_time', e.target.value)} style={{ width: 140 }} /></div>
      </> : <div className="field"><label>תנאי</label><div className="row">
        <select value={f.rule} onChange={e => set('rule', e.target.value)}>{RULES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <input type="number" value={f.rule_value} onChange={e => set('rule_value', +e.target.value)} style={{ width: 90 }} />
        <span className="muted">{RULES.find(r => r[0] === f.rule)?.[2]}</span></div></div>}
      <div className="field"><label>מה לעשות</label><select value={f.command} onChange={e => set('command', e.target.value)}>{CMDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
      {f.command === 'message' && <div className="field"><label>טקסט ההודעה</label><textarea rows={2} value={f.payload?.text || ''} onChange={e => set('payload', { text: e.target.value })} /></div>}
      <div className="field"><label>על אילו קבוצות ({f.target_groups.length ? f.target_groups.length + ' נבחרו' : 'כל הקבוצות הפעילות'})</label>
        <div className="chips">{active.map(g => <button key={g.id} className={f.target_groups.includes(g.id) ? 'navy small' : 'ghost small'}
          onClick={() => set('target_groups', f.target_groups.includes(g.id) ? f.target_groups.filter(x => x !== g.id) : [...f.target_groups, g.id])}>{g.name}</button>)}</div></div>
      <div className="row"><button className="green" onClick={save}>💾 שמירה</button><button className="ghost" onClick={onClose}>ביטול</button></div>
    </div></div>
  )
}

export function Automations({ groups, load, toast }) {
  const [list, setList] = useState([])
  const [edit, setEdit] = useState(null)
  const reload = () => sb.from('automations').select('*').order('created_at').then(({ data }) => setList(data || []))
  useEffect(() => { reload() }, [])
  const describe = a => a.kind === 'schedule'
    ? `בימים ${a.days.map(d => DAYS[d]).join(' ')} בשעה ${(a.at_time || '').slice(0, 5)}`
    : `כש${RULES.find(r => r[0] === a.rule)?.[1]}${a.rule_value} ${RULES.find(r => r[0] === a.rule)?.[2]}`
  const presets = [
    { name: 'אתחול כל בוקר', kind: 'schedule', days: [0, 1, 2, 3, 4], at_time: '07:00', command: 'reboot', payload: {}, target_groups: [] },
    { name: 'הודעת בוקר טוב', kind: 'schedule', days: [0, 1, 2, 3, 4], at_time: '08:00', command: 'message', payload: { text: 'בוקר טוב! יום לימודים נעים 😊' }, target_groups: [] },
    { name: 'הודעה כשהסוללה חלשה', kind: 'rule', rule: 'battery_below', rule_value: 15, command: 'message', payload: { text: 'הסוללה חלשה, נא לחבר למטען 🔌' }, target_groups: [] },
  ]
  return (
    <>
      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>⚙️ אוטומציות</h2><span className="muted">פעולות שקורות לבד: לפי ימים ושעה, או כשמשהו קורה במכשיר.</span>
          <div className="spacer" /><button className="green" onClick={() => setEdit({})}>+ אוטומציה חדשה</button></div>
        {list.length === 0 && <div className="row" style={{ marginTop: 12 }}><span className="muted">התחלה מהירה:</span>
          {presets.map(p => <button key={p.name} className="ghost small" onClick={() => setEdit(p)}>{p.name}</button>)}</div>}
      </div>
      <div className="bgrid">{list.map(a => (
        <div key={a.id} className="card" style={{ margin: 0, opacity: a.enabled ? 1 : .55 }}>
          <div className="row"><span style={{ fontSize: 24 }}>{a.kind === 'schedule' ? '🕒' : '⚡'}</span><b style={{ fontSize: 17 }}>{a.name}</b><div className="spacer" />
            <label className="switch"><input type="checkbox" checked={a.enabled} onChange={async e => { await sb.from('automations').update({ enabled: e.target.checked }).eq('id', a.id); reload() }} /><span /></label></div>
          <p style={{ margin: '8px 0' }}>{describe(a)} → <b>{CMDS.find(c => c[0] === a.command)?.[1]}</b>{a.payload?.text ? `: "${a.payload.text}"` : ''}</p>
          <p className="muted" style={{ margin: 0 }}>{a.target_groups.length ? a.target_groups.map(id => groups.find(g => g.id === id)?.name).filter(Boolean).join(', ') : 'כל הקבוצות הפעילות'}{a.last_run ? ` · רץ לאחרונה ${new Date(a.last_run).toLocaleString('he-IL')}` : ''}</p>
          <div className="row" style={{ marginTop: 10 }}><button className="small" onClick={() => setEdit(a)}>✏️ עריכה</button><div className="spacer" />
            <button className="ghost small" onClick={async () => { if (confirm('למחוק?')) { await sb.from('automations').delete().eq('id', a.id); reload() } }}>🗑</button></div>
        </div>))}</div>
      {edit && <Editor a={edit} groups={groups} onClose={() => { setEdit(null); reload() }} load={load} toast={toast} />}
    </>
  )
}
