import React, { useState } from 'react'

export const favOf = u => { const h = (String(u || '').match(/^https?:\/\/([^/?#]+)/) || [])[1]; return h ? `https://www.google.com/s2/favicons?sz=64&domain=${h}` : '' }
/** small picture beside a name; falls back to the emoji if it does not load */
export function ChoiceIcon({ src, alt }) {
  const [bad, setBad] = useState(false)
  return src && !bad ? <img className="chic" src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="chic chic-e">{alt}</span>
}
