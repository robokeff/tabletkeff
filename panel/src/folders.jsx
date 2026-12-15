import React, { useEffect, useMemo, useState } from 'react'
import { reportError } from './errlog.js'
import { sb } from './supabase.js'
import { useLinkIcons } from './linkicons.js'

const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
const favOf = u => { const h = hostOf(u); return h ? `https://www.google.com/s2/favicons?sz=64&domain=${h}` : '' }
function ItemPic({ src, kind }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [src])
  return src && !bad ? <img src={src} alt="" onError={() => setBad(true)} /> : <span>{kind === 'app' ? '📱' : '🔗'}</span>
}

// Folders of links and apps per profile.
// Agent v100 has no folders: the server sends each folder as one link tile that opens folder.html
// with its links. Apps inside a folder stay on the home screen until a new agent version.

export const linkKeyF = u => (u || '').trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '')
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10))
export const FOLDER_COLORS = ['#5ab9e9', '#d85984', '#8eb946', '#f2b945', '#7b6cd9', '#ef7d4a', '#2bb3a3', '#1e2b3e']
const EMOJIS = ['📁', '🎮', '📚', '🧮', '🔢', '🔤', '✏️', '🎨', '🎵', '🧪', '🔬', '🌍', '🗺️', '🧩', '🤖', '💻', '📺', '🎬', '⚽', '🏀', '🧘', '🌈', '⭐', '❤️', '🐾', '🌱', '🚀', '🏫', '📖', '🕍', '🇮🇱', '🇬🇧', '🧠', '🎲', '📷', '🍎']

/** Draws the folder tile picture (PNG) in the browser: coloured folder + symbol. */
export function folderIconCanvas(color, emoji) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S
  const x = c.getContext('2d')
  const rr = (X, Y, W, H, R) => { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); x.fill() }
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f))); return `rgb(${ch(16)},${ch(8)},${ch(0)})` }
  const col = /^#[0-9a-f]{6}$/i.test(color || '') ? color : FOLDER_COLORS[0]
  x.fillStyle = shade(col, 0.78); rr(20, 45, 95, 42, 14); rr(20, 66, 216, 150, 20)
  x.fillStyle = col; rr(20, 88, 216, 132, 20)
  x.font = '92px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'
  x.fillText(emoji || '📁', 128, 158)
  return c
}

/** Before saving: drop items that are no longer in the profile, draw + upload changed folder pictures. */
export async function prepareFolders(draft, toast) {
  const folders = Array.isArray(draft.folders) ? draft.folders : []
  const names = new Set(); const problems = []
  for (const f of folders) {
    const n = (f.name || '').trim()
    if (!n) problems.push('יש תיקייה בלי שם. כתבו לה שם או מחקו אותה.')
    else if (names.has(n)) problems.push(`יש שתי תיקיות בשם "${n}". צריך שם אחר לכל תיקייה.`)
    names.add(n)
  }
  if (problems.length) { toast('לא נשמר: ' + problems[0]); return null }
  const lk = new Set(draft.links.map(l => linkKeyF(l.url))), pk = new Set(draft.apps.map(a => a.package))
  let dropped = 0, iconFail = []
  const out = []
  for (const f of folders) {
    const links = (f.links || []).filter(u => lk.has(linkKeyF(u))), apps = (f.apps || []).filter(p => pk.has(p))
    dropped += (f.links || []).length - links.length + (f.apps || []).length - apps.length
    const g = { ...f, name: f.name.trim(), links, apps }
    const key = `${g.color}|${g.emoji}`
    if (!g.icon || g.icon_key !== key) {
      try {
        const blob = await new Promise((res, rej) => folderIconCanvas(g.color, g.emoji).toBlob(b => b ? res(b) : rej(new Error('ציור הסמל נכשל')), 'image/png'))
        const path = `folders/${draft.id}/${g.id}-${Date.now().toString(36)}.png`
        const { error } = await sb.storage.from('media').upload(path, blob, { upsert: true, contentType: 'image/png' })
        if (error) throw error
        g.icon = sb.storage.from('media').getPublicUrl(path).data.publicUrl; g.icon_key = key
      } catch (e) { iconFail.push(g.name); console.warn(e); if (!e?.statusCode) reportError(`סמל תיקייה: ${g.name}`, e, { profile: draft.name || draft.id }) }
    }
    out.push(g)
  }
  if (dropped) toast(`${dropped} פריטים הוצאו מתיקיות כי הם כבר לא בפרופיל`)
  if (iconFail.length) toast(`לא הצלחנו להעלות את הסמל של ${iconFail.join(', ')}. התיקייה תופיע עם סמל תיקייה רגיל, ואפשר לשמור שוב כדי לנסות.`)
  return out
}

function FolderPic({ color, emoji, size = 56 }) {
  const [src, setSrc] = useState('')
  useEffect(() => { try { setSrc(folderIconCanvas(color, emoji).toDataURL()) } catch { setSrc('') } }, [color, emoji])
  return src ? <img src={src} alt="" style={{ width: size, height: size, flex: 'none' }} /> : <span style={{ fontSize: size * 0.7 }}>📁</span>
}

export function FoldersTab({ draft, set, library, toast, Seg }) {
  const folders = Array.isArray(draft.folders) ? draft.folders : []
  const [openId, setOpenId] = useState(null)
  const setFolders = fs => set(['folders'], fs)
  const upd = (id, patch) => setFolders(folders.map(f => f.id === id ? { ...f, ...patch } : f))
  const move = (i, j) => { if (j < 0 || j >= folders.length) return; const a = [...folders]; const [x] = a.splice(i, 1); a.splice(j, 0, x); setFolders(a) }
  const linkOf = u => draft.links.find(l => linkKeyF(l.url) === linkKeyF(u))
  const appOf = p => draft.apps.find(a => a.package === p)

  function add() {
    let n = 'תיקייה חדשה', k = 2
    while (folders.some(f => f.name.trim() === n)) n = `תיקייה חדשה ${k++}`
    const f = { id: uid(), name: n, emoji: '📁', color: FOLDER_COLORS[folders.length % FOLDER_COLORS.length], links: [], apps: [] }
    setFolders([...folders, f]); setOpenId(f.id)
  }
  function remove(f) {
    const cnt = (f.links || []).length + (f.apps || []).length
    if (!confirm(`למחוק את התיקייה "${f.name}"?${cnt ? `\nה-${cnt} פריטים שבה לא יימחקו מהפרופיל. הם יחזרו למקום שלהם לפני התיקייה.` : ''}`)) return
    setFolders(folders.filter(x => x.id !== f.id)); if (openId === f.id) setOpenId(null)
  }
  const open = folders.find(f => f.id === openId)
  const appsInFolders = folders.reduce((n, f) => n + (f.apps || []).filter(appOf).length, 0)

  return (
    <div>
      <div className="note legend">
        <b>📁 תיקיות</b> מקבצות כמה קישורים ואפליקציות לאריח אחד במסך הבית. לחיצה על האריח בטאבלט פותחת את התיקייה.
        קישור שמסומן ב-🏠 מופיע גם במסך הבית וגם בתיקייה. בלי 🏠 הוא מופיע רק בתוך התיקייה. אחרי שינוי לוחצים <b>💾 שמירה ושליחה לטאבלטים</b>.
      </div>
      <div className="note" style={{ background: '#eef6fd', marginTop: 0, marginBottom: 12 }}>
        <b>📱 אפליקציות בתיקייה:</b> הטאבלטים כרגע על גרסה 100, שיודעת להציג בתיקייה רק קישורים.
        אפליקציה שתכניסו לתיקייה תישמר בה, אבל עד עדכון אפליקציית הטאבלט היא תמשיך להופיע במסך הבית כרגיל.
        {appsInFolders > 0 && <> כרגע יש <b>{appsInFolders}</b> אפליקציות בתיקיות שמחכות לעדכון.</>}
      </div>
      <div className="row" style={{ marginBottom: 12, gap: 10 }}>
        <button className="green small" onClick={add}>+ תיקייה חדשה</button>
        <span className="muted">איפה התיקיות במסך הבית:</span>
        <Seg value={draft.settings.folders_pos === 'end' ? 'end' : 'start'} onChange={v => set(['settings', 'folders_pos'], v)} options={[['start', 'לפני הקישורים'], ['end', 'אחרי הקישורים']]} />
      </div>
      <div className="row" style={{ marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
        <span className="muted">🔍 חיפוש משחקים במסך הבית:</span>
        <Seg value={draft.settings.home_search ? 'on' : 'off'} onChange={v => set(['settings', 'home_search'], v === 'on')} options={[['off', 'לפי הקבוצה'], ['on', 'בכל הקבוצות של הפרופיל']]} />
        <small className="muted">אריח חיפוש ראשון במסך הבית, שמוצא משחקים במסך הבית, בתוך התיקיות ובכל מה שמאושר לצפייה. אפשר להדליק גם לקבוצה אחת בלבד במסך הקבוצות.</small>
      </div>
      {folders.length === 0 && <p className="muted">עוד אין תיקיות בפרופיל הזה. לוחצים "+ תיקייה חדשה", נותנים שם, סמל וצבע, ומוסיפים לתוכה קישורים ואפליקציות.</p>}
      <div className="flist">
        {folders.map((f, i) => {
          const nl = (f.links || []).filter(linkOf).length, na = (f.apps || []).filter(appOf).length
          return (
            <div key={f.id} className={`fcard ${openId === f.id ? 'on' : ''}`} onClick={() => setOpenId(openId === f.id ? null : f.id)}>
              <FolderPic color={f.color} emoji={f.emoji} size={48} />
              <div className="lmain"><b>{f.name || 'בלי שם'}</b>
                <span className="muted">🔗 {nl} קישורים · 📱 {na} אפליקציות{nl === 0 ? ' · לא תופיע בטאבלט עד שיהיה בה קישור' : ''}</span></div>
              <button className="icon" title="למעלה" onClick={e => { e.stopPropagation(); move(i, i - 1) }}>▲</button>
              <button className="icon" title="למטה" onClick={e => { e.stopPropagation(); move(i, i + 1) }}>▼</button>
              <button className="icon" title="מחיקת התיקייה" onClick={e => { e.stopPropagation(); remove(f) }}>🗑</button>
            </div>)
        })}
      </div>
      {open && <FolderEditor key={open.id} f={open} folders={folders} draft={draft} set={set} library={library} upd={upd} setFolders={setFolders} linkOf={linkOf} appOf={appOf} toast={toast} onClose={() => setOpenId(null)} onDelete={() => remove(open)} />}
    </div>
  )
}

function FolderEditor({ f, folders, draft, set, library, upd, setFolders, linkOf, appOf, toast, onClose, onDelete }) {
  const [q, setQ] = useState('')
  const [drag, setDrag] = useState(null)
  const [customEmoji, setCustomEmoji] = useState('')
  const li = useLinkIcons(toast, library)
  const items = [...(f.links || []).map(u => ({ k: 'l:' + u, kind: 'link', v: u })), ...(f.apps || []).map(p => ({ k: 'a:' + p, kind: 'app', v: p }))]
  const folderOfLink = u => folders.find(x => (x.links || []).some(y => linkKeyF(y) === linkKeyF(u)))
  const folderOfApp = p => folders.find(x => (x.apps || []).includes(p))

  // put a link/app in this folder (taking it out of any other folder)
  function addItem(kind, v) {
    setFolders(folders.map(x => {
      if (kind === 'link') {
        const rest = (x.links || []).filter(y => linkKeyF(y) !== linkKeyF(v))
        return x.id === f.id ? { ...x, links: [...rest, v] } : { ...x, links: rest }
      }
      const rest = (x.apps || []).filter(y => y !== v)
      return x.id === f.id ? { ...x, apps: [...rest, v] } : { ...x, apps: rest }
    }))
  }
  function addFromLibrary(x) {
    const had = linkOf(x.url)
    if (!had) set(['links'], [...draft.links, { title: x.title, url: x.url, show: false }])
    addItem('link', x.url)
    toast(had && had.show !== false ? `"${x.title}" נוסף לתיקייה ונשאר גם במסך הבית` : `"${x.title}" נוסף לתיקייה (רק בתוך התיקייה)`)
  }
  const toggleHome = l => {
    const on = l.show === false
    set(['links'], draft.links.map(x => linkKeyF(x.url) === linkKeyF(l.url) ? { ...x, show: on } : x))
    toast(on ? `"${l.title || l.url}" יופיע גם במסך הבית וגם בתיקייה` : `"${l.title || l.url}" יופיע רק בתוך התיקייה`)
  }
  const removeItem = it => upd(f.id, it.kind === 'link' ? { links: f.links.filter(u => u !== it.v) } : { apps: f.apps.filter(p => p !== it.v) })
  function moveTo(it, toId) {
    if (!toId) return
    setFolders(folders.map(x => {
      const without = it.kind === 'link' ? { ...x, links: (x.links || []).filter(u => u !== it.v) } : { ...x, apps: (x.apps || []).filter(p => p !== it.v) }
      if (x.id !== toId) return without
      return it.kind === 'link' ? { ...without, links: [...without.links, it.v] } : { ...without, apps: [...without.apps, it.v] }
    }))
    toast(`הועבר לתיקייה "${folders.find(x => x.id === toId)?.name}"`)
  }
  function reorder(i, j) {
    if (j < 0 || j >= items.length) return
    const a = [...items]; const [x] = a.splice(i, 1); a.splice(j, 0, x)
    upd(f.id, { links: a.filter(y => y.kind === 'link').map(y => y.v), apps: a.filter(y => y.kind === 'app').map(y => y.v) })
  }
  const labelOf = it => it.kind === 'link' ? (linkOf(it.v)?.title || it.v) : (appOf(it.v)?.name || it.v)

  const norm = t => (t || '').toLowerCase()
  const words = norm(q).split(/\s+/).filter(Boolean)
  const match = s => words.every(w => norm(s).includes(w))
  // "משחקי קלוד" (admin-only mark from the whitelist) can be searched here too
  const claudeKeys = useMemo(() => new Set(library.filter(x => x.kind === 'link' && x.claude_game).map(x => linkKeyF(x.url))), [library])
  const isClaude = u => claudeKeys.has(linkKeyF(u))
  const cw = u => isClaude(u) ? ' משחקי קלוד משחקי קלאוד claude' : ''
  const candLinks = useMemo(() => draft.links.filter(l => !(f.links || []).some(u => linkKeyF(u) === linkKeyF(l.url)) && match(`${l.title} ${l.url}${cw(l.url)}`)), [draft.links, f.links, q, claudeKeys])
  const candApps = useMemo(() => draft.apps.filter(a => !(f.apps || []).includes(a.package) && match(`${a.name} ${a.package}`)), [draft.apps, f.apps, q])
  const candLib = useMemo(() => words.length ? library.filter(x => x.kind === 'link' && !linkOf(x.url) && match(`${x.title} ${x.url} ${(x.subjects || []).join(' ')}${x.claude_game ? ' משחקי קלוד משחקי קלאוד claude' : ''}`)).slice(0, 40) : [], [library, draft.links, q])

  return (
    <div className="playbox fedit" style={{ marginTop: 14 }}>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <FolderPic color={f.color} emoji={f.emoji} size={84} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <label className="muted">שם התיקייה (מופיע מתחת לאריח בטאבלט)</label>
          <input value={f.name} maxLength={60} onChange={e => upd(f.id, { name: e.target.value })} style={{ width: '100%', fontSize: 18 }} />
          {!f.name.trim() && <div style={{ color: '#c0392b', fontSize: 13 }}>צריך שם לתיקייה</div>}
          {f.name.trim() && folders.some(x => x.id !== f.id && x.name.trim() === f.name.trim()) && <div style={{ color: '#c0392b', fontSize: 13 }}>כבר יש תיקייה בשם הזה</div>}
          <div className="muted" style={{ marginTop: 8 }}>צבע</div>
          <div className="row" style={{ gap: 6 }}>
            {FOLDER_COLORS.map(c => <button key={c} className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }} title={c} onClick={() => upd(f.id, { color: c })} />)}
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : '#5ab9e9'} onChange={e => upd(f.id, { color: e.target.value })} title="צבע אחר" />
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="ghost small" onClick={onClose}>סגירה</button>
          <button className="ghost small" onClick={onDelete}>🗑 מחיקה</button>
        </div>
      </div>
      <div className="muted" style={{ marginTop: 10 }}>סמל</div>
      <div className="emojis">
        {EMOJIS.map(e => <button key={e} className={f.emoji === e ? 'on' : ''} onClick={() => upd(f.id, { emoji: e })}>{e}</button>)}
        <input placeholder="סמל אחר" value={customEmoji} maxLength={4} onChange={e => setCustomEmoji(e.target.value)} style={{ width: 90 }} />
        <button className="ghost small" onClick={() => { const v = customEmoji.trim(); if (!v) return toast('כתבו או הדביקו סמל (אימוג׳י) אחד'); upd(f.id, { emoji: [...v].slice(0, 2).join('') }); setCustomEmoji('') }}>החלה</button>
      </div>

      <h4 style={{ margin: '16px 0 6px' }}>בתוך התיקייה ({items.length})</h4>
      {items.length === 0 ? <p className="muted">התיקייה ריקה. מוסיפים פריטים מהרשימה למטה.</p> :
        <div className="fitems">{items.map((it, i) => {
          const l = it.kind === 'link' ? linkOf(it.v) : null, a = it.kind === 'app' ? appOf(it.v) : null
          const missing = it.kind === 'link' ? !l : !a
          const name = labelOf(it)
          const pic = it.kind === 'link' ? (l ? li.picOf(l, favOf(l.url)) : favOf(it.v)) : a?.icon_url
          return (
            <div key={it.k} className={`fitem ${drag === i ? 'drag' : ''} ${missing ? 'missing' : ''}`} draggable onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()}
              onDrop={() => { if (drag != null) reorder(drag, i); setDrag(null) }} onDragEnd={() => setDrag(null)}>
              <span className="hn" title="אפשר לגרור כדי לשנות סדר">{i + 1}</span>
              <span className="fic"><ItemPic src={pic} kind={it.kind} /></span>
              <div className="ftxt">
                <b title={name}>{name}</b>
                <small>{missing ? 'לא נמצא בפרופיל, ייצא מהתיקייה בשמירה'
                  : it.kind === 'app' ? <><span className="pill p-pending" title="יופיע בתיקייה אחרי עדכון אפליקציית הטאבלט">ממתין לעדכון</span> אפליקציה</>
                  : <>{l.show !== false ? '🏠 גם במסך הבית · ' : ''}{hostOf(it.v) || 'קישור'}</>}</small>
              </div>
              <div className="fact">
                {l && <button className={`icon ${l.show !== false ? 'on' : ''}`} title={l.show !== false ? 'מופיע גם במסך הבית. לחיצה תשאיר אותו רק בתיקייה' : 'רק בתוך התיקייה. לחיצה תוסיף אותו גם למסך הבית'}
                  onClick={() => toggleHome(l)} style={{ opacity: l.show !== false ? 1 : .45 }}>🏠</button>}
                <button className="icon" title="למעלה" disabled={i === 0} onClick={() => reorder(i, i - 1)}>▲</button>
                <button className="icon" title="למטה" disabled={i === items.length - 1} onClick={() => reorder(i, i + 1)}>▼</button>
                {folders.length > 1 && <select value="" title="העברה לתיקייה אחרת" onChange={e => moveTo(it, e.target.value)}>
                  <option value="">↪</option>{folders.filter(x => x.id !== f.id).map(x => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}</select>}
                <button className="icon" title="הוצאה מהתיקייה" onClick={() => removeItem(it)}>✕</button>
              </div>
            </div>)
        })}</div>}

      <h4 style={{ margin: '16px 0 6px' }}>הוספה לתיקייה</h4>
      <div className="row" style={{ gap: 6 }}>
        <input className="search" placeholder="🔍 חיפוש קישור או אפליקציה בפרופיל, או אתר מהרשימה הלבנה…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: 1 }} />
        {claudeKeys.size > 0 && <button className={`small claudechip ${q === 'משחקי קלוד' ? 'on' : ''}`} title="הצגת המשחקים שנבנו עם Claude (הסימון לא מופיע בטאבלט)" onClick={() => setQ(q === 'משחקי קלוד' ? '' : 'משחקי קלוד')}>🤖 משחקי קלוד</button>}
      </div>
      <div className="fpick">
        {candApps.slice(0, 40).map(a => { const of = folderOfApp(a.package); return (
          <button key={'a' + a.package} className="fadd" onClick={() => { addItem('app', a.package); if (of) toast(`הועבר מהתיקייה "${of.name}"`) }}>
            <span className="fic"><ItemPic src={a.icon_url} kind="app" /></span>
            <span className="ftx"><span>{a.name || a.package}</span>{of ? <small>📁 {of.name}</small> : <small>אפליקציה</small>}</span></button>) })}
        {candLinks.slice(0, 80).map(l => { const of = folderOfLink(l.url); return (
          <button key={'l' + l.url} className="fadd" onClick={() => { addItem('link', l.url); if (of) toast(`הועבר מהתיקייה "${of.name}"`) }}>
            <span className="fic"><ItemPic src={li.picOf(l, favOf(l.url))} kind="link" /></span>
            <span className="ftx"><span>{l.title || l.url}</span>{of ? <small>📁 {of.name}{l.show !== false ? ' · 🏠 גם במסך הבית' : ''}</small> : l.show === false ? <small>🔓 מותר</small> : <small>{isClaude(l.url) ? '🤖 משחקי קלוד · ' : ''}{hostOf(l.url)}</small>}</span></button>) })}
        {candLib.map(x => (
          <button key={'x' + x.id} className="fadd lib" onClick={() => addFromLibrary(x)} title="האתר יתווסף לפרופיל ולתיקייה">
            <span className="fic"><ItemPic src={li.picOf(x, favOf(x.url))} kind="link" /></span>
            <span className="ftx"><span>➕ {x.title}</span><small>{x.claude_game ? '🤖 משחקי קלוד · ' : ''}מהרשימה הלבנה</small></span></button>))}
        {candApps.length + candLinks.length + candLib.length === 0 && <p className="muted">{q ? 'לא נמצא. נסו מילה אחרת, או הוסיפו את האתר קודם בלשונית "אתרים".' : 'כל הקישורים והאפליקציות של הפרופיל כבר בתיקייה הזו.'}</p>}
        {(candLinks.length > 80 || candApps.length > 40) && <p className="muted">מוצגים חלק מהפריטים. אפשר לחפש כדי למצוא פריט מסוים.</p>}
      </div>
    </div>
  )
}
