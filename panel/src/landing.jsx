import React, { useEffect, useState , useRef} from 'react'
import { FloatingWidgets, InfoPage, WA_URL } from './widgets.jsx'
import { sb } from './supabase.js'
import { protectContent } from './nocopy.js'

const WA = WA_URL
const SITE = 'https://robokeff.github.io/tabletkeff/'
const SHARE_TEXT = `📱 טאבלט כיף מבית רובוכיף | כל המקצועות, כל התכנים, בשליטה שלכם\n\nממשחק קניות במתמטיקה ועד חידון באנגלית – התלמידים לומדים דרך משחק, והמורים בוחרים מה ייפתח בכל הטאבלטים ולכמה זמן.\n\nהצצה לפעילויות ותיאום הדגמה בבית הספר 👇\n${SITE}`
const SHARE = `https://wa.me/?text=${encodeURIComponent(SHARE_TEXT)}`
const PHONE = '054-9985605'
const waMsg = t => 'https://wa.me/972549985605?text=' + encodeURIComponent(t)

// All capabilities, grouped
const CATS = [
  { id: 'kiosk', icon: '🔒', name: 'נעילה ואבטחה', color: '#d85984', items: [
    ['מצב קיוסק מלא', 'הטאבלט נפתח ישר למסך הבית שבחרתם. אין שורת מצב, אין כפתור חזרה, אין יציאה. עובד גם בלי אינטרנט.'],
    ['קוד מנהל ביציאה', 'לחיצה על ⚙ וקוד סודי – קוד אחד לכל בית ספר. המנהל נכנס לתפריט ניהול, והטאבלט ננעל שוב לבד.'],
    ['בלי סרגל משימות ואפליקציות מערכת', 'הסרגל התחתון של אנדרואיד נעלם, וכרום, יוטיוב, מצלמה, קבצים וגלריה מוסתרים – אלא אם הוספתם אותם.'],
    ['חסימת אתרים לא מאושרים', 'רק האתרים שבפרופיל נפתחים. אתר אחר? הדפדפן נסגר וחוזרים למסך הבית.'],
    ['חסימת התקנות והסרות', 'התלמידים לא יכולים להתקין או למחוק אפליקציות. רק המערכת מתקינה.'],
    ['נעילת הגדרות אנדרואיד', 'מצלמה, בלוטות\', וויי-פיי, עוצמת קול, צילומי מסך, איפוס, משתמשים, USB ועוד – הכול בלחיצה.'],
    ['אימות דו-שלבי ויומן פעולות', 'כניסת מנהל מוגנת בקוד מהנייד. כל שינוי, פקודה ושליטה מרחוק נשמרים ביומן – מי, מתי ומה.'],
  ] },
  { id: 'content', icon: '📋', name: 'תכנים ואתרים', color: '#5ab9e9', items: [
    ['רשימה לבנה מרכזית', 'מאות אתרים לימודיים, עם תמונה, תחום דעת וכיתות. עריכה, מחיקה, חיפוש מתקדם וסינון כפולים.'],
    ['מסך בית או "מאושר בלבד"', 'לכל אתר בוחרים אם הוא מופיע כאריח במסך הבית, או רק מותר לגלישה מתוך אתר אחר.'],
    ['בחירה מרובה ופרסום לפרופילים', 'מסמנים כמה קישורים ומפרסמים אותם בבת אחת בפרופיל אחד או בכמה – למסך הבית, כמותר בלבד, או הסרה.'],
    ['סדר אריחים בגרירה', 'גוררים את האתרים והאפליקציות לסדר שרוצים, וקובעים גודל אייקון, טקסט ורווחים.'],
    ['שמות מלאים ליוטיוב', 'קישורי יוטיוב מקבלים לבד את השם המלא של הסרטון, ונפתחים בנגן נקי במסך מלא.'],
    ['דפדפן מאובטח', 'בלי שורת כתובת, ניקוי היסטוריה ביציאה, וחזרה אוטומטית למסך הבית אחרי זמן ללא שימוש.'],
    ['כפתורי ניווט לילדים', 'בתוך כל אפליקציה: ◀ חזרה, ⌂ בית, ▦ אפליקציות פתוחות ו-✕ סגירת הכול – בלי לצאת מהקיוסק.'],
    ['מצב אפליקציה יחידה', 'הטאבלט פותח אתר או אפליקציה אחת בלבד – מושלם לעמדת משחק או תצוגה.'],
  ] },
  { id: 'apps', icon: '📱', name: 'אפליקציות', color: '#8eb946', items: [
    ['חיפוש בחנות Google Play', 'מחפשים לפי שם או קישור, רואים דירוג, גיל, פרסומות ורכישות, ומוסיפים בלחיצה.'],
    ['סוכן אפליקציות לבתי ספר', 'סוכן חכם שמוצא אפליקציות חינמיות ומתאימות לכל הגילאים לפי תחום: מתמטיקה, אנגלית, תכנות ועוד.'],
    ['התקנה שקטה מרחוק', 'קובץ APK מותקן ומתעדכן לבד בכל הטאבלטים, בלי לגעת במכשיר.'],
    ['התקנה אוטומטית מ-Google Play', 'אפליקציות חינמיות מהחנות מותקנות לבד ברגע שקט, עם מסך כיסוי – ורואים בפאנל מה הותקן.'],
    ['חשבון Google בהקמה', 'מיד אחרי הסריקה נפתח מסך הוספת חשבון, וכתובת ה-Gmail של בית הספר מוקלדת לבד.'],
    ['"האפליקציות שלי"', 'ספרייה אחת של כל האפליקציות שבחרתם, וכל פרופיל בוחר ממנה.'],
  ] },
  { id: 'manage', icon: '🎛️', name: 'שליטה מרחוק', color: '#f2b945', items: [
    ['שליטה מלאה במסך מרחוק', 'רואים את מסך הטאבלט בשידור חי ועובדים עליו מהפאנל: לחיצות, גלילה, הקלדה וכפתורים.'],
    ['פקודות מרחוק', 'אתחול, נעילה, איפוס, ניקוי נתונים, הודעה למסך, צלצול לאיתור, יציאה זמנית מהקיוסק.'],
    ['מצב שיעור', 'המורה פותח לכל הקבוצה אתר או אפליקציה אחת לזמן קצוב, ובסוף הכול חוזר לבד.'],
    ['נעילה מתוזמנת לקבוצה', 'נועלים בית ספר שלם לזמן שבוחרים, עם שעות פעילות וקוד יציאה לכל קבוצה.'],
    ['פעולות על כמה מכשירים', 'מסמנים עשרות טאבלטים ושולחים פקודה, מעבירים קבוצה או מתקינים אפליקציה – יחד.'],
    ['דף מכשיר מלא', 'סוללה, אחסון, זיכרון, רשת, דגם, גרסת אנדרואיד, אפליקציות מותקנות, מיקום והיסטוריה.'],
    ['שינוי שם והעברת קבוצה', 'כל מכשיר מקבל שם ברור ומשויך לבית הספר שלו בלחיצה. אפשר גם לייבא קבוצות מאקסל.'],
    ['עדכון תוכנה בטוח', 'גרסה חדשה מגיעה קודם לקבוצת בדיקה, ורק אחר כך לכל הטאבלטים. בטאבלט מופיע חלון "מתעדכן".'],
  ] },
  { id: 'monitor', icon: '📍', name: 'מעקב והתראות', color: '#d85984', items: [
    ['מפת מכשירים', 'כל טאבלט על המפה, עם גבול גאוגרפי לכל בית ספר.'],
    ['סנכרון אמיתי לכל פרופיל', 'רואים כמה קבוצות ומכשירים פעילים בכל פרופיל, וכמה כבר קיבלו את העדכון האחרון.'],
    ['התראות חכמות', 'סוללה חלשה, מכשיר שלא התחבר, יציאה מאזור בית הספר.'],
    ['דוחות שימוש', 'כמה זמן השתמשו, באילו אתרים ואפליקציות, לפי שעה, יום ובית ספר. ייצוא לאקסל.'],
    ['חיפוש גלובלי', 'מוצאים כל מכשיר, קבוצה, פרופיל או אתר מכל מקום במערכת.'],
  ] },
  { id: 'auto', icon: '⏰', name: 'לו"ז ושליטת מורים', color: '#5ab9e9', items: [
    ['כמה חלונות פעילות ביום', 'פעיל בשיעורים ונעול בהפסקות – או להפך. לכל יום כמה חלונות זמן, והטאבלט נסגר ונפתח לבד.'],
    ['תבניות מהירות', 'יום מלא, בלי הפסקות, רק בהפסקות, יום ארוך, צהרון – בלחיצה, ואז משנים לשעות של בית הספר.'],
    ['קישור שליטה למורים', 'קישור אישי לכל בית ספר. המורה פותח בטלפון, בלי סיסמה, ושולט בשעות של הטאבלטים שלו.'],
    ['כיבוי זמני בלחיצה', 'המורה מכבה את כל הטאבלטים לרבע שעה, לשעה או עד שיפעיל – ומחזיר ללו"ז בלחיצה.'],
    ['שידור תוכן לכיתה', 'המורה פותח לכל התלמידים אתר, חידון או אפליקציה מהטלפון, לזמן שהוא בוחר.'],
    ['קישורים של הכיתה', 'קישור נפרד שבו המורה מוסיף קישורים, והם מופיעים מיד בטאבלטים של הכיתה.'],
    ['מנהל בית ספר', 'כניסה אישית למנהל: רואה רק את הטאבלטים שלו, שולח הודעה או רענון ומפיק דוח חודשי.'],
    ['אוטומציות', '"אם הסוללה מתחת ל-15% – שלח הודעה", "כל יום ב-7:00 – אתחל" ועוד תרחישים.'],
    ['וויי-פיי חכם', 'הטאבלט זוכר רשתות וסיסמאות, מעדיף את רשת בית הספר ומתחבר מחדש לבד. כפתור ירוק כשמחובר, אדום כשלא.'],
    ['שיוך אוטומטי לפי מיקום', 'טאבלט חדש מזהה באיזה בית ספר הוא נמצא ומצטרף לקבוצה הנכונה.'],
  ] },
  { id: 'brand', icon: '🎨', name: 'עיצוב ומיתוג', color: '#8eb946', items: [
    ['מיתוג לכל בית ספר', 'לוגו, כותרת, צבעים ותמונת רקע. מעלים תמונה ורואים תצוגה מקדימה.'],
    ['סגנונות אריחים', 'צבעוני, זכוכית, לבן או אייקון בלבד, בגדלים שבוחרים.'],
    ['וידג\'טים במסך הבית', 'שעון, תאריך, מזג אוויר, ברכת בוקר טוב וסוללה.'],
    ['שומר מסך', 'תמונות מתחלפות כשהטאבלט לא בשימוש – מעולה למרחבים ציבוריים.'],
    ['עיצובים מוכנים', 'ערכות צבע ורקע מוכנות בלחיצה: רובוכיף, ים, יער, חלל, שקיעה ועוד.'],
    ['פס משפטים מעורר השראה', 'בתחתית מסך הבית רץ פס משפטים על חינוך, טכנולוגיה, חדשנות וישראל.'],
  ] },
  { id: 'safe', icon: '🧒', name: 'בטיחות ילדים', color: '#3fb59a', items: [
    ['סינון תוכן בכל הטאבלט', 'חסימת תוכן למבוגרים, הימורים ואתרי עקיפה – בדפדפן ובכל האפליקציות, גם בחיפוש.'],
    ['חסימת רשתות חברתיות', 'פייסבוק, אינסטגרם, טיקטוק, וואטסאפ, טלגרם, רובלוקס ועוד – האתרים נחסמים והאפליקציות מוסתרות.'],
    ['חיפוש בטוח ויוטיוב מוגבל', 'גוגל ובינג בחיפוש בטוח, ויוטיוב במצב מוגבל, אוטומטית.'],
    ['רשימות חסימה משלכם', 'אתרים, מילים ואפליקציות נוספים שתרצו לחסום – לכל בית ספר בנפרד.'],
    ['פרטיות בין תלמידים', 'היסטוריה, עוגיות והתחברויות נמחקות ביציאה מכל אתר.'],
  ] },
  { id: 'video', icon: '🎬', name: 'ערוץ סרטונים', color: '#ef8a5b', items: [
    ['ערוץ יוטיוב סגור', 'רק הסרטונים שאישרתם מופיעים. בלי המלצות של יוטיוב, בלי תגובות ובלי יציאה ליוטיוב.'],
    ['ערוצים ופלייליסטים', 'מוסיפים ערוץ או פלייליסט שלם, והסרטונים החדשים מגיעים לבד – או מחכים לאישור שלכם.'],
    ['חיפוש ביוטיוב ובחירה', 'מחפשים נושא או פותחים פלייליסט, צופים בתצוגה מקדימה, ובוחרים כמה סרטונים או את כולם.'],
    ['קטגוריות לפי נושא', 'תנ"ך, חגים, אנגלית, חלל, רובוטיקה ועוד. בכל בית ספר בוחרים אילו קטגוריות יוצגו.'],
    ['נגן נקי לילדים', 'מסך מלא, הבא והקודם, וניגון אוטומטי של הסרטון הבא. סרטונים למנויים בלבד מסוננים לבד.'],
  ] },
  { id: 'lang', icon: '🌍', name: 'שפות ונגישות', color: '#f2b945', items: [
    ['עברית, ערבית ואנגלית', 'מסך הטאבלט בשפה של בית הספר, כולל כיווניות נכונה.'],
    ['פאנל ניהול בעברית', 'מותאם לנייד ולמחשב, עם התקנה כאפליקציה ועדכון אוטומטי.'],
    ['נגישות', 'כפתור נגישות, ניגודיות, הגדלת טקסט והדגשת קישורים.'],
  ] },
]

const AUDIENCE = [
  ['🏫', 'בתי ספר', 'פינת טאבלטים בכיתה, בספרייה או במסדרון'],
  ['📚', 'ספריות', 'עמדות חיפוש ולמידה לקהל'],
  ['🏛️', 'מוזיאונים ומרכזי מבקרים', 'עמדת הסבר ומשחק במצב אפליקציה יחידה'],
  ['🏘️', 'מתנ"סים ורשויות', 'מרחבי למידה ומשחק לקהילה'],
  ['🏥', 'חדרי המתנה', 'פינת משחק בטוחה לילדים'],
  ['🎪', 'אירועים ותערוכות', 'עמדות אינטראקטיביות לזמן מוגבל'],
]

const STEPS = [
  ['📷', 'סורקים QR', 'מאפסים טאבלט, מקישים 6 פעמים על מסך הפתיחה וסורקים קוד אחד. כל ההרשאות מאושרות לבד.'],
  ['🏫', 'משייכים לבית ספר', 'בפאנל בוחרים קבוצה. הטאבלט מקבל פרופיל, וויי-פיי ומיתוג.'],
  ['🔒', 'הטאבלט ננעל', 'מסך בית צבעוני עם האתרים והאפליקציות שבחרתם, בשעות שקבעתם.'],
  ['📊', 'מנהלים מכל מקום', 'מהנייד: פקודות, דוחות, התראות ועדכונים.'],
]

const COMPARE = [
  ['ממשק בעברית מלאה', true, false],
  ['רשימת אתרים לימודיים מוכנה לפי תחומי דעת', true, false],
  ['סוכן אפליקציות לבתי ספר', true, false],
  ['מסך בית מעוצב לילדים עם מיתוג לכל בית ספר', true, 'חלקי'],
  ['מסך טאבלט בעברית, ערבית ואנגלית', true, 'חלקי'],
  ['ליווי, התקנה ותמיכה בישראל', true, false],
  ['קיוסק, פקודות מרחוק, מיקום ודוחות', true, true],
]

const FAQ = [
  ['אילו טאבלטים נתמכים?', 'כל טאבלט אנדרואיד מגרסה 11 ומעלה (עד 15): סמסונג, Blackview, לנובו ועוד. אייפד אינו נתמך כרגע.'],
  ['צריך לאפס את הטאבלט?', 'לרישום מלא עם QR – כן, פעם אחת. לטאבלטים שכבר בשימוש יש גם מצב מעבר בלי איפוס, עם מעט פחות שליטה.'],
  ['מה קורה בלי אינטרנט?', 'הטאבלט נשאר נעול ועובד עם מה שכבר הותקן. כשהרשת חוזרת הוא מתעדכן לבד.'],
  ['ילדים יכולים לצאת מהמערכת?', 'לא. אין כפתור יציאה, ההגדרות וסרגל המשימות חסומים, והיציאה אפשרית רק עם קוד מנהל.'],
  ['אפשר לראות מה קורה בטאבלט מרחוק?', 'כן. בשליטה מרחוק רואים את המסך בשידור חי ואפשר לעבוד עליו – בלי להגיע לבית הספר.'],
  ['איך מתקינים אפליקציות מהחנות בלי לגעת בכל טאבלט?', 'מוסיפים לטאבלטים חשבון Google פעם אחת (הכתובת מוקלדת לבד), ומשם כל אפליקציה חינמית שתבחרו מותקנת אוטומטית.'],
  ['אפשר לשנות תכנים באמצע השנה?', 'כן. משנים בפאנל, והשינוי מגיע לכל הטאבלטים של בית הספר תוך דקה.'],
  ['כמה טאבלטים אפשר לנהל?', 'מכמה בודדים ועד אלפים, מפאנל אחד.'],
  ['איך חוסמים תוכן לא ראוי ורשתות חברתיות?', 'זה מופעל כברירת מחדל: סינון משפחתי לכל הטאבלט, חיפוש בטוח, יוטיוב מוגבל וחסימת רשתות חברתיות. אפשר להוסיף חסימות לכל בית ספר.'],
  ['הילדים יכולים לראות כל סרטון ביוטיוב?', 'לא. בערוץ הסרטונים מופיעים רק סרטונים שאישרתם, בנגן שלא מאפשר לצאת ליוטיוב.'],
  ['המורים יכולים לשלוט בטאבלטים בלי להיכנס לפאנל?', 'כן. כל בית ספר מקבל קישור אישי. המורה פותח אותו בטלפון ומכבה, מפעיל או משנה שעות – רק לטאבלטים של בית הספר שלו. כל פעולה נרשמת.'],
  ['איך המורה משדר תוכן לכל הכיתה?', 'בקישור של המורה בוחרים אתר או אפליקציה ולוחצים "שידור". כל הטאבלטים בכיתה נפתחים עליו, ואי אפשר לצאת עד סוף הזמן.'],
  ['אפשר לנעול את הטאבלטים בהפסקות?', 'כן. לכל יום מגדירים כמה חלונות פעילות, או בוחרים תבנית "בלי זמני הפסקות" או "רק בהפסקות".'],
  ['איך מקבלים הצעת מחיר?', 'שולחים הודעה בוואטסאפ או ממלאים את הטופס למטה, ונחזור אליכם.'],
]

function Check({ v }) {
  if (v === true) return <span className="ck yes">✓</span>
  if (v === false) return <span className="ck no">—</span>
  return <span className="ck part">{v}</span>
}

// number that counts up when it scrolls into view
function Count({ to, plus = true }) {
  const [n, setN] = useState(0)
  const ref = React.useRef(null)
  useEffect(() => {
    if (!to) return
    let raf, start
    const run = () => {
      const step = t => { start ??= t; const p = Math.min(1, (t - start) / 1200); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step) }
      raf = requestAnimationFrame(step)
    }
    if (!('IntersectionObserver' in window) || document.documentElement.classList.contains('a11y-nomotion')) { setN(to); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); run() } })
    ref.current && io.observe(ref.current)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [to])
  return <b ref={ref}>{n.toLocaleString('en-US')}{plus ? '+' : ''}</b>
}

function TabletMock({ style = 'solid' }) {
  const tiles = [['🔢', 'מתמטיקה', '#5ab9e9'], ['📖', 'קריאה', '#d85984'], ['🤖', 'תכנות', '#8eb946'], ['🌍', 'גאוגרפיה', '#f2b945'], ['🔬', 'מדעים', '#7a6ee0'], ['🎨', 'יצירה', '#ef8a5b'], ['🧩', 'חשיבה', '#3fb59a'], ['🔤', 'אנגלית', '#5ab9e9']]
  return (
    <div className="tab-mock" aria-hidden="true">
      <div className="tm-screen">
        <div className="tm-head"><img src="/tabletkeff/logo.png" alt="" /><span>בית ספר הדוגמה</span><span className="tm-clock">08:15 · ☀️ 24°</span></div>
        <div className="tm-greet">בוקר טוב! 👋</div>
        <div className={`tm-grid ${style}`}>{tiles.map(([i, t, c]) => (
          <div key={t} className="tm-tile" style={{ '--c': c }}><span>{i}</span><b>{t}</b></div>))}</div>
      </div>
    </div>
  )
}

/** Long sections show a peek of their content and a clear "more" button. */
function Fold({ peek = 420, mpeek, label = 'לפרטים נוספים', children }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [need, setNeed] = useState(true)
  const lim = () => (innerWidth < 700 ? (mpeek ?? peek) : peek)
  useEffect(() => {
    const check = () => { if (ref.current) setNeed(ref.current.scrollHeight > lim() + 80) }
    check(); const t = setTimeout(check, 600); addEventListener('resize', check)
    const ro = 'ResizeObserver' in window ? new ResizeObserver(check) : null
    if (ro && ref.current?.firstElementChild) [...ref.current.children].forEach(c => ro.observe(c))
    return () => { clearTimeout(t); removeEventListener('resize', check); ro?.disconnect() }
  }, [])
  const closed = need && !open
  return <div className={`fold ${closed ? 'closed' : ''}`}>
    <div ref={ref} className="fold-in" style={closed ? { maxHeight: lim() } : undefined}>{children}</div>
    {need && <button className={`fold-btn ${open ? 'up' : ''}`} onClick={() => {
      if (open && ref.current) ref.current.closest('section')?.scrollIntoView({ behavior: 'smooth' })
      setOpen(!open)
    }} aria-expanded={open}>{open ? <>▲ הצגה מקוצרת</> : <>{label} <span className="fold-arrow">▼</span></>}</button>}
  </div>
}

/** YouTube shown as a picture until clicked (fast page, no tracking before play) */
function YT({ id, title, tall }) {
  const [on, setOn] = useState(false)
  return <div className={`yt ${tall ? 'tall' : ''}`}>
    {on ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      : <button onClick={() => setOn(true)} aria-label={`הפעלת הסרטון: ${title}`}>
        <img src={`https://i.ytimg.com/vi/${id}/${tall ? 'oar2' : 'hqdefault'}.jpg`} onError={e => { e.currentTarget.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }} alt="" loading="lazy" />
        <span className="yt-play">▶</span></button>}
  </div>
}

const SHOTS = [
  ['shot-teacher.jpg', 'דף השליטה של המורה', 'כיבוי והדלקת מסכים, נעילה והודעה לכל הכיתה – מהטלפון', '50% 42%'],
  ['shot-lesson.jpg', 'שידור תוכן לכיתה', 'בוחרים אתר או אפליקציה וכל הטאבלטים נפתחים עליו', '50% 40%'],
  ['shot-hours.jpg', 'לו"ז עם הפסקות', 'כמה חלונות פעילות ביום ותבניות מהירות', '50% 45%'],
  ['shot-calendar.jpg', 'לוח שנה עברי-לועזי', 'החופשות של משרד החינוך, ישר ממסך הבית של הטאבלט'],
  ['shot-groups.jpg', 'פאנל הניהול', 'כל בית ספר בכרטיס: פרופיל, לו"ז, וויי-פיי ומכשירים'],
  ['shot-devices.jpg', 'כל הטאבלטים במבט אחד', 'מצב, סוללה וחיבור אחרון של כל טאבלט'],
]

export default function Landing({ loginForm }) {
  const [showLogin, setShowLogin] = useState(false)
  const [page, setPage] = useState(null)
  const [cat, setCat] = useState('kiosk')
  const [menu, setMenu] = useState(false)
  const [zoom, setZoom] = useState(null)
  const [allFaq, setAllFaq] = useState(false)
  const [open, setOpen] = useState(0)
  const [tstyle, setTstyle] = useState('solid')
  const [f, setF] = useState({ name: '', org: '', count: '', note: '' })
  const cur = CATS.find(c => c.id === cat)
  const total = CATS.reduce((n, c) => n + c.items.length, 0)
  // live numbers from the system (fallback until loaded)
  const [st, setSt] = useState({ links: 1000, apps: 6, schools: 45, videos: 1000 })
  useEffect(() => protectContent(), [])
  useEffect(() => { sb.rpc('public_stats').then(({ data }) => data && typeof data === 'object' && setSt(data)) }, [])
  // a few real videos from the channel for the preview
  const [vids, setVids] = useState([])
  const [vcats, setVcats] = useState([])
  useEffect(() => {
    sb.from('video_groups').select('id,name,icon').order('sort').then(({ data }) => setVcats(Array.isArray(data) ? data : []))
    sb.from('videos').select('yt_id,title,thumb').not('title', 'is', null).order('pinned', { ascending: false }).order('sort').limit(60)
      .then(({ data }) => { const seen = new Set(); setVids((Array.isArray(data) ? data : []).filter(v => v.title && !seen.has(v.yt_id) && seen.add(v.yt_id)).sort(() => Math.random() - .5).slice(0, 8)) })
  }, [])
  // scroll progress, back-to-top and active menu item
  const [prog, setProg] = useState(0)
  const [active, setActive] = useState('')
  useEffect(() => {
    const on = () => {
      const h = document.documentElement
      setProg(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight))
      let cur = ''
      document.querySelectorAll('.landing section[id]').forEach(sec => { if (sec.getBoundingClientRect().top < 140) cur = sec.id })
      setActive(cur)
    }
    on(); addEventListener('scroll', on, { passive: true })
    return () => removeEventListener('scroll', on)
  }, [])

  useEffect(() => {
    const els = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return }
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.12 })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [])

  const nav = [['#learning', 'למידה'], ['#features', 'יכולות'], ['#watch', 'צפו'], ['#gallery', 'תמונות'], ['#teachers', 'הכיתה המודרנית'], ['#safety', 'בטיחות'], ['#videos', 'סרטונים'], ['#screen', 'מסך הטאבלט'], ['#how', 'איך זה עובד'], ['#who', 'למי זה מתאים'], ['#faq', 'שאלות'], ['#contact', 'צרו קשר']]
  const send = e => {
    e.preventDefault()
    const t = `היי, אשמח לשמוע על Tabletkeff\nשם: ${f.name}\nמוסד: ${f.org}\nמספר טאבלטים: ${f.count}${f.note ? `\nהערה: ${f.note}` : ''}`
    window.open(waMsg(t), '_blank')
  }

  return (
    <div className="landing">
      <div className="l-prog" style={{ transform: `scaleX(${prog})` }} />
      <header className="l-top">
        <a href="#top"><img src="/tabletkeff/logo.png" alt="Tabletkeff" /></a>
        <nav className={menu ? 'open' : ''} onClick={() => setMenu(false)}>
          {nav.map(([h, t]) => <a key={h} href={h} className={active === h.slice(1) ? 'on' : ''}>{t}</a>)}
          <a href="#/teacher" className="l-teacher">👩‍🏫 כניסת מורים</a>
          <button onClick={() => setShowLogin(true)}>כניסת מנהל</button>
        </nav>
        <button className="l-burger" aria-label="תפריט" onClick={() => setMenu(!menu)}>{menu ? '✕' : '☰'}</button>
      </header>

      <section id="top" className="hero hero2">
        <div className="hero-text">
          <span className="badge">טאבלט כיף מבית רובוכיף • לבתי ספר</span>
          <h1>כל המקצועות.<br />כל התכנים.<br /><span className="grad">בשליטה שלכם.</span></h1>
          <p>הפכו כל פינת טאבלטים למרחב למידה פעיל. התלמידים משחקים, חוקרים ויוצרים. המורים בוחרים מה ייפתח על המסכים ולכמה זמן, ישירות מהטלפון.</p>
          <div className="row hero-btns">
            <a className="btn pink" href={waMsg('שלום, אשמח לתאם הדגמה של טאבלט כיף לבית הספר שלנו')} target="_blank" rel="noopener">לתיאום הדגמה בוואטסאפ</a>
            <a className="btn ghost" href="#learning">הצצה לשיעור ↓</a>
          </div>
          <div className="hero-pts"><span>✓ תוכן לפי כיתה ונושא</span><span>✓ סביבה מסוננת</span><a href={SHARE} target="_blank" rel="noopener">שיתוף בוואטסאפ</a></div>
        </div>
        <TabletMock />
      </section>

      <LearningShowcase />
      <section className="l-stats">
        <div><Count to={st.links} />קישורים לימודיים</div>
        <div><Count to={total} />יכולות ניהול</div>
        <div><Count to={st.videos} />סרטונים מאושרים</div>
        <div><Count to={st.schools} />בתי ספר פעילים</div>
      </section>

      <section id="features" className="l-sec reveal">
        <h2>כל היכולות, במקום אחד</h2>
        <p className="l-sub">בחרו תחום כדי לראות מה המערכת יודעת לעשות</p>
        <Fold peek={440} mpeek={620} label="לכל היכולות בתחום הזה">
        <div className="cat-tabs" role="tablist">{CATS.map(c => (
          <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} style={{ '--c': c.color }} onClick={() => setCat(c.id)}>
            <span>{c.icon}</span>{c.name}</button>))}</div>
        <div className="fgrid" key={cat}>{cur.items.map(([t, d], k) => (
          <div key={t} className="fcard pop" style={{ '--c': cur.color, animationDelay: k * 50 + 'ms' }}>
            <span className="ficon">{cur.icon}</span><h3>{t}</h3><p>{d}</p></div>))}</div>
        </Fold>
      </section>

      <section id="watch" className="l-sec reveal">
        <h2>🎬 צפו ב-Tabletkeff בפעולה</h2>
        <p className="l-sub">סרטונים קצרים על עמדות הטאבלטים של רובוכיף בבתי ספר ובמרחבים ציבוריים</p>
        <Fold peek={2000} mpeek={760} label="לעוד סרטונים">
        <div className="watch">
          <div className="yt tall"><video src="/tabletkeff/media/promo.mp4" poster="/tabletkeff/media/promo.jpg" controls playsInline preload="none" /></div>
          <YT id="C810XjFSjeQ" title="Tabletkeff – סרטון קצר" tall />
          <YT id="b-t_-cTcyo4" title="Tabletkeff – עמדות טאבלטים" />
        </div>
        </Fold>
      </section>

      <section id="gallery" className="l-sec alt reveal">
        <h2>📸 מבט מבפנים</h2>
        <p className="l-sub">צילומי מסך מהמערכת – כך זה נראה אצל המורה, המנהל והתלמידים</p>
        <Fold peek={420} mpeek={760} label="לכל התמונות מהמערכת">
        <div className="gal">{SHOTS.map(([f, t, d, pos]) => (
          <button key={f} className="gal-i" onClick={() => setZoom(f)}>
            <img src={`/tabletkeff/media/${f}`} alt={t} loading="lazy" style={pos ? { objectPosition: pos } : undefined} />
            <span><b>{t}</b><small>{d}</small></span>
          </button>))}</div>
        <div className="gal posts">{['Main', 'Safety', 'Principal'].map(n => <button key={n} className="gal-i" onClick={() => setZoom(`post-${n}.jpg`)}><img src={`/tabletkeff/media/post-${n}.jpg`} alt="פרסום Tabletkeff לבתי ספר" loading="lazy" /></button>)}</div>
        {zoom && <div className="gal-zoom" onClick={() => setZoom(null)}><img src={`/tabletkeff/media/${zoom}`} alt="" /><span>✕</span></div>}
        </Fold>
      </section>

      <section id="teachers" className="l-sec alt reveal">
        <span className="badge">🏫 הכיתה המודרנית</span>
        <h2>כל תלמיד עם טאבלט. המורה שולט בכיתה מהטלפון.</h2>
        <p className="l-sub">קישור אישי לכל מורה – בלי התקנה ובלי סיסמה. משדרים תוכן לכל הכיתה, מכבים מסכים בלחיצה, מוסיפים קישורים לשיעור וקובעים מתי הטאבלטים פעילים.</p>
        <Fold peek={620} mpeek={900} label="לכל מה שהמורה יכול לעשות">

        <div className="cls">
          <div className="tch-phone" aria-hidden="true">
            <div className="tch-top"><b>כיתה ג׳2 – אורות</b><small>28 טאבלטים · 26 מחוברים</small></div>
            <div className="tch-state on">🎯 משדר: חידון חנוכה · עד 10:45</div>
            <div className="tch-tabs"><span className="on">🎛️ שליטה</span><span>🎯 שידור</span><span>🔗 קישורים</span><span>🕒 שעות</span></div>
            <div className="tch-btns"><span className="d">🌙 כיבוי מסכים</span><span className="y">☀️ הדלקה</span></div>
            <div className="tch-btns"><span className="p">⏸️ נעילה לחצי שעה</span><span className="g">▶️ פתיחה</span></div>
            <div className="tch-msg">💬 "כולם לסגור ולהקשיב 🙂"</div>
          </div>
          <div className="cls-arrow" aria-hidden="true"><span>📡</span><i /></div>
          <div className="cls-room" aria-hidden="true">
            <div className="cls-board">🎯 חידון חנוכה</div>
            <div className="cls-desks">{Array.from({ length: 12 }, (_, i) => <div key={i} className={`cls-tab ${i === 5 ? 'off' : ''}`}><i /><b>{i === 5 ? '🌙' : '❓'}</b></div>)}</div>
            <small>כל הטאבלטים בכיתה פתוחים על אותו תוכן – ואי אפשר לצאת עד סוף הזמן</small>
          </div>
        </div>

        <div className="tch-list wide">
          {[['🎯', 'שידור לכל הכיתה', 'בוחרים אתר, חידון או אפליקציה – וכל הטאבלטים נפתחים עליו לזמן שקבעתם.'],
            ['🌙', 'כיבוי והדלקת מסכים', 'רגע של הקשבה? כל המסכים כבים בלחיצה, ונדלקים בחזרה בלחיצה.'],
            ['⏸️', 'נעילת הכיתה', 'לרבע שעה, לשעה או עד שמפעילים – ואז חוזרים ללוח הזמנים לבד.'],
            ['💬', 'הודעה לכל המסכים', 'הודעה קופצת על כל הטאבלטים, ו"צלצול" לאיתור טאבלט שנשכח.'],
            ['🔗', 'קישורים של הכיתה', 'המורה מוסיף קישור לשיעור, והוא מופיע מיד במסך הבית של התלמידים.'],
            ['⏰', 'לו"ז חכם', 'כמה חלונות פעילות ביום ותבניות מהירות – פעיל בשיעורים, נעול בהפסקות, או להפך.'],
            ['🔐', 'הרשאות לכל קישור', 'המנהל קובע מה המורה רשאי לעשות, ויכול לבטל קישור ולהחליף אותו בכל רגע.'],
            ['📝', 'הכול מתועד', 'כל פעולה של מורה נשמרת ביומן – מי, מתי ומה.']].map(([i, t, d]) => (
            <div key={t} className="tch-i"><span>{i}</span><div><b>{t}</b><small>{d}</small></div></div>))}
        </div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}><a className="btn pink" href={WA} target="_blank">💬 רוצים כיתה כזאת? דברו איתנו</a></div>
        </Fold>
      </section>

      <section id="safety" className="l-sec safe reveal">
        <h2>בטוח לילדים. באמת.</h2>
        <p className="l-sub">שכבות הגנה שעובדות יחד – גם בלי שמישהו משגיח על המסך</p>
        <Fold peek={320} mpeek={520} label="לכל שכבות ההגנה">
        <div className="safe-grid">
          {[['🔒', 'נעילה מלאה', 'אין יציאה מהמערכת, אין הגדרות ואין התקנות'],
            ['🧒', 'סינון תוכן', 'תוכן למבוגרים, הימורים ו-VPN חסומים בכל הטאבלט'],
            ['🚫', 'בלי רשתות חברתיות', 'טיקטוק, אינסטגרם, וואטסאפ ועוד – חסומים'],
            ['🔍', 'חיפוש בטוח', 'גוגל בחיפוש בטוח ויוטיוב במצב מוגבל'],
            ['🎬', 'רק סרטונים מאושרים', 'ערוץ סגור בלי המלצות ובלי יציאה ליוטיוב'],
            ['🧹', 'פרטיות', 'כל תלמיד מתחיל נקי – בלי היסטוריה של הקודם']].map(([i, t, d]) => (
            <div key={t} className="safe-c"><span>{i}</span><b>{t}</b><small>{d}</small></div>))}
        </div>
        </Fold>
      </section>

      <section id="videos" className="l-sec alt reveal">
        <h2>🎬 ערוץ סרטונים סגור</h2>
        <p className="l-sub">כמו יוטיוב – רק עם הסרטונים שבחרתם. {st.videos ? `${st.videos.toLocaleString('en-US')} סרטונים` : ''}{st.video_groups ? ` ב-${st.video_groups} קטגוריות` : ''}</p>
        <Fold peek={320} mpeek={480} label="איך עובד ערוץ הסרטונים">
        {vcats.length > 0 && <div className="vc-chips">{vcats.slice(0, 12).map(c => <span key={c.id}>{c.icon} {c.name}</span>)}</div>}
        <div className="vprev">{(vids.length ? vids : Array.from({ length: 8 }, () => null)).map((v, i) => (
          v ? <a key={v.yt_id} className="vp" href="/tabletkeff/videos.html" target="_blank">
            <span className="vp-th"><img src={v.thumb || `https://i.ytimg.com/vi/${v.yt_id}/hqdefault.jpg`} alt="" loading="lazy" /></span>
            <span className="vp-t">{v.title}</span></a>
            : <span key={i} className="vp sk" />))}</div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 22 }}>
          <a className="btn pink" href="/tabletkeff/videos.html" target="_blank">▶ לצפייה בערוץ</a></div>
        </Fold>
      </section>

      <section id="screen" className="l-sec reveal">
        <h2>ככה זה נראה בטאבלט</h2>
        <p className="l-sub">מסך בית צבעוני לילדים, עם הלוגו והצבעים של בית הספר. בחרו סגנון:</p>
        <Fold peek={380} mpeek={560} label="עוד על מסך הטאבלט">
        <div className="seg-l">{[['solid', 'צבעוני'], ['glass', 'זכוכית'], ['white', 'לבן'], ['icon', 'אייקונים']].map(([v, t]) => (
          <button key={v} className={tstyle === v ? 'on' : ''} onClick={() => setTstyle(v)}>{t}</button>))}</div>
        <div className="screen-wrap"><TabletMock style={tstyle} />
          <ul className="screen-pts">
            <li>🕒 שעון, תאריך ומזג אוויר</li><li>👋 ברכה לפי שעות היום</li><li>🔋 מצב סוללה</li><li>📶 כפתור וויי-פיי (אפשר להסתיר)</li><li>🖼️ שומר מסך עם תמונות</li><li>🌍 עברית, ערבית או אנגלית</li>
          </ul></div>
        </Fold>
      </section>

      <section id="how" className="l-sec alt reveal">
        <h2>איך זה עובד?</h2>
        <Fold peek={300} mpeek={520} label="לכל השלבים">
        <div className="steps steps4">{STEPS.map(([i, t, d], k) => (
          <div key={k} className="step"><span>{k + 1}</span><div className="step-ic">{i}</div><h3>{t}</h3><p>{d}</p></div>))}</div>
        </Fold>
      </section>

      <section id="who" className="l-sec reveal">
        <h2>למי זה מתאים?</h2>
        <Fold peek={260} mpeek={480} label="לכל סוגי המוסדות">
        <div className="aud">{AUDIENCE.map(([i, t, d]) => (
          <div key={t} className="aud-c"><span>{i}</span><b>{t}</b><small>{d}</small></div>))}</div>
        </Fold>
      </section>

      <section className="l-sec alt reveal">
        <h2>למה Tabletkeff?</h2>
        <Fold peek={280} mpeek={520} label="לכל הסיבות">
        <div className="cmp-wrap"><table className="cmp">
          <thead><tr><th></th><th className="us">Tabletkeff</th><th>מערכת ניהול כללית</th></tr></thead>
          <tbody>{COMPARE.map(([t, a, b]) => <tr key={t}><td>{t}</td><td className="us"><Check v={a} /></td><td><Check v={b} /></td></tr>)}</tbody>
        </table></div>
        <div className="devices">
          <b>טאבלטים נתמכים:</b><span>Samsung</span><span>Blackview</span><span>Lenovo</span><span>Teclast</span><span>כל אנדרואיד 11–15</span>
        </div>
        </Fold>
      </section>

      <section className="l-sec reveal">
        <h2>מה מקבלים מאיתנו</h2>
        <Fold peek={260} mpeek={480} label="לכל מה שמקבלים">
        <div className="fgrid three">
          {[['🛠️', 'התקנה והקמה', 'רישום הטאבלטים, הגדרת וויי-פיי ומיתוג לכל בית ספר.', '#5ab9e9'],
            ['📚', 'תכנים לימודיים', 'רשימת אתרים ואפליקציות לפי תחומי דעת וכיתות, מתעדכנת כל הזמן.', '#d85984'],
            ['🤝', 'ליווי ותמיכה', 'זמינים בוואטסאפ ובטלפון, ומטפלים מרחוק בלי להגיע לבית הספר.', '#8eb946']].map(([i, t, d, c]) => (
            <div key={t} className="fcard" style={{ '--c': c }}><span className="ficon">{i}</span><h3>{t}</h3><p>{d}</p></div>))}
        </div>
        </Fold>
      </section>

      <section id="faq" className="l-sec alt reveal">
        <h2>שאלות נפוצות</h2>
        <div className="faq">{FAQ.slice(0, allFaq ? FAQ.length : 5).map(([q, a], k) => (
          <div key={k} className={`faq-i ${open === k ? 'open' : ''}`}>
            <button onClick={() => setOpen(open === k ? -1 : k)} aria-expanded={open === k}>{q}<span>{open === k ? '−' : '+'}</span></button>
            {open === k && <p>{a}</p>}
          </div>))}</div>
        {FAQ.length > 5 && <button className={`fold-btn ${allFaq ? 'up' : ''}`} onClick={() => setAllFaq(!allFaq)}>{allFaq ? '▲ פחות שאלות' : <>לכל {FAQ.length} השאלות <span className="fold-arrow">▼</span></>}</button>}
      </section>

      <section id="contact" className="l-sec cta reveal">
        <h2>איך תיראה פינת טאבלט כיף בבית הספר שלכם?</h2>
        <p>השאירו פרטים וההודעה תישלח אלינו בוואטסאפ.</p>
        <form className="l-form" onSubmit={send}>
          <input required placeholder="שם מלא" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
          <input required placeholder="בית ספר / מוסד" value={f.org} onChange={e => setF({ ...f, org: e.target.value })} />
          <input placeholder="כמה טאבלטים?" inputMode="numeric" value={f.count} onChange={e => setF({ ...f, count: e.target.value })} />
          <input placeholder="הערה (לא חובה)" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
          <button className="btn pink big" type="submit">💬 שליחה בוואטסאפ</button>
        </form>
        <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}><a className="btn ghost" href={`tel:${PHONE.replace(/-/g, '')}`}>📞 {PHONE}</a>
          <a className="btn ghost" href="https://tablkefflink.lovable.app/" target="_blank">📋 דף הקישורים הלימודיים ↗</a></div>
      </section>

      <footer className="l-foot">© רובוכיף · Tabletkeff ·
        <a href="#" onClick={e => { e.preventDefault(); setPage('terms') }}>תקנון</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('privacy') }}>מדיניות פרטיות</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('a11y') }}>הצהרת נגישות</a>·
        <a href={`tel:${PHONE.replace(/-/g, '')}`}>📞 {PHONE}</a>·
        <a href={SHARE} target="_blank" rel="noopener">📤 שיתוף בוואטסאפ</a>·
        <a href="https://robokeff.co.il" target="_blank">robokeff.co.il</a></footer>
      <div className="m-cta"><a href={WA} target="_blank">💬 וואטסאפ</a><a href={`tel:${PHONE.replace(/-/g, '')}`}>📞 התקשרו</a><a href="#contact">✉️ השאירו פרטים</a></div>
      {prog > 0.08 && <button className="to-top" aria-label="חזרה למעלה" onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}>↑</button>}
      <FloatingWidgets onOpenPage={setPage} />
      {page && <InfoPage page={page} onClose={() => setPage(null)} />}

      {showLogin && <div className="modal-bg" onClick={() => setShowLogin(false)}><div onClick={e => e.stopPropagation()}>{loginForm}</div></div>}
    </div>
  )
}

const lessonIdeas = [
  ['מתמטיקה', '🛒', 'סופר כיף', 'נותרו לכם 20 ₪. מה נכנס לסל?', 'קוראים רשימה, משווים מחירים ומחשבים עודף. כל בחירה בסופר הופכת לתרגיל בצרכנות נבונה.', '#ffedd2', '#89400c'],
  ['אנגלית', '🍎', 'מילים מהחיים', 'Can you find the red apple?', 'קוראים הוראה באנגלית ובוחרים את התמונה המתאימה. כך מתרגלים צבעים, פירות והבנת הנקרא יחד.', '#e5efff', '#2249a0'],
  ['מדעים', '🌱', 'חוקרים בטבע', 'מה צריך זרע כדי לנבוט?', 'צופים בסרטון קצר, מעלים השערה ועונים על חידון. אחר כך בודקים בכיתה מה קורה לזרעים עם מים ובלעדיהם.', '#d7f7eb', '#106350'],
  ['עברית ויצירה', '🎙️', 'סיפור בקול שלי', 'איך הייתם מסיימים את הסיפור?', 'קוראים קטע קצר, ממציאים סוף חדש ומקליטים אותו בקול. גם מי שבדרך כלל שותק בכיתה מקבל הזדמנות לספר.', '#f2e7ff', '#663997'],
  ['פינת הספורט', '🏃', 'דקה של תנועה', 'תצליחו לחזור על הרצף בלי להתבלבל?', 'מתחילים בשתי מחיאות כפיים, מוסיפים שלושה צעדים במקום ומסיימים בהרמת ידיים. בכל סיבוב תלמיד אחר מוסיף תנועה וכל הכיתה חוזרת על הרצף יחד.', '#ffeadf', '#923310']
]
function LearningShowcase() {
  const [active, choose] = useState(0)
  const [subject,icon,name,question,body,bg,ink] = lessonIdeas[active]
  return <section id="learning" className="l-sec tk-learn">
    <style>{`
      .landing .hero.hero2{background:radial-gradient(ellipse at 19% 54%,#cdefff 0%,transparent 46%),linear-gradient(120deg,#f0f5ff,#fff 76%);border-radius:0 0 42px 42px}
      .landing .hero.hero2 h1{color:#15274e;font-weight:900;letter-spacing:-.03em}
      .landing .hero-pts a{color:#136650;text-decoration:underline}
      .tk-learn{scroll-margin-top:90px;color:#15274e}
      .tk-options{display:flex;justify-content:center;flex-wrap:wrap;gap:10px;margin:24px auto}
      .tk-options button{background:white;font:inherit;font-weight:700;cursor:pointer;color:#213560;border:1px solid #ced9ee;border-radius:32px;padding:12px 20px}
      .tk-options button[aria-pressed=true]{background:#172d57;color:white;border-color:#172d57}
      .tk-idea{max-width:980px;margin:auto;display:grid;grid-template-columns:2fr 3fr;align-items:center;text-align:right;border-radius:28px;padding:clamp(18px,4vw,50px);gap:32px}
      .tk-prompt{background:white;border-radius:20px;box-shadow:0 12px 28px #15274e14;text-align:center;padding:26px 16px;font-size:1.25rem;line-height:1.4;transform:rotate(-2deg)}
      .tk-prompt span{display:block;font-size:4rem;margin-bottom:12px}
      .tk-idea h3{font-size:clamp(25px,3vw,36px);margin:6px 0}
      .tk-idea p{font-size:1.14rem;line-height:1.65;color:#172d49;margin:8px 0 18px}
      .tk-idea a{font-weight:bold;color:inherit;text-decoration:underline;text-underline-offset:4px}
      @media(max-width:680px){.tk-idea{grid-template-columns:1fr;gap:20px}.tk-options{display:grid;grid-template-columns:1fr 1fr}.tk-options button{padding:11px 4px}.tk-options button:last-child:nth-child(odd){grid-column:1/-1}.tk-prompt{padding:16px}.tk-prompt span{font-size:3rem}}
    `}</style>
    <h2>מה לומדים היום?</h2>
    <p className="l-sub">בחרו פעילות וגלו איך משלבים בשיעור משחק, יצירה ותנועה בפינת הספורט. המורים יכולים לשלב גם תכנות, גאוגרפיה, פעילויות רגיעה ויצירות של תלמידים בעזרת AI.</p>
    <div className="tk-options" role="group" aria-label="דוגמאות לפעילויות">{lessonIdeas.map(([label],i)=><button key={label} type="button" aria-pressed={i===active} onClick={()=>choose(i)}>{label}</button>)}</div>
    <div className="tk-idea" style={{background:bg,color:ink}} aria-live="polite">
      <div className="tk-prompt"><span aria-hidden="true">{icon}</span><b dir="auto">{question}</b></div>
      <div><strong>רעיון לפעילות • {subject}</strong><h3>{name}</h3><p>{body}</p><a href="#teachers">איך המורה מפעיל את כל הכיתה? ←</a></div>
    </div>
  </section>
}
