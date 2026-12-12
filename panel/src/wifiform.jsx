import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

/** Public page for a school coordinator: types the school Wi-Fi, and every tablet in the group gets it. */
export function WifiForm({ token }) {
  const [info, setInfo] = useState(undefined)
  const [ssid, setSsid] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { sb.rpc('wifi_form_get', { p_token: token }).then(({ data }) => setInfo(data || null)) }, [token])
  async function send(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await sb.rpc('wifi_form_submit', { p_token: token, p_ssid: ssid, p_password: pw })
    setBusy(false)
    if (error) setErr(error.message); else setDone(true)
  }
  const box = { maxWidth: 420, margin: '40px auto', padding: 24, direction: 'rtl' }
  if (info === undefined) return <div className="card" style={box}>טוען…</div>
  if (!info) return <div className="card" style={box}><h2>הקישור לא תקין</h2><p className="muted">בקשו קישור חדש מרובוכיף.</p></div>
  if (done) return <div className="card" style={box}><h2>✅ תודה!</h2><p>הרשת <b>{ssid}</b> נשמרה. הטאבלטים של {info.group} יתחברו אליה לבד בדקות הקרובות.</p></div>
  return (
    <form className="card" style={box} onSubmit={send}>
      <h2 style={{ marginTop: 0 }}>📶 וויי-פיי לטאבלטים</h2>
      <p className="muted">{info.group} · ממלאים את שם הרשת והסיסמה של בית הספר, וכל הטאבלטים מתעדכנים אוטומטית.</p>
      {info.networks?.length > 0 && <p className="muted" style={{ fontSize: 13 }}>רשתות שמורות עכשיו: {info.networks.join(', ')}</p>}
      <div className="field"><label>שם הרשת (כמו שמופיע בטלפון)</label>
        <input required value={ssid} onChange={e => setSsid(e.target.value)} dir="auto" autoComplete="off" /></div>
      <div className="field"><label>סיסמה (ריק אם הרשת פתוחה)</label>
        <input type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} dir="ltr" autoComplete="off" />
        <label className="muted" style={{ fontSize: 13 }}><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> הצגת הסיסמה</label></div>
      {err && <p style={{ color: '#c0392b' }}>{err}</p>}
      <button className="green" disabled={busy} style={{ width: '100%' }}>{busy ? 'שומר…' : 'שמירה ועדכון הטאבלטים'}</button>
    </form>
  )
}
