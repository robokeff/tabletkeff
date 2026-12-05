import React, { useEffect, useMemo, useRef, useState } from 'react'
import { shortUrl } from './profiles.jsx'

/** One search box for everything: devices, groups, profiles, whitelist sites and apps. Ctrl+K or / to focus. */
export function GlobalSearch({ devices = [], groups = [], profiles = [], library = [], onPick }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [idx, setIdx] = useState(0)
  const ref = useRef(null)
  useEffect(() => {
    const k = e => {
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName))) {
        e.preventDefault(); ref.current?.focus(); setOpen(true)
      }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  const res = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!w.length) return []
    const m = s => w.every(x => s.toLowerCase().includes(x))
    const gName = id => groups.find(g => g.id === id)?.name || ''
    return [
      ...devices.filter(d => m(`${d.name} ${d.model || ''} ${d.ssid || ''} ${gName(d.group_id)}`)).slice(0, 6)
        .map(d => ({ type: 'device', id: d.id, icon: '📱', title: d.name, sub: [gName(d.group_id) || 'ממתין לשיוך', d.model].filter(Boolean).join(' · ') })),
      ...groups.filter(g => m(`${g.name} ${g.notes || ''}`)).slice(0, 6)
        .map(g => ({ type: 'group', id: g.id, icon: '🏫', title: g.name, sub: `${devices.filter(d => d.group_id === g.id).length} מכשירים${g.active ? '' : ' · לא פעילה'}` })),
      ...profiles.filter(p => m(p.name)).slice(0, 5)
        .map(p => ({ type: 'profile', id: p.id, icon: '🧩', title: p.name, sub: `${p.links.length} אתרים · ${p.apps.length} אפליקציות` })),
      ...library.filter(x => m(`${x.title} ${x.url || ''} ${x.package || ''} ${(x.subjects || []).join(' ')}`)).slice(0, 8)
        .map(x => ({ type: 'library', id: x.id, icon: x.kind === 'app' ? '📦' : '🔗', title: x.title, sub: x.kind === 'app' ? x.package : shortUrl(x.url, 40) })),
    ]
  }, [q, devices, groups, profiles, library])
  useEffect(() => setIdx(0), [q])
  const pick = r => { onPick(r); setOpen(false); setQ(''); ref.current?.blur() }
  const labels = { device: 'מכשירים', group: 'קבוצות', profile: 'פרופילים', library: 'רשימה לבנה' }
  return (
    <div className="gsearch">
      <input ref={ref} value={q} placeholder="🔍 חיפוש בכל המערכת…  (Ctrl+K)" onChange={e => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(idx + 1, res.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(idx - 1, 0)) }
          if (e.key === 'Enter' && res[idx]) pick(res[idx])
          if (e.key === 'Escape') { setOpen(false); ref.current?.blur() }
        }} />
      {open && q.trim() && (
        <div className="gresults">
          {res.length === 0 ? <div className="muted" style={{ padding: 14 }}>לא נמצא דבר עבור "{q}"</div> :
            res.map((r, i) => (
              <React.Fragment key={r.type + r.id}>
                {(i === 0 || res[i - 1].type !== r.type) && <div className="ghead">{labels[r.type]}</div>}
                <div className={`gitem ${i === idx ? 'on' : ''}`} onMouseDown={() => pick(r)} onMouseEnter={() => setIdx(i)}>
                  <span className="gicon">{r.icon}</span>
                  <div className="lmain"><b>{r.title}</b><span className="muted">{r.sub}</span></div>
                </div>
              </React.Fragment>))}
        </div>)}
    </div>
  )
}
