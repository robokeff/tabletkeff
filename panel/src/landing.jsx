import React, { useEffect, useState } from 'react'
import { FloatingWidgets, InfoPage } from './widgets.jsx'
import { sb } from './supabase.js'
import { protectContent } from './nocopy.js'
import './landing.css'

// Landing page for schools (shown when not signed in). Short page; details open in accordions (<details>).
const SITE = 'https://robokeff.github.io/tabletkeff/'
const SHARE_TEXT = `📱 טאבלט כיף מבית רובוכיף | מאות משחקים ושיעורים מגן ועד ט׳, בטאבלט נעול ובטוח\n\nאזרחות, מדעים, מעבדות הדמיה, תכנות, חשיבה מתקדמת ועוד, והמורה שולט בכל הכיתה מהטלפון.\n\nהצצה ותיאום הדגמה 👇\n${SITE}`
const SHARE = `https://wa.me/?text=${encodeURIComponent(SHARE_TEXT)}`
const WA_ICON = <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.5.7 4.8 2 6.8L3.2 29l6.8-2.1c1.9 1.1 4 1.6 6.1 1.6 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23.1c-1.9 0-3.8-.5-5.4-1.5l-.4-.2-4 1.2 1.3-3.9-.3-.4c-1.1-1.7-1.7-3.6-1.7-5.6C5.5 10 10.2 5.3 16 5.3s10.5 4.7 10.5 10.4S21.8 26.1 16 26.1zm5.8-7.8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.4c.2.2 2.4 3.6 5.7 5 .8.3 1.4.5 1.9.7.8.2 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z" /></svg>
const PHONE = '054-9985605'
const TEL = `tel:${PHONE.replace(/-/g, '')}`
const waMsg = t => 'https://wa.me/972549985605?text=' + encodeURIComponent(t)
const DEMO = waMsg('שלום, אשמח לתאם הדגמה של טאבלט כיף לבית הספר שלנו')
const IMM = 'https://robokeff-immersive.robokeff.workers.dev/'
const VR = 'https://robokeff.github.io/robokeff-vr/'
const DRONES = 'https://robokif-drone-academy.robokeff.chatgpt.site/'
const LABS = '/tabletkeff/labs/index.html'
const CODEKEFF = 'https://robocode-academy-robokif.robokeff.chatgpt.site/'
const VR_IMG = 'https://robokeff.github.io/robokeff-vr/assets/vrkeff-tour.jpg'

// What's new (December 2026). Each fact checked against the content library / repo on 18.12.2026.
const NEWS = [
  ['🏛️', 'אזרחות בכיף', 'א׳–ט׳', '18 שיעורים ו-36 משחקים, ומערך שיעור מפורט למורה בכל שכבה.', '#2f6fd6'],
  ['🔬', 'מעבדות הדמיה', 'מגן ועד חטיבה', 'מעגל חשמלי, טור ומקביל, חוק אוהם, מנוף, גלגלי שיניים ורחפן, עם הסבר קולי.', '#0f8f7a'],
  ['🎓', 'חטיבת ביניים', 'ז׳–ט׳', 'מתמטיקה, עברית, אנגלית, מדעים ותכנות: יותר מ-170 משחקים חדשים.', '#7a4fd6'],
  ['🧠', 'חשיבה מתקדמת', 'מכיתה ג׳', '12 משחקי חשיבה במילים, מספרים וצורות, ומבחן דמה.', '#d85984'],
  ['🏆', 'תחרות השבוע', 'לכל השכבות', 'תלמידים מתחרים, וכל תוצאה מופיעה עם שם בית הספר.', '#e08a00'],
  ['🕒', 'שעונים בכיף', 'א׳–ו׳', '12 שיעורים ו-28 משחקי שעון, מהשעה העגולה ועד שעוני העולם.', '#3f8f2f'],
]

// Content areas by stage. Counts come from the area titles in the library.
const STAGES = [
  { id: 'el', name: 'יסודי', sub: 'גן–ו׳', items: [
    ['🧸', 'לומדים בכיף', 'גן–א׳', '12 משחקים: אותיות, מספרים, צבעים, צורות, עונות השנה וחגים.'],
    ['📖', 'שפה בכיף', 'א׳–ו׳', '43 משחקים: אותיות, חרוזים, אוצר מילים, דקדוק, ניבים והבנת הנקרא.'],
    ['🔢', 'חשבון בכיף', 'א׳–ו׳', '57 משחקים לפי כיתה, מחיבור ועד אחוזים, ועוד "סופר כיף" לקניות ועודף.'],
    ['🔤', 'אנגלית בכיף', 'יסודי', '32 משחקים: מילים ותמונות, בניית משפטים, זמנים ושאלות.'],
    ['🌱', 'מדעים', 'א׳–ו׳', '30 שיעורים ו-60 משחקים: חושים, צמחים, מגנטים, חשמל, גוף האדם וחלל.'],
    ['🕒', 'שעונים בכיף', 'א׳–ו׳', '12 שיעורים ו-28 משחקים לקריאת שעון ולחישובי זמן.'],
    ['🤖', 'רובוטיקה בכיף', 'יסודי', '18 משחקים במסלול אחד: מהפקודה הראשונה ועד לולאות, חיישנים ושערי לוגיקה.'],
  ] },
  { id: 'ms', name: 'חטיבת ביניים', sub: 'ז׳–ט׳', items: [
    ['📐', 'מתמטיקה ז׳–ט׳', 'חטיבה', '36 משחקים: אלגברה, משולשים, הסתברות, גרפים וכתיב מדעי.'],
    ['✍️', 'עברית ז׳–ט׳', 'חטיבה', '33 משחקים: שורשים ובניינים, תחביר, משלבים ובניית טיעון.'],
    ['🇬🇧', 'אנגלית ז׳–ט׳', 'חטיבה', '34 משחקים: אוצר מילים, זמנים, כתיבת מייל, חדר בריחה וג׳פרדי.'],
    ['⚗️', 'מדעים וטכנולוגיה', 'חטיבה', '36 משחקים: התא, מצבי צבירה, חומצות ובסיסים, תורשה, אור ותנועה.'],
    ['💻', 'תכנות ורובוטיקה', 'חטיבה', '32 משחקים במסלול אחד: משתנים, תנאים, לולאות, פונקציות, מיון ורקורסיה.'],
  ] },
  { id: 'all', name: 'לכל השכבות', sub: 'א׳–ט׳', items: [
    ['🏛️', 'אזרחות בכיף', 'א׳–ט׳', '18 שיעורים ו-36 משחקים: זכויות, דמוקרטיה, בחירות וסמלי המדינה. מערך שיעור למורה בכל שכבה.'],
    ['🧠', 'חשיבה מתקדמת', 'מכיתה ג׳', '12 משחקים ומבחן דמה: מילים, מספרים, צורות והוראות.'],
    ['🔬', 'מעבדות רובוכיף', 'גן–ט׳', 'הדמיות מדע שמפעילים באצבע: חשמל, מכונות פשוטות ורחפן.'],
    ['🧩', 'קוד כיף', 'לתלמידים ולמורים', 'אתר התכנות של רובוכיף: תכנות בבלוקים בעברית, מעבדת AI, ציורי לד, מנגינות, חיישנים ואתגרים.'],
    ['♟️', 'משחקי חשיבה', 'לכל הגילים', '17 משחקים: שחמט, דמקה, סודוקו, טנגרם, מגדלי האנוי ועוד.'],
    ['🏆', 'תחרות השבוע', 'לכל הגילים', 'אתגר שבועי, עם טבלת תוצאות ושם בית הספר.'],
    ['🏃', 'עולם הספורט', 'לכל הגילים', 'משחקי תנועה לשבירת שגרה בכיתה.'],
    ['🧘', 'פינת רגיעה', 'לכל הגילים', 'נשימה מונחית, אקווריום חי, קיר מוזיקלי, ציור בחול ועוד.'],
    ['🎬', 'ערוץ סרטונים סגור', 'לכל הגילים', 'רק סרטונים שאישרתם, בנגן שלא יוצא ליוטיוב.'],
  ] },
]

const LAB_LIST = [
  ['simple-circuit', 'מעגל חשמלי', 'מדליקים נורה, מאוורר ו-LED'],
  ['series-parallel', 'טור ומקביל', 'מה קורה כשנורה אחת נשרפת?'],
  ['ohms-law', 'חוק אוהם', 'מתח, זרם והתנגדות בגרף'],
  ['lever', 'מנוף ואיזון', 'משקל ונקודת משען, בדו־ממד ובתלת־ממד'],
  ['gears', 'גלגלי שיניים', 'יחס העברה וכיוון סיבוב'],
  ['drone', 'הכירו את הרחפן', 'חלקים, המראה, ריחוף וטיסה לצדדים'],
]

const TEACH = [
  ['🎯', 'שידור לכל הכיתה', 'בוחרים אתר, משחק או חידון, וכל הטאבלטים נפתחים עליו לזמן שקבעתם.'],
  ['🌙', 'כיבוי מסכים בלחיצה', 'רגע של הקשבה: כל המסכים כבים, ונדלקים שוב בלחיצה.'],
  ['⏰', 'לו"ז חכם', 'פעיל בשיעורים ונעול בהפסקות, או להפך, עם תבניות מוכנות.'],
  ['🔗', 'קישורים של הכיתה', 'המורה מוסיף קישור לשיעור, והוא מופיע מיד במסך הבית.'],
  ['📝', 'מערכי שיעור מוכנים', 'באזרחות יש מערך שיעור לכל שכבה, ובמדעים ובשעונים שיעורים מוכנים.'],
  ['💬', 'הודעה לכל המסכים', 'הודעה שקופצת בכל הטאבלטים, וצלצול לאיתור טאבלט שנשכח.'],
]

const SCREENS = [
  ['📱', 'בטאבלט', 'כל התכנים במסך הבית, לפי כיתה ובית ספר.', null],
  ['🖼️', 'בחדר האימרסיבי', 'אותם משחקים על שלושה קירות, לכל הכיתה יחד.', IMM],
  ['🥽', 'ב-VR כיף', 'עולמות לימוד במשקפות, והספרייה גם בטאבלט בתלת־ממד.', VR],
  ['🚁', 'בבית הספר לרחפנים', 'קורס רחפנים לתלמידים, וקישור אליו מהטאבלט.', DRONES],
]

const FAQ = [
  ['אילו תכנים יש בטאבלט?', 'כמעט 500 משחקים ועשרות שיעורים שפיתחנו ברובוכיף, מגן ועד ט׳: שפה, חשבון, אנגלית, מדעים, אזרחות, שעונים, תכנות, חשיבה מתקדמת, מעבדות הדמיה ופינת רגיעה. בנוסף יש יותר מאלף אתרים לימודיים וערוץ סרטונים סגור.'],
  ['זה מתאים גם לחטיבת ביניים?', 'כן. יש אזורים נפרדים לכיתות ז׳–ט׳ במתמטיקה, עברית, אנגלית, מדעים ותכנות, יותר מ-170 משחקים, וגם אזרחות, חשיבה מתקדמת ומעבדות.'],
  ['ילדים יכולים לצאת מהמערכת?', 'לא. הטאבלט נעול למסך הבית שבחרתם, ההגדרות חסומות, והיציאה רק עם קוד מנהל.'],
  ['איך חוסמים תוכן לא ראוי?', 'זה מופעל כברירת מחדל: סינון משפחתי בכל הטאבלט, חיפוש בטוח, יוטיוב מוגבל וחסימת רשתות חברתיות.'],
  ['המורים צריכים להתקין משהו?', 'לא. כל מורה מקבל קישור אישי שנפתח בטלפון, בלי התקנה ובלי סיסמה.'],
  ['אילו טאבלטים נתמכים?', 'טאבלטי אנדרואיד מגרסה 11 ומעלה: סמסונג, Blackview, לנובו ועוד. אייפד אינו נתמך כרגע.'],
  ['מה קורה בלי אינטרנט?', 'הטאבלט נשאר נעול ועובד עם מה שכבר מותקן, ומתעדכן לבד כשהרשת חוזרת.'],
  ['התכנים מתעדכנים?', 'כן. אנחנו מוסיפים משחקים ושיעורים כל הזמן, והם מגיעים לטאבלטים בלי לגעת בהם.'],
  ['איך מקבלים הצעת מחיר?', 'שולחים הודעה בוואטסאפ או ממלאים את הטופס בסוף הדף, ונחזור אליכם.'],
]

// Management and safety capabilities, grouped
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

function Check({ v }) {
  if (v === true) return <span className="ck yes">✓</span>
  if (v === false) return <span className="ck no">—</span>
  return <span className="ck part">{v}</span>
}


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

function TabletMock() {
  const tiles = [['🏛️', 'אזרחות', '#2f6fd6'], ['🔬', 'מעבדות', '#0f8f7a'], ['🔢', 'חשבון', '#5ab9e9'], ['📖', 'שפה', '#d85984'], ['🤖', 'רובוטיקה', '#8eb946'], ['🧠', 'חשיבה', '#7a4fd6'], ['🔤', 'אנגלית', '#f2b945'], ['🧘', 'רגיעה', '#3fb59a']]
  return (
    <div className="tab-mock lp-mock" aria-hidden="true">
      <div className="tm-screen">
        <div className="tm-head"><img src="/tabletkeff/logo.png" alt="" /><span>בית ספר הדוגמה</span><span className="tm-clock">08:15 · ☀️ 24°</span></div>
        <div className="tm-greet">בוקר טוב! 👋</div>
        <div className="tm-grid solid">{tiles.map(([i, t, c]) => (
          <div key={t} className="tm-tile" style={{ '--c': c }}><span>{i}</span><b>{t}</b></div>))}</div>
      </div>
    </div>
  )
}

/** One accordion row: native <details>, so it works with keyboard, screen readers and without JS. */
function Acc({ icon, title, tag, children, open, id, color }) {
  return <details className="lp-acc" open={open} id={id} style={color ? { '--c': color } : undefined}>
    <summary>{icon && <span className="lp-acc-ic" aria-hidden="true">{icon}</span>}<span className="lp-acc-t"><b>{title}</b>{tag && <small>{tag}</small>}</span><i aria-hidden="true" /></summary>
    <div className="lp-acc-body">{children}</div>
  </details>
}

// Designed window that links to the sister landing page (VR כיף). Same design on both sites.
function Sister({ onClose }) {
  useEffect(() => {
    const prev = document.activeElement
    const k = e => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    document.querySelector('.sis .sis-go')?.focus()
    return () => { removeEventListener('keydown', k); prev?.focus?.() }
  }, [])
  return <div className="sis-bg" onClick={e => e.target === e.currentTarget && onClose()}>
    <div className="sis" role="dialog" aria-modal="true" aria-labelledby="sis-h">
      <button className="sis-x" aria-label="סגירה" onClick={onClose}>✕</button>
      <div className="sis-top"><small>עוד מבית רובוכיף</small><h3 id="sis-h">VR כיף: עולמות לימוד במשקפות</h3><p>אותם תכנים של רובוכיף, גם במשקפות VR של בית הספר.</p>
        <img src={VR_IMG} alt="סיור בעולם לימוד של VR כיף" loading="lazy" /></div>
      <ul><li><span>🥽</span>עולמות לימוד שנכנסים אליהם במשקפת</li><li><span>👩‍🏫</span>המורה שולח עולם לכל המשקפות ורואה מה הן רואות</li><li><span>🏫</span>בית הספר בוחר אילו תכנים פתוחים</li></ul>
      <div className="sis-act"><a className="sis-go" href={VR} target="_blank" rel="noopener">לדף של VR כיף ←</a><button className="sis-stay" onClick={onClose}>להישאר כאן</button></div>
    </div>
  </div>
}

export default function Landing({ loginForm }) {
  const [showLogin, setShowLogin] = useState(false)
  const [page, setPage] = useState(null)
  const [menu, setMenu] = useState(false)
  const [zoom, setZoom] = useState(null)
  const [sis, setSis] = useState(false)
  const [stage, setStage] = useState('el')
  const [f, setF] = useState({ name: '', org: '', count: '', note: '' })
  const [st, setSt] = useState({ links: 1000, schools: 45, videos: 1100 })
  useEffect(() => protectContent(), [])
  useEffect(() => { sb.rpc('public_stats').then(({ data }) => data && typeof data === 'object' && setSt(s => ({ ...s, ...data }))) }, [])

  // scroll progress, back-to-top, active menu item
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
  // old links (#safety, #videos, #gallery…) still land in the right place and open the row
  useEffect(() => {
    const go = () => {
      const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (el?.tagName === 'DETAILS') { el.open = true; setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }
    }
    go(); addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  useEffect(() => {
    const els = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return }
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.1 })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [])

  const nav = [['#new', 'מה חדש'], ['#content', 'תכנים'], ['#teachers', 'למורים'], ['#features', 'ניהול ובטיחות'], ['#faq', 'שאלות'], ['#contact', 'צרו קשר']]
  const send = e => {
    e.preventDefault()
    const t = `היי, אשמח לשמוע על טאבלט כיף\nשם: ${f.name}\nמוסד: ${f.org}\nמספר טאבלטים: ${f.count}${f.note ? `\nהערה: ${f.note}` : ''}`
    window.open(waMsg(t), '_blank')
  }
  const cur = STAGES.find(s => s.id === stage)
  const n = v => Number(v || 0).toLocaleString('en-US')

  return (
    <div className="landing lp">
      <div className="l-prog" style={{ transform: `scaleX(${prog})` }} />
      <header className="l-top">
        <a href="#top"><img src="/tabletkeff/logo.png" alt="טאבלט כיף" /></a>
        <nav className={menu ? 'open' : ''} onClick={() => setMenu(false)}>
          {nav.map(([h, t]) => <a key={h} href={h} className={active === h.slice(1) ? 'on' : ''}>{t}</a>)}
          <a href="#/teacher" className="l-teacher">👩‍🏫 כניסת מורים</a>
          <button onClick={() => setShowLogin(true)}>כניסת מנהל</button>
        </nav>
        <button className="sis-btn" type="button" aria-haspopup="dialog" onClick={() => setSis(true)}>🥽 <span className="full">גם VR כיף</span><span className="short">VR</span></button>
        <a className="l-share" href={SHARE} target="_blank" rel="noopener" aria-label="שתפו את הדף לחבר בוואטסאפ" title="שתפו את הדף לחבר בוואטסאפ">{WA_ICON}<span className="full">שתפו לחבר בוואטסאפ</span><span className="short">שתפו</span></a>
        <a className="lp-top-wa" href={DEMO} target="_blank" rel="noopener">💬 הדגמה</a>
        <button className="l-burger" aria-label="תפריט" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? '✕' : '☰'}</button>
      </header>

      {/* 1. Hero */}
      <section id="top" className="lp-hero">
        <div className="lp-hero-t">
          <span className="lp-badge">טאבלט כיף מבית רובוכיף · לבתי ספר</span>
          <h1>פינת טאבלטים שמלמדת.<br /><span>מגן ועד ט׳, בשליטה של המורה.</span></h1>
          <p>כמעט 500 משחקים ושיעורים שפיתחנו בכל המקצועות, מעבדות הדמיה ותחרות שבועית, בטאבלט נעול ובטוח שמנוהל מרחוק.</p>
          <div className="lp-btns">
            <a className="btn pink" href={DEMO} target="_blank" rel="noopener">💬 תיאום הדגמה בוואטסאפ</a>
            <a className="btn ghost" href="#content">לתכנים ↓</a>
          </div>
          <ul className="lp-chips"><li>✓ לפי כיתה ומקצוע</li><li>✓ נעול ומסונן</li><li>✓ התקנה וליווי בישראל</li></ul>
        </div>
        <TabletMock />
      </section>

      <section className="lp-stats" aria-label="במספרים">
        <div><b>~500</b>משחקים ושיעורים שלנו</div>
        <div><b>{n(st.links)}+</b>אתרים לימודיים</div>
        <div><b>{n(st.videos)}</b>סרטונים מאושרים</div>
        <div><b>{n(st.schools)}</b>בתי ספר ומוסדות</div>
      </section>

      {/* 2. What's new */}
      <section id="new" className="lp-sec reveal">
        <h2>✨ מה חדש בטאבלט כיף</h2>
        <p className="lp-sub">עדכוני דצמבר 2026, שנכנסים עכשיו לכל הטאבלטים.</p>
        <div className="lp-news">{NEWS.map(([i, t, g, d, c]) => (
          <a key={t} className="lp-new" href="#content" style={{ '--c': c }} onClick={() => setStage(t === 'חטיבת ביניים' ? 'ms' : t === 'שעונים בכיף' ? 'el' : 'all')}>
            <span className="lp-new-ic" aria-hidden="true">{i}</span>
            <span className="lp-new-tx"><b>{t}</b><small>{g}</small><span>{d}</span></span>
          </a>))}</div>
      </section>

      {/* 3. Content by stage */}
      <section id="content" className="lp-sec alt reveal">
        <h2>📚 מה יש בטאבלט?</h2>
        <p className="lp-sub">בחרו שכבה ופתחו תחום כדי לראות מה לומדים בו</p>
        <div className="lp-seg" role="tablist" aria-label="שכבת גיל">{STAGES.map(s => (
          <button key={s.id} role="tab" aria-selected={stage === s.id} className={stage === s.id ? 'on' : ''} onClick={() => setStage(s.id)}>{s.name}<small>{s.sub}</small></button>))}</div>
        <div className="lp-accs" key={stage} role="tabpanel">{cur.items.map(([i, t, g, d], k) => (
          <Acc key={t} icon={i} title={t} tag={g} open={k === 0} id={t === 'ערוץ סרטונים סגור' ? 'videos' : undefined}>
            <p>{d}</p>
            {t === 'קוד כיף' && <a className="lp-link" href={CODEKEFF} target="_blank" rel="noopener">לאתר קוד כיף ↗</a>}
            {t === 'מעבדות רובוכיף' && <a className="lp-link" href={LABS} target="_blank" rel="noopener">לגלריית המעבדות ↗</a>}
            {t === 'ערוץ סרטונים סגור' && <a className="lp-link" href="/tabletkeff/videos.html" target="_blank" rel="noopener">לצפייה בערוץ ↗</a>}
          </Acc>))}</div>
        <p className="lp-note">ועוד: {n(st.links)} אתרים לימודיים מאושרים לפי תחום וכיתה, ואפליקציות חינמיות מהחנות שמותקנות לבד.</p>
      </section>

      {/* 4. Labs */}
      <section id="labs" className="lp-sec reveal">
        <h2>🔬 מעבדות רובוכיף</h2>
        <p className="lp-sub">הדמיות מדע שמפעילים באצבע, עם משימות, חידון והסבר קולי. מתאימות ליסודי ולחטיבה.</p>
        <div className="lp-labs">{LAB_LIST.map(([s, t, d]) => (
          <a key={s} className="lp-lab" href={`/tabletkeff/labs/${s}.html`} target="_blank" rel="noopener">
            <img src={`/tabletkeff/labs/${s}.svg`} alt="" loading="lazy" /><b>{t}</b><small>{d}</small></a>))}</div>
        <div className="lp-center"><a className="btn ghost" href={LABS} target="_blank" rel="noopener">לכל המעבדות ↗</a></div>
      </section>

      {/* 5. Teachers */}
      <section id="teachers" className="lp-sec alt reveal">
        <h2>👩‍🏫 המורה שולט בכיתה מהטלפון</h2>
        <p className="lp-sub">קישור אישי לכל מורה, בלי התקנה ובלי סיסמה</p>
        <div className="lp-teach">{TEACH.map(([i, t, d]) => (
          <div key={t} className="lp-t"><span aria-hidden="true">{i}</span><div><b>{t}</b><small>{d}</small></div></div>))}</div>
      </section>

      {/* 6. Same content on every screen */}
      <section id="screens" className="lp-sec reveal">
        <h2>🌐 אותו תוכן, בכל מסך</h2>
        <p className="lp-sub">טאבלט כיף מחובר לשאר הפתרונות של רובוכיף</p>
        <div className="lp-screens">{SCREENS.map(([i, t, d, u]) => {
          const inner = <><span aria-hidden="true">{i}</span><b>{t}</b><small>{d}</small>{u && <em>לפרטים ↗</em>}</>
          return u ? <a key={t} className="lp-scr" href={u} target="_blank" rel="noopener">{inner}</a> : <div key={t} className="lp-scr">{inner}</div>
        })}</div>
        <button className="sis-card" type="button" aria-haspopup="dialog" onClick={() => setSis(true)}>
          <img src={VR_IMG} alt="" loading="lazy" />
          <span><b>🥽 גם VR כיף מבית רובוכיף</b><small>עולמות לימוד במשקפות VR, שהמורה שולח לכל הכיתה בלחיצה.</small></span><i>לפרטים ←</i>
        </button>
      </section>

      {/* 7. Watch + gallery */}
      <section id="watch" className="lp-sec alt reveal">
        <h2>🎬 ככה זה נראה</h2>
        <div className="lp-watch">
          <div className="yt"><video src="/tabletkeff/media/promo.mp4" poster="/tabletkeff/media/promo.jpg" controls playsInline preload="none" /></div>
          <div id="gallery" className="lp-shots" aria-label="צילומי מסך מהמערכת">{SHOTS.map(([file, t, d, pos]) => (
            <button key={file} className="lp-shot" onClick={() => setZoom(file)}>
              <img src={`/tabletkeff/media/${file}`} alt={t} loading="lazy" style={pos ? { objectPosition: pos } : undefined} />
              <span><b>{t}</b><small>{d}</small></span></button>))}</div>
        </div>
        <Acc icon="▶" title="עוד סרטונים" tag="2 סרטונים קצרים">
          <div className="lp-yts"><YT id="C810XjFSjeQ" title="טאבלט כיף – סרטון קצר" tall /><YT id="b-t_-cTcyo4" title="טאבלט כיף – עמדות טאבלטים" /></div>
        </Acc>
        {zoom && <div className="gal-zoom" onClick={() => setZoom(null)}><img src={`/tabletkeff/media/${zoom}`} alt="" /><span>✕</span></div>}
      </section>

      {/* 8. Management & safety: all in accordions */}
      <section id="features" className="lp-sec reveal">
        <h2>🛡️ ניהול ובטיחות</h2>
        <p className="lp-sub">הטאבלט נעול, מסונן ומנוהל מרחוק. פתחו תחום לכל הפרטים.</p>
        <div className="lp-accs">{CATS.map(c => (
          <Acc key={c.id} id={c.id === 'safe' ? 'safety' : undefined} icon={c.icon} title={c.name} tag={`${c.items.length} יכולות`} color={c.color}>
            <ul className="lp-list">{c.items.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ul>
          </Acc>))}
          <Acc icon="⚖️" title="למה טאבלט כיף ולא מערכת ניהול כללית?" tag="השוואה">
            <div className="cmp-wrap"><table className="cmp">
              <thead><tr><th></th><th className="us">טאבלט כיף</th><th>מערכת כללית</th></tr></thead>
              <tbody>{COMPARE.map(([t, a, b]) => <tr key={t}><td>{t}</td><td className="us"><Check v={a} /></td><td><Check v={b} /></td></tr>)}</tbody>
            </table></div>
          </Acc>
        </div>
      </section>

      {/* 9. How it works */}
      <section id="how" className="lp-sec alt reveal">
        <h2>איך מתחילים?</h2>
        <ol className="lp-steps">{STEPS.map(([i, t, d], k) => (
          <li key={k}><span className="lp-step-n">{k + 1}</span><span aria-hidden="true" className="lp-step-i">{i}</span><b>{t}</b><small>{d}</small></li>))}</ol>
        <p className="lp-note">מתאים לבתי ספר, ספריות, מתנ"סים, מוזיאונים וחדרי המתנה.</p>
      </section>

      {/* 10. FAQ */}
      <section id="faq" className="lp-sec reveal">
        <h2>שאלות נפוצות</h2>
        <div className="lp-accs">{FAQ.map(([q, a], k) => <Acc key={q} title={q} open={k === 0}><p>{a}</p></Acc>)}</div>
      </section>

      {/* 11. Contact */}
      <section id="contact" className="l-sec cta reveal">
        <h2>רוצים פינת טאבלט כיף בבית הספר?</h2>
        <p>השאירו פרטים, וההודעה תגיע אלינו בוואטסאפ.</p>
        <form className="l-form" onSubmit={send}>
          <input required placeholder="שם מלא" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
          <input required placeholder="בית ספר / מוסד" autoComplete="organization" value={f.org} onChange={e => setF({ ...f, org: e.target.value })} />
          <input placeholder="כמה טאבלטים?" inputMode="numeric" value={f.count} onChange={e => setF({ ...f, count: e.target.value })} />
          <input placeholder="הערה (לא חובה)" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
          <button className="btn pink big" type="submit">💬 שליחה בוואטסאפ</button>
        </form>
        <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}><a className="btn ghost" href={TEL}>📞 {PHONE}</a>
          <a className="btn ghost" href={SHARE} target="_blank" rel="noopener">📤 שיתוף הדף</a></div>
      </section>

      <footer className="l-foot">© רובוכיף · טאבלט כיף ·
        <a href="#" onClick={e => { e.preventDefault(); setPage('terms') }}>תקנון</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('privacy') }}>מדיניות פרטיות</a>·
        <a href="#" onClick={e => { e.preventDefault(); setPage('a11y') }}>הצהרת נגישות</a>·
        <a href={TEL}>📞 {PHONE}</a>·
        <a href="https://robokeff.co.il" target="_blank" rel="noopener">robokeff.co.il</a></footer>
      <div className="m-cta"><a href={DEMO} target="_blank" rel="noopener">💬 וואטסאפ</a><a href={TEL}>📞 התקשרו</a><a href="#contact">✉️ השאירו פרטים</a></div>
      {prog > 0.08 && <button className="to-top" aria-label="חזרה למעלה" onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}>↑</button>}
      <FloatingWidgets onOpenPage={setPage} />
      {page && <InfoPage page={page} onClose={() => setPage(null)} />}
      {showLogin && <div className="modal-bg" onClick={() => setShowLogin(false)}><div onClick={e => e.stopPropagation()}>{loginForm}</div></div>}
      {sis && <Sister onClose={() => setSis(false)} />}
    </div>
  )
}
