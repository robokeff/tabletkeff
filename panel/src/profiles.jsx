import { ScheduleEditor } from './sched.jsx'
import React, { useEffect, useMemo, useState } from 'react'
import { sb, SUPABASE_URL } from './supabase.js'
import { BrandEditor, uploadImage } from './brands.jsx'
import { ProfileVideos } from './videos.jsx'

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
export const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
export const shortUrl = (u, n = 38) => {
  try { const x = new URL(u); const s = x.hostname.replace(/^www\./, '') + (x.pathname !== '/' ? decodeURIComponent(x.pathname) : ''); return s.length > n ? s.slice(0, n - 1) + '…' : s } catch { return (u || '').slice(0, n) }
}
export const fav = u => { const h = host(u); return h ? `https://www.google.com/s2/favicons?sz=64&domain=${h}` : '' }
export const normUrl = u => (u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '')
// exact identity of one link (query string kept), so choosing one link never changes another
export const linkKey = u => (u || '').trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '')

export async function playSearch(body) {
  const { data: { session } } = await sb.auth.getSession()
  const r = await fetch(`${SUPABASE_URL}/functions/v1/play-search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify(body),
  })
  const j = await r.json()
  if (j.error) throw new Error(j.error)
  return j.results || []
}

const emptyProfile = () => ({
  name: 'פרופיל חדש', apps: [], links: [],
  settings: { landscape: true, exit_code: String(Math.floor(1000 + Math.random() * 9000)), restrict_sites: true, allowed_domains: [], wallpaper_url: '', screen_timeout_sec: 0 },
  schedule: { enabled: false, days: {} },
})

const SetRow = ({ title, desc, children }) => <div className="setrow"><div><b>{title}</b>{desc && <div className="muted">{desc}</div>}</div><div>{children}</div></div>
const Switch = ({ on, onChange }) => <label className="switch"><input type="checkbox" checked={!!on} onChange={e => onChange(e.target.checked)} /><span /></label>

const Seg = ({ value, options, onChange }) => (
  <div className="seg">{options.map(([k, t]) => <button key={k} className={value === k ? 'on ' + k : ''} onClick={() => onChange(k)}>{t}</button>)}</div>
)

export function Profiles({ profiles, groups, devices, library, brands = [], load, toast, focus }) {
  const [selId, setSelId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [tab, setTab] = useState('sites')
  const [pq, setPq] = useState('')
  const cur = profiles.find(p => p.id === selId)
  useEffect(() => { if (!selId && profiles.length) setSelId(profiles[0].id) }, [profiles.length])
  useEffect(() => { if (focus?.type === 'profile') { setSelId(focus.id); setTab('sites') } }, [focus?.at])
  useEffect(() => { setDraft(cur ? JSON.parse(JSON.stringify(cur)) : null) }, [selId, cur?.updated_at])
  const dirty = draft && cur && JSON.stringify(draft) !== JSON.stringify(cur)
  const set = (path, v) => setDraft(d => {
    const n = JSON.parse(JSON.stringify(d)); let o = n
    path.slice(0, -1).forEach(k => { o[k] = o[k] ?? {}; o = o[k] }); o[path.at(-1)] = v; return n
  })
  const groupsOf = id => groups.filter(g => g.profile_id === id)
  // real numbers: groups that have tablets, tablets, and tablets that synced after the last profile change
  const stats = p => {
    const gs = groupsOf(p.id), ids = new Set(gs.map(g => g.id))
    const ds = devices.filter(d => ids.has(d.group_id))
    const t = p.updated_at ? new Date(p.updated_at).getTime() : 0
    return {
      groups: new Set(ds.map(d => d.group_id)).size, allGroups: gs.length, devs: ds.length,
      synced: ds.filter(d => d.last_seen && new Date(d.last_seen).getTime() >= t).length,
      online: ds.filter(d => d.last_seen && Date.now() - new Date(d.last_seen).getTime() < 10 * 60e3).length,
    }
  }
  const statLine = st => `🏫 ${st.groups} קבוצות פעילות${st.allGroups > st.groups ? ` (מתוך ${st.allGroups})` : ''} · 📟 ${st.devs} מכשירים · ✅ ${st.synced} מסונכרנים`

  async function create(from, keepName) {
    const base = from ? { ...JSON.parse(JSON.stringify(from)), name: keepName ? from.name : `${from.name} (העתק)` } : emptyProfile()
    delete base.id; delete base.created_at; delete base.updated_at; delete base.sf_id
    const { data, error } = await sb.from('profiles').insert(base).select().single()
    if (error) return toast(error.message)
    await load(); setSelId(data.id); toast(from ? 'הפרופיל שוכפל' : 'נוצר פרופיל חדש')
  }
  async function save() {
    const { id, created_at, updated_at, sf_id, ...rest } = draft
    const { error } = await sb.from('profiles').update(rest).eq('id', id)
    if (error) return toast(error.message)
    const gids = groupsOf(id).map(g => g.id)
    const ids = devices.filter(d => gids.includes(d.group_id)).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: 'profile_saved', details: { profile: draft.name } })
    toast(`נשמר ונשלח ל-${ids.length} מכשירים`); load()
  }
  async function remove(p) {
    const g = groupsOf(p.id)
    if (!confirm(`למחוק את הפרופיל "${p.name}"?${g.length ? `\n${g.length} קבוצות יישארו בלי פרופיל.` : ''}`)) return
    await sb.from('profiles').delete().eq('id', p.id); setSelId(null); load(); toast('הפרופיל נמחק')
  }

  const plist = profiles.filter(p => !pq || p.name.includes(pq))
  const home = draft?.links.filter(l => l.show !== false).length || 0
  const allow = draft?.links.filter(l => l.show === false).length || 0

  return (
    <div className="split">
      <aside className="card side">
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>פרופילים</h2><div className="spacer" />
          <button className="green small" onClick={() => create()}>+ חדש</button>
        </div>
        <input placeholder="חיפוש פרופיל…" value={pq} onChange={e => setPq(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
        <div className="side-list">
          {plist.map(p => (
            <div key={p.id} className={`plist ${p.id === selId ? 'on' : ''}`} onClick={() => { if (dirty && !confirm('יש שינויים שלא נשמרו. לעבור בכל זאת?')) return; setSelId(p.id) }}>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <b style={{ flex: 1 }}>{p.name}</b>
                <button className="icon" title="שכפול פרופיל" onClick={e => { e.stopPropagation(); const n = prompt('שם לפרופיל החדש:', `${p.name} (העתק)`); if (n) create({ ...p, name: n }, true) }}>⧉</button>
                <button className="icon" title="מחיקה" onClick={e => { e.stopPropagation(); remove(p) }}>🗑</button>
              </div>
              <div className="muted">🔗 {p.links.length} · 📱 {p.apps.length}</div>
              <div className="muted" style={{ fontSize: 12 }} title="קבוצות פעילות = קבוצות שיש בהן טאבלטים · מסונכרנים = טאבלטים שקיבלו את הגרסה האחרונה של הפרופיל">{statLine(stats(p))}</div>
            </div>))}
        </div>
      </aside>

      {!draft ? <div className="card"><p className="muted">בחרו פרופיל מהרשימה או צרו חדש.</p></div> : (
        <section className="card editor">
          <div className="editor-head">
            <input className="title-input" value={draft.name} onChange={e => set(['name'], e.target.value)} />
            <div className="row" style={{ gap: 6 }}>
              <span className="pill p-open">🏠 {home} במסך הבית</span>
              <span className="pill p-pending">🔓 {allow} מותר בלבד</span>
              <span className="pill" style={{ background: '#eef2f6' }}>📱 {draft.apps.length} אפליקציות</span>
              {(() => { const st = stats(cur || draft); return <span className={`pill ${st.devs && st.synced < st.devs ? 'p-pending' : 'p-open'}`} title={`${st.online} מחוברים עכשיו · קבוצות פעילות = קבוצות שיש בהן טאבלטים`}>{statLine(st)}</span> })()}
              <button className="ghost small" onClick={() => { if (dirty && !confirm('יש שינויים שלא נשמרו – השכפול יכלול אותם. להמשיך?')) return; const n = prompt('שם לפרופיל החדש:', `${draft.name} (העתק)`); if (n) create({ ...draft, name: n }, true) }}>⧉ שכפול פרופיל</button>
            </div>
          </div>
          <div className="tabs2">
            {[['sites', '🔗 אתרים'], ['apps', '📱 אפליקציות'], ['kiosk', '🔒 קיוסק'], ['brand', '🎨 מיתוג'], ['settings', '⚙️ הגדרות'], ['schedule', '🕒 לוח זמנים'], ['groups', '🏫 קבוצות']].map(([k, t]) =>
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}
          </div>
          {tab === 'sites' && <SitesTab draft={draft} set={set} library={library} load={load} toast={toast} />}
          {tab === 'apps' && <AppsTab draft={draft} set={set} library={library} load={load} toast={toast} />}
          {tab === 'kiosk' && <KioskTab draft={draft} set={set} toast={toast} />}
          {tab === 'brand' && <BrandTab draft={draft} set={set} brands={brands} load={load} toast={toast} />}
          {tab === 'settings' && <SettingsTab draft={draft} set={set} />}
          {tab === 'schedule' && <ScheduleTab draft={draft} set={set} />}
          {tab === 'groups' && <GroupsTab draft={draft} groups={groups} devices={devices} load={load} toast={toast} />}

          <div className={`savebar ${dirty ? 'show' : ''}`}>
            <b>{dirty ? 'יש שינויים שלא נשמרו' : 'הכול שמור'}</b>
            <div className="spacer" />
            {dirty && <button className="ghost" onClick={() => setDraft(JSON.parse(JSON.stringify(cur)))}>ביטול שינויים</button>}
            <button className="green" disabled={!dirty} onClick={save}>💾 שמירה ושליחה לטאבלטים</button>
          </div>
        </section>
      )}
    </div>
  )
}

// ---------------- Sites ----------------
function SitesTab({ draft, set, library, load, toast }) {
  const [q, setQ] = useState('')
  const [subj, setSubj] = useState('all')
  const [grade, setGrade] = useState('all')
  const [only, setOnly] = useState('all')
  const [page, setPage] = useState(0)
  const [adding, setAdding] = useState(false)
  const [sel, setSel] = useState(new Set())
  const toggleSel = id => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }
  const [nl, setNl] = useState({ title: '', url: '' })
  const PER = 40
  // site pictures: the one the admin chose, or the icon the site itself shows in the browser (fetched by the server)
  const [icons, setIcons] = useState({})
  const [fetching, setFetching] = useState(false)
  const uk = u => (u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')
  const loadIcons = () => sb.from('link_icons').select('url_key,icon,custom').then(({ data }) => setIcons(Object.fromEntries((data || []).map(r => [r.url_key, r]))))
  async function fetchIcons(force = false) {
    const urls = draft.links.map(l => l.url).filter(Boolean)
    if (!urls.length) return
    setFetching(true)
    let found = 0
    for (let i = 0; i < urls.length; i += 30) {
      const { data } = await sb.functions.invoke('link-icons', { body: { urls: urls.slice(i, i + 30), force } })
      found += data?.found || 0
    }
    setFetching(false); loadIcons()
    if (force) toast?.(`נמצאו תמונות ל-${found} אתרים`)
  }
  useEffect(() => { loadIcons(); fetchIcons() }, [])
  const picOf = x => icons[uk(x.url)]?.custom ? icons[uk(x.url)].icon : (x.image_url || icons[uk(x.url)]?.icon || fav(x.url))
  async function changePic(x) {
    const cur = icons[uk(x.url)]?.custom ? icons[uk(x.url)].icon : ''
    const v = prompt(`קישור לתמונה עבור "${x.title}" (https://…)\nריק = חזרה לתמונה של האתר`, cur)
    if (v === null) return
    const k = uk(x.url)
    if (!v.trim()) { await sb.from('link_icons').delete().eq('url_key', k).eq('custom', true); await sb.functions.invoke('link-icons', { body: { urls: [x.url], force: true } }) }
    else if (!/^https?:\/\//i.test(v.trim())) return toast?.('צריך קישור שמתחיל ב-https://')
    else await sb.from('link_icons').upsert({ url_key: k, icon: v.trim(), custom: true, checked_at: new Date().toISOString() })
    loadIcons(); toast?.('התמונה עודכנה. הטאבלטים יקבלו אותה בסנכרון הבא')
  }
  const libLinks = library.filter(x => x.kind === 'link')
  // one list: the whitelist + links that are only in this profile (imported / added by hand) – so search and bulk actions cover everything
  const links = useMemo(() => {
    const keys = new Set(libLinks.map(x => linkKey(x.url)))
    const extra = draft.links.filter(l => l.url && !keys.has(linkKey(l.url))).map(l => ({ id: 'p:' + linkKey(l.url), title: l.title || l.url, url: l.url, orphan: true }))
    return libLinks.concat(extra)
  }, [library, draft.links])
  const subjects = useMemo(() => [...new Set(links.flatMap(x => x.subjects || []))].sort(), [library])
  const grades = useMemo(() => [...new Set(links.flatMap(x => x.grades || []))].sort(), [library])
  const stateOf = x => { const l = draft.links.find(l => linkKey(l.url) === linkKey(x.url)); return !l ? 'none' : l.show === false ? 'allow' : 'home' }
  const norm = t => (t || '').toLowerCase().replace(/[ךםןףץ]/g, c => ({ 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' }[c])).replace(/["'״׳.,\-_/]/g, ' ')
  const words = norm(q).split(/\s+/).filter(Boolean)
  const list = links.filter(x => {
    const hay = norm(`${x.title} ${x.url} ${x.description || ''} ${(x.subjects || []).join(' ')} ${(x.grades || []).join(' ')}`)
    if (words.some(w => !hay.includes(w))) return false
    if (subj !== 'all' && !(x.subjects || []).includes(subj)) return false
    if (grade !== 'all' && !(x.grades || []).includes(grade)) return false
    const st = stateOf(x)
    if (only === 'in' && st === 'none') return false
    if (only === 'out' && st !== 'none') return false
    if (only === 'home' && st !== 'home') return false
    if (only === 'allow' && st !== 'allow') return false
    return true
  }).sort((a, b) => (stateOf(a) === 'none') - (stateOf(b) === 'none') || a.title.localeCompare(b.title, 'he'))
  useEffect(() => setPage(0), [q, subj, grade, only])
  const shown = list.slice(page * PER, page * PER + PER)

  function apply(items, v) {
    const keys = new Set(items.map(x => linkKey(x.url)))
    let next = draft.links.filter(l => !keys.has(linkKey(l.url)))
    if (v !== 'none') next = next.concat(items.map(x => ({ title: x.title, url: x.url, show: v === 'home' })))
    else if (items.some(x => x.orphan) && !confirm('חלק מהקישורים לא נמצאים ברשימה הלבנה. אחרי הסרה הם יימחקו מהפרופיל. להמשיך?')) return
    set(['links'], next)
    if (v === 'allow' && !draft.settings.restrict_sites) set(['settings', 'restrict_sites'], true)
  }

  async function addNew() {
    if (!nl.title.trim() || !/^https?:\/\//.test(nl.url.trim())) return toast('צריך שם וכתובת שמתחילה ב-https://')
    const { error } = await sb.from('library').insert({ kind: 'link', title: nl.title.trim(), url: nl.url.trim(), show_default: true })
    if (error) return toast(error.message)
    set(['links'], [...draft.links, { title: nl.title.trim(), url: nl.url.trim(), show: true }])
    setNl({ title: '', url: '' }); setAdding(false); toast('נוסף לרשימה הלבנה ולפרופיל'); load()
  }

  return (
    <div>
      <ProfileVideos draft={draft} set={set} />
      <HomeOrder draft={draft} set={set} />
      <div className="toolbar">
        <input className="search" placeholder={`🔍 חיפוש ב-${links.length} אתרים (שם, כתובת, תחום, כיתה)…`} value={q} onChange={e => setQ(e.target.value)} />
        <select value={subj} onChange={e => setSubj(e.target.value)}><option value="all">כל תחומי הדעת</option>{subjects.map(s => <option key={s}>{s}</option>)}</select>
        <select value={grade} onChange={e => setGrade(e.target.value)}><option value="all">כל הכיתות</option>{grades.map(s => <option key={s}>{s}</option>)}</select>
        <Seg value={only} onChange={setOnly} options={[['all', `הכול (${links.length})`], ['in', `בפרופיל (${draft.links.length})`], ['home', `🏠 במסך הבית (${draft.links.filter(l => l.show !== false).length})`], ['allow', `🔓 מותר בלבד (${draft.links.filter(l => l.show === false).length})`], ['out', 'לא בפרופיל']]} />
      </div>
      <div className="note legend"><b>🏠 מסך הבית</b> = אריח שהתלמידים רואים בטאבלט. <b>🔓 מותר בלבד</b> = בלי אריח – האתר רק לא נחסם כשמגיעים אליו מתוך אתר אחר. אחרי שינוי לוחצים <b>💾 שמירה ושליחה לטאבלטים</b>.</div>
      {sel.size > 0 && <div className="bulk selbar">
        <b>{sel.size} נבחרו:</b>
        <button className="small green" onClick={() => { apply(links.filter(x => sel.has(x.id)), 'home'); setSel(new Set()) }}>🏠 למסך הבית</button>
        <button className="small" style={{ background: '#2b6f9c' }} onClick={() => { apply(links.filter(x => sel.has(x.id)), 'allow'); setSel(new Set()) }}>🔓 מותר בלבד (בלי אריח)</button>
        <button className="small ghost" onClick={() => { apply(links.filter(x => sel.has(x.id)), 'none'); setSel(new Set()) }}>✕ הסרה מהפרופיל</button>
        <div className="spacer" /><button className="small ghost" onClick={() => setSel(new Set())}>ביטול בחירה</button>
      </div>}
      <div className="bulk">
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={shown.length > 0 && shown.every(x => sel.has(x.id))}
          onChange={e => { const n = new Set(sel); shown.forEach(x => e.target.checked ? n.add(x.id) : n.delete(x.id)); setSel(n) }} /> בחירת כל העמוד</label>
        <span className="muted">{list.length} אתרים מוצגים · פעולה על כל המסוננים:</span>
        <button className="small ghost" onClick={() => confirm(`להעביר את כל ${list.length} האתרים המוצגים למסך הבית?`) && apply(list, 'home')}>🏠 כולם למסך הבית</button>
        <button className="small ghost" onClick={() => confirm(`לסמן את כל ${list.length} האתרים המוצגים כ"מותר בלבד"? הם לא יופיעו כאריחים במסך הבית.`) && apply(list, 'allow')}>🔓 כולם מותר בלבד</button>
        <button className="small ghost" onClick={() => confirm(`להסיר את כל ${list.length} האתרים המוצגים מהפרופיל?`) && apply(list, 'none')}>✕ הסרת כולם</button>
        <div className="spacer" />
        <button className="small ghost" disabled={fetching} onClick={() => fetchIcons(true)} title="מושך מכל אתר את התמונה שהוא מציג בדפדפן. לחיצה על תמונה של אתר מאפשרת להחליף אותה">{fetching ? '⏳ מושך תמונות…' : '🖼️ תמונות מהאתרים'}</button>
        <button className="small ghost" onClick={() => setAdding(!adding)}>+ אתר שלא ברשימה</button>
      </div>
      {adding && <div className="row" style={{ marginBottom: 10 }}>
        <input placeholder="שם" value={nl.title} onChange={e => setNl({ ...nl, title: e.target.value })} />
        <input dir="ltr" placeholder="https://…" value={nl.url} onChange={e => setNl({ ...nl, url: e.target.value })} style={{ flex: 1 }} />
        <button className="green small" onClick={addNew}>הוספה</button></div>}

      <div className="rows">
        {shown.map(x => { const st = stateOf(x); return (
          <div key={x.id} className={`lrow ${st} ${sel.has(x.id) ? 'picked' : ''}`}>
            <input type="checkbox" checked={sel.has(x.id)} onChange={() => toggleSel(x.id)} title="בחירה לפעולה על כמה אתרים" />
            <img src={picOf(x)} className="thumb" title="לחיצה להחלפת התמונה" style={{ cursor: 'pointer' }} onClick={() => changePic(x)} onError={e => { e.target.src = fav(x.url) }} />
            <div className="lmain">
              <b>{x.title}</b>
              <span className="muted" dir="ltr" title={x.url}>{shortUrl(x.url)}</span>
              {x.orphan && <div className="tags"><span style={{ background: '#fff3d6', color: '#8a6111' }}>רק בפרופיל הזה</span></div>}
              {(x.subjects?.length > 0 || x.grades?.length > 0) && <div className="tags">{(x.subjects || []).slice(0, 3).map(s => <span key={s}>{s}</span>)}{(x.grades || []).slice(0, 2).map(s => <span key={s} className="g">{s}</span>)}</div>}
            </div>
            <Seg value={st} onChange={v => apply([x], v)} options={[['home', '🏠 מסך הבית'], ['allow', '🔓 מותר'], ['none', '—']]} />
          </div>) })}
      </div>
      {list.length > PER && <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
        <button className="ghost small" disabled={page === 0} onClick={() => setPage(page - 1)}>הקודם</button>
        <span className="muted">עמוד {page + 1} מתוך {Math.ceil(list.length / PER)}</span>
        <button className="ghost small" disabled={(page + 1) * PER >= list.length} onClick={() => setPage(page + 1)}>הבא</button></div>}

    </div>
  )
}

/** Order of the tiles on the tablet home screen: drag (computer) or ▲▼ (phone). */
function HomeOrder({ draft, set }) {
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState(null)
  const home = draft.links.filter(l => l.show !== false)
  const L = home.map(l => ({ k: 'l:' + l.url, t: l.title, kind: 'link', ref: l })), A = draft.apps.map(a => ({ k: 'a:' + a.package, t: a.name, kind: 'app', ref: a }))
  const items = draft.settings.apps_first ? [...A, ...L] : [...L, ...A]
  function apply(list) {
    const links = list.filter(x => x.kind === 'link').map(x => x.ref)
    set(['links'], [...links, ...draft.links.filter(l => l.show === false)])
    set(['apps'], list.filter(x => x.kind === 'app').map(x => x.ref))
    set(['settings', 'apps_first'], list[0]?.kind === 'app')
  }
  const move = (i, j) => { if (j < 0 || j >= items.length) return; const a = [...items]; const [x] = a.splice(i, 1); a.splice(j, 0, x); apply(a) }
  return (
    <div className="playbox" style={{ marginBottom: 12 }}>
      <div className="row"><b>↕️ סדר האריחים במסך הבית ({items.length})</b><div className="spacer" />
        <button className="ghost small" onClick={() => setOpen(!open)}>{open ? 'סגירה' : 'סידור'}</button></div>
      {open && <>
        <p className="muted" style={{ margin: '6px 0' }}>גוררים אריח למקום אחר (או ▲▼ בטלפון), ואחר כך שומרים. האפליקציות מוצגות כקבוצה – לפני הקישורים או אחריהם.</p>
        <div className="row" style={{ gap: 6, marginBottom: 6 }}>
          <button className="ghost small" onClick={() => apply([...items].sort((a, b) => a.t.localeCompare(b.t, 'he')))}>א-ב</button>
          <button className="ghost small" onClick={() => apply([...items.filter(x => x.kind === 'app'), ...items.filter(x => x.kind === 'link')])}>אפליקציות קודם</button>
          <button className="ghost small" onClick={() => apply([...items.filter(x => x.kind === 'link'), ...items.filter(x => x.kind === 'app')])}>קישורים קודם</button>
        </div>
        <div className="horder">{items.map((x, i) => (
          <div key={x.k} className={`ho ${drag === i ? 'drag' : ''}`} draggable onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()}
            onDrop={() => { if (drag != null) move(drag, i); setDrag(null) }} onDragEnd={() => setDrag(null)}>
            <span className="hn">{i + 1}</span><span className="ht">{x.kind === 'app' ? '📱 ' : ''}{x.t}</span>
            <button className="icon" onClick={() => move(i, i - 1)}>▲</button><button className="icon" onClick={() => move(i, i + 1)}>▼</button>
          </div>))}</div>
      </>}
    </div>
  )
}

// ---------------- Apps ----------------
function AppIcon({ src }) {
  const [bad, setBad] = useState(false)
  return src && !bad ? <img src={src} onError={() => setBad(true)} alt="" /> : <span className="noicon">📱</span>
}
function AppsTab({ draft, set, library, load, toast }) {
  const [q, setQ] = useState('')
  const [pq, setPq] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [topic, setTopic] = useState('')
  const mine = library.filter(x => x.kind === 'app')
  const inProf = x => draft.apps.some(a => a.package === x.package)
  const toggle = x => set(['apps'], inProf(x) ? draft.apps.filter(a => a.package !== x.package)
    : [...draft.apps, { name: x.title, package: x.package, apk_url: x.apk_url || '', version_code: x.version_code || 0, icon_url: x.icon_url || '', source: x.source || (x.apk_url ? 'apk' : 'play') }])
  async function search() {
    if (!pq.trim()) return
    setBusy(true); setRes(null)
    try {
      const m = pq.match(/id=([A-Za-z0-9_.]+)/)
      setRes(await playSearch(m ? { pkg: m[1] } : /^[a-z][\w]*(\.[\w]+)+$/i.test(pq.trim()) ? { pkg: pq.trim() } : { q: pq }))
    } catch (e) { toast('החיפוש נכשל: ' + e.message) }
    setBusy(false)
  }
  async function addMine(r, alsoProfile) {
    let item = mine.find(x => x.package === r.package)
    if (!item) {
      const { data, error } = await sb.from('library').insert({ kind: 'app', title: r.title, package: r.package, icon_url: r.icon_url, developer: r.developer, source: 'play' }).select().single()
      if (error) return toast(error.message)
      item = data
    }
    if (alsoProfile && !inProf(item)) toggle(item)
    toast(alsoProfile ? 'נוסף לאפליקציות שלי ולפרופיל' : 'נוסף לאפליקציות שלי'); load()
  }
  const list = mine.filter(x => !q || `${x.title} ${x.package}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <div className="playbox agent">
        <div className="row"><b>🤖 סוכן אפליקציות לבתי ספר</b><span className="muted">מחפש בחנות אפליקציות חינמיות, מתאימות לכל הגילאים ובדירוג 3.8 ומעלה</span></div>
        <div className="row" style={{ marginTop: 8 }}>
          <select value={topic} onChange={e => setTopic(e.target.value)}>
            <option value="">כל התחומים</option>
            {['עברית וקריאה', 'מתמטיקה', 'אנגלית', 'ערבית', 'תכנות ורובוטיקה', 'מדעים', 'יצירה ואמנות', 'חשיבה ופאזלים', 'גאוגרפיה'].map(t => <option key={t}>{t}</option>)}
          </select>
          <button className="green" disabled={busy} onClick={async () => {
            setBusy(true); setRes(null)
            try { setRes(await playSearch({ mode: 'schools', topic: topic || undefined })) } catch (e) { toast('הסוכן נכשל: ' + e.message) }
            setBusy(false)
          }}>{busy ? 'הסוכן מחפש… (עד דקה)' : '✨ הפעלת הסוכן'}</button>
        </div>
      </div>
      <div className="playbox">
        <b>🔎 חיפוש בחנות Google Play</b>
        <div className="row" style={{ marginTop: 8 }}>
          <input className="search" placeholder="שם אפליקציה, שם חבילה או קישור מהחנות…" value={pq} onChange={e => setPq(e.target.value)} onKeyDown={e => e.key === 'Enter' && search()} />
          <button onClick={search} disabled={busy}>{busy ? 'מחפש…' : 'חיפוש'}</button>
        </div>
        {res && (res.length === 0 ? <p className="muted">לא נמצאו תוצאות.</p> :
          <div className="appgrid" style={{ marginTop: 10 }}>{res.map(r => (
            <div key={r.package} className="appcard">
              <AppIcon src={r.icon_url} />
              <div className="lmain"><b>{r.title}</b><span className="muted">{r.developer || r.package}</span>
                <div className="tags">
                  {r.topic && <span>{r.topic}</span>}
                  {r.free === true && <span className="g">חינם</span>}
                  {r.price && <span style={{ background: '#fff3d6', color: '#8a6111' }}>{r.price}</span>}
                  {r.rating && <span className="g">⭐ {r.rating}</span>}
                  {r.content_rating && <span className="g">{r.content_rating}</span>}
                  {r.ads && <span>פרסומות</span>}
                  {r.in_app_purchases && <span>רכישות בתוך האפליקציה</span>}
                </div></div>
              <a className="muted store" href={`https://play.google.com/store/apps/details?id=${r.package}`} target="_blank" title="פתיחה בחנות">↗</a>
              <div className="acts">{mine.some(x => x.package === r.package) ? <span className="pill p-open">✓ ברשימה שלי</span> : <>
                <button className="green small" onClick={() => addMine(r, true)}>+ לפרופיל</button>
                <button className="ghost small" onClick={() => addMine(r, false)}>שמירה בלבד</button></>}</div>
            </div>))}</div>)}
        <p className="muted" style={{ margin: '8px 0 0' }}>אפליקציות מהחנות נשמרות ב"אפליקציות שלי" ואפשר לבחור אותן בכל פרופיל. אפליקציה עם קובץ APK מותקנת כבר עכשיו. אפליקציה מהחנות (כולל אפליקציות בתשלום שנרכשו) תותקן אוטומטית אחרי החיבור ל-Android Management.</p>
      </div>

      <div className="toolbar apps-head" style={{ marginTop: 14 }}>
        <h3 style={{ margin: 0 }}>האפליקציות שלי ({mine.length})</h3>
        <input className="search" placeholder="חיפוש באפליקציות שלי…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="muted">{draft.apps.length} בפרופיל</span>
      </div>
      {mine.length === 0 ? <p className="muted">עוד אין אפליקציות. חפשו בחנות למעלה, או הוסיפו קובץ APK בלשונית "רשימה לבנה".</p> :
        <div className="appgrid">{list.map(x => { const on = inProf(x); return (
          <div key={x.id} className={`appcard pick ${on ? 'on' : ''}`} onClick={() => toggle(x)}>
            <input type="checkbox" checked={on} readOnly />
            <AppIcon src={x.icon_url} />
            <div className="lmain"><b>{x.title}</b><span className="muted" dir="ltr">{x.package}</span>
              <span className={`pill ${x.apk_url ? 'p-open' : 'p-pending'}`} style={{ alignSelf: 'flex-start' }}>{x.apk_url ? 'APK · מותקן עכשיו' : 'Google Play'}</span></div>
          </div>) })}</div>}
      {draft.settings.sf_apps?.length > 0 && <div className="note">
        <b>אפליקציות שהיו בפרופיל בסקייל פיוז'ן:</b> {draft.settings.sf_apps.join(' · ')}
        <div className="muted">אפשר לחפש כל אחת בחנות למעלה ולהוסיף אותה בלחיצה.</div></div>}
    </div>
  )
}

// ---------------- Brand ----------------
function BrandTab({ draft, set, brands, load, toast }) {
  const [edit, setEdit] = useState(null)
  const cur = brands.find(b => b.id === draft.settings.brand_id)
  return (
    <>
    <div className="row" style={{ marginBottom: 12 }}>
      <span className="muted">בחרו מיתוג לפרופיל, או ערכו אותו כאן.</span><div className="spacer" />
      {cur && <button className="small" onClick={() => setEdit(cur)}>✏️ עריכת "{cur.name}"</button>}
      <button className="green small" onClick={() => setEdit({})}>+ מיתוג חדש</button>
    </div>
    {edit && <BrandEditor brand={edit.id ? edit : null} onClose={() => setEdit(null)} load={load} toast={toast} />}
    <div className="brandpick">
      {[{ id: null, name: 'ברירת מחדל', title: 'Tabletkeff', header_color: '#ffffff', text_color: '#1e2b3e' }, ...brands].map(b => {
        const on = (draft.settings.brand_id || null) === b.id
        return (
          <div key={b.id || 'none'} className={`bcard ${on ? 'on' : ''}`} onClick={() => set(['settings', 'brand_id'], b.id)}>
            <div className="bhead" style={{ background: b.header_color, color: b.text_color }}>
              <img src={b.logo_url || '/tabletkeff/logo.png'} /><b>{b.title || b.name}</b></div>
            <div className="bimg" style={{ background: b.wallpaper_url ? `url("${b.wallpaper_url}") center/cover` : 'linear-gradient(#eaf6fd,#fff)' }} />
            <div className="bname">{on ? '✓ ' : ''}{b.name}</div>
          </div>)
      })}
    </div>
    </>
  )
}

// ---------------- Settings ----------------
function SettingsTab({ draft, set }) {
  const s = draft.settings
  const Row = SetRow
  const Sw = ({ k }) => <Switch on={s[k]} onChange={v => set(['settings', k], v)} />
  return (
    <div className="setlist">
      <Row title="שפת המסך בטאבלט" desc="השפה של מסך הבית, ההודעות וחלון הוויי-פיי">
        <select value={s.language || 'he'} onChange={e => set(['settings', 'language'], e.target.value)}>
          <option value="he">עברית</option><option value="ar">ערבית (العربية)</option><option value="en">אנגלית (English)</option>
        </select></Row>
      <div className="setrow homesize" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <div><b>📐 גדלים במסך הבית</b><div className="muted">אייקונים ומלל קטנים יותר ורווח קטן = יותר קישורים ואפליקציות במסך. גובר על המיתוג.</div></div>
        {[['home_icon_size', 'גודל האייקונים', 32, 140, 64, 'px'], ['home_text_size', 'גודל המלל', 10, 28, 16, 'pt'], ['home_gap', 'רווח בין האריחים', 0, 30, 6, 'px']].map(([k, t, mn, mx, df, u]) => (
          <label key={k} className="hs-row"><span>{t}</span>
            <input type="range" min={mn} max={mx} value={s[k] ?? df} onChange={e => set(['settings', k], +e.target.value)} />
            <b>{s[k] ?? df}{u === 'px' ? '' : ''}</b></label>))}
        <div className="row" style={{ gap: 6 }}><span className="muted">מהיר:</span>
          <button className="ghost small" onClick={() => { set(['settings', 'home_icon_size'], 44); set(['settings', 'home_text_size'], 12); set(['settings', 'home_gap'], 2) }}>צפוף מאוד</button>
          <button className="ghost small" onClick={() => { set(['settings', 'home_icon_size'], 56); set(['settings', 'home_text_size'], 14); set(['settings', 'home_gap'], 4) }}>צפוף</button>
          <button className="ghost small" onClick={() => { set(['settings', 'home_icon_size'], 72); set(['settings', 'home_text_size'], 17); set(['settings', 'home_gap'], 8) }}>רגיל</button>
          <button className="ghost small" onClick={() => { set(['settings', 'home_icon_size'], 96); set(['settings', 'home_text_size'], 20); set(['settings', 'home_gap'], 12) }}>גדול</button></div>
        <div className="hs-prev">{Array.from({ length: 12 }, (_, i) => <span key={i} style={{ width: (s.home_icon_size ?? 64) * .6 + 20, margin: (s.home_gap ?? 6) * .3 }}><i style={{ width: (s.home_icon_size ?? 64) * .6, height: (s.home_icon_size ?? 64) * .6 }} /><em style={{ fontSize: (s.home_text_size ?? 16) * .6 }}>קישור {i + 1}</em></span>)}</div>
      </div>
      <Row title="מצב שוכב" desc="המסך מוצג לרוחב"><Sw k="landscape" /></Row>
      {s.landscape !== false && <Row title="כפיית מצב שוכב גם באפליקציות" desc="אפליקציות שנפתחות רק לאורך יסתובבו לרוחב. ברוב הטאבלטים זה עובד; אפליקציה מסוימת עלולה להיראות מתוחה או חתוכה. נדרשת הרשאת נגישות של Tabletkeff."><Sw k="force_landscape" /></Row>}
      <Row title="קוד יציאה למנהל" desc="לחיצה על ⚙ בטאבלט ואז הקוד">
        <input value={s.exit_code || ''} onChange={e => set(['settings', 'exit_code'], e.target.value.replace(/\D/g, ''))} style={{ width: 110, textAlign: 'center', fontSize: 18, letterSpacing: 3 }} /></Row>
      <Row title="חסימת אתרים שלא ברשימה" desc="רק אתרים מהפרופיל (במסך הבית או מאושרים) נפתחים"><Sw k="restrict_sites" /></Row>
      {s.restrict_sites && <Row title="דומיינים מותרים נוספים" desc="מופרדים בפסיק, למשל google.com">
        <input dir="ltr" value={(s.allowed_domains || []).join(', ')} onChange={e => set(['settings', 'allowed_domains'], e.target.value.split(',').map(x => x.trim()).filter(Boolean))} style={{ width: 280 }} /></Row>}
      <Row title="כיבוי מסך אחרי" desc="בשניות, 0 = ברירת המחדל של המכשיר">
        <input type="number" value={s.screen_timeout_sec || 0} onChange={e => set(['settings', 'screen_timeout_sec'], +e.target.value)} style={{ width: 110 }} /></Row>
      <Row title="בהירות מסך" desc="0 = ללא שינוי">
        <input type="range" min="0" max="255" value={s.brightness || 0} onChange={e => set(['settings', 'brightness'], +e.target.value)} /> <span className="muted">{s.brightness ? Math.round(s.brightness / 2.55) + '%' : 'ללא שינוי'}</span></Row>
      <Row title="חסימת מצלמה"><Sw k="block_camera" /></Row>
      <Row title="חסימת בלוטות'" desc="אי אפשר להפעיל בלוטות' או לחבר מכשירים"><Sw k="block_bluetooth" /></Row>
      <Row title="וויי-פיי תמיד דלוק" desc="אם הוויי-פיי נכבה, הטאבלט מדליק אותו מחדש לבד"><label className="switch"><input type="checkbox" checked={s.keep_wifi_on !== false} onChange={e => set(['settings', 'keep_wifi_on'], e.target.checked)} /><span /></label></Row>
      <Row title="נעילת הגדרות וויי-פיי" desc="אי אפשר לכבות את הוויי-פיי או לשנות רשתות (חוץ ממסך הוויי-פיי של Tabletkeff)"><Sw k="lock_wifi" /></Row>
      <Row title="נעילת עוצמת קול"><Sw k="lock_volume" /></Row>
      <Row title="השתקת הטאבלט"><Sw k="mute" /></Row>
      <Row title="נעילת שירותי מיקום" desc="אי אפשר לכבות את המיקום, כדי שהטאבלט תמיד יופיע במפה"><label className="switch"><input type="checkbox" checked={s.lock_location !== false} onChange={e => set(['settings', 'lock_location'], e.target.checked)} /><span /></label></Row>
      <Row title="חסימת צילומי מסך"><Sw k="block_screenshots" /></Row>
      <Row title="הסתרת כפתור וויי-פיי" desc="התלמידים לא יוכלו להחליף רשת"><Sw k="hide_wifi" /></Row>
      <Row title="עדכוני מערכת" desc="מתי הטאבלט מתקין עדכוני אנדרואיד">
        <select value={s.os_updates || 'night'} onChange={e => set(['settings', 'os_updates'], e.target.value)}>
          <option value="night">בלילה בלבד (00:00–05:00)</option><option value="auto">אוטומטי</option><option value="postpone">לדחות (30 יום)</option>
        </select></Row>
      <Row title="עוצמת קול" desc="-1 = ללא שינוי">
        <input type="range" min="-1" max="100" value={s.volume_level ?? -1} onChange={e => set(['settings', 'volume_level'], +e.target.value)} /> <span className="muted">{(s.volume_level ?? -1) < 0 ? 'ללא שינוי' : s.volume_level + '%'}</span></Row>
      <Row title="מסך דולק בזמן טעינה"><Sw k="stay_on_charging" /></Row>
      <Row title="חשבון Google אחרי ההתקנה" desc="מיד אחרי סריקת ה-QR נפתח מסך הוספת חשבון Google (נדרש להתקנת אפליקציות מהחנות). אחרי שמוסיפים – הקיוסק ננעל לבד">
        <Switch on={s.google_account_setup !== false} onChange={v => set(['settings', 'google_account_setup'], v)} /></Row>
      {s.google_account_setup !== false && <Row title="כתובת Gmail לטאבלטים" desc="מגיעה מההגדרות הכלליות לכל הפרופילים; אפשר לשנות לפרופיל הזה בלבד. הכתובת מוקלדת לבד במסך הכניסה של Google – נשאר רק להקליד סיסמה.">
        <input dir="ltr" type="email" placeholder="school.tablets@gmail.com" key={s.google_email || ''} defaultValue={s.google_email || ''} onBlur={e => set(['settings', 'google_email'], e.target.value.trim())} style={{ maxWidth: 260 }} /></Row>}
      <Row title="כפתורי ניווט צפים באפליקציות" desc="◀ חזרה · ⌂ דף הבית · ▦ אפליקציות פתוחות · ✕ סגירת הכול – מופיעים כשנכנסים לאפליקציה מהקיוסק">
        <div className="row" style={{ gap: 6 }}>
          {(s.nav_bar !== false) && <select value={s.nav_bar_pos || 'bottom'} onChange={e => set(['settings', 'nav_bar_pos'], e.target.value)}><option value="bottom">פס תחתון קבוע</option><option value="left">כפתור צף משמאל</option><option value="center">כפתור צף במרכז</option><option value="right">כפתור צף מימין</option></select>}
          <Switch on={s.nav_bar !== false} onChange={v => set(['settings', 'nav_bar'], v)} /></div></Row>
      <Row title="אפליקציות פתוחות (החלפה וסגירה)" desc="הכפתור ▦ מציג את האפליקציות הפתוחות – אפשר לעבור ביניהן ולסגור אחת-אחת או את כולן">
        <Switch on={s.allow_recents !== false} onChange={v => set(['settings', 'allow_recents'], v)} /></Row>
      <Row title="הסתרת אפליקציות מובנות" desc="כרום, יוטיוב, מצלמה, קבצים, אנשי קשר, תמונות, ג'ימייל ועוד – מוסתרות מהטאבלט, אלא אם הוספתם אותן לפרופיל">
        <Switch on={s.hide_system_apps !== false} onChange={v => set(['settings', 'hide_system_apps'], v)} /></Row>
      <Row title="סרגל המשימות של אנדרואיד" desc="הסרגל התחתון של אנדרואיד (אפליקציות, הגדרות, כל האפליקציות). מומלץ כבוי – התלמידים משתמשים בכפתורים הצפים">
        <Switch on={s.system_recents === true} onChange={v => set(['settings', 'system_recents'], v)} /></Row>
      <Row title="כיבוי מסך מחוץ לשעות הפעילות" desc="כשהטאבלט נסגר לפי לוח הזמנים, המסך נכבה וחוסך סוללה">
        <Switch on={s.sleep_when_closed !== false} onChange={v => set(['settings', 'sleep_when_closed'], v)} /></Row>
      <Row title="חסימת התקנות" desc="אי אפשר להתקין אפליקציות בטאבלט, גם לא מחנות Play. Tabletkeff עדיין מתקין את מה שבפרופיל.">
        <Switch on={s.block_installs !== false} onChange={v => set(['settings', 'block_installs'], v)} /></Row>
      <Row title="יוטיוב בנגן נקי" desc="קישור ליוטיוב נפתח במסך מלא עם הסרטון בלבד: בלי סרטונים דומים, בלי המשך לסרטון אחר ובלי מעבר לאתר יוטיוב">
        <Switch on={s.youtube_clean !== false} onChange={v => set(['settings', 'youtube_clean'], v)} /></Row>
      <Row title="אתר לא מאושר מחזיר למסך הבית" desc="כשמנסים להיכנס לאתר שלא ברשימה, הדפדפן נסגר וחוזרים למסך הבית">
        <Switch on={s.blocked_go_home !== false} onChange={v => set(['settings', 'blocked_go_home'], v)} /></Row>
      <ContentFilter s={s} set={set} />
      <Restrictions s={s} set={set} />
      <Row title="חסימת הסרת אפליקציות" desc="אי אפשר להסיר אפליקציות מהטאבלט">
        <Switch on={s.block_uninstall !== false} onChange={v => set(['settings', 'block_uninstall'], v)} /></Row>
      <Row title="אזור זמן">
        <select value={s.timezone || ''} onChange={e => set(['settings', 'timezone'], e.target.value)}>
          <option value="">ללא שינוי</option><option value="Asia/Jerusalem">ישראל (Asia/Jerusalem)</option><option value="Europe/London">לונדון</option><option value="America/New_York">ניו יורק</option>
        </select></Row>
      <Row title="הודעה במסך הנעילה" desc="למשל: הטאבלט שייך לבית הספר. נמצא? 054-9985605">
        <input value={s.lockscreen_message || ''} onChange={e => set(['settings', 'lockscreen_message'], e.target.value)} style={{ width: 280 }} /></Row>
      <WifiList s={s} set={set} />
      <Row title="תמונת רקע משלכם" desc="דורסת את הרקע של המיתוג">
        <input dir="ltr" placeholder="https://…" value={s.wallpaper_url || ''} onChange={e => set(['settings', 'wallpaper_url'], e.target.value)} style={{ width: 280 }} /></Row>
    </div>
  )
}

// ---------------- Schedule ----------------
function ScheduleTab({ draft, set }) {
  const sch = draft.schedule || { enabled: false, days: {} }
  return (
    <div>
      <div className="setrow"><div><b>להפעיל לוח זמנים</b><div className="muted">מחוץ לשעות המכשיר מציג מסך "סגור". אפשר כמה חלונות פעילות ביום – למשל לנעול בהפסקות.</div></div>
        <label className="switch"><input type="checkbox" checked={!!sch.enabled} onChange={e => set(['schedule', 'enabled'], e.target.checked)} /><span /></label></div>
      {sch.enabled && <ScheduleEditor value={sch} onChange={v => set(['schedule'], { ...v, enabled: true })} />}
    </div>
  )
}

// ---------------- Groups ----------------
function GroupsTab({ draft, groups, devices, load, toast }) {
  const [q, setQ] = useState('')
  const list = groups.filter(g => (g.active || g.profile_id === draft.id) && (!q || g.name.includes(q)))
  async function toggle(g) {
    const on = g.profile_id === draft.id
    await sb.from('groups').update({ profile_id: on ? null : draft.id }).eq('id', g.id)
    const ids = devices.filter(d => d.group_id === g.id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    toast(on ? `הוסר מ"${g.name}"` : `"${g.name}" מקבלת עכשיו את הפרופיל`); load()
  }
  return (
    <div>
      <div className="toolbar"><input className="search" placeholder="חיפוש קבוצה פעילה…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="muted">{groups.filter(g => g.profile_id === draft.id).length} קבוצות משתמשות בפרופיל</span></div>
      <div className="appgrid">{list.map(g => { const on = g.profile_id === draft.id; const other = !on && g.profile_id; return (
        <div key={g.id} className={`appcard pick ${on ? 'on' : ''}`} onClick={() => toggle(g)}>
          <input type="checkbox" checked={on} readOnly />
          <div className="lmain"><b>{g.name}</b><span className="muted">{devices.filter(d => d.group_id === g.id).length} מכשירים{other ? ' · יש לה פרופיל אחר' : ''}</span></div>
        </div>) })}</div>
    </div>
  )
}

// ---------------- Kiosk ----------------
function TickerBox({ s, set }) {
  const on = s.ticker !== false
  return (
    <div className="setrow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      <div className="row"><div style={{ flex: 1 }}><b>📰 פס משפטים רץ בתחתית מסך הבית</b>
        <div className="muted">משפטים על חינוך, טכנולוגיה, חדשנות וישראל. מופיע רק במסך הבית ונעלם כשנכנסים לאתר או לאפליקציה.</div></div>
        <Switch on={on} onChange={v => set(['settings', 'ticker'], v)} /></div>
      {on && <label className="cf-field"><b>משפטים משלכם (לא חובה)</b><span className="muted">משפט בכל שורה. ריק = 20 המשפטים המובנים (בעברית, ערבית או אנגלית לפי שפת הטאבלט).</span>
        <textarea rows="4" defaultValue={(s.ticker_lines || []).join('\n')} onBlur={e => set(['settings', 'ticker_lines'], e.target.value.split('\n').map(x => x.trim()).filter(Boolean))} /></label>}
    </div>
  )
}

function KioskTab({ draft, set, toast }) {
  const s = draft.settings
  const single = !!s.single_target
  const Row = SetRow
  const num = (k, unit) => <span><input type="number" min="0" value={s[k] || 0} onChange={e => set(['settings', k], +e.target.value)} style={{ width: 90 }} /> <span className="muted">{unit}</span></span>
  const targets = [...draft.links.map(l => [l.url, '🔗 ' + l.title]), ...draft.apps.map(a => [a.package, '📱 ' + a.name])]
  return (
    <div className="setlist">
      <div className="setrow exitcode">
        <div style={{ flex: 1 }}><b>🔑 קוד יציאה מהקיוסק</b>
          <div className="muted">בטאבלט: לוחצים על ⚙ (או 5 פעמים על הלוגו) ומקלידים את הקוד. ברירת מחדל אם ריק: 1234.</div></div>
        <input inputMode="numeric" value={s.exit_code || ''} placeholder="1234" onChange={e => set(['settings', 'exit_code'], e.target.value.replace(/\D/g, '').slice(0, 8))} />
      </div>
      <TickerBox s={s} set={set} />
      <div className="kmodes">
        <div className={`kmode ${!single ? 'on' : ''}`} onClick={() => set(['settings', 'single_target'], '')}>
          <span>▦</span><b>מסך בית עם אריחים</b><p>התלמידים בוחרים מבין האתרים והאפליקציות שבפרופיל.</p></div>
        <div className={`kmode ${single ? 'on' : ''}`} onClick={() => set(['settings', 'single_target'], targets[0]?.[0] || 'https://')}>
          <span>⬛</span><b>אפליקציה או אתר יחיד</b><p>הטאבלט פותח רק דבר אחד במסך מלא. מתאים לעמדת מבחן, הצגה או משחק.</p></div>
      </div>
      {single && <Row title="מה נפתח" desc="אתר או אפליקציה מהפרופיל, או כתובת אחרת">
        <div className="col" style={{ minWidth: 280 }}>
          <select value={targets.some(t => t[0] === s.single_target) ? s.single_target : ''} onChange={e => e.target.value && set(['settings', 'single_target'], e.target.value)}>
            <option value="">כתובת אחרת…</option>{targets.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <input dir="ltr" value={s.single_target || ''} onChange={e => set(['settings', 'single_target'], e.target.value)} />
          <span className="muted">יציאה: 5 לחיצות מהירות על הפס העליון, ואז קוד המנהל.</span>
        </div></Row>}
      <Row title="חזרה למסך הבית כשאין פעילות" desc="אחרי כמה דקות בלי מגע הטאבלט חוזר למסך הבית (0 = כבוי)">{num("idle_return_min", "דקות")}</Row>
      <Row title="הגבלת זמן באפליקציה" desc="אחרי כמה דקות באפליקציה הטאבלט חוזר למסך הבית (0 = ללא הגבלה)">{num("app_session_min", "דקות")}</Row>
      <Row title="ניקוי פרטיות ביציאה מאתר" desc="מוחק התחברויות, עוגיות והיסטוריה, כדי שהתלמיד הבא יתחיל נקי">
        <label className="switch"><input type="checkbox" checked={s.clear_web_on_exit !== false} onChange={e => set(['settings', 'clear_web_on_exit'], e.target.checked)} /><span /></label></Row>
      <Row title="הסתרת כתובת האתר" desc="בפס העליון מוצג שם הדף במקום הכתובת (מומלץ)"><label className="switch"><input type="checkbox" checked={s.hide_url_bar !== false} onChange={e => set(['settings', 'hide_url_bar'], e.target.checked)} /><span /></label></Row>
      <Screensaver s={s} set={set} toast={toast} />
      <Row title="גודל האריחים במסך הבית">
        <div className="seg">{[['small', 'קטן'], ['medium', 'בינוני'], ['large', 'גדול']].map(([k, t]) =>
          <button key={k} className={(s.tile_size || 'medium') === k ? 'on' : ''} onClick={() => set(['settings', 'tile_size'], k)}>{t}</button>)}</div></Row>
    </div>
  )
}

function WifiList({ s, set }) {
  const list = s.wifi_networks || []
  const upd = l => set(['settings', 'wifi_networks'], l)
  return (
    <div className="setrow" style={{ alignItems: 'flex-start' }}>
      <div><b>רשתות וויי-פיי מוגדרות מראש</b><div className="muted">הטאבלטים מתחברים אליהן לבד. שימושי כשבית ספר מחליף רשת.</div></div>
      <div className="col" style={{ minWidth: 300 }}>
        {list.map((n, i) => <div key={i} className="row" style={{ gap: 6 }}>
          <input placeholder="שם הרשת" value={n.ssid} onChange={e => upd(list.map((x, j) => j === i ? { ...x, ssid: e.target.value } : x))} />
          <input placeholder="סיסמה" type="password" value={n.password} onChange={e => upd(list.map((x, j) => j === i ? { ...x, password: e.target.value } : x))} />
          <button className="icon" onClick={() => upd(list.filter((_, j) => j !== i))}>✕</button></div>)}
        <button className="ghost small" onClick={() => upd([...list, { ssid: '', password: '' }])}>+ רשת</button>
      </div>
    </div>
  )
}

function Screensaver({ s, set, toast }) {
  const ss = s.screensaver || { enabled: false, images: [], idle_min: 3, seconds: 8 }
  const upd = (k, v) => set(['settings', 'screensaver'], { ...ss, [k]: v })
  const [busy, setBusy] = useState(false)
  return (
    <div className="setrow" style={{ alignItems: 'flex-start' }}>
      <div><b>🖼️ שומר מסך / מצגת</b><div className="muted">כשאין פעילות במסך הבית מוצגות התמונות אחת אחרי השנייה. נגיעה חוזרת למסך הבית.</div></div>
      <div className="col" style={{ minWidth: 300 }}>
        <Switch on={ss.enabled} onChange={v => upd('enabled', v)} />
        {ss.enabled && <>
          <div className="row"><span className="muted">אחרי</span><input type="number" min="1" value={ss.idle_min} onChange={e => upd('idle_min', +e.target.value)} style={{ width: 70 }} /><span className="muted">דקות, כל תמונה</span>
            <input type="number" min="2" value={ss.seconds} onChange={e => upd('seconds', +e.target.value)} style={{ width: 70 }} /><span className="muted">שניות</span></div>
          <div className="ssgrid">{(ss.images || []).map((u, i) => <div key={i} style={{ backgroundImage: `url("${u}")` }}><button className="icon" onClick={() => upd('images', ss.images.filter((_, j) => j !== i))}>✕</button></div>)}
            <label className="ssadd">{busy ? '…' : '+ תמונות'}<input type="file" accept="image/*" multiple hidden onChange={async e => {
              const files = [...e.target.files]; if (!files.length) return
              setBusy(true)
              try { const urls = []; for (const f of files) urls.push(await uploadImage(f, 'screensaver')); upd('images', [...(ss.images || []), ...urls]) } catch (err) { toast('ההעלאה נכשלה: ' + err.message) }
              setBusy(false); e.target.value = ''
            }} /></label></div>
        </>}
      </div>
    </div>
  )
}

const SOCIAL = [['f', 'פייסבוק ומסנג׳ר'], ['i', 'אינסטגרם ו-Threads'], ['t', 'טיקטוק'], ['s', 'סנאפצ׳אט'], ['x', 'X (טוויטר)'], ['w', 'וואטסאפ'], ['tg', 'טלגרם'], ['d', 'דיסקורד'], ['r', 'רדיט'], ['p', 'פינטרסט'], ['l', 'לינקדאין'], ['tw', 'Twitch ו-Kick'], ['rb', 'רובלוקס'], ['o', 'צ׳אטים אקראיים (Omegle וכו׳)']]
const listStr = a => (a || []).join(', ')
const strList = v => v.split(/[,\n]/).map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean)
function ContentFilter({ s, set }) {
  const lvl = s.content_filter || 'family'
  const social = s.block_social !== false
  return (
    <div className="setrow cfilter" style={{ alignItems: 'stretch', flexDirection: 'column', gap: 10 }}>
      <div><b>🧒 סינון תוכן לילדים</b><div className="muted">חוסם תוכן למבוגרים בכל הטאבלט – בדפדפן ובכל האפליקציות – גם אם הילדים מחפשים בגוגל או ביוטיוב.</div></div>
      <div className="cf-opts">
        {[['family', '👨‍👩‍👧 משפחתי (מומלץ)', 'חוסם תוכן למבוגרים, הימורים, אתרי עקיפה ו-VPN. גוגל ובינג בחיפוש בטוח, יוטיוב במצב מוגבל.'],
          ['adult', '🔞 תוכן למבוגרים בלבד', 'חוסם רק תוכן למבוגרים. חיפוש בטוח בגוגל.'],
          ['off', '⚪ כבוי', 'בלי סינון (לא מומלץ לילדים).']].map(([v, t, d]) => (
          <label key={v} className={`cf-opt ${lvl === v ? 'on' : ''}`}><input type="radio" name="cf" checked={lvl === v} onChange={() => set(['settings', 'content_filter'], v)} />
            <b>{t}</b><span className="muted">{d}</span></label>))}
      </div>
      <div className="row" style={{ width: '100%' }}><div style={{ flex: 1, minWidth: 0 }}><b>📵 חסימת פרסומות בכל האפליקציות</b>
        <div className="muted">פרסומות ומעקב נחסמים בכל הטאבלט – באפליקציות חינמיות, במשחקים ובאתרים (דרך AdGuard DNS, כולל סינון משפחתי). אפליקציה מסוימת עלולה לעבוד פחות טוב בלי הפרסומות שלה.</div></div>
        <Switch on={!!s.block_ads} onChange={v => set(['settings', 'block_ads'], v)} /></div>
      <div className="row" style={{ width: '100%' }}><div style={{ flex: 1, minWidth: 0 }}><b>🚫 חסימת רשתות חברתיות</b>
        <div className="muted">האתרים נחסמים בדפדפן והאפליקציות מוסתרות מהטאבלט. אתר או אפליקציה שהוספתם בעצמכם לפרופיל לא ייחסמו.</div></div>
        <Switch on={social} onChange={v => set(['settings', 'block_social'], v)} /></div>
      {social && <div className="tags" style={{ gap: 6 }}>{SOCIAL.map(([k, t]) => <span key={k}>🚫 {t}</span>)}</div>}
      <label className="cf-field"><b>אתרים נוספים לחסימה</b><span className="muted">מופרדים בפסיק, למשל: youtube.com, games.com</span>
        <textarea dir="ltr" rows="2" defaultValue={listStr(s.blocked_domains)} onBlur={e => set(['settings', 'blocked_domains'], strList(e.target.value))} /></label>
      <label className="cf-field"><b>מילים חסומות בכתובת או בחיפוש</b><span className="muted">אם המילה מופיעה בכתובת, הדף נחסם</span>
        <textarea rows="2" defaultValue={listStr(s.blocked_words)} onBlur={e => set(['settings', 'blocked_words'], e.target.value.split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean))} /></label>
      <label className="cf-field"><b>אפליקציות נוספות להסתרה</b><span className="muted">שם חבילה, למשל com.google.android.youtube</span>
        <textarea dir="ltr" rows="2" defaultValue={listStr(s.blocked_apps)} onBlur={e => set(['settings', 'blocked_apps'], e.target.value.split(/[,\n\s]/).map(x => x.trim()).filter(Boolean))} /></label>
    </div>
  )
}

const RESTR = [
  ['no_config_date_time', 'שינוי תאריך ושעה'], ['no_airplane_mode', 'מצב טיסה'], ['no_config_screen_timeout', 'שינוי זמן כיבוי מסך'],
  ['no_config_brightness', 'שינוי בהירות'], ['no_config_mobile_networks', 'הגדרות רשת סלולרית'], ['no_network_reset', 'איפוס הגדרות רשת'],
  ['no_config_tethering', 'נקודה חמה ושיתוף אינטרנט'], ['no_config_vpn', 'הגדרת VPN'], ['no_outgoing_calls', 'שיחות יוצאות'], ['no_sms', 'הודעות SMS'],
  ['no_modify_accounts', 'הוספת חשבונות (גוגל ועוד)'], ['no_set_wallpaper', 'שינוי טפט'], ['no_set_user_icon', 'שינוי תמונת משתמש'],
  ['no_create_windows', 'חלונות קופצים של אפליקציות'], ['no_system_error_dialogs', 'הודעות שגיאה של המערכת'], ['no_printing', 'הדפסה'],
  ['no_outgoing_beam', 'שיתוף NFC'], ['no_physical_media', 'כרטיס זיכרון וכונן USB'], ['no_usb_file_transfer', 'העברת קבצים ב-USB'],
  ['no_debugging_features', 'אפשרויות מפתחים'], ['no_config_credentials', 'אישורי אבטחה'], ['no_config_location', 'הגדרות מיקום'],
  ['no_unmute_microphone', 'הפעלת מיקרופון'], ['no_autofill', 'מילוי אוטומטי'], ['no_content_capture', 'צילום תוכן'], ['no_config_locale', 'שינוי שפה'],
]
function Restrictions({ s, set }) {
  const [open, setOpen] = useState(false)
  const r = s.restrictions || {}
  const n = Object.values(r).filter(Boolean).length
  return (
    <div className="setrow" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
      <div className="row" style={{ width: '100%' }}><div><b>🛡️ הגבלות מתקדמות של אנדרואיד</b><div className="muted">חסימת הגדרות ופעולות במערכת ({n} פעילות)</div></div>
        <div className="spacer" /><button className="ghost small" onClick={() => setOpen(!open)}>{open ? 'סגירה' : 'פתיחה'}</button></div>
      {open && <>
        <div className="row" style={{ gap: 6 }}><button className="ghost small" onClick={() => set(['settings', 'restrictions'], Object.fromEntries(RESTR.map(([k]) => [k, true])))}>חסימת הכול</button>
          <button className="ghost small" onClick={() => set(['settings', 'restrictions'], { no_config_date_time: true, no_airplane_mode: true, no_network_reset: true, no_config_tethering: true, no_config_vpn: true, no_modify_accounts: true, no_set_wallpaper: true, no_debugging_features: true, no_physical_media: true, no_usb_file_transfer: true })}>מומלץ לבתי ספר</button>
          <button className="ghost small" onClick={() => set(['settings', 'restrictions'], {})}>ניקוי</button></div>
        <div className="wchecks" style={{ width: '100%' }}>{RESTR.map(([k, t]) =>
          <label key={k} className={`wcheck ${r[k] ? 'on' : ''}`}><input type="checkbox" checked={!!r[k]} onChange={e => set(['settings', 'restrictions'], { ...r, [k]: e.target.checked })} />🚫 {t}</label>)}</div>
      </>}
    </div>
  )
}
