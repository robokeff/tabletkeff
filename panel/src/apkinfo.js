// Reads package name and version from an .apk in the browser (zip → AndroidManifest.xml → binary XML).
// No outside library: zip central directory + DecompressionStream('deflate-raw') + a tiny AXML reader.

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw')
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds))
  return new Uint8Array(await out.arrayBuffer())
}

function entries(buf) {
  const v = new DataView(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return []
  const count = v.getUint16(eocd + 10, true), out = []
  let p = v.getUint32(eocd + 16, true)
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true)
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true)
    out.push({ name: new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen)), method, csize, usize, local: v.getUint32(p + 42, true) })
    p += 46 + nlen + xlen + clen
  }
  return out
}
async function entryBytes(buf, e) {
  const v = new DataView(buf)
  const lnlen = v.getUint16(e.local + 26, true), lxlen = v.getUint16(e.local + 28, true)
  const data = new Uint8Array(buf, e.local + 30 + lnlen + lxlen, e.csize)
  return e.method === 0 ? data : inflateRaw(data)
}
const DENS = ['xxxhdpi', 'xxhdpi', 'xhdpi', 'hdpi', 'mdpi']
/** The launcher picture inside the APK (png/webp), best density first. → Blob or null */
export async function apkIcon(file) {
  const buf = await file.arrayBuffer()
  const all = entries(buf).filter(e => /^res\/.*\.(png|webp)$/i.test(e.name) && e.usize > 1500)
  const named = all.filter(e => /(mipmap|drawable)[^/]*\/(ic_launcher|app_icon|icon|ic_app|logo|launcher)[^/]*\.(png|webp)$/i.test(e.name) && !/(foreground|background|round_bg|notification|splash)/i.test(e.name))
  const score = e => { const d = DENS.findIndex(x => e.name.includes(x)); return (d < 0 ? 9 : d) * 10 + (/round/i.test(e.name) ? 1 : 0) }
  let pick = named.sort((a, b) => score(a) - score(b))[0] || all.filter(e => /mipmap/i.test(e.name)).sort((a, b) => b.usize - a.usize)[0]
  let bytes = pick ? await entryBytes(buf, pick) : null
  // shrunk apps hide the names (res/ab.png): take the biggest square PNG between 96 and 512 px
  if (!pick) {
    let best = null
    for (const e of all.sort((a, b) => b.usize - a.usize).slice(0, 40)) {
      const b = await entryBytes(buf, e)
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
      let w = 0, h = 0
      if (b.length > 24 && b[12] === 0x49 && b[13] === 0x48) { w = dv.getUint32(16); h = dv.getUint32(20) }      // PNG IHDR
      else if (b.length > 30 && b[0] === 0x52 && b[8] === 0x57) {                                                    // WEBP
        const kind = String.fromCharCode(b[12], b[13], b[14], b[15])
        if (kind === 'VP8X') { w = 1 + (b[24] | b[25] << 8 | b[26] << 16); h = 1 + (b[27] | b[28] << 8 | b[29] << 16) }
        else if (kind === 'VP8 ') { w = dv.getUint16(26, true) & 0x3fff; h = dv.getUint16(28, true) & 0x3fff }
        else if (kind === 'VP8L') { const v = dv.getUint32(21, true); w = (v & 0x3fff) + 1; h = ((v >> 14) & 0x3fff) + 1 }
      }
      if (w === h && w >= 96 && w <= 512 && (!best || w > best.w)) best = { e, b, w }
    }
    if (!best) return null
    pick = best.e; bytes = best.b
  }
  return new Blob([bytes], { type: pick.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png' })
}

async function manifestBytes(buf) {
  const v = new DataView(buf)
  // end of central directory: scan back from the end
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('זה לא קובץ APK תקין')
  const count = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true)
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen))
    if (name === 'AndroidManifest.xml') {
      const lnlen = v.getUint16(local + 26, true), lxlen = v.getUint16(local + 28, true)
      const data = new Uint8Array(buf, local + 30 + lnlen + lxlen, csize)
      return method === 0 ? data : inflateRaw(data)
    }
    p += 46 + nlen + xlen + clen
  }
  throw new Error('לא נמצא AndroidManifest בקובץ')
}

function readAxml(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let strings = [], p = 8
  const attrsOf = {}
  while (p < b.byteLength) {
    const type = v.getUint16(p, true), hsize = v.getUint16(p + 2, true), size = v.getUint32(p + 4, true)
    if (type === 0x0001) {                         // string pool
      const n = v.getUint32(p + 8, true), flags = v.getUint32(p + 16, true), sStart = v.getUint32(p + 20, true)
      const utf8 = !!(flags & 0x100)
      for (let i = 0; i < n; i++) {
        let q = p + sStart + v.getUint32(p + hsize + i * 4, true)
        if (utf8) {
          let len = b[q++]; if (len & 0x80) q++           // utf16 length (skip)
          len = b[q++]; if (len & 0x80) len = ((len & 0x7f) << 8) | b[q++]
          strings.push(new TextDecoder().decode(b.subarray(q, q + len)))
        } else {
          let len = v.getUint16(q, true); q += 2
          if (len & 0x8000) { len = ((len & 0x7fff) << 16) | v.getUint16(q, true); q += 2 }
          let s = ''; for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint16(q + k * 2, true))
          strings.push(s)
        }
      }
    } else if (type === 0x0102) {                  // start tag
      const tag = strings[v.getUint32(p + 20, true)]
      if (tag === 'manifest' || tag === 'application') {
        const aStart = v.getUint16(p + 24, true), aSize = v.getUint16(p + 26, true), aCount = v.getUint16(p + 28, true)
        const out = {}
        for (let i = 0; i < aCount; i++) {
          const a = p + 16 + aStart + i * aSize
          const name = strings[v.getUint32(a + 4, true)], raw = v.getInt32(a + 8, true)
          const dtype = v.getUint8(a + 15), data = v.getUint32(a + 16, true)
          out[name] = raw >= 0 ? strings[raw] : dtype === 0x03 ? strings[data] : data
        }
        attrsOf[tag] = out
        if (tag === 'application') break
      }
    }
    p += size || 8
  }
  return attrsOf
}

/** → { package, versionCode, versionName, label? } */
export async function apkInfo(file) {
  const m = readAxml(await manifestBytes(await file.arrayBuffer()))
  const man = m.manifest || {}
  if (!man.package) throw new Error('לא הצלחתי לקרוא את שם החבילה מהקובץ')
  const label = typeof m.application?.label === 'string' && !m.application.label.startsWith('res/') ? m.application.label : ''
  return { package: man.package, versionCode: +man.versionCode || 0, versionName: man.versionName || '', label }
}

/**
 * Upload an APK to storage. Files over 45MB (the free plan allows 50MB per file) are split into parts plus a
 * small ".parts.json" list; the tablet downloads the parts and joins them before installing. → public URL
 */
export async function uploadApkFile(sb, file, pkg, versionCode, onProgress = () => {}) {
  const base = `${pkg}/${versionCode || Date.now()}-${Date.now().toString(36)}`
  const pub = p => sb.storage.from('apks').getPublicUrl(p).data.publicUrl
  const PART = 8 * 1024 * 1024   // small parts: steady progress, and one slow part does not stall everything
  if (file.size <= 45 * 1024 * 1024) {
    onProgress(`מעלה ${(file.size / 1048576).toFixed(1)}MB…`)
    const { error } = await sb.storage.from('apks').upload(`${base}.apk`, file, { upsert: true, contentType: 'application/vnd.android.package-archive' })
    if (error) throw error
    return pub(`${base}.apk`)
  }
  const n = Math.ceil(file.size / PART), parts = []
  for (let i = 0; i < n; i++) {
    onProgress(`מעלה ${Math.round(i * 100 / n)}% · חלק ${i + 1} מתוך ${n} (${(file.size / 1048576).toFixed(0)}MB)…`)
    const p = `${base}.part${i + 1}`
    let error
    for (let tries = 0; tries < 5; tries++) {   // a part that failed or got stuck (no answer for 90s) is sent again
      if (tries) { onProgress(`חלק ${i + 1} נתקע – מנסה שוב (${tries + 1}/5)…`); await new Promise(r => setTimeout(r, 2000 * tries)) }
      const blob = file.slice(i * PART, Math.min(file.size, (i + 1) * PART))
      ;({ error } = await Promise.race([
        sb.storage.from('apks').upload(p, blob, { upsert: true, contentType: 'application/octet-stream' }),
        new Promise(r => setTimeout(() => r({ error: new Error('אין תשובה מהשרת 90 שניות') }), 90000)),
      ]))
      if (!error) break
    }
    if (error) {   // leave no half upload behind
      const done = Array.from({ length: i + 1 }, (_, k) => `${base}.part${k + 1}`)
      sb.storage.from('apks').remove(done).catch(() => {})
      throw new Error(`חלק ${i + 1} לא עלה אחרי 5 ניסיונות: ${error.message}. בדוק את החיבור לאינטרנט ונסה שוב.`)
    }
    parts.push(pub(p))
  }
  const list = new Blob([JSON.stringify({ size: file.size, parts })], { type: 'application/json' })
  const { error } = await sb.storage.from('apks').upload(`${base}.parts.json`, list, { upsert: true, contentType: 'application/json' })
  if (error) throw error
  return pub(`${base}.parts.json`)
}
