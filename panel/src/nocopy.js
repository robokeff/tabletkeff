// Discourages copying content from public pages: no selection, no right-click menu,
// no copy/cut, no dragging images, no Ctrl+C / U / S / P. Form fields still work normally.
export function protectContent(root = document) {
  const editable = t => t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')
  const stop = e => { if (!editable(e.target)) e.preventDefault() }
  const keys = e => {
    const k = (e.key || '').toLowerCase()
    if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'u', 's', 'p', 'a'].includes(k) && !editable(e.target)) e.preventDefault()
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k)) e.preventDefault()
    if (k === 'f12') e.preventDefault()
  }
  const evs = [['contextmenu', stop], ['copy', stop], ['cut', stop], ['dragstart', stop], ['selectstart', stop], ['keydown', keys]]
  evs.forEach(([n, f]) => root.addEventListener(n, f))
  document.documentElement.classList.add('nocopy')
  return () => { evs.forEach(([n, f]) => root.removeEventListener(n, f)); document.documentElement.classList.remove('nocopy') }
}
