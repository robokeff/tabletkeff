// מעבדות רובוכיף: בונה את panel/public/labs/catalog.json מכל מעבדה שבתיקייה, ובודק כל אחת.
// רץ לבד לפני כל `npm run build` (prebuild), כלומר בכל פריסה של main.
//   node scripts/build-labs.mjs            בונה קטלוג; מעבדה שנכשלה בבדיקות לא נכנסת, הפריסה ממשיכה
//   node scripts/build-labs.mjs --strict   כמו למעלה, אבל יוצא עם שגיאה אם מעבדה אחת נכשלה (לבדיקת ענפים)
// התמונות מההדמיה מגיעות מ-capture-labs.mjs, שרץ לפני הסקריפט הזה בפריסה. ההוראות: docs/LABS.md
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = join(HERE, '..', 'public', 'labs')
const STRICT = process.argv.includes('--strict')
const SKIP = new Set(['index.html'])
const MAX_HTML = 5 * 1024 * 1024
const MAX_SVG = 200 * 1024

const meta = (html, name) => {
  const re = new RegExp(`<meta\\s+name=["']${name.replace(':', '\\:')}["']\\s+content=["']([^"']*)["']`, 'i')
  const m = html.match(re)
  return m ? m[1].trim() : ''
}

// git: התאריך שבו הקובץ נכנס לראשונה לריפו (צריך היסטוריה מלאה, fetch-depth: 0)
const gitAdded = (file) => {
  try {
    const out = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%cs', '--', file], { cwd: DIR, encoding: 'utf8' }).trim().split('\n').filter(Boolean)
    return out.length ? out[out.length - 1] : ''
  } catch { return '' }
}

const checkSvg = (path, label, errors, { animated } = {}) => {
  if (!existsSync(path)) { errors.push(`חסר ${label}`); return null }
  const size = statSync(path).size
  if (size > MAX_SVG) errors.push(`${label} גדול מדי (${Math.round(size / 1024)}KB, עד 200KB)`)
  const s = readFileSync(path, 'utf8')
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s)) errors.push(`${label} אינו קובץ SVG`)
  if (!/viewBox=/i.test(s)) errors.push(`${label} בלי viewBox`)
  if (/<script|\son[a-z]+\s*=|javascript:/i.test(s)) errors.push(`${label} מכיל סקריפט (אסור)`)
  if (animated && !/@keyframes|<animate/i.test(s)) errors.push(`${label} בלי אנימציה (@keyframes או <animate>)`)
  return s
}

const labs = []
const failed = []
const iconHashes = new Map()

for (const file of readdirSync(DIR).filter(f => f.endsWith('.html') && !SKIP.has(f)).sort()) {
  const slug = file.replace(/\.html$/, '')
  const errors = []
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) errors.push('שם הקובץ צריך להיות באנגלית קטנה, ספרות ומקפים (למשל gears.html)')
  const htmlPath = join(DIR, file)
  const size = statSync(htmlPath).size
  if (size > MAX_HTML) errors.push(`הקובץ גדול מדי (${Math.round(size / 1024 / 1024)}MB, עד 5MB)`)
  const html = readFileSync(htmlPath, 'utf8')
  if (meta(html, 'lab:hidden') === 'true') { console.log(`· ${file}: מוסתרת (lab:hidden), לא בקטלוג`); continue }
  if (!/^\s*<!doctype html>/i.test(html)) errors.push('חסר <!doctype html> בתחילת הקובץ')
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) errors.push('חסר meta viewport (התאמה לטאבלט)')
  if (/\s(src|href)=["']http:\/\//i.test(html)) errors.push('יש קישור או משאב ב-http:// (צריך https://)')
  const title = meta(html, 'lab:title') || ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').split('|').pop().trim()
  const description = meta(html, 'lab:description')
  if (!title) errors.push('חסר שם: <meta name="lab:title" content="...">')
  if (!description) errors.push('חסר תיאור: <meta name="lab:description" content="...">')
  let added = meta(html, 'lab:added') || gitAdded(file)
  if (added && !/^\d{4}-\d{2}-\d{2}$/.test(added)) errors.push(`lab:added צריך להיות בפורמט 2026-12-31 (נמצא "${added}")`)
  if (!added) added = new Date().toISOString().slice(0, 10)

  // תמונות מתוך ההדמיה (capture-labs.mjs): שער, תצוגה מונפשת ואייקון. ה-SVG הם גיבוי בלבד
  // ?v= לפי תוכן הקובץ, כדי שטאבלט לא יציג שער ישן מהמטמון אחרי עדכון מעבדה
  const cov = (ext) => {
    const f = join(DIR, 'covers', `${slug}.${ext}`)
    if (!existsSync(f)) return null
    return `covers/${slug}.${ext}?v=${createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 10)}`
  }
  const cover = cov('jpg'), anim = cov('webp'), iconPng = cov('png')
  const hasSvg = existsSync(join(DIR, `${slug}.svg`))
  let iconHash = null
  if (hasSvg) {
    const icon = checkSvg(join(DIR, `${slug}.svg`), `אייקון ${slug}.svg`, errors)
    iconHash = icon ? createHash('sha1').update(icon).digest('hex') : null
  } else if (!iconPng) errors.push(`אין אייקון: לא צולם אייקון מההדמיה (covers/${slug}.png) ואין ${slug}.svg לגיבוי`)
  const previewPath = join(DIR, `${slug}.preview.svg`)
  const hasPreview = existsSync(previewPath)
  if (hasPreview) checkSvg(previewPath, `תצוגה ${slug}.preview.svg`, errors, { animated: true })
  if (!cover) console.warn(`! ${file}: אין תמונת שער מההדמיה (covers/${slug}.jpg); בגלריה יוצג ${hasPreview ? 'ה-SVG המונפש' : 'האייקון'}`)

  if (errors.length) { failed.push({ file, errors }); continue }
  labs.push({
    iconHash,
    slug, title, description, added,
    url: file,
    icon: iconPng || `${slug}.svg`,
    cover, anim,
    preview: hasPreview ? `${slug}.preview.svg` : null,
    order: Number(meta(html, 'lab:order')) || 0,
  })
}

// אייקון ייחודי: כשיש שתי מעבדות עם אותו אייקון, הוותיקה נשארת והחדשה נפסלת (כדי שמעבדה חדשה לא תפיל מעבדה קיימת)
for (const l of [...labs].sort((a, b) => a.added.localeCompare(b.added) || a.slug.localeCompare(b.slug))) {
  if (!l.iconHash) continue
  if (iconHashes.has(l.iconHash)) {
    failed.push({ file: l.url, errors: [`האייקון ${l.icon} זהה לאייקון של ${iconHashes.get(l.iconHash)}; לכל מעבדה אייקון משלה`] })
    labs.splice(labs.indexOf(l), 1)
  } else iconHashes.set(l.iconHash, l.slug)
}
for (const l of labs) delete l.iconHash

// החדשות קודם; באותו תאריך לפי lab:order ואז לפי שם
labs.sort((a, b) => b.added.localeCompare(a.added) || a.order - b.order || a.title.localeCompare(b.title, 'he'))

for (const f of failed) {
  console.error(`✗ ${f.file} לא נכנסה לקטלוג:`)
  for (const e of f.errors) console.error(`   - ${e}`)
}
for (const l of labs) console.log(`✓ ${l.url}  ${l.title}  (${l.added})`)

const catalog = { built: new Date().toISOString(), labs }
writeFileSync(join(DIR, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
console.log(`קטלוג המעבדות: ${labs.length} מעבדות, ${failed.length} נכשלו`)

if (!labs.length) console.warn('! אין אף מעבדה תקינה בקטלוג')
if (STRICT && failed.length) process.exit(1)
