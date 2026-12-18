// ניקוד לכיתות א׳–ג׳ (RKNikud): the Hebrew shown on screen gets full niqqud for the young grades, from one shared,
// checked dictionary (nikud.json: whole sentences vocalized in context, plus single words that have only one form).
// The data and the narration stay exactly as they are: only the text on the screen changes, and the voice gets the
// original sentence back (source()), so the recordings are still found by their name.
// On when the grade being played is א, ב or ג (gradeOf, from the page's voice), and when the grade is not known, when
// the child picked "גן עד כיתה ג׳" (robokeff-voice-age = kids). Off for ד and above.
// The same file is copied to TabletKeff's labs and VRKeff (keep the copies the same; the dictionary is built once).
(function () {
  if (typeof window === 'undefined' || window.RKNikud) return;
  var KEY = 'robokeff-voice-age', MARKS = /[\u0591-\u05C7]/g, VOWEL = /[\u05B0-\u05BC\u05C1\u05C2\u05C7]/, HEB = /[\u05D0-\u05EA]/;
  // A word: two letters or more, not touching marks, quotes or geresh (abbreviations like ס"מ stay); a maqaf (־) separates.
  var WORD = /(^|[^\u05D0-\u05EA\u0591-\u05BD\u05BF-\u05C7"'\u05F3\u05F4])([\u05D0-\u05EA]{2,})(?=$|[^\u05D0-\u05EA\u0591-\u05BD\u05BF-\u05C7"'\u05F3\u05F4])/g;
  var SKIP = {SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, CODE: 1, PRE: 1, NOSCRIPT: 1, OPTION: 0};
  var ds = (document.currentScript && document.currentScript.dataset) || {}, url = ds.dict || '/nikud.json';
  // data-dom="off": the page draws its text itself (VRKeff's canvas signs) and calls vocalize(); the page's DOM is left alone.
  var domOff = ds.dom === 'off', started = false;
  var dict = null, words = null, loading = null, on = false, gradeOf = null, force = null;
  var shown = new WeakMap(), back = new Map(), docs = [];
  // A page only for grades ד and up (<html data-grades="teen">, as in TabletKeff's labs) never gets niqqud.
  var teenOnly = document.documentElement && document.documentElement.getAttribute && document.documentElement.getAttribute('data-grades') === 'teen';
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  function strip(s) { return String(s == null ? '' : s).replace(MARKS, ''); }
  // true: only א–ג; false: only ד and above; null: no grade, or a mix (then the child's pick decides).
  function young(g) { var l = [].concat(g == null ? [] : g).join('').replace(/[^\u05D0-\u05EA]/g, ''); return !l ? null : /^[אבג]+$/.test(l) ? true : /[אבג]/.test(l) ? null : false; }
  function wanted() {
    if (force != null) return force;
    if (teenOnly) return false;
    var g = null; try { g = gradeOf ? young(gradeOf()) : null; } catch (e) {}
    if (g != null) return g;
    try { return localStorage.getItem(KEY) === 'kids'; } catch (e) { return false; }
  }
  // The vocalized form of a text, or the text itself (no Hebrew, already vocalized, or nothing known).
  function vocalize(s) {
    s = String(s == null ? '' : s);
    if (!dict || !HEB.test(s) || VOWEL.test(s)) return s;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2], out;
    if (has(dict, core)) out = m[1] + dict[core] + m[3];
    else out = s.replace(WORD, function (all, pre, w) { return pre + (has(words, w) ? words[w] : w); });
    if (out !== s) { if (back.size > 5000) back.clear(); back.set(out, s); }
    return out;
  }
  // The original text of something this script vocalized (for the voice and for comparisons); anything else as is.
  function source(s) { return typeof s === 'string' && back.has(s) ? back.get(s) : s; }
  function skip(node) {
    for (var p = node.parentNode; p && p.nodeType === 1; p = p.parentNode) {
      if (SKIP[p.nodeName] || p.isContentEditable || (p.hasAttribute && p.hasAttribute('data-no-nikud'))) return true;
    }
    return false;
  }
  function fixText(node) {
    var t = node.data;
    if (shown.get(node) === t || !HEB.test(t) || skip(node)) return;
    var v = vocalize(t);
    if (v !== t) { shown.set(node, v); node.data = v; }
  }
  function walk(root, fn) {
    if (!root) return;
    if (root.nodeType === 3) { fn(root); return; }
    var it = (root.ownerDocument || document).createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */), n;
    while ((n = it.nextNode())) fn(n);
  }
  function restore(node) { var v = shown.get(node); if (v != null && node.data === v) { var o = source(v); shown.delete(node); node.data = o; } }
  function sync() {
    var w = wanted();
    if (w && !dict) { load(); return; }
    if (w === on) return;
    on = w; docs.forEach(function (d) { walk(d.body, on ? fixText : restore); });
  }
  function onMutations(list) {
    var w = wanted();
    if (w !== on) { sync(); return; }
    if (!on) return;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.type === 'characterData') fixText(r.target);
      else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j], fixText);
    }
  }
  function load() {
    if (loading) return loading;
    loading = fetch(url).then(function (r) { if (!r.ok) throw new Error('nikud ' + r.status); return r.json(); })
      .then(function (j) { dict = j.s || {}; words = j.w || {}; sync(); })
      .catch(function () { loading = null; });
    return loading;
  }
  // Follows a document's changes (this page, or a same-origin frame such as a lab's srcdoc view).
  function watch(doc) {
    if (!doc || !doc.body || docs.indexOf(doc) >= 0) return;
    docs = docs.filter(function (d) { try { return d === document || (d.defaultView && d.body && d.body.isConnected !== false); } catch (e) { return false; } });
    docs.push(doc);
    new MutationObserver(onMutations).observe(doc.body, {childList: true, subtree: true, characterData: true});
    if (on) walk(doc.body, fixText);
  }
  function start() {
    if (started || !document.body) return;
    started = true;
    if (!domOff) watch(document);
    sync();
    // Frames on the page (same origin only) are followed once they load.
    document.addEventListener('load', function (e) { var f = e.target; if (f && f.nodeName === 'IFRAME') { try { watch(f.contentDocument); } catch (er) {} } }, true);
    // A change of the pick (this tab's picker or another tab) and a change of lesson (a click) are checked right away.
    window.addEventListener('storage', function (e) { if (e.key === KEY) sync(); });
    window.addEventListener('rk-listener-age', sync);
    document.addEventListener('click', function () { setTimeout(sync, 0); }, true);
  }
  window.RKNikud = {
    vocalize: function (s) { return on ? vocalize(s) : String(s == null ? '' : s); },
    source: source, strip: strip,
    // The page tells which grade is being played now (a function answering a grade letter or a list of letters).
    gradeOf: function (fn) { gradeOf = typeof fn === 'function' ? fn : null; sync(); },
    // true / false keeps it on or off whatever the pick (null: back to the pick).
    force: function (v) { force = v == null ? null : !!v; sync(); },
    watch: function (doc) { watch(doc); }, refresh: sync, ready: function () { return wanted() ? load() : Promise.resolve(); },
    get on() { return on; }
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, {once: true});
})();
