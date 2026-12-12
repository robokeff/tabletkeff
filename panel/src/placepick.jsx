import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

/** School location: search the address, see it on the map, drag the pin, set the radius. */
export function PlacePicker({ g, close, save }) {
  const el = useRef(null), map = useRef(null), pin = useRef(null), ring = useRef(null)
  const [q, setQ] = useState(g.name || '')
  const [res, setRes] = useState([])
  const [busy, setBusy] = useState(false)
  const [pos, setPos] = useState(g.lat ? [g.lat, g.lng] : null)
  const [r, setR] = useState(g.radius_m || 300)

  useEffect(() => {
    map.current = L.map(el.current).setView(pos || [31.6, 34.9], pos ? 16 : 8)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map.current)
    map.current.on('click', e => setPos([e.latlng.lat, e.latlng.lng]))
    setTimeout(() => map.current?.invalidateSize(), 200)
    return () => map.current?.remove()
  }, [])
  useEffect(() => {
    if (!map.current) return
    pin.current?.remove(); ring.current?.remove()
    if (!pos) return
    pin.current = L.marker(pos, { draggable: true, icon: L.divIcon({ html: '<div style="font-size:34px;line-height:34px">📍</div>', className: '', iconSize: [34, 34], iconAnchor: [17, 34] }) }).addTo(map.current)
    pin.current.on('dragend', e => { const p = e.target.getLatLng(); setPos([p.lat, p.lng]) })
    ring.current = L.circle(pos, { radius: r, color: '#5ab9e9', weight: 2, fillOpacity: .12 }).addTo(map.current)
  }, [pos, r])

  async function search(e) {
    e?.preventDefault()
    if (!q.trim()) return
    setBusy(true)
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=il&accept-language=he&q=${encodeURIComponent(q)}`
      const j = await (await fetch(u)).json()
      setRes(j)
      if (j[0]) go(j[0])
    } catch { setRes([]) }
    setBusy(false)
  }
  function go(x) { const p = [+x.lat, +x.lon]; setPos(p); map.current.setView(p, 17) }

  return (
    <div className="modal-bg" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 760, width: '95vw' }}>
      <h2 style={{ marginTop: 0 }}>📍 מיקום של "{g.name}"</h2>
      <form className="row" onSubmit={search} style={{ gap: 6 }}>
        <input autoFocus placeholder="כתובת או שם בית הספר, למשל: השחר 5 ירושלים" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        <button disabled={busy}>{busy ? 'מחפש…' : '🔍 חיפוש'}</button>
        <a className="ghost small" style={{ padding: '8px 10px' }} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/${encodeURIComponent(q)}`}>פתיחה בגוגל מפות ↗</a>
      </form>
      {res.length > 1 && <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
        {res.map((x, i) => <button key={i} className="ghost small" onClick={() => go(x)} title={x.display_name}>{x.display_name.split(',').slice(0, 3).join(',')}</button>)}</div>}
      {busy === false && res.length === 0 && q && <p className="muted" style={{ fontSize: 13, margin: '6px 0' }}>לא מצאתם? מחפשים בגוגל מפות, ואז לוחצים על המקום הנכון במפה כאן.</p>}
      <div ref={el} style={{ height: 380, borderRadius: 14, marginTop: 8, border: '1px solid #e3eaf2' }} />
      <p className="muted" style={{ fontSize: 13 }}>לחיצה על המפה או גרירת הסיכה קובעת את המקום המדויק. טאבלט שיוצא מהעיגול מופיע ב"התראות" כ"מחוץ לאזור בית הספר".</p>
      <div className="row" style={{ gap: 8 }}>
        <b>רדיוס:</b>
        {[150, 300, 500, 1000].map(m => <button key={m} className={r === m ? 'small' : 'ghost small'} onClick={() => setR(m)}>{m} מ׳</button>)}
        <input type="number" value={r} onChange={e => setR(+e.target.value || 300)} style={{ width: 90 }} />
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="ghost" onClick={close}>ביטול</button>
        <button className="green" disabled={!pos} onClick={() => save({ lat: pos[0], lng: pos[1], radius_m: r })}>💾 שמירת המיקום</button>
      </div>
    </div></div>
  )
}
