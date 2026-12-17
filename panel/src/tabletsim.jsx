// סימולטור טאבלט: מציג את הפרופיל (כולל שינויים שעוד לא נשמרו) בדיוק כמו שמסך הבית נראה בטאבלט,
// כדי לראות לפני שליחה ולשתף בזום בלי לחבר טאבלט. אתרים נפתחים בתוך הטאבלט, תיקיות והמלצת היום נפתחות כמו בטאבלט,
// ואפליקציות אנדרואיד מציגות הסבר (הן נפתחות רק בטאבלט אמיתי).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLinkIcons } from './linkicons.js'
import { folderIconCanvas } from './folders.jsx'
import { linkKey, dailyPicks } from './profiles.jsx'

const NAVY = '#1E2B3E'
const TILES = ['#3E8FD8', '#D85984', '#2FA36B', '#F2B945'] // Brand.TILES באפליקציה
const DEF_TICKER = ['💡 כל שאלה היא תחילתה של המצאה', '🚀 ישראל – אומת הסטארט־אפ', '🤖 טכנולוגיה היא כלי – הדמיון הוא המנוע', '📚 ללמוד כל יום משהו חדש', '🌍 מדע פותח את העולם']
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const SIZES = { s: [880, 550], m: [1080, 675], l: [1280, 800] }
const jdDay = (off = 0) => { const d = new Date(Date.now() + off * 864e5); return Math.floor(new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).setHours(0, 0, 0, 0) / 864e5) }
// כמו בטאבלט: "כ״ו בכסלו תשפ״ז" (אותיות עבריות)
const gem = n0 => { let n = n0, o = ''; for (const [v, c] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']]) while (n >= v) { o += c; n -= v }
  if (n === 15) { o += 'טו'; n = 0 } else if (n === 16) { o += 'טז'; n = 0 }
  for (const [v, c] of [[90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']]) while (n >= v) { o += c; n -= v }
  return o.length > 1 ? o.slice(0, -1) + '״' + o.slice(-1) : o + '׳' }
const hebDate = d => { try { const p = Object.fromEntries(new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d).map(x => [x.type, x.value]))
  return `${gem(+p.day)} ב${p.month.replace(/^ב/, '')} ${gem(+p.year % 1000)}` } catch { return '' } }
const greet = h => h >= 5 && h <= 11 ? 'בוקר טוב ☀️' : h <= 16 ? 'צהריים טובים 🌤️' : h <= 20 ? 'ערב טוב 🌇' : 'לילה טוב 🌙'

function FolderIcon({ f, size }) {
  const [src, setSrc] = useState(f.icon && /^https:/.test(f.icon) && f.icon_key === `${f.color}|${f.emoji}` ? f.icon : '')
  useEffect(() => { if (!src) try { setSrc(folderIconCanvas(f.color, f.emoji).toDataURL()) } catch { /* ignore */ } }, [f.color, f.emoji])
  return src ? <img src={src} alt="" style={{ width: size, height: size, borderRadius: size }} /> : <span style={{ fontSize: size * .6 }}>{f.emoji || '📁'}</span>
}

export function TabletSim({ draft, brands = [], library = [], toast, deviceName = 'טאבלט כיתה ה׳ 3' }) {
  const brand = brands.find(b => b.id === draft.settings?.brand_id) || null
  const w = brand?.widgets || {}
  const s = draft.settings || {}
  const li = useLinkIcons(toast, library)
  useEffect(() => { li.fetchIcons((draft.links || []).map(l => l.url)) }, [draft.id])
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30e3); return () => clearInterval(t) }, [])
  const [size, setSize] = useState(() => localStorage.getItem('tk_sim_size') || 'm')
  const [portrait, setPortrait] = useState(false)
  const [closed, setClosed] = useState(false)
  const [screen, setScreen] = useState(null) // {type:'web'|'folder'|'daily'|'app', ...}
  const [full, setFull] = useState(false)
  const boxRef = useRef(null)
  useEffect(() => { localStorage.setItem('tk_sim_size', size) }, [size])
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  useEffect(() => { setScreen(null) }, [draft.id])

  // מידות כמו באפליקציה: המיתוג, וההגדרות של הפרופיל גוברות עליו
  const bi = (k, d) => (brand?.[k] > 0 ? brand[k] : d)
  const tileStyle = brand?.tile_style || 'icon'
  let tileText = bi('tile_text_size', 18), iconSize = bi('icon_size', 64), radius = bi('tile_radius', 24), gap = 6
  if (s.home_text_size >= 8 && s.home_text_size <= 40) tileText = s.home_text_size
  if (s.home_icon_size >= 24 && s.home_icon_size <= 200) iconSize = s.home_icon_size
  if (s.home_gap >= 0 && s.home_gap <= 60) gap = s.home_gap
  const colors = (brand?.tile_colors || []).filter(c => /^#[0-9a-f]{3,8}$/i.test(c)); const tc = colors.length ? colors : TILES
  const hh = Math.min(220, Math.max(40, bi('header_height', 88)))
  const hc = brand?.header_color || null, fg = hc ? (brand?.text_color || '#fff') : NAVY
  const circle = tileStyle === 'icon' || tileStyle === 'white'
  const colW = tileStyle === 'icon' ? Math.max(iconSize + 24, tileText * 5.2) : Math.max(iconSize + 56, tileText * 6.5)

  // האריחים בסדר של הטאבלט: המלצת היום, תיקיות (בהתחלה או בסוף), קישורים למסך הבית, אפליקציות
  const tiles = useMemo(() => {
    const links = draft.links || [], apps = draft.apps || []
    const lk = new Set(links.map(l => linkKey(l.url)))
    const folders = (draft.folders || []).filter(f => (f.links || []).some(u => lk.has(linkKey(u))))
    const fT = folders.map(f => ({ kind: 'folder', title: (f.name || '').trim(), f }))
    const lT = links.filter(l => l.url && l.show !== false).map(l => ({ kind: 'link', title: l.title || l.url, url: l.url, l }))
    const aT = apps.filter(a => a.package).map(a => ({ kind: 'app', title: a.name || a.package, a }))
    const rest = s.apps_first ? [...aT, ...lT] : [...lT, ...aT]
    const body = s.folders_pos === 'end' ? [...rest, ...fT] : [...fT, ...rest]
    const d = s.daily || {}
    const valid = (d.urls || []).map(u => links.find(l => linkKey(l.url) === linkKey(u))).filter(Boolean)
    const dT = d.enabled && valid.length ? [{ kind: 'daily', title: `${d.emoji ?? '⭐'} ${d.title || 'המלצת היום'}`.trim(), picks: dailyPicks(valid, d.count || 3, jdDay()), note: d.note }] : []
    return [...dT, ...body]
  }, [draft])

  const pic = t => t.kind === 'link' ? li.picOf({ url: t.url, icon: t.l.icon }) : t.kind === 'app' ? t.a.icon_url : null
  const tickerOn = w.ticker !== false && s.ticker !== false
  const tickerLines = (s.ticker_lines || []).filter(Boolean).length ? s.ticker_lines.filter(Boolean) : DEF_TICKER
  const [W, H] = portrait ? [SIZES[size][1], SIZES[size][0]] : SIZES[size]
  const fullScale = full ? Math.min(window.innerWidth / (W + 60), window.innerHeight / (H + 60)) : 1

  function open(t) {
    if (t.kind === 'link') setScreen({ type: 'web', title: t.title, url: t.url })
    else if (t.kind === 'folder') setScreen({ type: 'folder', f: t.f })
    else if (t.kind === 'daily') setScreen({ type: 'daily', t })
    else setScreen({ type: 'app', a: t.a })
  }
  function Tile({ t, i }) {
    const color = tc[i % tc.length]
    const bg = tileStyle === 'glass' ? color + 'B3' : tileStyle === 'white' ? 'rgba(255,255,255,.95)' : tileStyle === 'icon' ? 'transparent' : color
    const p = pic(t)
    return (
      <button className="sim-tile" title={t.kind === 'app' ? `אפליקציה: ${t.a.package}` : t.url || t.title} onClick={() => open(t)}
        style={{ background: bg, borderRadius: radius, boxShadow: tileStyle === 'icon' ? 'none' : '0 3px 8px rgba(0,0,0,.18)', padding: tileStyle === 'icon' ? 4 : '10px 4px', height: iconSize + tileText * 2.9 + (tileStyle === 'icon' ? 14 : 28) }}>
        {t.kind === 'folder' ? <FolderIcon f={t.f} size={iconSize} />
          : t.kind === 'daily' ? <img src="/tabletkeff/daily-icon.png" alt="" style={{ width: iconSize, height: iconSize, borderRadius: iconSize, background: '#fff' }} />
          : p ? <img src={p} alt="" onError={e => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'grid' }}
              style={{ width: iconSize, height: iconSize, objectFit: 'contain', background: '#fff', borderRadius: circle ? iconSize : 16, padding: 6, boxShadow: '0 2px 6px rgba(0,0,0,.2)' }} /> : null}
        {(t.kind === 'link' || t.kind === 'app') && <span className="sim-letter" style={{ display: p ? 'none' : 'grid', width: iconSize, height: iconSize, fontSize: iconSize * .45, background: circle ? color : 'transparent', borderRadius: iconSize }}>{t.title.slice(0, 1)}</span>}
        <span className="sim-tt" style={{ fontSize: tileText, color: tileStyle === 'white' ? NAVY : '#fff', textShadow: tileStyle === 'icon' ? '0 2px 8px rgba(0,0,0,.8)' : 'none' }}>{t.title}</span>
      </button>)
  }

  const wall = brand?.wallpaper_url ? `url("${brand.wallpaper_url}") center/cover` : 'linear-gradient(#EAF6FD,#fff)'
  const tablet = (
    <div className="sim-tablet" style={{ width: W, height: H, transform: fullScale !== 1 ? `scale(${fullScale})` : undefined }}>
      <span className="sim-cam" />
      <div className="sim-screen" dir="rtl" style={{ background: wall }}>
        {/* הכותרת */}
        <div className="sim-head" style={{ height: hh, background: hc || 'rgba(255,255,255,.95)', color: fg }}>
          <img src={brand?.logo_url || '/tabletkeff/logo.png'} alt="" style={{ height: Math.min(bi('logo_height', 72), hh - 10) }} />
          <b className="sim-title" style={{ fontSize: Math.max(12, Math.min(bi('title_size', 24), hh * .34)) }}>{brand?.title || ''}</b>
          <span className="sim-dev">{deviceName}</span>
          {w.weather && <span style={{ fontSize: 18 }}>☀️ 24°</span>}
          {w.battery !== false && <span>🔋86%</span>}
          {w.clock !== false && <span className="sim-clock"><b style={{ fontSize: hh < 70 ? Math.min(w.clock_size || 26, hh * .32) : (w.clock_size || 26) }}>{now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false })}</b>
            {w.date !== false && hh >= 60 && <small>{DAYS[now.getDay()]} · {now.getDate()}.{now.getMonth() + 1}.{now.getFullYear()}{w.hebrew_date !== false ? ' · ' + hebDate(now) : ''}</small>}</span>}
          {!s.hide_wifi && w.wifi !== false && <span className="sim-wifi">📶 וויי-פיי</span>}
          {s.show_bluetooth && !s.block_bluetooth && <span className="sim-wifi">🎧 בלוטות'</span>}
          <span className="sim-ic">⟳</span><span className="sim-ic">🧹</span><span className="sim-ic">⚙</span>
        </div>
        {w.greeting && <div className="sim-greet">{w.greeting_text || greet(now.getHours())}</div>}
        {/* האריחים */}
        {tiles.length ? <div className="sim-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${colW}px, 1fr))`, gap, paddingBottom: tickerOn ? 56 : 12 }}>
          {tiles.map((t, i) => <Tile key={t.kind + (t.url || t.title) + i} t={t} i={i} />)}</div>
          : <div className="sim-empty">אין עדיין תכנים בפרופיל</div>}
        {tickerOn && <div className="sim-ticker"><span>{tickerLines.join('        ✦        ')}</span></div>}

        {/* מסכים שנפתחים מעל מסך הבית */}
        {screen?.type === 'web' && <div className="sim-over sim-web">
          <div className="sim-bar"><button onClick={() => setScreen(null)}>🏠 מסך הבית</button><b>{screen.title}</b>
            <a href={screen.url} target="_blank" rel="noreferrer">↗ לפתוח בכרטיסייה</a></div>
          <iframe src={screen.url} title={screen.title} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
          <div className="sim-iframe-note">דף ריק? יש אתרים שלא מאפשרים תצוגה בתוך עמוד אחר. בטאבלט עצמו הם נפתחים כרגיל. אפשר לפתוח אותם בכרטיסייה.</div>
        </div>}
        {screen?.type === 'folder' && (() => { const f = screen.f; const ls = (f.links || []).map(u => (draft.links || []).find(l => linkKey(l.url) === linkKey(u))).filter(Boolean)
          const as = (f.apps || []).map(p => (draft.apps || []).find(a => a.package === p)).filter(Boolean)
          return <div className="sim-over sim-folder" style={{ background: f.color || '#3E8FD8' }}>
            <div className="sim-bar light"><button onClick={() => setScreen(null)}>→ חזרה</button><b>{f.emoji || '📁'} {f.name}</b><span /></div>
            <div className="sim-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${colW}px, 1fr))`, gap }}>
              {[...ls.map(l => ({ kind: 'link', title: l.title || l.url, url: l.url, l })), ...as.map(a => ({ kind: 'app', title: a.name, a }))].map((t, i) => <Tile key={i} t={t} i={i} />)}</div>
          </div> })()}
        {screen?.type === 'daily' && <div className="sim-over sim-daily">
          <div className="sim-card"><h2>{screen.t.title}</h2>{screen.t.note && <p>{screen.t.note}</p>}
            <div className="sim-picks">{screen.t.picks.map(l => <button key={l.url} onClick={() => setScreen({ type: 'web', title: l.title || l.url, url: l.url })}>
              <img src={li.picOf({ url: l.url, icon: l.icon }) || '/tabletkeff/daily-icon.png'} alt="" /><b>{l.title || l.url}</b></button>)}</div>
            <button className="sim-close" onClick={() => setScreen(null)}>סגירה</button></div></div>}
        {screen?.type === 'app' && <div className="sim-over sim-daily">
          <div className="sim-card">{screen.a.icon_url ? <img src={screen.a.icon_url} alt="" style={{ width: 96, height: 96, borderRadius: 22 }} /> : <div style={{ fontSize: 64 }}>📱</div>}
            <h2>{screen.a.name}</h2><p>זו אפליקציית אנדרואיד. בטאבלט אמיתי היא נפתחת במסך מלא, ובסימולטור אי אפשר להריץ אותה.</p>
            <p className="muted" dir="ltr" style={{ fontSize: 13 }}>{screen.a.package}</p>
            {screen.a.limit_min ? <p>⏱ נעילה בקוד אחרי {screen.a.limit_min} דקות</p> : null}
            <button className="sim-close" onClick={() => setScreen(null)}>חזרה למסך הבית</button></div></div>}
        {closed && <div className="sim-over sim-closed"><img src="/tabletkeff/logo.png" alt="" /><b>המכשיר סגור כרגע</b><span>ייפתח לפי לוח הזמנים של הפרופיל</span></div>}
      </div>
    </div>)

  return (
    <div>
      <div className="toolbar sim-tools">
        <b>📱 כך הטאבלט נראה עם הפרופיל הזה</b>
        <span className="muted">כולל שינויים שעוד לא נשמרו. אפשר ללחוץ על אריחים.</span>
        <div className="spacer" />
        <span className="seg">{[['s', 'קטן'], ['m', 'בינוני'], ['l', 'גדול']].map(([k, t]) => <button key={k} className={size === k ? 'on' : ''} onClick={() => setSize(k)}>{t}</button>)}</span>
        <button className="ghost small" onClick={() => setPortrait(!portrait)}>{portrait ? '↔️ לרוחב' : '↕️ לאורך'}</button>
        <button className={`ghost small ${closed ? 'on' : ''}`} onClick={() => setClosed(!closed)}>{closed ? '🔓 מצב פתוח' : '🌙 מצב סגור'}</button>
        <button className="green small" onClick={() => { const el = boxRef.current; if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.().catch(() => toast?.('הדפדפן לא אישר מסך מלא')) }}>⛶ {full ? 'יציאה ממסך מלא' : 'מסך מלא לזום'}</button>
      </div>
      <div ref={boxRef} className={`sim-stage ${full ? 'full' : ''}`} onClick={e => { if (full && e.target === e.currentTarget) document.exitFullscreen() }}>
        {tablet}
        {full && <div className="sim-hint">Esc ליציאה</div>}
      </div>
      <p className="muted" style={{ fontSize: 13 }}>שעה, סוללה ומזג אוויר כאן הם לדוגמה. אפליקציות מוצגות כאילו כבר הותקנו. בטאבלט, אפליקציה שעוד לא הותקנה מוסתרת מהתלמידים.</p>
    </div>)
}
