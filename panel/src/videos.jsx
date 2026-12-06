import React, { useEffect, useMemo, useState } from 'react'
import { sb, SUPABASE_URL } from './supabase.js'

export const VIDEOS_PAGE = 'https://robokeff.github.io/tabletkeff/videos.html'
const KIND = { video: '🎞️ סרטון', playlist: '📃 פלייליסט', channel: '📺 ערוץ' }
const ICONS = ['🎬', '📚', '🔢', '🔤', '🚀', '🤖', '🎨', '🎵', '🌳', '🕎', '📜', '🎭', '🧊', '🦾', '🎙️', '🏫', '🎓', '📖', '🔬', '🌍']

export async function ytSync(body) {
  const { data: { session } } = await sb.auth.getSession()
  const r = await fetch(`${SUPABASE_URL}/functions/v1/yt-sync`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({ error: 'שגיאה בשרת' }))
  if (j.error) throw new Error(j.error)
  return j
}

export function Videos({ toast }) {
  const [groups, setGroups] = useState([])
  const [sources, setSources] = useState([])
  const [videos, setVideos] = useState([])
  const [gid, setGid] = useState(null)
  const [url, setUrl] = useState('')
  const [autoShow, setAutoShow] = useState(true)
  const [busy, setBusy] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [sel, setSel] = useState(new Set())
  const [play, setPlay] = useState(null)
  const [editG, setEditG] = useState(null)
  const [page, setPage] = useState(0)
  const [preview, setPreview] = useState(false)
  // phone "back" closes the preview instead of leaving the panel
  useEffect(() => {
    if (!preview) return
    history.pushState({ vpreview: 1 }, '')
    const onPop = () => setPreview(false)
    addEventListener('popstate', onPop)
    return () => { removeEventListener('popstate', onPop); if (history.state?.vpreview) history.back() }
  }, [preview])
  const PER = 60

  async function load() {
    const [g, s, v] = await Promise.all([
      sb.from('video_groups').select('*').order('sort'),
      sb.from('video_sources').select('*').order('created_at'),
      (async () => {
        // Supabase returns at most 1,000 rows per request: read in pages
        const all = []
        for (let from = 0; ; from += 1000) {
          const { data } = await sb.from('videos').select('*').order('pinned', { ascending: false }).order('sort').order('created_at').order('id').range(from, from + 999)
          all.push(...(data || [])); if (!data || data.length < 1000) break
        }
        return { data: all }
      })(),
    ])
    setGroups(g.data || []); setSources(s.data || []); setVideos(v.data || [])
    if (!gid && g.data?.length) setGid(g.data[0].id)
    return s.data || []
  }
  useEffect(() => {
    load().then(async s => {
      // first visit: pull videos for channels / playlists that were never synced
      const todo = s.filter(x => !x.synced_at || x.title === x.ref).map(x => x.id)
      const stale = s.filter(x => x.kind !== 'video' && x.synced_at && x.title !== x.ref && Date.now() - new Date(x.synced_at) > 24 * 3600e3).map(x => x.id)
      const ids = [...todo, ...stale]
      if (!ids.length) return
      setBusy(`מושך סרטונים מ-${ids.length} ערוצים ופלייליסטים…`)
      for (let i = 0; i < ids.length; i += 4) { try { await ytSync({ sources: ids.slice(i, i + 4) }) } catch (e) { } await load() }
      setBusy('')
    })
  }, [])
  useEffect(() => { setSel(new Set()); setPage(0) }, [gid, filter, q])

  const g = groups.find(x => x.id === gid)
  const gSources = sources.filter(s => s.group_id === gid)
  const all = videos.filter(v => v.group_id === gid)
  const list = all.filter(v => (filter === 'all' || (filter === 'shown' ? !v.hidden : v.hidden)) && (!q || (v.title || '').toLowerCase().includes(q.toLowerCase()) || v.yt_id.includes(q)))
  const count = id => videos.filter(v => v.group_id === id && !v.hidden).length

  async function addSource() {
    if (!url.trim() || !gid) return
    setBusy('מוסיף ומושך סרטונים…')
    try {
      const r = await ytSync({ add: { url, group_id: gid, auto_show: autoShow } })
      const rep = r.report?.[0]
      toast(rep ? `נוסף · נמצאו ${rep.found} סרטונים, ${rep.added} חדשים` : 'נוסף')
      setUrl(''); await load()
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  async function syncGroup() {
    setBusy('מרענן…')
    try { const r = await ytSync({ group_id: gid }); toast(`רוענן · ${r.report.reduce((n, x) => n + (x.added || 0), 0)} סרטונים חדשים`) } catch (e) { toast(e.message) }
    await load(); setBusy('')
  }
  async function setHidden(ids, hidden) {
    await sb.from('videos').update({ hidden }).in('id', [...ids])
    setVideos(vs => vs.map(v => ids.has ? (ids.has(v.id) ? { ...v, hidden } : v) : v))
    setSel(new Set())
  }
  async function pin(v) { await sb.from('videos').update({ pinned: !v.pinned }).eq('id', v.id); load() }
  async function delSource(s) {
    if (!confirm(`להסיר את "${s.title}" ואת כל הסרטונים שהגיעו ממנו?`)) return
    await sb.from('video_sources').delete().eq('id', s.id); load()
  }
  async function toggleAuto(s) { await sb.from('video_sources').update({ auto_show: !s.auto_show }).eq('id', s.id); load() }
  async function saveGroup(x) {
    if (!x.name?.trim()) return
    if (x.id) await sb.from('video_groups').update({ name: x.name, icon: x.icon, active: x.active }).eq('id', x.id)
    else { const { data } = await sb.from('video_groups').insert({ name: x.name, icon: x.icon || '🎬', sort: groups.length + 1 }).select().single(); data && setGid(data.id) }
    setEditG(null); load()
  }
  async function delGroup(x) {
    if (!confirm(`למחוק את הקטגוריה "${x.name}" וכל הסרטונים בה?`)) return
    await sb.from('video_groups').delete().eq('id', x.id); setGid(null); load()
  }
  async function move(x, d) {
    const i = groups.findIndex(y => y.id === x.id), j = i + d
    if (j < 0 || j >= groups.length) return
    const arr = [...groups]; [arr[i], arr[j]] = [arr[j], arr[i]]
    setGroups(arr)
    await Promise.all(arr.map((y, k) => sb.from('video_groups').update({ sort: k + 1 }).eq('id', y.id)))
  }
  const total = videos.filter(v => !v.hidden).length

  return (
    <div className="card">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>🎬 ערוץ הסרטונים שלי</h2>
        <span className="muted">{total} סרטונים מוצגים · {groups.length} קטגוריות</span>
        <div className="spacer" />
        <button className="ghost small" onClick={() => setPreview(true)}>👁️ תצוגה כמו בטאבלט</button>
        <button className="ghost small" onClick={() => { navigator.clipboard?.writeText(VIDEOS_PAGE); toast('הקישור הועתק') }}>🔗 העתקת קישור</button>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>רק הסרטונים שאתם מאשרים מופיעים. התלמידים צופים בנגן נקי, בלי המלצות של יוטיוב, בלי תגובות ובלי יציאה ליוטיוב. כדי להציג בטאבלט: בפרופיל → אתרים → "ערוץ הסרטונים".</p>
      {busy && <div className="note">⏳ {busy}</div>}

      <div className="vgroups">
        {groups.map(x => (
          <button key={x.id} className={`vg ${x.id === gid ? 'on' : ''} ${x.active ? '' : 'off'}`} onClick={() => setGid(x.id)}>
            <span>{x.icon}</span>{x.name}<small>{count(x.id)}</small></button>))}
        <button className="vg add" onClick={() => setEditG({ name: '', icon: '🎬' })}>+ קטגוריה</button>
      </div>

      {editG && <div className="note vedit">
        <input placeholder="שם הקטגוריה" value={editG.name} onChange={e => setEditG({ ...editG, name: e.target.value })} autoFocus />
        <div className="icons">{ICONS.map(i => <button key={i} className={editG.icon === i ? 'on' : ''} onClick={() => setEditG({ ...editG, icon: i })}>{i}</button>)}</div>
        {editG.id && <label className="row"><input type="checkbox" checked={editG.active} onChange={e => setEditG({ ...editG, active: e.target.checked })} style={{ width: 'auto' }} /> מוצגת לתלמידים</label>}
        <div className="row"><button className="green small" onClick={() => saveGroup(editG)}>שמירה</button><button className="ghost small" onClick={() => setEditG(null)}>ביטול</button>
          {editG.id && <button className="ghost small danger" onClick={() => delGroup(editG)}>🗑️ מחיקה</button>}</div>
      </div>}

      {g && <>
        <div className="vhead">
          <h3 style={{ margin: 0 }}>{g.icon} {g.name} {!g.active && <span className="pill p-pending">מוסתרת</span>}</h3>
          <div className="row" style={{ gap: 4 }}>
            <button className="ghost small" title="הזזה ימינה" onClick={() => move(g, -1)}>→</button>
            <button className="ghost small" title="הזזה שמאלה" onClick={() => move(g, 1)}>←</button>
            <button className="ghost small" onClick={() => setEditG(g)}>✏️ עריכה</button>
            <button className="ghost small" disabled={!!busy} onClick={syncGroup}>🔄 רענון</button>
          </div>
        </div>

        <div className="playbox">
          <b>➕ הוספת סרטון, פלייליסט או ערוץ</b>
          <div className="row" style={{ marginTop: 8 }}>
            <input className="search" dir="ltr" placeholder="https://www.youtube.com/watch?v=…  ·  playlist?list=…  ·  @ערוץ" value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSource()} />
            <button className="green" disabled={!!busy} onClick={addSource}>הוספה</button>
          </div>
          <label className="row muted" style={{ marginTop: 6, gap: 6 }}><input type="checkbox" checked={autoShow} onChange={e => setAutoShow(e.target.checked)} style={{ width: 'auto' }} />
            סרטונים חדשים מערוץ או פלייליסט מוצגים מיד (בלי סימון – מחכים לאישור שלי)</label>
        </div>

        <YtPicker gid={g.id} have={new Set(all.map(v => v.yt_id))} toast={toast} onAdded={load} onPlay={setPlay} />

        {gSources.length > 0 && <div className="vsrcs">{gSources.map(s => (
          <div key={s.id} className="vsrc">
            {s.thumb ? <img src={s.thumb} alt="" /> : <span className="noicon">{s.kind === 'channel' ? '📺' : '📃'}</span>}
            <div className="lmain"><b>{s.title}</b><span className="muted">{KIND[s.kind]}{s.kind !== 'video' && ` · ${videos.filter(v => v.source_id === s.id).length} סרטונים`}{s.error ? ` · ⚠️ ${s.error}` : ''}</span></div>
            {s.kind !== 'video' && <button className={`ghost small ${s.auto_show ? '' : 'warn'}`} title="מה קורה כשמתפרסם סרטון חדש" onClick={() => toggleAuto(s)}>{s.auto_show ? '✅ חדשים מוצגים' : '⏸️ חדשים מחכים לאישור'}</button>}
            <a className="ghost small btn-l" target="_blank" href={s.kind === 'video' ? `https://youtu.be/${s.ref}` : s.kind === 'playlist' ? `https://www.youtube.com/playlist?list=${s.ref}` : `https://www.youtube.com/channel/${s.ref}`}>↗</a>
            <button className="ghost small" onClick={() => delSource(s)}>🗑️</button>
          </div>))}</div>}

        <div className="toolbar" style={{ marginTop: 14 }}>
          <input className="search" placeholder="חיפוש סרטון…" value={q} onChange={e => setQ(e.target.value)} />
          <div className="seg">{[['all', `הכול (${all.length})`], ['shown', `מוצגים (${all.filter(v => !v.hidden).length})`], ['hidden', `מוסתרים (${all.filter(v => v.hidden).length})`]].map(([k, t]) =>
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t}</button>)}</div>
        </div>
        {sel.size > 0 && <div className="bulk"><b>{sel.size} נבחרו</b>
          <button className="green small" onClick={() => setHidden(sel, false)}>👁️ להציג</button>
          <button className="ghost small" onClick={() => setHidden(sel, true)}>🚫 להסתיר</button>
          <button className="ghost small" onClick={() => setSel(new Set())}>ביטול</button></div>}
        {list.length > 0 && <div className="row" style={{ margin: '0 0 8px' }}><button className="ghost small" onClick={() => setSel(new Set(list.slice(page * PER, (page + 1) * PER).map(v => v.id)))}>סימון כל העמוד</button></div>}

        {list.length === 0 ? <p className="muted">{all.length ? 'אין סרטונים שמתאימים לסינון.' : 'עוד אין סרטונים בקטגוריה. הוסיפו קישור למעלה.'}</p> :
          <div className="vgrid">{list.slice(page * PER, (page + 1) * PER).map(v => (
            <div key={v.id} className={`vcard ${v.hidden ? 'hid' : ''} ${sel.has(v.id) ? 'sel' : ''}`}>
              <div className="vthumb" onClick={() => setPlay(v)}>
                <img src={v.thumb || `https://i.ytimg.com/vi/${v.yt_id}/hqdefault.jpg`} loading="lazy" alt="" />
                <span className="vplay">▶</span>
                {v.pinned && <span className="vpin">📌</span>}
                {v.hidden && <span className="vhid">מוסתר</span>}
              </div>
              <div className="vbody">
                <label className="vchk"><input type="checkbox" checked={sel.has(v.id)} onChange={e => { const n = new Set(sel); e.target.checked ? n.add(v.id) : n.delete(v.id); setSel(n) }} /></label>
                <span className="vtitle" title={v.title}>{v.title || v.yt_id}</span>
              </div>
              <div className="vacts">
                <button className={`small ${v.hidden ? 'green' : 'ghost'}`} onClick={() => setHidden(new Set([v.id]), !v.hidden)}>{v.hidden ? '👁️ להציג' : '🚫 להסתיר'}</button>
                <button className="ghost small" title="הצמדה לראש הרשימה" onClick={() => pin(v)}>{v.pinned ? '📌 מוצמד' : '📌'}</button>
              </div>
            </div>))}</div>}
        {list.length > PER && <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <button className="ghost small" disabled={page === 0} onClick={() => setPage(page - 1)}>הקודם</button>
          <span className="muted">עמוד {page + 1} מתוך {Math.ceil(list.length / PER)}</span>
          <button className="ghost small" disabled={(page + 1) * PER >= list.length} onClick={() => setPage(page + 1)}>הבא</button></div>}
      </>}

      {preview && <div className="vpreview">
        <div className="vpreview-bar"><b>👁️ כך זה נראה בטאבלט</b><div className="spacer" />
          <a className="ghost small btn-l" href={VIDEOS_PAGE} target="_blank" rel="noopener">פתיחה בחלון חדש ↗</a>
          <button className="green small" onClick={() => setPreview(false)}>✕ חזרה לפאנל</button></div>
        <iframe src={`${VIDEOS_PAGE}?app=1`} title="תצוגה מקדימה" allow="autoplay; encrypted-media; fullscreen" allowFullScreen />
      </div>}
      {play && <div className="modal-bg" onClick={() => setPlay(null)}><div className="vmodal" onClick={e => e.stopPropagation()}>
        <div className="vframe"><iframe src={`https://www.youtube-nocookie.com/embed/${play.yt_id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&hl=he`} allow="autoplay; encrypted-media; fullscreen" allowFullScreen title={play.title} /></div>
        <div className="row" style={{ marginTop: 8 }}><b style={{ flex: 1 }}>{play.title}</b>
          {!play.preview && <button className={`small ${play.hidden ? 'green' : 'ghost'}`} onClick={() => { setHidden(new Set([play.id]), !play.hidden); setPlay({ ...play, hidden: !play.hidden }) }}>{play.hidden ? '👁️ להציג' : '🚫 להסתיר'}</button>}
          <button className="ghost small" onClick={() => setPlay(null)}>סגירה</button></div>
      </div></div>}
    </div>
  )
}

/** Search YouTube or open a playlist / channel link, pick some or all videos, add them to the category. */
function YtPicker({ gid, have, toast, onAdded, onPlay }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)   // {title, videos}
  const [pick, setPick] = useState(new Set())
  const [busy, setBusy] = useState('')
  const isLink = s => /youtu\.?be|list=|^@|^(PL|UC)[\w-]{10,}/.test(s.trim())
  async function go() {
    const s = q.trim(); if (!s) return
    setBusy(isLink(s) ? 'פותח את הקישור…' : 'מחפש ביוטיוב…'); setPick(new Set())
    try {
      const r = await ytSync(isLink(s) ? { preview: s } : { search: s })
      setRes({ title: r.title || (isLink(s) ? (r.kind === 'channel' ? 'ערוץ' : r.kind === 'playlist' ? 'פלייליסט' : 'סרטון') : `תוצאות עבור "${s}"`), videos: r.videos || [] })
      if (!r.videos?.length) toast('לא נמצאו סרטונים')
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  const fresh = (res?.videos || []).filter(v => !have.has(v.id))
  async function add(list) {
    if (!list.length) return
    setBusy(`מוסיף ${list.length} סרטונים…`)
    try {
      const r = await ytSync({ addVideos: { group_id: gid, videos: list.map(v => ({ id: v.id, title: v.title })) } })
      toast(`נוספו ${r.added} סרטונים${r.skipped ? ` · ${r.skipped} כבר היו בקטגוריה` : ''}`)
      setPick(new Set()); await onAdded()
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  const toggle = id => { const n = new Set(pick); n.has(id) ? n.delete(id) : n.add(id); setPick(n) }
  return <div className="playbox ytpick">
    <b>🔍 חיפוש ביוטיוב או בחירה מתוך פלייליסט</b>
    <div className="muted" style={{ fontSize: 13 }}>כתבו נושא לחיפוש, או הדביקו קישור לפלייליסט או לערוץ, ובחרו אילו סרטונים להוסיף.</div>
    <div className="row" style={{ marginTop: 8 }}>
      <input className="search" placeholder="למשל: שירי אלף בית · או קישור playlist?list=…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
      <button className="green" disabled={!!busy} onClick={go}>{q.trim() && isLink(q) ? '📃 פתיחה' : '🔍 חיפוש'}</button>
      {res && <button className="ghost small" onClick={() => { setRes(null); setPick(new Set()) }}>✕</button>}
    </div>
    {busy && <div className="note" style={{ marginTop: 8 }}>⏳ {busy}</div>}
    {res && <>
      <div className="bulk" style={{ marginTop: 10 }}>
        <b style={{ flex: 1 }}>{res.title} · {res.videos.length} סרטונים{res.videos.length - fresh.length ? ` (${res.videos.length - fresh.length} כבר בקטגוריה)` : ''}</b>
        <button className="ghost small" onClick={() => setPick(pick.size === fresh.length ? new Set() : new Set(fresh.map(v => v.id)))}>{pick.size === fresh.length && fresh.length ? 'ביטול סימון' : 'סמן הכול'}</button>
        <button className="green small" disabled={!pick.size || !!busy} onClick={() => add(fresh.filter(v => pick.has(v.id)))}>➕ הוספת נבחרים ({pick.size})</button>
        <button className="ghost small" disabled={!fresh.length || !!busy} onClick={() => add(fresh)}>➕ הוספת כולם ({fresh.length})</button>
      </div>
      <div className="vgrid">{res.videos.map(v => { const inCat = have.has(v.id); return (
        <div key={v.id} className={`vcard ${pick.has(v.id) ? 'sel' : ''} ${inCat ? 'hid' : ''}`}>
          <div className="vthumb" onClick={() => onPlay({ yt_id: v.id, title: v.title, preview: true })}>
            <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} loading="lazy" alt="" />
            <span className="vplay">▶</span>
            {v.duration && <span className="vdur">{v.duration}</span>}
            {inCat && <span className="vhid">✓ כבר בקטגוריה</span>}
          </div>
          <div className="vbody" onClick={() => !inCat && toggle(v.id)} style={{ cursor: inCat ? 'default' : 'pointer' }}>
            <label className="vchk"><input type="checkbox" disabled={inCat} checked={inCat || pick.has(v.id)} readOnly /></label>
            <span className="vtitle" title={v.title}>{v.title}{v.channel && <small className="muted" style={{ display: 'block' }}>{v.channel}{v.views ? ` · ${v.views}` : ''}</small>}</span>
          </div>
        </div>) })}</div>
    </>}
  </div>
}

/** Profile box: show the video channel on the tablet home screen, choose categories. */
export function ProfileVideos({ draft, set }) {
  const [groups, setGroups] = useState([])
  useEffect(() => { sb.from('video_groups').select('id,name,icon,active').order('sort').then(({ data }) => setGroups(data || [])) }, [])
  const link = draft.links.find(l => (l.url || '').startsWith(VIDEOS_PAGE))
  const chosen = useMemo(() => { try { return new URL(link?.url).searchParams.get('g')?.split(',').filter(Boolean) || [] } catch { return [] } }, [link?.url])
  const mk = ids => `${VIDEOS_PAGE}?app=1${ids.length ? `&g=${ids.join(',')}` : ''}`
  const put = (ids, on = true) => {
    const rest = draft.links.filter(l => l !== link)
    set(['links'], on ? [{ title: link?.title || '🎬 סרטונים', url: mk(ids), show: true, icon: 'https://robokeff.github.io/tabletkeff/icon-512.png' }, ...rest] : rest)
  }
  return (
    <div className="playbox" style={{ marginBottom: 12 }}>
      <div className="row"><b>🎬 ערוץ הסרטונים בטאבלט</b><div className="spacer" />
        <label className="switch"><input type="checkbox" checked={!!link} onChange={e => put(chosen, e.target.checked)} /><span /></label></div>
      <div className="muted">אריח "סרטונים" במסך הבית, עם הסרטונים שאישרתם בלבד.</div>
      {link && <>
        <div className="muted" style={{ margin: '8px 0 4px' }}>קטגוריות שיוצגו ({chosen.length ? chosen.length : 'כולן'}):</div>
        <div className="wchecks">{groups.map(gr => {
          const on = chosen.includes(gr.id)
          return <label key={gr.id} className={`wcheck ${on ? 'on' : ''}`}><input type="checkbox" checked={on} onChange={e => put(e.target.checked ? [...chosen, gr.id] : chosen.filter(x => x !== gr.id))} />{gr.icon} {gr.name}</label>
        })}</div>
        <div className="muted" style={{ fontSize: 13 }}>בלי סימון = כל הקטגוריות.</div>
      </>}
    </div>
  )
}
