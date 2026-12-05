import React, { useState } from 'react'
import { sb } from './supabase.js'

export async function uploadImage(file, folder = 'brand') {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase()
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await sb.storage.from('media').upload(path, file, { upsert: true, contentType: file.type })
  if (error) throw error
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl
}

const DEF = { name: 'מיתוג חדש', title: 'ברוכים הבאים', header_color: '#1E2B3E', text_color: '#FFFFFF', wallpaper_url: '', logo_url: '',
  title_size: 24, tile_text_size: 18, icon_size: 64, header_height: 88, logo_height: 72, tile_radius: 24, tile_colors: ['#5AB9E9', '#D85984', '#8EB946', '#F2B945'] }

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
        <b style={{ fontSize: b.title_size * s }}>{b.title}</b><div className="spacer" />
        <span style={{ fontSize: 12 }}>10:30</span>
      </div>
      <div className="bpb" style={{ background: b.wallpaper_url ? `url("${b.wallpaper_url}") center/cover` : 'linear-gradient(#eaf6fd,#fff)' }}>
        {links.map((t, i) => (
          <div key={i} className="bpt" style={{ background: b.tile_colors?.[i % 4] || '#5AB9E9', borderRadius: b.tile_radius * s, fontSize: b.tile_text_size * s }}>
            <span style={{ width: b.icon_size * s, height: b.icon_size * s, fontSize: b.icon_size * s * .6 }}>{t[0]}</span>{t}
          </div>))}
      </div>
    </div>
  )
}

export function BrandEditor({ brand, onClose, load, toast }) {
  const [f, setF] = useState({ ...DEF, ...(brand || {}) })
  const set = (k, v) => setF({ ...f, [k]: v })
  async function save() {
    const { id, created_at, ...rest } = f
    const { error } = id ? await sb.from('brands').update(rest).eq('id', id) : await sb.from('brands').insert(rest)
    if (error) return toast(error.message)
    toast('המיתוג נשמר. הטאבלטים יתעדכנו בסנכרון הבא.'); load(); onClose()
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={e => e.stopPropagation()}>
        <div className="row"><h2 style={{ margin: 0 }}>{f.id ? 'עריכת מיתוג' : 'מיתוג חדש'}</h2><div className="spacer" /><button className="icon" onClick={onClose}>✕</button></div>
        <div className="beditor">
          <div className="bform">
            <div className="field"><label>שם המיתוג (פנימי)</label><input value={f.name} onChange={e => set('name', e.target.value)} /></div>
            <div className="field"><label>הכותרת בראש המסך</label><input value={f.title || ''} onChange={e => set('title', e.target.value)} /></div>
            <div className="row">
              <div className="field"><label>צבע הפס העליון</label><input type="color" value={f.header_color} onChange={e => set('header_color', e.target.value)} /></div>
              <div className="field"><label>צבע הטקסט</label><input type="color" value={f.text_color} onChange={e => set('text_color', e.target.value)} /></div>
              <div className="field"><label>צבעי האריחים</label><div className="row" style={{ gap: 4 }}>{[0, 1, 2, 3].map(i =>
                <input key={i} type="color" value={f.tile_colors?.[i] || '#5AB9E9'} onChange={e => { const c = [...(f.tile_colors || DEF.tile_colors)]; c[i] = e.target.value; set('tile_colors', c) }} />)}</div></div>
            </div>
            <ImagePick label="לוגו" value={f.logo_url} onChange={v => set('logo_url', v)} toast={toast} />
            <ImagePick label="תמונת רקע" value={f.wallpaper_url} onChange={v => set('wallpaper_url', v)} toast={toast} />
            <h3>גדלים</h3>
            <Slider label="גודל הכותרת" value={f.title_size} min={14} max={48} onChange={v => set('title_size', v)} />
            <Slider label="גובה הלוגו" value={f.logo_height} min={32} max={140} onChange={v => set('logo_height', v)} />
            <Slider label="גובה הפס העליון" value={f.header_height} min={56} max={180} onChange={v => set('header_height', v)} />
            <Slider label="גודל הטקסט באריחים" value={f.tile_text_size} min={12} max={32} onChange={v => set('tile_text_size', v)} />
            <Slider label="גודל האייקונים" value={f.icon_size} min={32} max={128} onChange={v => set('icon_size', v)} />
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
      {edit && <BrandEditor brand={edit.id ? edit : null} onClose={() => setEdit(null)} load={load} toast={toast} />}
    </>
  )
}
