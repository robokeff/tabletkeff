import React, { useEffect, useState } from 'react'
import { sb } from './supabase.js'

export async function uploadImage(file, folder = 'brand') {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase()
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await sb.storage.from('media').upload(path, file, { upsert: true, contentType: file.type })
  if (error) throw error
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl
}

const DEF = { name: 'מיתוג חדש', title: 'ברוכים הבאים', header_color: '#1E2B3E', text_color: '#FFFFFF', wallpaper_url: '', logo_url: '',
  title_size: 24, tile_text_size: 18, icon_size: 64, header_height: 88, logo_height: 72, tile_radius: 24, tile_colors: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'],
  tile_style: 'icon', widgets: { clock: true, date: true, weather: false, greeting: false, battery: true, wifi: true, ticker: true, clock_size: 26 } }


// built-in looks: one click sets colors, tile style, sizes and a background picture
const TB = 'https://robokeff.github.io/tabletkeff/themes/'
export const THEMES = [
  { k: 'robokeff', name: 'רובוכיף', header_color: '#FFFFFF', text_color: '#1E2B3E', tile_colors: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'], tile_style: 'solid', tile_radius: 24 },
  { k: 'sky', name: 'שמיים', header_color: '#5AB9E9', text_color: '#FFFFFF', tile_colors: ['#3FA7E0', '#7C8CF2', '#46C2B8', '#F29E4C'], tile_style: 'white', tile_radius: 28 },
  { k: 'space', name: 'חלל', header_color: '#0B1330', text_color: '#FFFFFF', tile_colors: ['#6A3FD1', '#2C7BE5', '#D85984', '#14B8A6'], tile_style: 'glass', tile_radius: 22 },
  { k: 'forest', name: 'יער', header_color: '#4D7A1F', text_color: '#FFFFFF', tile_colors: ['#5C9A35', '#2F855A', '#C27C2C', '#3B82A0'], tile_style: 'solid', tile_radius: 20 },
  { k: 'sea', name: 'ים', header_color: '#1F78B4', text_color: '#FFFFFF', tile_colors: ['#1F78B4', '#20A4C8', '#F2B945', '#E76F51'], tile_style: 'white', tile_radius: 26 },
  { k: 'sunset', name: 'שקיעה', header_color: '#FF6F91', text_color: '#FFFFFF', tile_colors: ['#FF8C42', '#FF6F91', '#C44EA0', '#F2B945'], tile_style: 'glass', tile_radius: 24 },
  { k: 'pastel', name: 'פסטל', header_color: '#FFFFFF', text_color: '#6B4E71', tile_colors: ['#F7A8C4', '#9AD9B6', '#A8C1F7', '#F7D38A'], tile_style: 'solid', tile_radius: 30 },
  { k: 'night', name: 'לילה', header_color: '#1E2B3E', text_color: '#FFFFFF', tile_colors: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'], tile_style: 'icon', tile_radius: 24 },
].map(t => ({ ...t, wallpaper_url: TB + t.k + '.jpg', thumb: TB + t.k + '_s.jpg' }))
export const applyTheme = (f, t) => ({ ...f, header_color: t.header_color, text_color: t.text_color, tile_colors: t.tile_colors, tile_style: t.tile_style, tile_radius: t.tile_radius, wallpaper_url: t.wallpaper_url, theme: t.k })

function ThemePicker({ value, onPick }) {
  return (
    <div className="themes">{THEMES.map(t => (
      <button key={t.k} type="button" className={`theme ${value === t.k ? 'on' : ''}`} onClick={() => onPick(t)} title={t.name}>
        <span className="th-img" style={{ backgroundImage: `url(${t.thumb})` }}>
          <span className="th-head" style={{ background: t.header_color }} />
          <span className="th-tiles">{t.tile_colors.map((c, i) => <i key={i} style={{ background: t.tile_style === 'white' ? '#fff' : t.tile_style === 'glass' ? c + 'B3' : t.tile_style === 'icon' ? 'transparent' : c, borderColor: c }} />)}</span>
        </span>
        <b>{t.name}</b>
      </button>))}</div>
  )
}

function ImagePick({ label, value, onChange, toast }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="field">
      <label>{label}</label>
      <div className="imgpick">
        <div className="imgprev" style={{ background: value ? `url("${value}") center/contain no-repeat, #f3f8fc` : '#f3f8fc' }}>{!value && '🖼️'}</div>
        <div className="col" style={{ flex: 1 }}>
          <label className="btnfile">{busy ? 'מעלה…' : '⬆ העלאת תמונה מהמחשב'}
            <input type="file" accept="image/*" hidden onChange={async e => {
              const f = e.target.files?.[0]; if (!f) return
              setBusy(true)
              try { onChange(await uploadImage(f)) } catch (err) { toast('ההעלאה נכשלה: ' + err.message) }
              setBusy(false); e.target.value = ''
            }} /></label>
          <input dir="ltr" placeholder="או הדביקו קישור לתמונה" value={value || ''} onChange={e => onChange(e.target.value)} />
          {value && <button className="ghost small" onClick={() => onChange('')}>הסרת התמונה</button>}
        </div>
      </div>
    </div>
  )
}

const Slider = ({ label, value, min, max, onChange, unit = 'px' }) => (
  <div className="field"><label>{label}: <b>{value}{unit}</b></label>
    <input type="range" min={min} max={max} value={value} onChange={e => onChange(+e.target.value)} /></div>
)

export function BrandPreview({ b, links = ['ויקידס', 'מתמטיקה', 'סקראץ׳', 'אנגלית', 'גלילאו', 'משחקים', 'מדעים', 'ספרייה'] }) {
  const s = 0.55
  return (
    <div className="bprev">
      <div className="bph" style={{ background: b.header_color, color: b.text_color, height: b.header_height * s }}>
        <img src={b.logo_url || '/tabletkeff/logo.png'} style={{ height: b.logo_height * s }} />
        <b style={{ fontSize: b.title_size * s }}>{(b.title || '').replace(/\{(בית ספר|school)\}/g, 'שם בית הספר')}</b><div className="spacer" />
        {b.widgets?.weather && <span style={{ fontSize: 12 }}>☀️ 24°</span>}
        {b.widgets?.battery !== false && <span style={{ fontSize: 11 }}>🔋86%</span>}
        {b.widgets?.wifi !== false && <span className="wbtn">וויי-פיי</span>}
        {b.widgets?.clock !== false && <span style={{ textAlign: 'center', lineHeight: 1.1 }}><b style={{ fontSize: (b.widgets?.clock_size || 26) * s }}>10:30</b>{b.widgets?.date !== false && <><br /><small style={{ fontSize: 9 }}>שלישי · 8.12</small></>}</span>}
      </div>
      <div className="bpb" style={{ background: b.wallpaper_url ? `url("${b.wallpaper_url}") center/cover` : 'linear-gradient(#eaf6fd,#fff)' }}>
        {b.widgets?.greeting && <div className="bpgreet">{b.widgets?.greeting_text || 'בוקר טוב ☀️'}</div>}
        {links.map((t, i) => { const c = b.tile_colors?.[i % 4] || '#5AB9E9'; const st = b.tile_style || 'solid'; const circle = st === 'icon' || st === 'white'; return (
          <div key={i} className={`bpt ${st}`} style={{ background: st === 'solid' ? c : st === 'glass' ? c + 'B3' : st === 'white' ? '#fffffff2' : 'transparent', borderRadius: b.tile_radius * s, fontSize: b.tile_text_size * s, color: st === 'white' ? '#1e2b3e' : '#fff' }}>
            <span style={{ width: b.icon_size * s, height: b.icon_size * s, fontSize: b.icon_size * s * .5, background: circle ? c : '#ffffff44', borderRadius: circle ? '50%' : '30%', color: '#fff' }}>{t[0]}</span>{t}
          </div>) })}
      </div>
      {b.widgets?.ticker !== false && <div className="bpticker"><span>💡 כל שאלה היא תחילתה של המצאה ✦ 🚀 ישראל – אומת הסטארט־אפ ✦ 🤖 טכנולוגיה היא כלי – הדמיון הוא המנוע</span></div>}
    </div>
  )
}

export function BrandEditor({ brand, onClose, load, toast }) {
  const [f, setF] = useState({ ...DEF, ...(brand || {}), widgets: { ...DEF.widgets, ...(brand?.widgets || {}) } })
  const set = (k, v) => setF({ ...f, [k]: v })
  // profiles that use this brand (directly or through a group) and set their own home-screen sizes: those win over the brand
  const [own, setOwn] = useState([])
  async function loadOwn() {
    if (!f.id) return setOwn([])
    const [{ data: ps, error: e1 }, { data: gs, error: e2 }] = await Promise.all([
      sb.from('profiles').select('id,name,settings').eq('settings->>brand_id', f.id),
      sb.from('groups').select('profile_id').eq('brand_id', f.id)])
    if (e1 || e2) return toast('לא הצלחתי לבדוק את הפרופילים של המיתוג: ' + (e1 || e2).message)
    const extra = [...new Set((gs || []).map(g => g.profile_id).filter(x => x && !(ps || []).some(p => p.id === x)))]
    const { data: more } = extra.length ? await sb.from('profiles').select('id,name,settings').in('id', extra) : { data: [] }
    setOwn([...(ps || []), ...(more || [])].filter(p => p.settings?.home_icon_size || p.settings?.home_text_size))
  }
  useEffect(() => { loadOwn() }, [f.id])
  async function useBrandSizes() {
    if (!confirm(`להסיר את גודל האייקונים והמלל שנקבעו בפרופיל ${own.map(p => p.name).join(', ')}?\nכל הטאבלטים בפרופיל יקבלו את הגדלים של המיתוג.`)) return
    for (const p of own) {
      const { home_icon_size, home_text_size, home_gap, ...st } = p.settings || {}
      const { error } = await sb.from('profiles').update({ settings: st }).eq('id', p.id)
      if (error) return toast(`השמירה בפרופיל ${p.name} נכשלה: ${error.message}`)
    }
    toast('הגדלים של המיתוג חלים עכשיו. שומרים כדי לעדכן את הטאבלטים.'); loadOwn()
  }
  // the tablets that show this brand get a refresh right away
  async function refreshDevices(id) {
    const { data: ps } = await sb.from('profiles').select('id').eq('settings->>brand_id', id)
    const pids = (ps || []).map(p => p.id)
    const { data: gs, error } = await sb.from('groups').select('id,brand_id,profile_id')
    if (error) return 0
    const gids = (gs || []).filter(g => g.brand_id === id || (!g.brand_id && pids.includes(g.profile_id))).map(g => g.id)
    if (!gids.length) return 0
    const { data: ds } = await sb.from('devices').select('id').in('group_id', gids)
    const ids = (ds || []).map(d => d.id)
    if (ids.length) await sb.rpc('send_command', { p_device_ids: ids, p_type: 'refresh' })
    return ids.length
  }
  async function save() {
    const { id, created_at, ...rest } = f
    const { error } = id ? await sb.from('brands').update(rest).eq('id', id) : await sb.from('brands').insert(rest)
    if (error) return toast('שמירת המיתוג נכשלה: ' + error.message)
    const n = id ? await refreshDevices(id) : 0
    toast(n ? `המיתוג נשמר ונשלח רענון ל-${n} טאבלטים` : 'המיתוג נשמר. הטאבלטים יתעדכנו בסנכרון הבא.'); load(); onClose()
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <div className="row"><h2 style={{ margin: 0 }}>{f.id ? 'עריכת מיתוג' : 'מיתוג חדש'}</h2><div className="spacer" /><button className="icon" onClick={onClose}>✕</button></div>
        <div className="beditor">
          <div className="bform">
            <h3 style={{ marginTop: 0 }}>🎨 עיצובים מוכנים</h3>
            <p className="muted" style={{ margin: '-6px 0 8px' }}>לחיצה אחת קובעת צבעים, סגנון אריחים ותמונת רקע. הלוגו והכותרת נשארים. אפשר לשנות כל דבר אחר כך.</p>
            <ThemePicker value={f.theme} onPick={t => setF(applyTheme(f, t))} />
            <div className="field"><label>שם המיתוג (פנימי)</label><input value={f.name} onChange={e => set('name', e.target.value)} /></div>
            <div className="field"><label>הכותרת בראש המסך</label><input value={f.title || ''} onChange={e => set('title', e.target.value)} placeholder="{בית ספר}" />
              <small className="muted">כותבים <code>{'{בית ספר}'}</code>, ובכל טאבלט יופיע שם הקבוצה שלו. למשל: <code>{'טאבלט כיף · {בית ספר}'}</code>. כדאי כותרת קצרה, כי ארוכה נחתכת.</small>
              {!f.title?.includes('{בית ספר}') && <button type="button" className="ghost small" style={{ marginTop: 4 }} onClick={() => set('title', (f.title ? f.title + ' · ' : '') + '{בית ספר}')}>+ שם בית הספר</button>}</div>
            <div className="row">
              <div className="field"><label>צבע הפס העליון</label><input type="color" value={f.header_color} onChange={e => set('header_color', e.target.value)} /></div>
              <div className="field"><label>צבע הטקסט</label><input type="color" value={f.text_color} onChange={e => set('text_color', e.target.value)} /></div>
              <div className="field"><label>צבעי האריחים</label><div className="row" style={{ gap: 4 }}>{[0, 1, 2, 3].map(i =>
                <input key={i} type="color" value={f.tile_colors?.[i] || '#5AB9E9'} onChange={e => { const c = [...(f.tile_colors || DEF.tile_colors)]; c[i] = e.target.value; set('tile_colors', c) }} />)}</div></div>
            </div>
            <ImagePick label="לוגו" value={f.logo_url} onChange={v => set('logo_url', v)} toast={toast} />
            <ImagePick label="תמונת רקע" value={f.wallpaper_url} onChange={v => set('wallpaper_url', v)} toast={toast} />
            <h3>עיצוב האריחים</h3>
            <div className="tstyles">{[['solid', 'צבעוני', 'אריח בצבע מלא'], ['glass', 'שקוף', 'צבע שקוף על הרקע'], ['white', 'לבן', 'כרטיס לבן ואייקון בעיגול'], ['icon', 'אייקונים', 'רק אייקון עגול על הרקע']].map(([k, t, d]) =>
              <div key={k} className={`tstyle ${(f.tile_style || 'solid') === k ? 'on' : ''}`} onClick={() => set('tile_style', k)}><b>{t}</b><span className="muted">{d}</span></div>)}</div>
            <h3>תוספים במסך הבית</h3>
            <div className="wchecks">{[['clock', '🕒 שעון'], ['date', '📅 תאריך ויום'], ['hebrew_date', '✡️ תאריך עברי + לוח שנה'], ['weather', '☀️ מזג אוויר'], ['greeting', '👋 ברכה (בוקר טוב…)'], ['battery', '🔋 סוללה'], ['wifi', '📶 כפתור וויי-פיי'], ['ticker', '📰 פס משפטים רץ למטה']].map(([k, t]) => {
              const on = k === 'weather' || k === 'greeting' ? !!f.widgets?.[k] : f.widgets?.[k] !== false
              return <label key={k} className={`wcheck ${on ? 'on' : ''}`}><input type="checkbox" checked={on} onChange={e => set('widgets', { ...(f.widgets || {}), [k]: e.target.checked })} />{t}</label> })}</div>
            {f.widgets?.greeting && <div className="field"><label>טקסט הברכה (ריק = לפי שעה ביום)</label><input value={f.widgets?.greeting_text || ''} onChange={e => set('widgets', { ...f.widgets, greeting_text: e.target.value })} placeholder="למשל: ברוכים הבאים לפינת הטאבלטים!" /></div>}
            {f.widgets?.clock !== false && <Slider label="גודל השעון" value={f.widgets?.clock_size || 26} min={16} max={64} onChange={v => set('widgets', { ...(f.widgets || {}), clock_size: v })} />}
            <h3>גדלים</h3>
            <Slider label="גודל הכותרת" value={f.title_size} min={14} max={48} onChange={v => set('title_size', v)} />
            <Slider label="גובה הלוגו" value={f.logo_height} min={32} max={140} onChange={v => set('logo_height', v)} />
            <Slider label="גובה הפס העליון" value={f.header_height} min={56} max={180} onChange={v => set('header_height', v)} />
            <Slider label="גודל הטקסט באריחים" value={f.tile_text_size} min={12} max={32} onChange={v => set('tile_text_size', v)} />
            <Slider label="גודל האייקונים" value={f.icon_size} min={32} max={128} onChange={v => set('icon_size', v)} />
            {own.length > 0 && <div className="bnote">⚠️ בפרופיל {own.map(p => `${p.name} (אייקון ${p.settings.home_icon_size || '–'}, מלל ${p.settings.home_text_size || '–'})`).join(', ')} נקבעו גדלים משלו במסך "גדלים במסך הבית", והם גוברים על גודל הטקסט והאייקונים כאן.
              <button type="button" className="small" onClick={useBrandSizes}>להשתמש בגדלים של המיתוג</button></div>}
            <Slider label="עיגול פינות האריחים" value={f.tile_radius} min={0} max={48} onChange={v => set('tile_radius', v)} />
          </div>
          <div className="bside">
            <b>תצוגה מקדימה</b>
            <BrandPreview b={f} />
            <p className="muted">כך ייראה מסך הבית בטאבלט (מוקטן).</p>
          </div>
        </div>
        <div className="row" style={{ marginTop: 12 }}><button className="green" onClick={save}>💾 שמירה</button><button className="ghost" onClick={onClose}>ביטול</button></div>
      </div>
    </div>
  )
}

export function Brands({ brands = [], profiles = [], load, toast }) {
  const [edit, setEdit] = useState(null)
  return (
    <>
      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>🎨 מיתוג</h2>
          <span className="muted">לוגו, כותרת, צבעים, תמונת רקע וגדלים של מסך הבית בטאבלט. כל פרופיל מקבל מיתוג אחד.</span>
          <div className="spacer" />
          <button className="green" onClick={() => setEdit({})}>+ מיתוג חדש</button>
        </div>
        <h3 style={{ margin: '14px 0 4px' }}>✨ התחלה מעיצוב מוכן</h3>
        <p className="muted" style={{ margin: '0 0 8px' }}>בוחרים עיצוב, מוסיפים לוגו וכותרת, ושומרים.</p>
        <ThemePicker onPick={t => setEdit(applyTheme({ ...DEF, name: `מיתוג ${t.name}`, title: 'ברוכים הבאים' }, t))} />
      </div>
      <div className="bgrid">
        {brands.map(b => {
          const used = profiles.filter(p => p.settings?.brand_id === b.id)
          return (
            <div key={b.id} className="card bitem" onClick={() => setEdit(b)}>
              <BrandPreview b={{ ...DEF, ...b }} links={['א', 'ב', 'ג', 'ד']} />
              <div className="row" style={{ marginTop: 10 }}>
                <b>{b.name}</b><div className="spacer" />
                <span className="muted" title={used.map(p => p.name).join(', ')}>{used.length ? `${used.length} פרופילים` : 'לא בשימוש'}</span>
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <button className="small" onClick={e => { e.stopPropagation(); setEdit(b) }}>✏️ עריכה</button>
                <button className="ghost small" onClick={async e => {
                  e.stopPropagation()
                  const { id, created_at, ...rest } = b
                  await sb.from('brands').insert({ ...rest, name: b.name + ' (העתק)' }); toast('שוכפל'); load()
                }}>⧉ שכפול</button>
                <div className="spacer" />
                <button className="ghost small" onClick={async e => {
                  e.stopPropagation()
                  if (used.length) return toast('המיתוג בשימוש בפרופילים. קודם מחליפים להם מיתוג.')
                  if (!confirm(`למחוק את "${b.name}"?`)) return
                  await sb.from('brands').delete().eq('id', b.id); load()
                }}>🗑</button>
              </div>
            </div>)
        })}
      </div>
      {edit && <BrandEditor brand={Object.keys(edit).length ? edit : null} onClose={() => setEdit(null)} load={load} toast={toast} />}
    </>
  )
}
