// Tabletkeff tablet pages: send page errors and failed server calls to the panel's error log (site_errors)
;(function () {
  var URL_ = 'https://ewsmzimfccmnxpfjyoor.supabase.co/rest/v1/rpc/log_site_error'
  var KEY = 'sb_publishable_KrFYK1NL3ZSzmRNrY9waNw_8xBSC67G'
  var page = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '')
  var seen = {}, sent = 0
  var realFetch = window.fetch.bind(window)
  function report(area, message, details) {
    try {
      message = String(message || 'שגיאה לא ידועה').slice(0, 500)
      var k = area + '|' + message
      if (seen[k] && Date.now() - seen[k] < 60000) return
      if (++sent > 30) return
      seen[k] = Date.now()
      details = details || {}
      details.page = page; details.online = navigator.onLine
      realFetch(URL_, { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_source: 'tablet_page', p_area: 'דף ' + page + ': ' + area, p_message: message, p_details: details, p_url: location.href.slice(0, 500) }) }).catch(function () {})
    } catch (e) {}
  }
  window.tkReport = report
  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || ''
    var mine = u.indexOf('supabase.co') > -1 && u.indexOf('log_site_error') < 0
    var p = realFetch(input, init)
    if (!mine) return p
    var path = u.replace(/^https?:\/\/[^/]+/, '').split('?')[0]
    return p.then(function (r) {
      if (!r.ok) r.clone().text().then(function (t) { report('קריאה לשרת', 'השרת החזיר שגיאה ' + r.status + ' ב-' + path, { status: r.status, response: t.slice(0, 400) }) }).catch(function () {})
      return r
    }, function (e) {
      if (!(e && e.name === 'AbortError')) report('קריאה לשרת', 'אין חיבור לשרת ב-' + path, { error: String(e) })
      else report('קריאה לשרת', 'השרת לא ענה בזמן ב-' + path, {})
      throw e
    })
  }
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) return
    report('שגיאת קוד', e.message, { file: e.filename, line: e.lineno, col: e.colno, stack: e.error && String(e.error.stack || '').slice(0, 800) })
  })
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason
    report('שגיאת קוד', (r && r.message) || String(r), { stack: r && String(r.stack || '').slice(0, 800) })
  })
})();
