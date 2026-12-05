import React, { useState } from 'react'
import { FloatingWidgets, InfoPage, WA_URL } from './widgets.jsx'

const WA = WA_URL

export default function Landing({ loginForm }) {
  const [showLogin, setShowLogin] = useState(false)
  const [page, setPage] = useState(null)
  const features = [
    ['🔒', 'מצב קיוסק נעול', 'התלמידים רואים רק את מה שבחרתם. אין יציאה, אין הגדרות, אין אתרים שלא אושרו, גם בלי אינטרנט.'],
    ['📋', 'רשימה לבנה חכמה', 'מאות אתרים לימודיים מאורגנים לפי תחומי דעת וכיתות. בוחרים לכל בית ספר מה יופיע במסך הבית.'],
    ['📱', 'אפליקציות מהחנות', 'מחפשים אפליקציה, מוסיפים לפרופיל, והיא מותקנת ומתעדכנת לבד בכל הטאבלטים.'],
    ['🏫', 'פרופיל לכל בית ספר', 'קבוצות, מיתוג, לוגו וצבעים לכל בית ספר. שינוי אחד מתעדכן בכל המכשירים.'],
    ['🕒', 'לוח זמנים', 'הטאבלטים נפתחים בשעות הלימודים ונסגרים אחריהן, אוטומטית.'],
    ['📍', 'מיקום, סוללה והתראות', 'רואים כל מכשיר על המפה, מקבלים התראה על סוללה חלשה, ניתוק או יציאה מבית הספר.'],
    ['🔔', 'שליטה מרחוק', 'הודעה לכל המסכים, צלצול לאיתור טאבלט, אתחול, נעילה ואיפוס, מהנייד.'],
    ['🔐', 'אבטחה', 'אימות דו-שלבי, יומן פעולות מלא ועדכון אוטומטי של התוכנה בכל המכשירים.'],
  ]
  return (
    <div className="landing">
      <header className="l-top">
        <img src="/tabletkeff/logo.png" alt="Tabletkeff" />
        <nav>
          <a href="#features">יכולות</a><a href="#how">איך זה עובד</a><a href="#contact">צרו קשר</a>
          <button onClick={() => setShowLogin(true)}>כניסת מנהל</button>
        </nav>
      </header>

      <section className="hero">
        <span className="badge">✨ עמדות משחק ולמידה למרחבים ציבוריים</span>
        <h1>פינות טאבלטים לבית הספר<br /><span className="grad">שמנהלים את עצמן</span></h1>
        <p>Tabletkeff היא מערכת ניהול מכשירים של רובוכיף: טאבלטים נעולים לתכנים לימודיים, אתרים ואפליקציות שבוחרים לכל בית ספר, ושליטה מלאה מכל מקום.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <a className="btn pink" href={WA} target="_blank">💬 צרו קשר בוואטסאפ</a>
          <a className="btn ghost" href="https://tablkefflink.lovable.app/" target="_blank">📋 דף הקישורים הלימודיים ↗</a>
        </div>
        <div className="hero-stats">
          <div><b>1,000+</b>קישורים לימודיים</div>
          <div><b>120+</b>בתי ספר וקבוצות</div>
          <div><b>24/7</b>שליטה מרחוק</div>
        </div>
      </section>

      <section id="features" className="l-sec">
        <h2>כל מה שפינת טאבלטים צריכה</h2>
        <div className="fgrid">{features.map(([i, t, d], k) => (
          <div key={k} className="fcard" style={{ '--c': ['#5ab9e9', '#d85984', '#8eb946', '#f2b945'][k % 4] }}>
            <span className="ficon">{i}</span><h3>{t}</h3><p>{d}</p></div>))}</div>
      </section>

      <section id="how" className="l-sec alt">
        <h2>איך זה עובד?</h2>
        <div className="steps">
          {[['סורקים QR', 'מאפסים טאבלט וסורקים קוד אחד. הוא נרשם לבד.'], ['משייכים לבית ספר', 'בפאנל בוחרים קבוצה, והטאבלט מקבל את הפרופיל ונועל את עצמו.'], ['התלמידים לומדים', 'מסך בית צבעוני עם האתרים והאפליקציות שבחרתם, בשעות שקבעתם.']].map(([t, d], k) => (
            <div key={k} className="step"><span>{k + 1}</span><h3>{t}</h3><p>{d}</p></div>))}
        </div>
      </section>

      <section id="contact" className="l-sec cta">
        <h2>רוצים פינת טאבלטים בבית הספר?</h2>
        <p>התקנה, ליווי ותכנים לפי תחומי דעת. דברו איתנו.</p>
        <div className="row" style={{ justifyContent: 'center' }}><a className="btn pink big" href={WA} target="_blank">💬 וואטסאפ</a><a className="btn ghost big" href="tel:0549985605">📞 054-9985605</a></div>
      </section>
      <footer className="l-foot">© רובוכיף · Tabletkeff ·
        <a href="#" onClick={e => { e.preventDefault(); setPage('terms') }}>תקנון</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('privacy') }}>מדיניות פרטיות</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('a11y') }}>הצהרת נגישות</a>·
        <a href="tel:0549985605">📞 054-9985605</a>·
        <a href="https://robokeff.co.il" target="_blank">robokeff.co.il</a></footer>
      <FloatingWidgets onOpenPage={setPage} />
      {page && <InfoPage page={page} onClose={() => setPage(null)} />}

      {showLogin && <div className="modal-bg" onClick={() => setShowLogin(false)}><div onClick={e => e.stopPropagation()}>{loginForm}</div></div>}
    </div>
  )
}
