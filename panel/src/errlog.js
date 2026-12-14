// Panel errors go to the error log (site_errors), shown in מערכת → יומן שגיאות
import { sb } from './supabase.js'

const seen = new Map()
let sent = 0
const area0 = () => { try { return (location.hash || '#').slice(0, 60) } catch { return '' } }

export function reportError(area, err, details = {}) {
  try {
    const message = String(err?.message || err?.error_description || err || 'שגיאה לא ידועה').slice(0, 500)
    const k = `${area}|${message}`
    if (Date.now() - (seen.get(k) || 0) < 60000 || ++sent > 60) return
    seen.set(k, Date.now())
    const d = { ...details, screen: area0(), online: navigator.onLine }
    if (err?.stack) d.stack = String(err.stack).slice(0, 800)
    if (err?.statusCode || err?.status) d.status = err.statusCode || err.status
    if (err?.code) d.code = err.code
    sb.rpc('log_site_error', { p_source: 'panel', p_area: String(area).slice(0, 120), p_message: message, p_details: d, p_url: location.href.slice(0, 500) }).then(() => {}, () => {})
  } catch {}
}

// failed calls to the server (database, storage, functions), reported without the data that was sent
export function watchFetch(realFetch) {
  return async (input, init) => {
    const u = typeof input === 'string' ? input : input?.url || ''
    const skip = /\/auth\/v1\/|log_site_error/.test(u)
    const path = u.replace(/^https?:\/\/[^/]+/, '').split('?')[0]
    try {
      const r = await realFetch(input, init)
      if (!r.ok && !skip && r.status !== 406) {
        r.clone().text().then(t => {
          let msg = t
          try { const j = JSON.parse(t); msg = j.message || j.error || j.msg || t } catch {}
          const where = path.startsWith('/storage/') ? 'אחסון קבצים' : path.startsWith('/functions/') ? 'פונקציה בשרת' : path.includes('/rpc/') ? 'פעולה בשרת' : 'מסד הנתונים'
          reportError(`${where}: ${path.replace(/\/(rest|storage|functions)\/v1/, '').split('/').slice(0, 4).join('/')}`, `השרת החזיר ${r.status}: ${String(msg).slice(0, 300)}`, { status: r.status, method: init?.method || 'GET', path })
        }).catch(() => {})
      }
      return r
    } catch (e) {
      if (!skip && e?.name !== 'AbortError' && navigator.onLine !== false) reportError('חיבור לשרת', `אין חיבור לשרת: ${e?.message || e}`, { path })
      throw e
    }
  }
}

export function watchWindow() {
  window.addEventListener('error', e => {
    if (e.target && e.target !== window) return
    reportError('שגיאת קוד בפאנל', e.error || e.message, { file: e.filename, line: e.lineno, col: e.colno })
  })
  window.addEventListener('unhandledrejection', e => reportError('שגיאת קוד בפאנל', e.reason))
}
