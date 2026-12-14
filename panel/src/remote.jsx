import React, { useEffect, useRef, useState } from 'react'
import { sb } from './supabase.js'

/** Live remote control of one tablet: see the screen, tap, swipe, type, Back / Home. */
export function RemoteScreen({ d, close, toast }) {
  const [frame, setFrame] = useState(null)
  const [info, setInfo] = useState({ status: 'waiting', at: null, w: 0, h: 0 })
  const [quality, setQuality] = useState(50)
  const [text, setText] = useState('')
  const [fps, setFps] = useState(0)
  const [big, setBig] = useState(false)
  const img = useRef(null)
  const down = useRef(null)
  const lastAt = useRef(null)
  const frames = useRef([])
  const started = useRef(Date.now())

  // open the session + heartbeat (the tablet stops by itself 30 s after the last heartbeat)
  useEffect(() => {
    let alive = true
    // supabase queries only run when awaited / then'd
    sb.from('remote_sessions').upsert({ device_id: d.id, active: true, heartbeat: new Date().toISOString(), status: 'waiting', quality, frame: null, frame_at: null }).then(({ error }) => error && toast('שגיאה בפתיחת החיבור: ' + error.message))
    const hb = setInterval(() => sb.from('remote_sessions').update({ heartbeat: new Date().toISOString(), active: true }).eq('device_id', d.id).then(), 5000)
    // pull new frames
    const poll = async () => {
      while (alive) {
        const { data } = await sb.from('remote_sessions').select('frame_at,w,h,status').eq('device_id', d.id).maybeSingle()
        if (data) {
          setInfo({ status: data.status, at: data.frame_at, w: data.w, h: data.h })
          if (data.frame_at && data.frame_at !== lastAt.current) {
            lastAt.current = data.frame_at
            const { data: f } = await sb.from('remote_sessions').select('frame').eq('device_id', d.id).maybeSingle()
            if (f?.frame && alive) {
              setFrame('data:image/jpeg;base64,' + f.frame)
              const now = Date.now(); frames.current = frames.current.filter(t => now - t < 3000).concat(now); setFps((frames.current.length / 3).toFixed(1))
            }
          }
        }
        await new Promise(r => setTimeout(r, 300))
      }
    }
    poll()
    // phone screen locked / app switched: when back, resume the session
    const onVis = () => { if (document.visibilityState === 'visible') sb.from('remote_sessions').update({ heartbeat: new Date().toISOString(), active: true }).eq('device_id', d.id).then() }
    document.addEventListener('visibilitychange', onVis)
    const onKey = e => { if (e.key === 'Escape' && !big) end() }
    addEventListener('keydown', onKey)
    return () => { alive = false; clearInterval(hb); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); sb.from('remote_sessions').update({ active: false, status: 'ended' }).eq('device_id', d.id).then() }
  }, [])
  useEffect(() => { sb.from('remote_sessions').update({ quality }).eq('device_id', d.id).then() }, [quality])

  const send = ev => sb.from('remote_events').insert({ device_id: d.id, ev }).then(({ error }) => error && toast('לא נשלח: ' + error.message))
  function end() { close() }

  // map a pointer to 0..1 of the tablet screen (the picture keeps its aspect ratio)
  function pos(e, clamp) {
    const el = img.current; if (!el) return null
    const r = el.getBoundingClientRect()
    const nw = el.naturalWidth || 16, nh = el.naturalHeight || 9
    const s = Math.min(r.width / nw, r.height / nh)
    const w = nw * s, h = nh * s, ox = r.left + (r.width - w) / 2, oy = r.top + (r.height - h) / 2
    let x = (e.clientX - ox) / w, y = (e.clientY - oy) / h
    if (clamp) { x = Math.min(1, Math.max(0, x)); y = Math.min(1, Math.max(0, y)) }
    else if (x < 0 || x > 1 || y < 0 || y > 1) return null
    return { x, y }
  }
  // mouse: click = tap, hold = long tap, drag = swipe / scroll (keeps working when released outside the picture)
  const onDown = e => {
    if (e.button !== undefined && e.button !== 0) return
    e.preventDefault(); const p = pos(e); if (!p) return
    down.current = { ...p, t: Date.now() }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  }
  const onCancel = () => { down.current = null }
  const onUp = e => {
    e.preventDefault()
    const a = down.current; down.current = null; if (!a) return
    const b = pos(e, true) || a
    const ms = Date.now() - a.t
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    if (dist < 0.015) { send({ t: ms > 600 ? 'long' : 'tap', x: a.x, y: a.y }); mark(a, ms > 600 ? 'נגיעה ארוכה' : 'נגיעה') }
    else { send({ t: 'swipe', x: a.x, y: a.y, x2: b.x, y2: b.y, ms: Math.min(Math.max(ms, 150), 1500) }); mark(b, 'החלקה') }
  }
  // mouse wheel = scroll at the pointer (one swipe per wheel burst)
  const wheel = useRef({ dy: 0, timer: null, at: null })
  const onWheel = e => {
    const p = pos(e); if (!p) return
    const w = wheel.current; w.dy += e.deltaY; w.at = p
    clearTimeout(w.timer)
    w.timer = setTimeout(() => {
      const dy = w.dy, at = w.at; w.dy = 0; if (!at || Math.abs(dy) < 4) return
      const len = Math.min(0.45, Math.max(0.18, Math.abs(dy) / 1500))
      const y1 = Math.min(0.92, Math.max(0.08, at.y)), y2 = Math.min(0.97, Math.max(0.03, dy > 0 ? y1 - len : y1 + len))
      send({ t: 'swipe', x: at.x, y: y1, x2: at.x, y2, ms: 260 }); mark(at, dy > 0 ? 'גלילה למטה' : 'גלילה למעלה')
    }, 120)
  }
  // a short dot where the action was sent, so it is clear the click went out
  const [hit, setHit] = useState(null)
  const hitT = useRef(null)
  function mark(p, label) {
    const el = img.current; if (!el) return
    const r = el.getBoundingClientRect(), pr = el.parentElement.getBoundingClientRect()
    const nw = el.naturalWidth || 16, nh = el.naturalHeight || 9, sc = Math.min(r.width / nw, r.height / nh)
    const w = nw * sc, h = nh * sc, ox = r.left + (r.width - w) / 2 - pr.left, oy = r.top + (r.height - h) / 2 - pr.top
    setHit({ left: ox + p.x * w, top: oy + p.y * h, label, k: Date.now() }); clearTimeout(hitT.current); hitT.current = setTimeout(() => setHit(null), 900) }
  const sendText = () => { if (!text) return; send({ t: 'text', s: text }); setText('') }

  const age = info.at ? (Date.now() - new Date(info.at)) / 1000 : null
  const waiting = !frame
  const noA11y = info.status === 'no_a11y'
  const k = key => () => send({ t: 'key', k: key })

  return (
    <div className={`rmt ${big ? 'big' : ''}`} onClick={e => e.stopPropagation()}>
      <div className="rmt-bar">
        <b>🖥️ {d.name}</b>
        <span className={`pill ${frame && age < 5 ? 'p-open' : 'p-pending'}`}>{waiting ? (noA11y ? 'צריך להפעיל נגישות' : 'מתחבר…') : age < 5 ? `שידור חי · ${fps} תמונות/שנ׳` : 'אין תמונה חדשה'}</span>
        <div className="spacer" />
        <select value={quality} onChange={e => setQuality(+e.target.value)} title="איכות">
          <option value={30}>איכות נמוכה (מהיר)</option><option value={50}>איכות רגילה</option><option value={80}>איכות גבוהה</option>
        </select>
        <button className="ghost small" onClick={() => setBig(!big)}>{big ? '🗗 חלון' : '⛶ מסך מלא'}</button>
        <button className="pink small" onClick={end}>✕ סיום</button>
      </div>

      <div className="rmt-main">
        <div className="rmt-screen">
          {frame ? <div className="rmt-pic">
              <img ref={img} src={frame} draggable={false} alt="מסך הטאבלט"
                onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onCancel} onWheel={onWheel} onContextMenu={e => e.preventDefault()} />
              {hit && <span key={hit.k} className="rmt-hit" style={{ left: hit.left, top: hit.top }}>{hit.label}</span>}
            </div>
            : <div className="rmt-wait">
              {noA11y ? <>
                <h3>כדי לשלוט מרחוק צריך להפעיל פעם אחת את שירות הנגישות של Tabletkeff בטאבלט</h3>
                <ol>
                  <li>לחצו על הכפתור – בטאבלט ייפתחו הגדרות הנגישות (הקיוסק נפתח ל-10 דקות)</li>
                  <li>בטאבלט: "אפליקציות שהורדו" ← Tabletkeff ← להפעיל ← אישור</li>
                  <li>התמונה תופיע כאן תוך כמה שניות</li>
                </ol>
                <button className="green" onClick={() => { send({ t: 'open_a11y' }); toast('נשלח – בטאבלט נפתחות הגדרות הנגישות') }}>⚙️ פתיחת הגדרות הנגישות בטאבלט</button>
              </> : <>
                <div className="spin" />
                <p>מתחבר לטאבלט… {Date.now() - started.current > 15000 ? 'הטאבלט צריך להיות דלוק ומחובר לאינטרנט (בדיקה כל 6 שניות).' : ''}</p>
              </>}
            </div>}
        </div>
        <div className="rmt-side">
          <button onClick={k('back')}>↩️<span>חזרה</span></button>
          <button onClick={k('home')}>🏠<span>בית</span></button>
          <button onClick={k('recents')}>🗂️<span>אפליקציות פתוחות</span></button>
          <button onClick={async () => { const { error } = await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'buzz', p_payload: { seconds: 10 } }); toast(error ? error.message : 'צלצול נשלח') }}>🔔<span>צלצול</span></button>
          <button onClick={async () => { const t = prompt('הודעה שתופיע על המסך:'); if (!t?.trim()) return; const { error } = await sb.rpc('send_command', { p_device_ids: [d.id], p_type: 'message', p_payload: { text: t.trim() } }); toast(error ? error.message : 'ההודעה נשלחה') }}>💬<span>הודעה למסך</span></button>
          <button onClick={() => send({ t: 'swipe', x: .5, y: .75, x2: .5, y2: .25, ms: 300 })}>⬆️<span>גלילה למטה</span></button>
          <button onClick={() => send({ t: 'swipe', x: .5, y: .25, x2: .5, y2: .75, ms: 300 })}>⬇️<span>גלילה למעלה</span></button>
          <button onClick={() => send({ t: 'wake' })}>💡<span>הדלקת מסך</span></button>
          <div className="rmt-type">
            <input placeholder="הקלדה בשדה הפתוח בטאבלט…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendText()} />
            <div className="row" style={{ gap: 4 }}>
              <button className="small" onClick={sendText}>שליחה</button>
              <button className="small ghost" onClick={() => send({ t: 'enter' })}>⏎ אנטר</button>
            </div>
          </div>
          <p className="muted rmt-help">עכבר על המסך: לחיצה = נגיעה · לחיצה ארוכה = נגיעה ארוכה · גרירה = החלקה · גלגלת = גלילה</p>
        </div>
      </div>
    </div>
  )
}
