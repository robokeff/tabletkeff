// מעבדות רובוכיף: תמונת שער, תצוגה מונפשת ואייקון לכל מעבדה, מצולמים מתוך ההדמיה עצמה.
// רץ בפריסה לפני build-labs.mjs (ראו .github/workflows/panel.yml) ובבדיקת הענפים (labs-check.yml).
//   node scripts/capture-labs.mjs            מצלם; מעבדה שהצילום שלה נכשל נשארת עם האייקון וה-SVG שלה
//   node scripts/capture-labs.mjs --strict   יוצא עם שגיאה אם צילום נכשל או אם יש שגיאות JavaScript בהדמיה
// פלט: public/labs/covers/<slug>.jpg (שער), <slug>.webp (מונפש), <slug>.png (אייקון). לא נשמר בגיט.
// מטמון: .labs-cache/<slug>-<hash>/ — מעבדה שלא השתנתה לא מצולמת שוב.
// ההוראות: docs/LABS.md
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, copyFileSync, statSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'

const VERSION = '1' // מעלים כשמשנים את אופן הצילום, כדי לצלם הכול מחדש
const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(HERE, '..', 'public')
const DIR = join(PUBLIC, 'labs')
const OUT = join(DIR, 'covers')
const CACHE = join(HERE, '..', '.labs-cache')
const STRICT = process.argv.includes('--strict')
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7)
const VIEW = { width: 1280, height: 800 }   // טאבלט לרוחב
const COVER = { width: 960, height: 600 }   // יחס 16:10, זהה בכל המעבדות
const ANIM = { width: 480, height: 300, frames: 30, ms: 3600 }

const meta = (html, name) => {
  const m = html.match(new RegExp(`<meta\\s+name=["']${name.replace(':', '\\:')}["']\\s+content=["']([^"']*)["']`, 'i'))
  return m ? m[1].trim() : ''
}
const sha = (...parts) => { const h = createHash('sha1'); for (const p of parts) h.update(p); return h.digest('hex').slice(0, 16) }

const labs = readdirSync(DIR).filter(f => f.endsWith('.html') && f !== 'index.html').sort().map(file => {
  const slug = file.replace(/\.html$/, '')
  const html = readFileSync(join(DIR, file), 'utf8')
  // ההאש כולל את כל קבצי המעבדה (slug.* ו-slug-*), כדי שכל שינוי בה יצלם מחדש
  const own = readdirSync(DIR).filter(f => (f.startsWith(slug + '.') || f.startsWith(slug + '-')) && !f.endsWith('.preview.svg')).sort()
  return { slug, file, html, hash: sha(VERSION, ...own.map(f => f + readFileSync(join(DIR, f)))) }
}).filter(l => meta(l.html, 'lab:hidden') !== 'true' && (!ONLY || l.slug === ONLY))

mkdirSync(OUT, { recursive: true })
mkdirSync(CACHE, { recursive: true })

// קודם מהמטמון
const todo = []
for (const l of labs) {
  const c = join(CACHE, `${l.slug}-${l.hash}`)
  if (existsSync(join(c, 'cover.jpg')) && existsSync(join(c, 'icon.png'))) { publish(l, c); console.log(`= ${l.slug}: מהמטמון`) }
  else todo.push(l)
}
// ניקוי מטמון ישן
const keep = new Set(labs.map(l => `${l.slug}-${l.hash}`))
for (const d of readdirSync(CACHE)) if (!keep.has(d) && (!ONLY || d.startsWith(ONLY + '-'))) rmSync(join(CACHE, d), { recursive: true, force: true })

function publish(l, c) {
  for (const [src, ext] of [['cover.jpg', 'jpg'], ['anim.webp', 'webp'], ['icon.png', 'png']]) {
    const dst = join(OUT, `${l.slug}.${ext}`)
    if (existsSync(join(c, src))) copyFileSync(join(c, src), dst)
    else rmSync(dst, { force: true })
  }
}

if (!todo.length) { console.log(`תמונות שער: ${labs.length} מעבדות, הכול מהמטמון`); process.exit(0) }

// דפדפן: playwright-core עם Chrome שמותקן במכונה (בשרתי GitHub הוא קיים), בלי הורדה
let chromium
try { ({ chromium } = await import('playwright-core')) } catch { fail('חסר playwright-core (npm install בתיקיית panel)') }
const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => existsSync(p))
let browser
try { browser = await chromium.launch(exe ? { executablePath: exe, args: ['--autoplay-policy=no-user-gesture-required'] } : { channel: 'chrome' }) }
catch (e) { fail('לא נמצא דפדפן Chrome לצילום: ' + e.message.split('\n')[0]) }
let ffmpeg = true
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) } catch { ffmpeg = false; console.warn('! אין ffmpeg: יצולמו רק שער ואייקון, בלי תצוגה מונפשת') }

// שרת מקומי שמגיש את panel/public בנתיב /tabletkeff/ כמו באתר
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' }
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/tabletkeff\//, '/')
  const f = join(PUBLIC, p.endsWith('/') ? p + 'index.html' : p)
  if (!f.startsWith(PUBLIC) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' })
  res.end(readFileSync(f))
}).listen(0)
const BASE = `http://127.0.0.1:${server.address().port}/tabletkeff/labs/`

const failed = []
for (const l of todo) {
  const errors = []
  const c = join(CACHE, `${l.slug}-${l.hash}`)
  rmSync(c, { recursive: true, force: true }); mkdirSync(c, { recursive: true })
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, hasTouch: true, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push('שגיאת JavaScript: ' + String(e.message).split('\n')[0]))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/i.test(m.text())) errors.push('שגיאה בקונסול: ' + m.text().split('\n')[0]) })
  // קובץ חסר בתוך המעבדה (חוץ מ-favicon.ico שהדפדפן מבקש לבד)
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(BASE.replace(/labs\/$/, '')) && !/\/favicon\.ico$/.test(r.url())) errors.push(`קובץ חסר (${r.status()}): ${r.url().replace(/^.*\/tabletkeff\//, '')}`) })
  page.on('dialog', d => d.dismiss().catch(() => {}))
  try {
    await page.goto(BASE + l.file + '?cover=1', { waitUntil: 'load', timeout: 30000 })
    // מעבדה שתומכת ב-?cover=1 מסמנת window.labCoverReady=true כשההדגמה רצה; אחרת מחכים קצת
    await page.waitForFunction(() => window.labCoverReady === true, null, { timeout: 5000 }).catch(() => page.waitForTimeout(2500))
    const sel = meta(l.html, 'lab:cover-selector')
    let target = null
    if (sel) {
      target = page.locator(sel).first()
      if (!(await target.isVisible().catch(() => false))) { errors.push(`lab:cover-selector "${sel}" לא נמצא או לא גלוי`); target = null }
    }
    const shot = (opts) => target ? target.screenshot(opts) : page.screenshot(opts)
    // שער: מה שהילד רואה, בגודל אחיד
    const raw = join(c, 'raw.png')
    await shot({ path: raw, animations: 'allow' })
    // תצוגה מונפשת: רצף צילומים של ההדמיה בפעולה
    let frames = 0
    if (ffmpeg) {
      const fdir = join(c, 'frames'); mkdirSync(fdir)
      const t0 = Date.now(); const times = []
      for (let i = 0; i < ANIM.frames && Date.now() - t0 < ANIM.ms + 1500; i++) {
        const ts = Date.now()
        await shot({ path: join(fdir, `f${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 80, animations: 'allow' })
        times.push(ts); frames++
        const wait = t0 + (i + 1) * (ANIM.ms / ANIM.frames) - Date.now()
        if (wait > 0) await page.waitForTimeout(wait)
      }
      // רשימת פריימים עם משך אמיתי לכל אחד
      let list = ''
      for (let i = 0; i < frames; i++) list += `file 'f${String(i).padStart(3, '0')}.jpg'\nduration ${((i + 1 < frames ? times[i + 1] - times[i] : ANIM.ms / ANIM.frames) / 1000).toFixed(3)}\n`
      list += `file 'f${String(frames - 1).padStart(3, '0')}.jpg'\n`
      writeFileSync(join(fdir, 'list.txt'), list)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(fdir, 'list.txt'),
        '-vf', `fps=10,scale=${ANIM.width}:${ANIM.height}:force_original_aspect_ratio=increase,crop=${ANIM.width}:${ANIM.height}`,
        '-c:v', 'libwebp', '-loop', '0', '-quality', '62', '-compression_level', '6', '-an', join(c, 'anim.webp')])
      rmSync(fdir, { recursive: true, force: true })
      if (statSync(join(c, 'anim.webp')).size > 900 * 1024) console.warn(`! ${l.slug}: התצוגה המונפשת גדולה (${Math.round(statSync(join(c, 'anim.webp')).size / 1024)}KB)`)
    }
    // שער ואייקון בעיצוב אחיד, מצוירים מהצילום עצמו
    const b64 = readFileSync(raw).toString('base64')
    const iconSel = await page.locator('[data-lab-icon]').first().isVisible().catch(() => false)
    let iconSrc = b64
    if (iconSel) { iconSrc = (await page.locator('[data-lab-icon]').first().screenshot()).toString('base64') }
    const tpl = await ctx.newPage()
    await tpl.setViewportSize(COVER)
    await tpl.setContent(`<body style="margin:0;background:#092039"><img id="i" src="data:image/png;base64,${b64}" style="width:${COVER.width}px;height:${COVER.height}px;object-fit:cover;display:block"></body>`)
    await tpl.waitForFunction(() => document.getElementById('i').complete)
    await tpl.screenshot({ path: join(c, 'cover.jpg'), type: 'jpeg', quality: 82 })
    await tpl.setViewportSize({ width: 256, height: 256 })
    await tpl.setContent(`<body style="margin:0;background:transparent"><div style="width:256px;height:256px;border-radius:56px;background:#092039;display:grid;place-items:center">
      <div style="width:220px;height:220px;border-radius:44px;overflow:hidden;box-shadow:0 0 0 5px #64e7d6 inset;background:#12304c;position:relative">
      <img id="i" src="data:image/png;base64,${iconSrc}" style="width:100%;height:100%;object-fit:cover;object-position:${iconSel ? 'center' : 'center 45%'};display:block;transform:scale(${iconSel ? 1 : 1.35})">
      <div style="position:absolute;inset:0;border-radius:44px;box-shadow:0 0 0 5px #64e7d6 inset"></div></div></div></body>`)
    await tpl.waitForFunction(() => document.getElementById('i').complete)
    await tpl.screenshot({ path: join(c, 'icon.png'), omitBackground: true })
    await tpl.close()
    rmSync(raw, { force: true })
    console.log(`✓ ${l.slug}: שער, ${frames ? frames + ' פריימים מונפשים' : 'בלי אנימציה'}, אייקון${errors.length ? ` (${errors.length} אזהרות)` : ''}`)
  } catch (e) {
    errors.push('הצילום נכשל: ' + String(e.message).split('\n')[0])
    rmSync(c, { recursive: true, force: true })
  }
  await ctx.close()
  if (errors.length) { failed.push({ slug: l.slug, errors }); for (const e of errors) console.error(`   ${l.slug}: ${e}`) }
  if (existsSync(join(c, 'cover.jpg'))) {
    if (errors.length && STRICT) { /* בבדיקה הקפדנית לא שומרים במטמון צילום של מעבדה עם שגיאות */ publish(l, c); rmSync(c, { recursive: true, force: true }) }
    else publish(l, c)
  } else publish(l, join(tmpdir(), 'none'))
}
await browser.close(); server.close()
console.log(`תמונות שער: ${labs.length} מעבדות, ${todo.length} צולמו עכשיו, ${failed.length} עם בעיות`)
if (STRICT && failed.length) process.exit(1)

function fail(msg) { console.error('✗ ' + msg); process.exit(STRICT ? 1 : 0) }
