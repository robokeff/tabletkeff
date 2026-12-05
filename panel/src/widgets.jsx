import React, { useEffect, useState } from 'react'

export const PHONE = '054-9985605'
export const WA_URL = 'https://wa.me/972549985605?text=' + encodeURIComponent('היי, אשמח לשמוע על עמדות טאבלט כיף')

const A11Y_KEY = 'tk_a11y'
const load = () => { try { return JSON.parse(localStorage.getItem(A11Y_KEY) || '{}') } catch { return {} } }

/** Floating accessibility menu (left) + WhatsApp and call buttons. */
export function FloatingWidgets({ onOpenPage }) {
  const [open, setOpen] = useState(false)
  const [a, setA] = useState(load)
  useEffect(() => {
    const r = document.documentElement
    r.style.fontSize = a.font ? `${100 + a.font * 12}%` : ''
    r.classList.toggle('a11y-contrast', !!a.contrast)
    r.classList.toggle('a11y-gray', !!a.gray)
    r.classList.toggle('a11y-links', !!a.links)
    r.classList.toggle('a11y-readable', !!a.readable)
    r.classList.toggle('a11y-nomotion', !!a.nomotion)
    try { localStorage.setItem(A11Y_KEY, JSON.stringify(a)) } catch {}
  }, [a])
  const t = k => setA({ ...a, [k]: !a[k] })
  return (
    <>
      <div className="float-left">
        <button className="fab a11y" aria-label="תפריט נגישות" title="נגישות" onClick={() => setOpen(!open)}>♿</button>
      </div>
      <div className="float-right">
        <a className="fab wa" href={WA_URL} target="_blank" aria-label="וואטסאפ" title="וואטסאפ">
          <svg viewBox="0 0 32 32" width="30" height="30" fill="#fff"><path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6a10.6 10.6 0 0 1-5.4-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8.9 3.8.8a3.3 3.3 0 0 0 2.1-1.5 2.7 2.7 0 0 0 .2-1.5c-.1-.2-.3-.3-.7-.5z" /></svg>
        </a>
        <a className="fab call" href={`tel:${PHONE.replace(/-/g, '')}`} aria-label="התקשרות" title={`התקשרות ${PHONE}`}>📞</a>
      </div>
      {open && (
        <div className="a11y-panel" role="dialog" aria-label="תפריט נגישות">
          <div className="row"><b>♿ נגישות</b><div className="spacer" /><button className="icon" onClick={() => setOpen(false)} aria-label="סגירה">✕</button></div>
          <div className="row" style={{ margin: '8px 0' }}>
            <span>גודל טקסט</span><div className="spacer" />
            <button className="ghost small" onClick={() => setA({ ...a, font: Math.max(-1, (a.font || 0) - 1) })}>א-</button>
            <button className="ghost small" onClick={() => setA({ ...a, font: Math.min(4, (a.font || 0) + 1) })}>א+</button>
          </div>
          {[['contrast', 'ניגודיות גבוהה'], ['gray', 'גווני אפור'], ['links', 'הדגשת קישורים'], ['readable', 'גופן קריא'], ['nomotion', 'עצירת אנימציות']].map(([k, l]) =>
            <button key={k} className={a[k] ? 'navy' : 'ghost'} style={{ width: '100%', marginBottom: 6 }} onClick={() => t(k)}>{a[k] ? '✓ ' : ''}{l}</button>)}
          <button className="ghost small" style={{ width: '100%' }} onClick={() => setA({})}>איפוס הגדרות</button>
          {onOpenPage && <p style={{ margin: '10px 0 0' }}><a href="#" onClick={e => { e.preventDefault(); onOpenPage('a11y'); setOpen(false) }}>הצהרת נגישות</a></p>}
        </div>
      )}
    </>
  )
}

export const PAGES = {
  terms: ['תקנון שימוש', [
    'האתר והמערכת Tabletkeff מופעלים על ידי רובוכיף (להלן "החברה"). השימוש באתר ובפאנל הניהול כפוף לתנאים אלה.',
    'פאנל הניהול מיועד למנהלים מורשים בלבד. אין לנסות לגשת למערכת, למכשירים או לנתונים ללא הרשאה.',
    'המערכת מאפשרת ניהול טאבלטים במוסדות חינוך: נעילת המכשיר לתכנים שנבחרו, התקנת אפליקציות, לוחות זמנים ומעקב אחר מצב המכשירים ומיקומם. האחריות לבחירת התכנים והקישורים המוצגים לתלמידים היא של המוסד ושל מנהל המערכת.',
    'קישורים לאתרים חיצוניים מוצגים לנוחות בלבד. החברה אינה אחראית לתוכן האתרים החיצוניים או לזמינותם.',
    'החברה פועלת לשמירה על זמינות המערכת ואבטחתה, אך אינה מתחייבת לפעילות רציפה ללא תקלות.',
    'החברה רשאית לעדכן את התקנון מעת לעת. המשך השימוש לאחר עדכון מהווה הסכמה לתקנון המעודכן.',
    `לשאלות ופניות: ${PHONE}, או בוואטסאפ.`,
  ]],
  privacy: ['מדיניות פרטיות', [
    'המערכת שומרת את המידע הדרוש לניהול המכשירים: שם המכשיר, דגם, גרסת מערכת, רמת סוללה, רשת וויי-פיי, מיקום ומועד החיבור האחרון.',
    'המערכת אינה אוספת מידע אישי על התלמידים המשתמשים בטאבלטים, ואינה מקליטה את הפעילות שלהם בתוך האתרים והאפליקציות.',
    'פרטי המנהלים (אימייל וסיסמה מוצפנת) נשמרים לצורך התחברות בלבד.',
    'המידע נשמר בשרתי ענן מאובטחים, הגישה אליו מוגבלת למנהלים מורשים, וניתן להפעיל אימות דו-שלבי.',
    'האתר משתמש בעוגיות ובאחסון מקומי חיוניים בלבד (התחברות והעדפות תצוגה ונגישות). אין עוגיות פרסום או מעקב.',
    `לבקשות עיון, תיקון או מחיקת מידע: ${PHONE}.`,
  ]],
  a11y: ['הצהרת נגישות', [
    'אנו רואים חשיבות רבה במתן שירות שוויוני ונגיש לכל המשתמשים, ופועלים להנגיש את האתר בהתאם לתקן הישראלי 5568 ולהנחיות WCAG 2.1 ברמה AA.',
    'באתר תפריט נגישות (הכפתור הצף בצד שמאל) המאפשר: הגדלה והקטנה של הטקסט, ניגודיות גבוהה, גווני אפור, הדגשת קישורים, גופן קריא ועצירת אנימציות.',
    'האתר בנוי בכיוון ימין לשמאל, תומך בניווט מקלדת ומותאם לטלפונים ולטאבלטים.',
    'ייתכן שחלקים מסוימים, כמו תכנים מאתרים חיצוניים, אינם נגישים במלואם.',
    `נתקלתם בבעיית נגישות? נשמח לשמוע: ${PHONE}, או בוואטסאפ, ונטפל בהקדם.`,
  ]],
}

export function InfoPage({ page, onClose }) {
  const [title, paras] = PAGES[page]
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ width: 'min(760px, 100%)' }}>
        <div className="row"><h2 style={{ margin: 0 }}>{title}</h2><div className="spacer" /><button className="icon" onClick={onClose}>✕</button></div>
        {paras.map((p, i) => <p key={i} style={{ lineHeight: 1.7 }}>{p}</p>)}
        <p className="muted">עודכן לאחרונה: דצמבר 2026</p>
      </div>
    </div>
  )
}
