import { ScheduleEditor } from './sched.jsx'
import { TabletSim } from './tabletsim.jsx'
import React, { useEffect, useMemo, useState } from 'react'
import { sb, SUPABASE_URL } from './supabase.js'
import { useLinkIcons } from './linkicons.js'
import { BrandEditor, uploadImage } from './brands.jsx'
import { ProfileVideos } from './videos.jsx'
import { FoldersTab, prepareFolders, linkKeyF } from './folders.jsx'

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
export const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
export const shortUrl = (u, n = 38) => {
  try { const x = new URL(u); const s = x.hostname.replace(/^www\./, '') + (x.pathname !== '/' ? decodeURIComponent(x.pathname) : ''); return s.length > n ? s.slice(0, n - 1) + '…' : s } catch { return (u || '').slice(0, n) }
}
export const fav = u => { const h = host(u); return h ? `https://www.google.com/s2/favicons?sz=64&domain=${h}` : '' }
export const normUrl = u => (u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '')
// exact identity of one link (query string kept), so choosing one link never changes another
export const linkKey = u => (u || '').trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '')
// "משחקי קלוד" = games made with Claude. Admin-only mark (library.claude_game); never sent to the tablets.
export const CLAUDE_WORDS = 'משחקי קלוד משחקי קלאוד claude'
export const ClaudeTag = ({ onRemove }) => <span className="ctag" title="משחק שנבנה עם Claude. הסימון נראה רק בניהול ולא מופיע בטאבלט">🤖 משחקי קלוד{onRemove && <button className="ctagx" title="הסרת הסימון" onClick={onRemove}>✕</button>}</span>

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
  name: 'פרופיל חדש', apps: [], links: [], folders: [],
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
  async function save(dr = draft) {
    const folders = await prepareFolders(dr, toast)
    if (!folders) return false
    const { id, created_at, updated_at, sf_id, ...rest } = { ...dr, folders }
    const { error } = await sb.from('profiles').update(rest).eq('id', id)
    if (error) { toast(`השמירה נכשלה: ${error.message}`); return false }
    const gids = groupsOf(id).map(g => g.id)
    const ids = devices.filter(d => gids.includes(d.group_id)).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: 'profile_saved', details: { profile: dr.name } })
    setDraft(d => d && d.id === id ? { ...dr, folders } : d)
    toast(`נשמר ונשלח ל-${ids.length} מכשירים`); load(); return true
  }
  // family filter switch at the top of the profile: saves right away (with any unsaved edits, after asking)
  async function setFilter(on) {
    if (dirty && !confirm('יש בפרופיל שינויים שלא נשמרו. לשמור אותם יחד עם הסינון?')) return
    const ok = await save({ ...draft, settings: { ...(draft.settings || {}), content_filter: on ? 'family' : 'off' } })
    if (ok) toast(on ? '🛡 הסינון המשפחתי הופעל ונשלח לטאבלטים' : 'הסינון המשפחתי כובה ונשלח לטאבלטים')
  }
  async function setFilterAll(on) {
    if (!confirm(on ? `להפעיל סינון משפחתי בכל ${profiles.length} הפרופילים?` : `לכבות את הסינון המשפחתי בכל ${profiles.length} הפרופילים?`)) return
    if (dirty && !confirm('בפרופיל הפתוח יש שינויים שלא נשמרו, והם יימחקו. להמשיך?')) return
    const v = on ? 'family' : 'off', bad = []
    for (const p of profiles) {
      const { error } = await sb.from('profiles').update({ settings: { ...(p.settings || {}), content_filter: v } }).eq('id', p.id)
      if (error) bad.push(`${p.name}: ${error.message}`)
    }
    const ids = devices.filter(d => d.group_id).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    await sb.from('audit_log').insert({ action: on ? 'content_filter_on_all' : 'content_filter_off_all', details: { profiles: profiles.length, failed: bad } })
    toast(bad.length ? `לא נשמר ב-${bad.length} פרופילים: ${bad.join(' · ')}` : `${on ? 'הופעל' : 'כובה'} בכל ${profiles.length} הפרופילים ונשלח ל-${ids.length} מכשירים`)
    load()
  }
  async function remove(p) {
    const g = groupsOf(p.id)
    if (!confirm(`למחוק את הפרופיל "${p.name}"?${g.length ? `\n${g.length} קבוצות יישארו בלי פרופיל.` : ''}`)) return
    await sb.from('profiles').delete().eq('id', p.id); setSelId(null); load(); toast('הפרופיל נמחק')
  }

  const plist = profiles.filter(p => !pq || p.name.includes(pq))
  // order of the profiles list (saved for all admins; does not touch the profiles or the tablets)
  const [ordering, setOrdering] = useState(false)
  async function moveProfile(id, to) {
    const ids = profiles.map(p => p.id), i = ids.indexOf(id)
    const j = to === 'first' ? 0 : to === 'last' ? ids.length - 1 : i + to
    if (i < 0 || j < 0 || j >= ids.length || i === j) return
    ids.splice(i, 1); ids.splice(j, 0, id)
    setOrdering(true)
    const { error } = await sb.from('profile_order').upsert(ids.map((pid, k) => ({ profile_id: pid, pos: k + 1 })))
    setOrdering(false)
    if (error) return toast('הסדר לא נשמר: ' + error.message)
    await load()
    if (to === 'first') toast(`"${profiles.find(p => p.id === id)?.name}" ראשון ברשימה`)
  }
  const inFolders = new Set((draft?.folders || []).flatMap(f => (f.links || []).map(linkKeyF)))
  const home = draft?.links.filter(l => l.show !== false).length || 0
  const nFolders = (draft?.folders || []).length
  const allow = draft?.links.filter(l => l.show === false).length || 0

  return (
    <div className="split">
      <aside className="card side">
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>פרופילים</h2><div className="spacer" />
          <button className="green small" onClick={() => create()}>+ חדש</button>
        </div>
        <input placeholder="חיפוש פרופיל…" value={pq} onChange={e => setPq(e.target.value)} style={{ width: '100%', marginBottom: 6 }} />
        <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>{pq ? 'כדי לשנות את סדר הפרופילים מנקים את החיפוש.' : 'הסדר נשמר מיד: ⤒ מעביר פרופיל לראש הרשימה, ▲▼ מזיזים אותו.'}</div>
        <div className="side-list">
          {plist.map((p, i) => (
            <div key={p.id} className={`plist ${p.id === selId ? 'on' : ''}`} onClick={() => { if (dirty && !confirm('יש שינויים שלא נשמרו. לעבור בכל זאת?')) return; setSelId(p.id) }}>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <b style={{ flex: 1 }}>{p.name}</b>
                {!pq && <span className="porder" onClick={e => e.stopPropagation()}>
                  <button className="icon" title="להעביר לראש הרשימה" disabled={ordering || i === 0} onClick={() => moveProfile(p.id, 'first')}>⤒</button>
                  <button className="icon" title="למעלה" disabled={ordering || i === 0} onClick={() => moveProfile(p.id, -1)}>▲</button>
                  <button className="icon" title="למטה" disabled={ordering || i === plist.length - 1} onClick={() => moveProfile(p.id, 1)}>▼</button>
                </span>}
                <button className="icon" title="שכפול פרופיל" onClick={e => { e.stopPropagation(); const n = prompt('שם לפרופיל החדש:', `${p.name} (העתק)`); if (n) create({ ...p, name: n }, true) }}>⧉</button>
                <button className="icon" title="מחיקה" onClick={e => { e.stopPropagation(); remove(p) }}>🗑</button>
              </div>
              <div className="muted">🔗 {p.links.length} · 📱 {p.apps.length}{p.folders?.length ? ` · 📁 ${p.folders.length}` : ''}</div>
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
              <span className="pill p-pending">🔓 {allow} מותר</span>
              {nFolders > 0 && <span className="pill" style={{ background: '#eef6fd' }}>📁 {nFolders} תיקיות</span>}
              <span className="pill" style={{ background: '#eef2f6' }}>📱 {draft.apps.length} אפליקציות</span>
              {(() => { const st = stats(cur || draft); return <span className={`pill ${st.devs && st.synced < st.devs ? 'p-pending' : 'p-open'}`} title={`${st.online} מחוברים עכשיו · קבוצות פעילות = קבוצות שיש בהן טאבלטים`}>{statLine(st)}</span> })()}
              <button className="ghost small" onClick={() => { if (dirty && !confirm('יש שינויים שלא נשמרו – השכפול יכלול אותם. להמשיך?')) return; const n = prompt('שם לפרופיל החדש:', `${draft.name} (העתק)`); if (n) create({ ...draft, name: n }, true) }}>⧉ שכפול פרופיל</button>
            </div>
          </div>
          <FamilyFilterBar draft={draft} cur={cur} n={profiles.length} onSet={setFilter} onAll={setFilterAll} />
          <div className="tabs2">
            {[['sites', '🔗 אתרים'], ['apps', '📱 אפליקציות'], ['folders', '📁 תיקיות'], ['kiosk', '🔒 קיוסק'], ['brand', '🎨 מיתוג'], ['settings', '⚙️ הגדרות'], ['schedule', '🕒 לוח זמנים'], ['groups', '🏫 קבוצות'], ['sim', '📱 סימולטור']].map(([k, t]) =>
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}
          </div>
          {tab === 'sites' && <SitesTab draft={draft} set={set} library={library} load={load} toast={toast} />}
          {tab === 'apps' && <AppsTab draft={draft} set={set} library={library} load={load} toast={toast} />}
          {tab === 'folders' && <FoldersTab draft={draft} set={set} library={library} toast={toast} Seg={Seg} />}
          {tab === 'kiosk' && <KioskTab draft={draft} set={set} toast={toast} />}
          {tab === 'brand' && <BrandTab draft={draft} set={set} brands={brands} load={load} toast={toast} />}
          {tab === 'settings' && <SettingsTab draft={draft} set={set} />}
          {tab === 'schedule' && <ScheduleTab draft={draft} set={set} />}
          {tab === 'sim' && <TabletSim draft={draft} brands={brands} library={library} toast={toast} />}
          {tab === 'groups' && <GroupsTab draft={draft} groups={groups} devices={devices} load={load} toast={toast} />}

          <div className={`savebar ${dirty ? 'show' : ''}`}>
            <b>{dirty ? 'יש שינויים שלא נשמרו' : 'הכול שמור'}</b>
            <div className="spacer" />
            {dirty && <button className="ghost" onClick={() => setDraft(JSON.parse(JSON.stringify(cur)))}>ביטול שינויים</button>}
            <button className="green" disabled={!dirty} onClick={() => save()}>💾 שמירה ושליחה לטאבלטים</button>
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
  const [claude, setClaude] = useState('all')
  const [page, setPage] = useState(0)
  const [adding, setAdding] = useState(false)
  const [sel, setSel] = useState(new Set())
  const toggleSel = id => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }
  const [nl, setNl] = useState({ title: '', url: '' })
  const PER = 40
  // site pictures are shared by all profiles (same picture for a site everywhere)
  const li = useLinkIcons(toast, library)
  useEffect(() => { li.fetchIcons(draft.links.map(l => l.url)) }, [])
  const libLinks = library.filter(x => x.kind === 'link')
  // one list: the whitelist + links that are only in this profile (imported / added by hand) – so search and bulk actions cover everything
  const links = useMemo(() => {
    const keys = new Set(libLinks.map(x => linkKey(x.url)))
    const extra = draft.links.filter(l => l.url && !keys.has(linkKey(l.url))).map(l => ({ id: 'p:' + linkKey(l.url), title: l.title || l.url, url: l.url, orphan: true }))
    return libLinks.concat(extra)
  }, [library, draft.links])
  const subjects = useMemo(() => [...new Set(links.flatMap(x => x.subjects || []))].sort(), [library])
  const grades = useMemo(() => [...new Set(links.flatMap(x => x.grades || []))].sort(), [library])
  const folderOf = u => (draft.folders || []).find(f => (f.links || []).some(y => linkKeyF(y) === linkKeyF(u)))
  const stateOf = x => { const l = draft.links.find(l => linkKey(l.url) === linkKey(x.url)); return !l ? 'none' : l.show === false ? 'allow' : 'home' }
  // "המלצת היום" marks (settings.daily.urls)
  const dailyUrls = draft.settings.daily?.urls || []
  const isDaily = x => dailyUrls.some(u => linkKey(u) === linkKey(x.url))
  function toggleDaily(x) {
    const d = draft.settings.daily || {}
    const l = draft.links.find(l => linkKey(l.url) === linkKey(x.url))
    if (!l) return toast('קודם מוסיפים את האתר לפרופיל, ואז מסמנים אותו להמלצת היום')
    const next = isDaily(x) ? dailyUrls.filter(u => linkKey(u) !== linkKey(x.url)) : [...dailyUrls, l.url]
    set(['settings', 'daily'], { count: 3, emoji: '⭐', title: 'המלצת היום', ...d, urls: next })
    if (!isDaily(x)) toast(d.enabled ? `⭐ "${l.title}" נוסף להמלצת היום` : `⭐ "${l.title}" סומן. כדי שיופיע בטאבלט, מפעילים את "המלצת היום" למעלה`)
  }

  const norm = t => (t || '').toLowerCase().replace(/[ךםןףץ]/g, c => ({ 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' }[c])).replace(/["'״׳.,\-_/]/g, ' ')
  const words = norm(q).split(/\s+/).filter(Boolean)
  const list = links.filter(x => {
    const hay = norm(`${x.title} ${x.url} ${x.description || ''} ${(x.subjects || []).join(' ')} ${(x.grades || []).join(' ')} ${x.claude_game ? CLAUDE_WORDS : ''}`)
    if (words.some(w => !hay.includes(w))) return false
    if (claude === 'only' && !x.claude_game) return false
    if (claude === 'not' && x.claude_game) return false
    if (subj !== 'all' && !(x.subjects || []).includes(subj)) return false
    if (grade !== 'all' && !(x.grades || []).includes(grade)) return false
    const st = stateOf(x)
    if (only === 'in' && st === 'none') return false
    if (only === 'out' && st !== 'none') return false
    if (only === 'home' && st !== 'home') return false
    if (only === 'allow' && st !== 'allow') return false
    if (only === 'daily' && !isDaily(x)) return false
    return true
  }).sort((a, b) => (stateOf(a) === 'none') - (stateOf(b) === 'none') || a.title.localeCompare(b.title, 'he'))
  useEffect(() => setPage(0), [q, subj, grade, only, claude])
  const claudeCount = libLinks.filter(x => x.claude_game).length
  const shown = list.slice(page * PER, page * PER + PER)

  // bulk "מותר": adds the chosen sites as allowed, and leaves the ones already on the home screen as they are
  function allowKeepHome(items) {
    const keep = items.filter(x => stateOf(x) === 'home'), add = items.filter(x => stateOf(x) === 'none'), already = items.length - keep.length - add.length
    if (!add.length) return toast(keep.length ? `לא שונה כלום: ${keep.length} כבר במסך הבית ונשארו שם${already ? `, ${already} כבר מותרים` : ''}` : 'כל האתרים שנבחרו כבר מותרים')
    apply(add, 'allow')
    toast(`🔓 ${add.length} סומנו כמותרים` + (keep.length ? ` · ${keep.length} כבר במסך הבית ונשארו שם` : '') + (already ? ` · ${already} כבר היו מותרים` : ''))
  }
  function apply(items, v) {
    const keys = new Set(items.map(x => linkKey(x.url)))
    let next = draft.links.filter(l => !keys.has(linkKey(l.url)))
    if (v !== 'none') next = next.concat(items.map(x => ({ title: x.title, url: x.url, show: v === 'home' })))
    else if (items.some(x => x.orphan) && !confirm('חלק מהקישורים לא נמצאים ברשימה הלבנה. אחרי הסרה הם יימחקו מהפרופיל. להמשיך?')) return
    set(['links'], next)
    if (v === 'allow' && !draft.settings.restrict_sites) set(['settings', 'restrict_sites'], true)
  }

  // "משחקי קלוד" mark: saved in the whitelist only (admin), never sent to the tablets
  async function markClaude(items, v) {
    const ids = items.filter(x => !x.orphan).map(x => x.id)
    if (!ids.length) return toast('אפשר לסמן רק אתרים שנמצאים ברשימה הלבנה. האתרים שנבחרו נמצאים רק בפרופיל הזה')
    const { error } = await sb.from('library').update({ claude_game: v }).in('id', ids)
    if (error) return toast('הסימון לא נשמר: ' + error.message)
    const skipped = items.length - ids.length
    toast((v ? `${ids.length} סומנו כ"משחקי קלוד"` : `הסימון הוסר מ-${ids.length}`) + (skipped ? ` · ${skipped} דולגו כי הם לא ברשימה הלבנה` : ''))
    load()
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
      <DailyBox draft={draft} set={set} toast={toast} />
      <div className="toolbar">
        <input className="search" placeholder={`🔍 חיפוש ב-${links.length} אתרים (שם, כתובת, תחום, כיתה)…`} value={q} onChange={e => setQ(e.target.value)} />
        <select value={subj} onChange={e => setSubj(e.target.value)}><option value="all">כל תחומי הדעת</option>{subjects.map(s => <option key={s}>{s}</option>)}</select>
        <select value={grade} onChange={e => setGrade(e.target.value)}><option value="all">כל הכיתות</option>{grades.map(s => <option key={s}>{s}</option>)}</select>
        <button className={`small claudechip ${claude === 'only' ? 'on' : ''}`} title='משחקים שנבנו עם Claude. הסימון נראה רק בניהול ולא מופיע בטאבלט' onClick={() => setClaude(claude === 'only' ? 'all' : 'only')}>🤖 משחקי קלוד ({claudeCount})</button>
        <Seg value={only} onChange={setOnly} options={[['all', `הכול (${links.length})`], ['in', `בפרופיל (${draft.links.length})`], ['home', `🏠 במסך הבית (${draft.links.filter(l => l.show !== false).length})`], ['allow', `🔓 מותר (${draft.links.filter(l => l.show === false).length})`], ['daily', `⭐ המלצה (${dailyUrls.length})`], ['out', 'לא בפרופיל']]} />
      </div>
      <div className="note legend"><b>🏠 מסך הבית</b> = אריח שהתלמידים רואים בטאבלט. <b>🔓 מותר</b> = בלי אריח – האתר רק לא נחסם כשמגיעים אליו מתוך אתר אחר. הלחצן "מותר" לא מוריד אתרים שכבר במסך הבית. אחרי שינוי לוחצים <b>💾 שמירה ושליחה לטאבלטים</b>.</div>
      {sel.size > 0 && <div className="bulk selbar">
        <b>{sel.size} נבחרו:</b>
        <button className="small green" onClick={() => { apply(links.filter(x => sel.has(x.id)), 'home'); setSel(new Set()) }}>🏠 למסך הבית</button>
        <button className="small" style={{ background: '#2b6f9c' }} title="מוסיף את האתרים שנבחרו כמותרים (בלי אריח). אתרים שכבר במסך הבית נשארים שם" onClick={() => { allowKeepHome(links.filter(x => sel.has(x.id))); setSel(new Set()) }}>🔓 מותר</button>
        <button className="small ghost" onClick={() => { apply(links.filter(x => sel.has(x.id)), 'none'); setSel(new Set()) }}>✕ הסרה מהפרופיל</button>
        <button className="small ghost" title="נראה רק בניהול, לא בטאבלט" onClick={() => markClaude(links.filter(x => sel.has(x.id)), true)}>🤖 סימון כמשחקי קלוד</button>
        <button className="small ghost" onClick={() => markClaude(links.filter(x => sel.has(x.id)), false)}>הסרת סימון קלוד</button>
        <div className="spacer" /><button className="small ghost" onClick={() => setSel(new Set())}>ביטול בחירה</button>
      </div>}
      <div className="bulk">
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={shown.length > 0 && shown.every(x => sel.has(x.id))}
          onChange={e => { const n = new Set(sel); shown.forEach(x => e.target.checked ? n.add(x.id) : n.delete(x.id)); setSel(n) }} /> בחירת כל העמוד</label>
        <span className="muted">{list.length} אתרים מוצגים · פעולה על כל המסוננים:</span>
        <button className="small ghost" onClick={() => confirm(`להעביר את כל ${list.length} האתרים המוצגים למסך הבית?`) && apply(list, 'home')}>🏠 כולם למסך הבית</button>
        <button className="small ghost" onClick={() => confirm(`לסמן את כל ${list.length} האתרים המוצגים כמותרים? אתרים שכבר במסך הבית יישארו שם.`) && allowKeepHome(list)}>🔓 כולם מותר</button>
        <button className="small ghost" onClick={() => confirm(`להסיר את כל ${list.length} האתרים המוצגים מהפרופיל?`) && apply(list, 'none')}>✕ הסרת כולם</button>
        <div className="spacer" />
        <button className="small ghost" disabled={li.fetching} onClick={() => li.fetchIcons(draft.links.map(l => l.url), true)} title="מושך מכל אתר את התמונה שהוא מציג בדפדפן. לחיצה על תמונה של אתר מאפשרת להחליף אותה">{li.fetching ? '⏳ מושך תמונות…' : '🖼️ תמונות מהאתרים'}</button>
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
            <img src={li.picOf(x, fav(x.url))} className="thumb" title="לחיצה להחלפת התמונה (בכל הפרופילים)" style={{ cursor: 'pointer' }} onClick={() => li.changePic(x)} onError={e => { e.target.src = fav(x.url) }} />
            <div className="lmain">
              <b>{x.title}</b>
              <span className="muted" dir="ltr" title={x.url}>{shortUrl(x.url)}</span>
              {folderOf(x.url) && <div className="tags"><span style={{ background: '#eef6fd', color: '#2b6f9c' }}>📁 בתיקייה {folderOf(x.url).name}</span></div>}
              {x.orphan && <div className="tags"><span style={{ background: '#fff3d6', color: '#8a6111' }}>רק בפרופיל הזה</span></div>}
              {x.claude_game && <div className="tags"><ClaudeTag onRemove={() => confirm(`להסיר את הסימון "משחקי קלוד" מ"${x.title}"?`) && markClaude([x], false)} /></div>}
              {(x.subjects?.length > 0 || x.grades?.length > 0) && <div className="tags">{(x.subjects || []).slice(0, 3).map(s => <span key={s}>{s}</span>)}{(x.grades || []).slice(0, 2).map(s => <span key={s} className="g">{s}</span>)}</div>}
            </div>
            {st !== 'none' && <button className={`icon dstar ${isDaily(x) ? 'on' : ''}`} title={isDaily(x) ? 'מסומן להמלצת היום. לחיצה מסירה' : 'סימון להמלצת היום'} onClick={() => toggleDaily(x)}>{isDaily(x) ? '⭐' : '☆'}</button>}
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

/** "המלצת היום": the Israel-time day number, the same one the server uses to pick the day's links. */
const jdDay = off => Math.floor(Date.parse(new Date(Date.now() + off * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) + 'T00:00:00Z') / 864e5)
export const dailyPicks = (list, k, day) => { const n = list.length; if (n <= k) return list; const s = (day * k) % n; return Array.from({ length: k }, (_, i) => list[(s + i) % n]) }

/** Daily recommendation: links marked in the profile, 2–3 shown each day in a designed window that opens from a ⭐ tile. */
function DailyBox({ draft, set, toast }) {
  const d = draft.settings.daily || {}
  const upd = patch => set(['settings', 'daily'], { ...d, ...patch })
  const urls = d.urls || []
  const marked = urls.map(u => ({ u, l: draft.links.find(l => linkKey(l.url) === linkKey(u)) }))
  const valid = marked.filter(x => x.l).map(x => x.l)
  const missing = marked.filter(x => !x.l)
  const k = d.count || 3
  const [open, setOpen] = useState(false)
  const [add, setAdd] = useState('')
  const options = draft.links.filter(l => l.url && !urls.some(u => linkKey(u) === linkKey(l.url))).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'he'))
  const move = (i, j) => { if (j < 0 || j >= urls.length) return; const a = [...urls]; const [x] = a.splice(i, 1); a.splice(j, 0, x); upd({ urls: a }) }
  function addOne() {
    if (!add) return toast('בחרו קישור מהרשימה')
    upd({ urls: [...urls, add] }); setAdd('')
  }
  function toggle(v) {
    if (v && !valid.length) setOpen(true)
    upd({ enabled: v, count: d.count || 3, emoji: d.emoji ?? '⭐', title: d.title || 'המלצת היום' })
    if (v && !valid.length) toast('המלצת היום הופעלה. סמנו לפחות קישור אחד, אחרת האריח לא יופיע בטאבלט')
  }
  const days = [['היום', 0], ['מחר', 1], ['מחרתיים', 2]]
  return (
    <div className="playbox daily" style={{ marginBottom: 12 }}>
      <div className="row"><b>⭐ המלצת היום ({valid.length} מסומנים)</b><div className="spacer" />
        <Switch on={d.enabled} onChange={toggle} />
        <button className="ghost small" onClick={() => setOpen(!open)}>{open ? 'סגירה' : 'ניהול'}</button></div>
      <p className="muted" style={{ margin: '6px 0 0' }}>אריח {d.emoji ?? '⭐'} בתחילת מסך הבית שפותח חלון מעוצב עם {k} קישורים מתוך מה שסימנתם. ההמלצות מתחלפות כל יום בחצות.
        {!d.enabled && ' כבוי כרגע.'}{d.enabled && !valid.length && ' ⚠️ אין קישורים מסומנים, ולכן האריח לא מופיע בטאבלט.'}</p>
      {open && <>
        <div className="dgrid">
          <label className="cf-field"><b>כמה קישורים בכל יום</b><Seg value={k} onChange={v => upd({ count: v })} options={[[2, '2'], [3, '3']]} /></label>
          <label className="cf-field"><b>כותרת</b><input value={d.title ?? ''} placeholder="המלצת היום" maxLength={40} onChange={e => upd({ title: e.target.value })} /></label>
          <label className="cf-field"><b>סמל</b><input value={d.emoji ?? ''} placeholder="⭐" maxLength={4} style={{ width: 70 }} onChange={e => upd({ emoji: e.target.value })} /></label>
          <label className="cf-field" style={{ gridColumn: '1 / -1' }}><b>משפט לתלמידים (לא חובה)</b><input value={d.note ?? ''} placeholder="למשל: מי שמסיים את שלושתם מקבל כוכב!" maxLength={200} onChange={e => upd({ note: e.target.value })} /></label>
        </div>
        <b style={{ display: 'block', margin: '12px 0 6px' }}>הקישורים המסומנים ({valid.length}) · אפשר לסמן גם ב-⭐ ליד כל אתר ברשימה למטה</b>
        {missing.length > 0 && <div className="note" style={{ marginTop: 0, marginBottom: 8 }}>⚠️ {missing.length} קישורים שסומנו כבר לא בפרופיל, ולכן לא יוצגו.
          <button className="ghost small" style={{ marginInlineStart: 8 }} onClick={() => upd({ urls: urls.filter(u => draft.links.some(l => linkKey(l.url) === linkKey(u))) })}>להסיר אותם מהרשימה</button></div>}
        {valid.length > 0 && valid.length <= k && <div className="muted" style={{ marginBottom: 6 }}>מסומנים {valid.length} קישורים בלבד, ולכן אותם קישורים יוצגו כל יום. כדי שיתחלפו, סמנו יותר מ-{k}.</div>}
        <div className="horder">{urls.map((u, i) => { const l = marked[i].l; return (
          <div key={u} className="ho" style={{ opacity: l ? 1 : .5 }}>
            <span className="hn">{i + 1}</span><span className="ht">{l ? l.title || l.url : u + ' (לא בפרופיל)'}</span>
            <button className="icon" title="למעלה" onClick={() => move(i, i - 1)}>▲</button><button className="icon" title="למטה" onClick={() => move(i, i + 1)}>▼</button>
            <button className="icon" title="הסרה מההמלצות" onClick={() => upd({ urls: urls.filter((_, j) => j !== i) })}>✕</button>
          </div>) })}</div>
        <div className="row" style={{ marginTop: 8 }}>
          <select value={add} onChange={e => setAdd(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
            <option value="">+ הוספת קישור מהפרופיל…</option>
            {options.map(l => <option key={l.url} value={l.url}>{l.title || l.url}{l.show === false ? ' (מותר)' : ''}</option>)}
          </select>
          <button className="green small" onClick={addOne}>הוספה</button>
          {urls.length > 0 && <button className="ghost small" onClick={() => confirm(`להסיר את כל ${urls.length} הקישורים מהמלצת היום?`) && upd({ urls: [] })}>ניקוי הכול</button>}
        </div>
        {valid.length > 0 && <div className="dprev">{days.map(([t, off]) => (
          <div key={t}><b>{t}</b>{dailyPicks(valid, k, jdDay(off)).map(l => <span key={l.url}>⭐ {l.title || l.url}</span>)}</div>))}</div>}
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          <a className="ghost small btnlink" href={`https://robokeff.github.io/tabletkeff/daily.html?p=${draft.id}`} target="_blank" rel="noreferrer">👁️ לראות את החלון (אחרי שמירה)</a>
          <span className="muted">התלמידים פותחים את החלון מהאריח. חלון שקופץ לבד במסך הבית יגיע בגרסה הבאה של אפליקציית הטאבלט.</span>
        </div>
      </>}
    </div>
  )
}

/** Order of the tiles on the tablet home screen: drag (computer) or ▲▼ (phone). */
function HomeOrder({ draft, set }) {
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState(null)
  const inF = new Set((draft.folders || []).flatMap(f => (f.links || []).map(linkKeyF)))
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
        <p className="muted" style={{ margin: '6px 0' }}>גוררים אריח למקום אחר (או ▲▼ בטלפון), ואחר כך שומרים. האפליקציות מוצגות כקבוצה – לפני הקישורים או אחריהם.{(draft.folders || []).length > 0 && ' קישור שמסומן למסך הבית מופיע גם כאן וגם בתוך התיקייה. קישור "מותר" מופיע רק בתיקייה. את התיקיות מסדרים בלשונית "📁 תיקיות".'}</p>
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
export function AppIcon({ src }) {
  const [bad, setBad] = useState(false)
  return src && !bad ? <img src={src} onError={() => setBad(true)} alt="" /> : <span className="noicon">📱</span>
}
function AppsTab({ draft, set, library, load, toast }) {
  const [q, setQ] = useState('')
  const mine = library.filter(x => x.kind === 'app')
  const inProf = x => draft.apps.some(a => a.package === x.package)
  const toggle = x => set(['apps'], inProf(x) ? draft.apps.filter(a => a.package !== x.package)
    : [...draft.apps, { name: x.title, package: x.package, apk_url: x.apk_url || '', version_code: x.version_code || 0, icon_url: x.icon_url || '', source: x.source || (x.apk_url ? 'apk' : 'play') }])
  const list = mine.filter(x => !q || `${x.title} ${x.package}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <div className="toolbar apps-head" style={{ marginTop: 0 }}>
        <h3 style={{ margin: 0 }}>📱 מאגר האפליקציות שלי ({mine.length}) · מסמנים מה יהיה בפרופיל הזה</h3>
        <input className="search" placeholder="חיפוש באפליקציות שלי…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="muted">{draft.apps.length} בפרופיל</span>
      </div>
      {mine.length === 0 ? <p className="muted">עוד אין אפליקציות במאגר. מוסיפים אותן פעם אחת ב"➕ הוספת אפליקציה חדשה למאגר" למטה, ואז הן זמינות לסימון בכל הפרופילים.</p> :
        <div className="appgrid">{list.map(x => { const on = inProf(x); return (
          <div key={x.id} className={`appcard pick ${on ? 'on' : ''}`} onClick={() => toggle(x)}>
            <input type="checkbox" checked={on} readOnly />
            <AppIcon src={x.icon_url} />
            <div className="lmain"><b>{x.title}</b><span className="muted" dir="ltr">{x.package}</span>
              <span className={`pill ${x.apk_url ? 'p-open' : 'p-pending'}`} style={{ alignSelf: 'flex-start' }}>{x.apk_url ? "📦 הועלה מהמחשב · APK" : "▶ Google Play"}</span>
              {on && <label className="muted" style={{ fontSize: 12, marginTop: 4 }} onClick={e => e.stopPropagation()}>⏱ נעילה בקוד כל{' '}
                <select value={draft.apps.find(a => a.package === x.package)?.limit_min || 0} onChange={e => set(['apps'], draft.apps.map(a => a.package === x.package ? { ...a, limit_min: +e.target.value || undefined } : a))}>
                  {[0, 5, 10, 15, 20, 30, 45, 60, 90].map(m => <option key={m} value={m}>{m ? `${m} דק׳` : 'בלי הגבלה'}</option>)}
                </select></label>}
              {on && x.camera_ok && <span className="muted" style={{ fontSize: 12 }}>📷 מצלמה מותרת</span>}</div>
          </div>) })}</div>}
      <p className="muted" style={{ marginTop: 12 }}>אפליקציה חדשה מוסיפים בלשונית <b>"אפליקציות"</b> (חיפוש בחנות והסוכן), ואז מסמנים אותה כאן או שם.</p>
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
      <PasswordSave draft={draft} set={set} />
      <Row title="כיבוי מסך (שינה) אחרי" desc="נקבע עכשיו בכרטיס הקבוצה (😴 כיבוי מסך), וההגדרה של הקבוצה גוברת על זו">
        <select value={s.screen_timeout_sec || 0} onChange={e => set(['settings', 'screen_timeout_sec'], +e.target.value)}>
          <option value={0}>ברירת המחדל של הטאבלט</option>
          {[[30, '30 שניות'], [60, 'דקה'], [120, '2 דקות'], [300, '5 דקות'], [600, '10 דקות'], [1800, '30 דקות'], [3600, 'שעה'], [2147483, '☀️ תמיד דולק – בלי שינה']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          {![0, 30, 60, 120, 300, 600, 1800, 3600, 2147483].includes(s.screen_timeout_sec || 0) && <option value={s.screen_timeout_sec}>{s.screen_timeout_sec} שניות</option>}
        </select></Row>
      <Row title="בהירות מסך" desc="0 = ללא שינוי">
        <input type="range" min="0" max="255" value={s.brightness || 0} onChange={e => set(['settings', 'brightness'], +e.target.value)} /> <span className="muted">{s.brightness ? Math.round(s.brightness / 2.55) + '%' : 'ללא שינוי'}</span></Row>
      <Row title="חסימת מצלמה" desc="חוץ מאפליקציות שסומן להן &quot;📷 מותר להשתמש במצלמה&quot; בדף אפליקציות"><Sw k="block_camera" /></Row>
      <Row title="חסימת בלוטות'" desc="אי אפשר להפעיל בלוטות' או לחבר מכשירים"><Sw k="block_bluetooth" /></Row>
      <Row title="כפתור בלוטות' במסך הבית" desc={s.block_bluetooth ? "הבלוטות' חסום בפרופיל, לכן הכפתור לא יופיע" : "ליד כפתור הוויי-פיי: חיבור מקלדת, עכבר או אוזניות. יופיע רק מגרסת האפליקציה הבאה (אחרי אישור גוגל)"}><label className="switch"><input type="checkbox" disabled={!!s.block_bluetooth} checked={!!s.show_bluetooth && !s.block_bluetooth} onChange={e => set(['settings', 'show_bluetooth'], e.target.checked)} /><span /></label></Row>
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
      <Row title="עדכון אפליקציות מהחנות" desc="בחלון הזה הטאבלט משחרר את חסימת ההתקנות כדי שהחנות תעדכן את האפליקציות, ולוחץ 'עדכון' כשהוא לא בשימוש. בסוף החלון החסימה חוזרת לבד">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select value={s.app_updates || 'night'} onChange={e => set(['settings', 'app_updates'], e.target.value)}>
            <option value="night">בחלון לילי</option><option value="off">כבוי (האפליקציות לא מתעדכנות)</option>
          </select>
          {(s.app_updates || 'night') !== 'off' && <>
            <span className="muted">מ-</span>
            <select value={s.app_updates_from ?? 1} onChange={e => set(['settings', 'app_updates_from'], +e.target.value)}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
            <span className="muted">עד</span>
            <select value={s.app_updates_to ?? 5} onChange={e => set(['settings', 'app_updates_to'], +e.target.value)}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
          </>}
        </div>
        {(s.app_updates || 'night') !== 'off' && (s.app_updates_from ?? 1) === (s.app_updates_to ?? 5) &&
          <div style={{ color: '#c0392b', fontSize: 13, marginTop: 4 }}>שעת ההתחלה ושעת הסיום זהות, ולכן החלון לא ייפתח והאפליקציות לא יתעדכנו. בחרו שעות שונות.</div>}
      </Row>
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
      <Row title="כפתור עוצמת קול צף" desc="🔊 בצד ימין של המסך (＋ / －), במסך הבית, באפליקציות ובאתרים. לא מופיע כשעוצמת הקול נעולה או מושתקת. מגרסת הסוכן הבאה (102)">
        <Switch on={s.volume_button !== false} onChange={v => set(['settings', 'volume_button'], v)} /></Row>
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

// ---- Google password saving: blocked per profile (Android no_autofill), with an exceptions list ----
const PW_HOST = /^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z0-9-]{2,}$/i
const PW_PKG = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/
function pwNormalize(kind, raw) {
  const v = String(raw || '').trim()
  if (kind === 'site') {
    if (!v) return { err: 'צריך לכתוב כתובת של אתר, למשל classroom.google.com' }
    let h
    try { h = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : 'https://' + v).hostname.toLowerCase() } catch { return { err: `"${v}" היא לא כתובת אתר תקינה. כותבים רק את שם האתר, למשל classroom.google.com` } }
    h = h.replace(/^www\./, '').replace(/\.$/, '')
    if (!PW_HOST.test(h)) return { err: `"${v}" היא לא כתובת אתר תקינה. כותבים רק את שם האתר, למשל classroom.google.com` }
    return { value: h }
  }
  if (!v) return { err: 'צריך לבחור אפליקציה מהרשימה או לכתוב שם חבילה, למשל com.google.android.apps.classroom' }
  if (!PW_PKG.test(v)) return { err: `"${v}" הוא לא שם חבילה תקין של אפליקציה. שם חבילה נראה כך: com.google.android.apps.classroom` }
  return { value: v }
}
function PasswordSave({ draft, set }) {
  const s = draft.settings || {}
  const r = s.restrictions || {}
  const on = !!r.no_autofill
  const list = Array.isArray(s.password_allow) ? s.password_allow : []
  const apps = (draft.apps || []).filter(a => a && a.package)
  const empty = { kind: 'site', value: '', name: '' }
  const [form, setForm] = useState(empty)
  const [edit, setEdit] = useState(-1)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  const reset = () => { setForm(empty); setEdit(-1); setErr('') }
  const save = () => {
    const n = pwNormalize(form.kind, form.value)
    if (n.err) return setErr(n.err)
    const dup = list.findIndex((x, i) => i !== edit && x.kind === form.kind && x.value === n.value)
    if (dup >= 0) return setErr(`${form.kind === 'site' ? 'האתר' : 'האפליקציה'} ${n.value} כבר ברשימת החריגים`)
    const appName = form.kind === 'app' ? (apps.find(a => a.package === n.value)?.name || '') : ''
    const item = { kind: form.kind, value: n.value, name: form.name.trim() || appName }
    const next = edit >= 0 ? list.map((x, i) => i === edit ? item : x) : [...list, item]
    set(['settings', 'password_allow'], next)
    reset()
  }
  const del = i => {
    const x = list[i]
    if (!window.confirm(`למחוק את ${x.name || x.value} מרשימת החריגים?`)) return
    set(['settings', 'password_allow'], list.filter((_, j) => j !== i))
    if (edit === i) reset()
  }
  const startEdit = i => { const x = list[i]; setForm({ kind: x.kind, value: x.value, name: x.name || '' }); setEdit(i); setErr(''); setOpen(true) }
  return (
    <div className="setrow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      <div className="row" style={{ width: '100%' }}>
        <div style={{ flex: 1, minWidth: 0 }}><b>🔑 לא לשמור סיסמאות ב-Google</b>
          <div className="muted">כשמזינים סיסמה באתר או באפליקציה, הטאבלט לא יציע לשמור אותה ב-Google. זו אותה הגדרה כמו "מילוי אוטומטי" בהגבלות המתקדמות.</div></div>
        <Switch on={on} onChange={v => set(['settings', 'restrictions'], { ...r, no_autofill: v })} />
      </div>
      <div className="row" style={{ width: '100%' }}>
        <div style={{ flex: 1, minWidth: 0 }}><b>אתרים ואפליקציות שמותר להם לשמור סיסמה</b>
          <div className="muted">{list.length ? `${list.length} ברשימה` : 'הרשימה ריקה'}</div></div>
        <button className="ghost small" onClick={() => { setOpen(!open); if (open) reset() }}>{open ? 'סגירה' : 'פתיחה'}</button>
      </div>
      {open && <>
        <div className="muted" style={{ background: '#fff7e0', padding: '6px 10px', borderRadius: 8 }}>
          ⚠️ גרסה 100 של אפליקציית הטאבלט יודעת רק לחסום בכל הטאבלט. הרשימה נשמרת כבר עכשיו ונשלחת לטאבלטים, והחריגים יתחילו לעבוד בעדכון הבא של האפליקציה (אחרי האישור של Google).
          {!on && list.length > 0 && <><br />החסימה כבויה בפרופיל הזה, אז כרגע כל האתרים והאפליקציות יכולים לשמור סיסמה.</>}
        </div>
        {list.length > 0 && <div className="tags" style={{ gap: 6, flexWrap: 'wrap' }}>{list.map((x, i) =>
          <span key={x.kind + x.value} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, outline: edit === i ? '2px solid var(--blue)' : 'none' }}>
            {x.kind === 'site' ? '🌐' : '📱'} {x.name ? <>{x.name} <small dir="ltr" className="muted">{x.value}</small></> : <span dir="ltr">{x.value}</span>}
            <button className="ghost small" title="עריכה" onClick={() => startEdit(i)}>✏️</button>
            <button className="ghost small" title="מחיקה" onClick={() => del(i)}>✕</button></span>)}</div>}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={form.kind} onChange={e => { setForm({ ...form, kind: e.target.value, value: '' }); setErr('') }}>
            <option value="site">🌐 אתר</option><option value="app">📱 אפליקציה</option></select>
          {form.kind === 'site'
            ? <input dir="ltr" placeholder="classroom.google.com" value={form.value} onChange={e => { setForm({ ...form, value: e.target.value }); setErr('') }} onKeyDown={e => e.key === 'Enter' && save()} style={{ width: 220 }} />
            : <>{apps.length > 0 && <select value={apps.some(a => a.package === form.value) ? form.value : ''} onChange={e => { setForm({ ...form, value: e.target.value }); setErr('') }}>
                <option value="">בחירה מהאפליקציות בפרופיל…</option>
                {apps.map(a => <option key={a.package} value={a.package}>{a.name || a.package}</option>)}</select>}
              <input dir="ltr" placeholder="com.example.app" value={form.value} onChange={e => { setForm({ ...form, value: e.target.value }); setErr('') }} onKeyDown={e => e.key === 'Enter' && save()} style={{ width: 220 }} /></>}
          <input placeholder="שם לתצוגה (לא חובה)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && save()} style={{ width: 160 }} />
          <button className="small" onClick={save}>{edit >= 0 ? 'שמירת השינוי' : 'הוספה'}</button>
          {edit >= 0 && <button className="ghost small" onClick={reset}>ביטול</button>}
        </div>
        {err && <div style={{ color: 'var(--red)' }}>{err}</div>}
        <div className="muted">השינויים נשמרים בטאבלטים אחרי לחיצה על 💾 שמירה ושליחה לטאבלטים.</div>
      </>}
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

// prominent family-filter switch at the top of every profile (the detailed options stay in Settings)
function FamilyFilterBar({ draft, cur, n, onSet, onAll }) {
  const lvl = (cur || draft).settings?.content_filter || 'family'
  const on = lvl !== 'off'
  const [busy, setBusy] = useState(false)
  const run = async f => { setBusy(true); try { await f() } finally { setBusy(false) } }
  return (
    <div className={`ffbar ${on ? 'on' : 'off'}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>🛡 סינון משפחתי: {on ? (lvl === 'adult' ? 'פעיל (תוכן למבוגרים בלבד)' : 'פעיל') : 'כבוי'}</b>
        <div className="muted">חוסם בכל הטאבלט תוכן למבוגרים, הימורים ואתרי עקיפה, ומפעיל חיפוש בטוח. עלול לתקוע את בדיקת "אני לא רובוט" של Google בהוספת חשבון. השינוי נשמר מיד ונשלח לטאבלטים.</div>
        <div className="row" style={{ gap: 6, marginTop: 6 }}>
          <button className="ghost small" disabled={busy} onClick={() => run(() => onAll(true))}>הפעלה בכל {n} הפרופילים</button>
          <button className="ghost small" disabled={busy} onClick={() => run(() => onAll(false))}>כיבוי בכל הפרופילים</button>
        </div>
      </div>
      <Switch on={on} onChange={v => !busy && run(() => onSet(v))} />
    </div>
  )
}
