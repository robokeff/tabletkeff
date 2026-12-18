// מנוע איור איזומטרי משותף למעבדות רובוכיף (רמת העיצוב מ-18.12.2026, ראו AGENTS.md ו-docs/LABS.md).
// מצייר ב-SVG רכיבים מאוירים עם קו מתאר וצל: קופסה, גליל, חוט מעוגל, תווית צפה ואלקטרונים שזורמים במסלול.
// שימוש: var iso = Iso.create(svgElement); iso.box(g, x, y, z, w, d, h, [top, side1, side2]) ...
// צירי העולם: x ימינה-אחורה, y שמאלה-קדימה, z למעלה. iso.flip() מראה את הסצנה מהצד השני.
(function () {
  if (window.Iso) return
  var NS = 'http://www.w3.org/2000/svg', CS = Math.cos(Math.PI / 6), INK = '#26283a', uid = 0
  function create (svg) {
    var mirror = 1, gid = 0, pre = 'iso' + (++uid) + '_'
    var defs = svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild)
    function P (x, y, z) { if (mirror < 0) { var t = x; x = y; y = t } return [(x - y) * CS, (x + y) * 0.5 - (z || 0)] }
    function S (p) { var q = P(p[0], p[1], p[2]); return q[0].toFixed(1) + ',' + q[1].toFixed(1) }
    function el (tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e }
    function poly (g, pts, fill, extra) { var a = { points: pts.map(S).join(' '), fill: fill, stroke: INK, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }; for (var k in extra) a[k] = extra[k]; return el('polygon', a, g) }
    // מוחקים את המעברים שנוצרו בציור הקודם (קוראים לזה לפני כל ציור מחדש של הסצנה)
    function reset () { gid = 0; [].slice.call(defs.querySelectorAll('[id^=' + pre + ']')).forEach(function (n) { n.parentNode.removeChild(n) }) }
    function grad (stops, x1, y1, x2, y2) {
      var id = pre + (++gid), g = el('linearGradient', { id: id, gradientUnits: 'userSpaceOnUse', x1: x1, y1: y1, x2: x2, y2: y2 }, defs)
      stops.forEach(function (s, i) { el('stop', { offset: stops.length > 1 ? i / (stops.length - 1) : 0, 'stop-color': s }, g) })
      return 'url(#' + id + ')'
    }
    // קופסה: שלוש הפאות שנראות. c = [למעלה, צד קדמי, צד ימני]
    function box (g, x0, y0, z0, w, d, h, c) {
      var x1 = x0 + w, y1 = y0 + d, z1 = z0 + h
      var top = [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
      var fy = [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], fx = [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]
      var o = el('g', {}, g)
      if (mirror < 0) { poly(o, fy, c[2]); poly(o, fx, c[1]) } else { poly(o, fx, c[2]); poly(o, fy, c[1]) }
      poly(o, top, c[0])
      return o
    }
    function hull (p) {
      p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] })
      var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) }, lo = [], up = []
      p.forEach(function (q) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) })
      p.slice().reverse().forEach(function (q) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) })
      return lo.slice(0, -1).concat(up.slice(0, -1))
    }
    function ring (c, r, axis) { var o = []; for (var i = 0; i < 36; i++) { var t = i / 36 * Math.PI * 2, a = r * Math.cos(t), b = r * Math.sin(t); o.push(axis === 'x' ? [c[0], c[1] + a, c[2] + b] : axis === 'y' ? [c[0] + a, c[1], c[2] + b] : [c[0] + a, c[1] + b, c[2]]) } return o }
    function pts (a) { return a.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1) }).join(' ') }
    // גליל מ-a אל b ברדיוס r לאורך ציר ('x', 'y' או 'z'). cols: צבעי הצל לרוחב הגליל
    function cyl (g, a, b, r, axis, cols, capCol) {
      var A = ring(a, r, axis).map(function (p) { return P(p[0], p[1], p[2]) }), B = ring(b, r, axis).map(function (p) { return P(p[0], p[1], p[2]) })
      var pa = P(a[0], a[1], a[2]), pb = P(b[0], b[1], b[2]), dx = pb[0] - pa[0], dy = pb[1] - pa[1], L = Math.hypot(dx, dy) || 1
      var nx = -dy / L, ny = dx / L, cx = (pa[0] + pb[0]) / 2, cy = (pa[1] + pb[1]) / 2
      if (axis === 'z') { nx = 1; ny = 0 }
      var o = el('g', {}, g)
      var fill = cols.length > 1 ? grad(cols, cx - nx * r, cy - ny * r, cx + nx * r, cy + ny * r) : cols[0]
      el('polygon', { points: pts(hull(A.concat(B))), fill: fill, stroke: INK, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, o)
      var near = axis === 'z' ? (a[2] > b[2] ? A : B) : ((mirror < 0 ? a[1] + a[0] : a[0] + a[1]) > (b[0] + b[1]) ? A : B)
      el('polygon', { points: pts(near), fill: capCol || cols[Math.floor(cols.length / 2)], stroke: INK, 'stroke-width': 2.4 }, o)
      return o
    }
    // עקומה חלקה דרך נקודות בעולם
    function curve (list) {
      var q = list.map(function (p) { return P(p[0], p[1], p[2]) }), d = 'M' + q[0][0].toFixed(1) + ' ' + q[0][1].toFixed(1)
      for (var i = 0; i < q.length - 1; i++) {
        var p0 = q[i - 1] || q[i], p1 = q[i], p2 = q[i + 1], p3 = q[i + 2] || p2
        d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1)
      }
      return d
    }
    // חוט מבודד: קו מתאר כהה, צבע, ברק. מחזיר את מסלול ה-SVG (d) לשימוש במסלול האלקטרונים
    function wire (g, list, col, dark) {
      var d = curve(list), o = el('g', { class: 'iso-wire' }, g)
      el('path', { d: d, fill: 'none', stroke: INK, 'stroke-width': 11, 'stroke-linecap': 'round' }, o)
      el('path', { d: d, fill: 'none', stroke: col, 'stroke-width': 6.5, 'stroke-linecap': 'round' }, o)
      el('path', { d: d, fill: 'none', stroke: dark || INK, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-dasharray': '1 9', opacity: '.5' }, o)
      el('path', { d: d, fill: 'none', stroke: '#fff', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: '.55', transform: 'translate(-1.2 -1.6)' }, o)
      return d
    }
    function shadow (g, x, y, w, d) { var c = P(x, y, 0); return el('ellipse', { cx: c[0], cy: c[1], rx: (w + d) * 0.55, ry: (w + d) * 0.25, fill: '#5b4a2c', opacity: '.16', style: 'filter:blur(6px)' }, g) }
    // תווית צפה בנקודה במסך. kind: '' רגילה, 'hint' צהובה, 'dark' כהה (מד)
    function label (g, x, y, t, kind) {
      var o = el('g', { class: 'lab ' + (kind || '') }, g), w = String(t).length * 9.5 + 22
      el('rect', { x: x - w / 2, y: y - 15, width: w, height: 30, rx: kind === 'dark' ? 15 : 9, fill: kind === 'hint' ? '#fff3c8' : kind === 'dark' ? INK : '#fffaf0', stroke: INK, 'stroke-width': 2 }, o)
      el('text', { x: x, y: y + 6, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: kind === 'dark' ? '#fff' : INK, direction: /[\u05D0-\u05EA]/.test(t) ? 'rtl' : 'ltr', 'font-family': 'Arial,sans-serif' }, o).textContent = t
      return o
    }
    // נורה מאוירת: c = נקודת התושבת בעולם, b = בהירות 0..1. מחזיר את הקבוצה
    function bulb (g, c, b, opt) {
      opt = opt || {}
      var o = el('g', { class: 'iso-bulb' }, g), r = opt.r || 26
      cyl(o, [c[0], c[1], c[2]], [c[0], c[1], c[2] + 16], r * 0.48, 'z', ['#6f7984', '#dfe5eb', '#ffffff', '#8c96a2'], '#c4ccd5')
      var k = P(c[0], c[1], c[2] + 16), m = [k[0], k[1] - r * 1.15]
      if (b > 0) {
        if (!defs.querySelector('#isoGlow')) { var rg = el('radialGradient', { id: 'isoGlow' }, defs); el('stop', { offset: 0, 'stop-color': '#fff6b8', 'stop-opacity': 1 }, rg); el('stop', { offset: 0.35, 'stop-color': '#ffe27a', 'stop-opacity': 0.7 }, rg); el('stop', { offset: 1, 'stop-color': '#ffd24a', 'stop-opacity': 0 }, rg) }
        el('circle', { cx: m[0], cy: m[1], r: r * 5.2, fill: 'url(#isoGlow)', opacity: (b * 0.95).toFixed(2), class: 'iso-glow' }, o)
        for (var i = 0; i < 12; i++) { var an = i / 12 * Math.PI * 2; el('line', { x1: m[0] + Math.cos(an) * r * 1.65, y1: m[1] + Math.sin(an) * r * 1.65, x2: m[0] + Math.cos(an) * r * (2.2 + b * 0.8), y2: m[1] + Math.sin(an) * r * (2.2 + b * 0.8), stroke: '#f2b632', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: (b * 0.85).toFixed(2) }, o) }
      }
      var glass = grad(b > 0 ? ['#ffffff', '#fff1a6', '#f7c948'] : ['#ffffff', '#e9f3f7', '#b9cdd6'], m[0] - r, m[1] - r, m[0] + r, m[1] + r)
      var nl = k[0] - r * 0.3, nr = k[0] + r * 0.3
      el('path', { d: 'M' + nl + ' ' + k[1] + ' C' + (m[0] - r * 0.6) + ' ' + (m[1] + r * 0.7) + ' ' + (m[0] - r * 1.3) + ' ' + (m[1] + r * 0.4) + ' ' + (m[0] - r * 1.23) + ' ' + (m[1] - r * 0.23) + ' A' + (r * 1.23) + ' ' + (r * 1.23) + ' 0 1 1 ' + (m[0] + r * 1.23) + ' ' + (m[1] - r * 0.23) + ' C' + (m[0] + r * 1.3) + ' ' + (m[1] + r * 0.4) + ' ' + (m[0] + r * 0.6) + ' ' + (m[1] + r * 0.7) + ' ' + nr + ' ' + k[1] + 'Z', fill: glass, 'fill-opacity': b > 0 ? (0.6 + b * 0.4).toFixed(2) : '.78', stroke: INK, 'stroke-width': 2.6 }, o)
      var fy = m[1] + r * 0.15, fx = m[0]
      el('path', { d: 'M' + (fx - r * 0.23) + ' ' + (k[1] - 2) + ' L' + (fx - r * 0.35) + ' ' + fy + ' M' + (fx + r * 0.23) + ' ' + (k[1] - 2) + ' L' + (fx + r * 0.35) + ' ' + fy, stroke: '#6f7984', 'stroke-width': 1.8 }, o)
      var fil = opt.broken ? 'M' + (fx - r * 0.35) + ' ' + fy + ' q' + r * 0.12 + ' ' + (-r * 0.3) + ' ' + r * 0.23 + ' 0 M' + (fx + r * 0.12) + ' ' + (fy - r * 0.1) + ' q' + r * 0.12 + ' ' + (-r * 0.3) + ' ' + r * 0.23 + ' ' + r * 0.1
        : 'M' + (fx - r * 0.35) + ' ' + fy + ' q' + r * 0.12 + ' ' + (-r * 0.3) + ' ' + r * 0.23 + ' 0 t' + r * 0.23 + ' 0 t' + r * 0.23 + ' 0'
      el('path', { d: fil, fill: 'none', stroke: b > 0 ? '#ff8a00' : '#6b5a3a', 'stroke-width': b > 0 ? 3 : 2 }, o)
      if (b > 0) el('path', { d: fil, fill: 'none', stroke: '#fff7c2', 'stroke-width': 6, opacity: (b * 0.8).toFixed(2), style: 'filter:blur(2px)' }, o)
      el('ellipse', { cx: m[0] - r * 0.46, cy: m[1] - r * 0.54, rx: r * 0.27, ry: r * 0.42, fill: '#fff', opacity: '.75', transform: 'rotate(25 ' + (m[0] - r * 0.46) + ' ' + (m[1] - r * 0.54) + ')' }, o)
      o.dataset.cx = m[0]; o.dataset.cy = m[1]
      return o
    }
    // סוללה שוכבת לאורך x, מ-x0 (קוטב +) אל x1 (קוטב −). cols: גוף, פס
    function battery (g, x0, x1, y, r, txt, cols, flipped) {
      cols = cols || [['#11695f', '#1fa596', '#7de0d2', '#178a7d'], ['#b8651a', '#f2a33a', '#ffd58a', '#d98a24']]
      var o = el('g', { class: 'iso-battery' }, g), band = (x1 - x0) * 0.16, metal = ['#6f7984', '#dfe5eb', '#9aa4ae']
      var plus = flipped ? x1 : x0, sgn = flipped ? -1 : 1
      cyl(o, [x0 - 8 * (flipped ? 0 : 1), y, r], [x0, y, r], flipped ? r * 0.86 : r * 0.36, 'x', metal, '#c9d1da')
      if (!flipped) { cyl(o, [x0, y, r], [x0 + band, y, r], r, 'x', cols[1]); cyl(o, [x0 + band, y, r], [x1, y, r], r, 'x', cols[0]) } else { cyl(o, [x0, y, r], [x1 - band, y, r], r, 'x', cols[0]); cyl(o, [x1 - band, y, r], [x1, y, r], r, 'x', cols[1]) }
      cyl(o, [x1, y, r], [x1 + 6 + (flipped ? 6 : 0), y, r], flipped ? r * 0.36 : r * 0.86, 'x', metal, '#c9d1da')
      var mid = P((x0 + x1) / 2, y, r * 2.05)
      el('text', { x: mid[0], y: mid[1] + r * 1.35, 'font-size': r * 1.3, 'font-weight': 900, fill: '#fff', stroke: INK, 'stroke-width': 1.6, 'paint-order': 'stroke', transform: 'rotate(' + (mirror < 0 ? -30 : 30) + ' ' + mid[0] + ' ' + (mid[1] + r * 1.35) + ') skewX(' + (mirror < 0 ? 30 : -30) + ')', 'text-anchor': 'middle', 'font-family': 'Arial', direction: 'ltr' }, o).textContent = txt
      var pl = P(plus + sgn * band * 0.5, y, r * 2.1); el('text', { x: pl[0], y: pl[1] + 6, 'font-size': 18, 'font-weight': 900, fill: INK, 'text-anchor': 'middle' }, o).textContent = '+'
      return o
    }
    // אלקטרונים שזורמים במסלול (d). step(dt, speed, alpha) בכל פריים; speed 0 מסתיר אותם
    function electrons (g, d, n) {
      var o = el('g', { class: 'iso-dots' }, g), p = el('path', { d: d, fill: 'none', stroke: 'none' }, o), len = 0, off = 0, dots = []
      try { len = p.getTotalLength() } catch (e) { len = 0 }
      n = n || Math.max(8, Math.round(len / 26))
      for (var i = 0; i < n; i++) dots.push(el('circle', { r: 3.6, fill: '#ffe066', stroke: '#b07800', 'stroke-width': 1, opacity: 0 }, o))
      return {
        step: function (dt, speed, alpha) {
          if (!len || !speed) { dots.forEach(function (c) { c.setAttribute('opacity', 0) }); return }
          off = (off + dt * speed + len) % len
          dots.forEach(function (c, i) { try { var q = p.getPointAtLength((off + i * len / n) % len); c.setAttribute('cx', q.x.toFixed(1)); c.setAttribute('cy', q.y.toFixed(1)); c.setAttribute('opacity', alpha == null ? 1 : alpha) } catch (e) {} })
        }
      }
    }
    return {
      INK: INK, P: P, S: S, el: el, poly: poly, box: box, cyl: cyl, curve: curve, wire: wire, shadow: shadow, label: label, bulb: bulb, battery: battery, electrons: electrons, grad: grad, reset: reset,
      flip: function () { mirror = -mirror }, mirrored: function () { return mirror < 0 }, setMirror: function (m) { mirror = m < 0 ? -1 : 1 }
    }
  }
  // זום, גרירה וגלגלת על ה-SVG. מחזיר {zoomIn, zoomOut, reset}
  function view (svg, base) {
    var z = 1, px = 0, py = 0
    function apply () { var w = base[2] / z, h = base[3] / z; svg.setAttribute('viewBox', [(base[0] + base[2] / 2 - w / 2 - px).toFixed(1), (base[1] + base[3] / 2 - h / 2 - py).toFixed(1), w.toFixed(1), h.toFixed(1)].join(' ')) }
    var d = null
    svg.addEventListener('pointerdown', function (e) { if (e.target.closest('.tap,[data-tap]')) return; d = { x: e.clientX, y: e.clientY, px: px, py: py }; svg.classList.add('drag') })
    window.addEventListener('pointermove', function (e) { if (!d) return; var r = svg.getBoundingClientRect(), k = (base[2] / z) / (r.width || 1); px = d.px + (e.clientX - d.x) * k; py = d.py + (e.clientY - d.y) * k; apply() })
    window.addEventListener('pointerup', function () { d = null; svg.classList.remove('drag') })
    svg.addEventListener('wheel', function (e) { e.preventDefault(); z = Math.max(0.7, Math.min(2.6, z * (e.deltaY < 0 ? 1.1 : 0.9))); apply() }, { passive: false })
    apply()
    return { zoomIn: function () { z = Math.min(2.6, z * 1.25); apply() }, zoomOut: function () { z = Math.max(0.7, z / 1.25); apply() }, reset: function () { z = 1; px = 0; py = 0; apply() } }
  }
  window.Iso = { create: create, view: view }
})()
