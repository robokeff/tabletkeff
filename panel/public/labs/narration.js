// קריינות מוקלטת למעבדות רובוכיף, מהספרייה המשותפת של הקולות (אותו שירות קול של VRKeff ו-ImmersiveKeff).
// קול ילדי (Kore) לגן–ג, קול בוגר (Charon) מכיתה ד ומעלה. אף פעם לא מתנגן לבד: רק בלחיצה על כפתור ההסבר.
// ההקלטות נרשמות ב-narration.json (טקסט ← כתובת הקובץ). משפט שאין לו הקלטה נבדק בספרייה המשותפת, ואם אין: הפעם קול הדפדפן, וברקע הוא נוצר פעם אחת בשירות הקול ונשמר לכל המכשירים.
// המעבדה מגדירה בתג <html data-grades="ד+"> אם היא רק לגדולים: אז לא שואלים ומשמיעים תמיד את הקול הבוגר.
(function () {
  'use strict'
  // מפתח משותף לכל אתרי רובוכיף באותה כתובת (מעבדות הטאבלט ו-VRKeff): הילד בוחר פעם אחת במכשיר.
  var STORE = 'robokeff-voice-age', OLD = 'robokeff-lab-voice'
  var onlyTeen = document.documentElement.dataset.grades === 'teen'
  var map = {}, audio = null, playing = null, onEnd = null
  var ready = fetch('narration.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : {} }).catch(function () { return {} })
    .then(function (j) { map = j || {} })

  function group () {
    if (onlyTeen) return 'teen'
    try {
      var g = localStorage.getItem(STORE)
      if (g !== 'kids' && g !== 'teen') { g = localStorage.getItem(OLD); if (g === 'kids' || g === 'teen') localStorage.setItem(STORE, g); else g = null }
      return g
    } catch (e) { return null }
  }
  function setGroup (g) { try { localStorage.setItem(STORE, g); localStorage.setItem(OLD, g) } catch (e) { /* מצב פרטי */ } badges(); try { window.dispatchEvent(new Event('rk-listener-age')) } catch (e) { /* */ } }

  function stop () {
    if (audio) { audio.onended = audio.onerror = null; audio.pause(); audio = null }
    if ('speechSynthesis' in window) speechSynthesis.cancel()
    var cb = onEnd; playing = null; onEnd = null; if (cb) cb()
  }
  function browserSpeak (text) {
    if (!('speechSynthesis' in window)) { stop(); return }
    var u = new SpeechSynthesisUtterance(text); u.lang = 'he-IL'; u.rate = 0.95
    var hv = speechSynthesis.getVoices().filter(function (v) { return /^(he|iw)/i.test(v.lang) })[0]; if (hv) u.voice = hv
    u.onend = u.onerror = function () { if (playing === text) stop() }
    speechSynthesis.cancel(); speechSynthesis.speak(u)
  }
  // ---------- משפט שאין לו הקלטה: כמו באתר המשחקים וב-VRKeff
  // מחפשים אותו בספרייה המשותפת (אולי מכשיר אחר כבר יצר אותו). אם אין, הפעם שומעים את קול הדפדפן,
  // וברקע מבקשים משירות הקול (Google, vr-tts) ליצור אותו פעם אחת ולשמור בספרייה. מהפעם הבאה הוא מוקלט בכל המכשירים.
  var LIB = 'https://jgyoclrqkcblnjosxihu.supabase.co'
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpneW9jbHJxa2NibG5qb3N4aWh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjczNTIxOTIsImV4cCI6MjA4MjkyODE5Mn0.TsyA61mtoL_361AT4L6-8tX9dhEmwrPKtfyHqRnQ0hc' // מפתח ציבורי (anon), אותו מפתח של אתר המשחקים
  var VOICES = { kids: { voice: 'Kore', style: '' }, teen: { voice: 'Charon', style: 'teen' } }
  var PAUSE = 'robokeff-lab-voice-pause', asked = {}
  function hashName (text, v) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('no crypto'))
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(v.voice + '|' + (v.style ? v.style + '|' : '') + text))
      .then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2) }).join('').slice(0, 32) })
  }
  function findInLibrary (text, g) {
    var v = VOICES[g]
    return hashName(text, v).then(function (h) {
      var base = LIB + '/storage/v1/object/public/vr-tts/' + v.voice + '/' + h
      return fetch(base + '.wav', { method: 'HEAD' }).then(function (r) { return r.ok ? base + '.wav' : fetch(base + '.mp3', { method: 'HEAD' }).then(function (r2) { return r2.ok ? base + '.mp3' : null }) })
    }).catch(function () { return null })
  }
  function paused () { try { return +localStorage.getItem(PAUSE) > Date.now() } catch (e) { return false } }
  function pauseFor (ms) { try { localStorage.setItem(PAUSE, String(Date.now() + ms)) } catch (e) { /* */ } }
  function recordLater (text, g) {
    var k = g + '|' + text; if (asked[k] || paused()) return; asked[k] = 1
    var v = VOICES[g], body = { voice: v.voice, text: text }; if (v.style) body.style = v.style
    fetch(LIB + '/functions/v1/vr-tts', { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + KEY }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (d) { d.status = r.status; return d }) })
      .then(function (d) {
        if (d && d.url) { map[g] = map[g] || {}; map[g][text] = d.url; return }
        if (/quota|429|exhaust/i.test(String(d && (d.error || '') + ' ' + (d.detail || '') + ' ' + d.status))) pauseFor(3 * 3600e3)
      })
      .catch(function () { pauseFor(10 * 60e3) })
  }
  function playUrl (text, url) {
    var a = audio = new Audio(url)
    var fail = function () { if (audio === a && playing === text) { audio = null; browserSpeak(text) } }
    a.onended = function () { if (audio === a && playing === text) stop() }
    a.onerror = fail
    var p = a.play(); if (p && p.catch) p.catch(fail)
  }
  function play (text, g) {
    playing = text
    ready.then(function () {
      if (playing !== text) return
      var url = map[g] && map[g][text]
      if (url) { playUrl(text, url); return }
      findInLibrary(text, g).then(function (found) {
        if (playing !== text) return
        if (found) { map[g] = map[g] || {}; map[g][text] = found; playUrl(text, found); return }
        browserSpeak(text); recordLater(text, g)
      })
    })
  }

  // ---------- בחירת קול: פעם אחת, נשמרת לכל המעבדות
  var css = document.createElement('style')
  css.textContent = '#lvPick{position:fixed;inset:0;background:rgba(38,40,58,.45);display:grid;place-items:center;z-index:999;padding:16px}' +
    '#lvPick>div{background:#fffaf0;border:2px solid #26283a;border-radius:20px;box-shadow:0 5px 0 #26283a;padding:20px;max-width:340px;width:100%;box-sizing:border-box;text-align:center;color:#26283a;font:17px Arial,sans-serif}' +
    '#lvPick b{display:block;font-size:22px;margin-bottom:4px}' +
    '#lvPick small{display:block;font-size:14px;color:#6b6a7a;margin-bottom:12px}' +
    '#lvPick button{display:block;width:100%;margin:8px 0;font:bold 18px Arial,sans-serif;padding:13px;border-radius:14px;border:2px solid #26283a;background:#1fa596;color:#fff;box-shadow:0 3px 0 #26283a;cursor:pointer}' +
    '#lvPick button+button{background:#f2a33a;color:#26283a}' +
    '#lvPick button.alt{background:transparent;color:#6b6a7a;border:1px solid #c9c2b2;box-shadow:none;font-size:15px;padding:10px}' +
    '.lvSwap{font:13px Arial,sans-serif;background:transparent;color:inherit;opacity:.8;border:1px solid currentColor;border-radius:10px;padding:3px 8px;margin-inline-start:6px;cursor:pointer}'
  document.head.appendChild(css)
  function pick (then) {
    var d = document.createElement('div'); d.id = 'lvPick'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'בחירת כיתה'); d.setAttribute('data-no-nikud', '')
    // מנוקד מראש: עוד לא יודעים מה הכיתה, וגם ילד בכיתה א׳ צריך לקרוא את זה
    d.innerHTML = '<div><b>בְּאֵיזוֹ כִּתָּה אַתֶּם?</b><small>כְּדֵי שֶׁהַהֶסְבֵּר וְהַקּוֹל יַתְאִימוּ לָכֶם</small><button type="button" data-g="kids">🧒 גַּן עַד כִּתָּה ג׳</button>' +
      '<button type="button" data-g="teen">🧑 כִּתָּה ד׳ וּמַעְלָה</button><button type="button" class="alt">אַחַר כָּךְ</button></div>'
    d.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null
      if (!b && e.target !== d) return
      d.remove(); if (b && b.dataset.g) { setGroup(b.dataset.g); if (then) then(b.dataset.g) }
    })
    document.body.appendChild(d); d.querySelector('button').focus()
  }
  var swaps = []
  function badges () {
    var g = group()
    swaps.forEach(function (s) { s.hidden = onlyTeen || !g; s.textContent = g === 'kids' ? 'קול: גן–ג' : 'קול: ד+' })
  }

  window.LabVoice = {
    // משמיע משפט (או עוצר אם אותו משפט כבר מתנגן). onState(true/false) מסמן את הכפתור.
    speak: function (text, onState) {
      // טקסט שנלקח מהמסך עם הניקוד של א׳–ג׳ (nikud.js) חוזר למקור, כדי שההקלטה תימצא באותו שם
      if (window.RKNikud) text = window.RKNikud.source(text)
      if (playing) { var same = playing === text; stop(); if (same) return }
      var go = function (g) { onEnd = function () { if (onState) onState(false) }; if (onState) onState(true); play(text, g) }
      var g = group(); if (g) go(g); else pick(go)
    },
    stop: stop,
    isPlaying: function () { return !!playing },
    // כפתור קטן ליד כפתור ההסבר להחלפת הקול (לא במעבדה של ד ומעלה בלבד)
    addSwap: function (btn) {
      if (onlyTeen) return
      var s = document.createElement('button'); s.type = 'button'; s.className = 'lvSwap'; s.title = 'החלפת קול ההסבר'
      s.addEventListener('click', function () { stop(); pick() })
      btn.insertAdjacentElement('afterend', s); swaps.push(s); badges()
    },
    // מחבר כפתור הסבר: getText מחזיר את המשפט
    attach: function (btn, getText) {
      btn.onclick = function () { LabVoice.speak(getText(), function (on) { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false') }) }
      LabVoice.addSwap(btn)
    }
  }
  // ---------- כל מעבדה נפתחת בשאלת הכיתה (בקשת ברוך), אם עוד לא בחרו במכשיר הזה. לא בתמונת השער.
  if (!onlyTeen && !/[?&]cover=1/.test(location.search)) {
    var ask = function () { if (!group() && !document.getElementById('lvPick')) pick() }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ask); else ask()
  }
})()
