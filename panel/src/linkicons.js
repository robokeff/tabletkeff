import { useEffect, useMemo, useState } from 'react'
import { sb } from './supabase.js'

// One picture per website for all profiles: the one the admin chose, or the icon the site shows in the browser.
const uk = u => (u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')
export function useLinkIcons(toast, library) {
  const [icons, setIcons] = useState({})
  // pictures already in the shared whitelist (e.g. ImmersiveKeff games bring their own icon)
  const libPics = useMemo(() => Object.fromEntries((library || []).filter(x => x.kind === 'link' && x.image_url).map(x => [uk(x.url), x.image_url])), [library])
  const [fetching, setFetching] = useState(false)
  const load = () => sb.from('link_icons').select('url_key,icon,custom').then(({ data }) => setIcons(Object.fromEntries((data || []).map(r => [r.url_key, r]))))
  useEffect(() => { load() }, [])
  async function fetchIcons(urls, force = false) {
    urls = [...new Set(urls.filter(Boolean))]
    if (!urls.length) return
    setFetching(true)
    let found = 0
    for (let i = 0; i < urls.length; i += 30) {
      const { data } = await sb.functions.invoke('link-icons', { body: { urls: urls.slice(i, i + 30), force } })
      found += data?.found || 0
      if (i % 120 === 0) load()
    }
    setFetching(false); load()
    if (force) toast?.(`נמצאו תמונות ל-${found} אתרים`)
  }
  // same order the tablets get: admin's picture, the link's own, the whitelist picture, the site's icon, then the favicon
  const picOf = (x, fallback) => { const k = uk(x.url); return icons[k]?.custom ? icons[k].icon : (x.icon || x.image_url || libPics[k] || icons[k]?.icon || fallback) }
  async function changePic(x) {
    const k = uk(x.url)
    const cur = icons[k]?.custom ? icons[k].icon : ''
    const v = prompt(`קישור לתמונה עבור "${x.title}" (https://…)\nריק = חזרה לתמונה של האתר`, cur)
    if (v === null) return
    if (!v.trim()) { await sb.from('link_icons').delete().eq('url_key', k).eq('custom', true); await sb.functions.invoke('link-icons', { body: { urls: [x.url], force: true } }) }
    else if (!/^https?:\/\//i.test(v.trim())) return toast?.('צריך קישור שמתחיל ב-https://')
    else await sb.from('link_icons').upsert({ url_key: k, icon: v.trim(), custom: true, checked_at: new Date().toISOString() })
    load(); toast?.('התמונה עודכנה בכל הפרופילים. הטאבלטים יקבלו אותה בסנכרון הבא')
  }
  return { icons, fetching, fetchIcons, picOf, changePic }
}
