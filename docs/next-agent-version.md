# תוכנית לגרסה הבאה של אפליקציית הטאבלט (אחרי v100)

הסוכן מוקפא על v100 עד ש-Google תאשר את בקשת Play Protect. אין לבנות או לשלוח גרסה חדשה לפני כן.
כל הסעיפים כאן מוכנים לביצוע ב-android/ ברגע שברוך מאשר.

## 1. שליטה מרחוק: נגיעות וגלילות לא מתבצעות

**מה ראינו (14.12.2026, בדיקה 1, Tab 70 WiFi):**
- התמונה מגיעה, והכפתורים בית/חזרה/אפליקציות פתוחות עובדים (performGlobalAction).
- נגיעות וגלילות מהעכבר מגיעות לשרת והטאבלט קולט אותן (remote_events נמחקות ב-device_remote), אבל לא קורה כלום במסך.
- כלומר dispatchGesture ב-Remote.kt נכשל או מבוטל בשקט: הוא נקרא מה-thread "tk-remote" עם callback=null, כך שאין שום דיווח.

**תיקון מתוכנן ב-Remote.handle:**
1. להריץ את dispatchGesture על ה-main thread (mainHandler.post) עם GestureResultCallback.
2. לדווח לשרת תוצאה לכל אירוע (completed / cancelled / returned false) דרך p_status של device_remote או site_errors, כדי שהפאנל יראה אם הנגיעה בוצעה.
3. גיבוי אם המחווה בוטלה:
   - נגיעה: למצוא את הצומת הלחיץ בנקודה (rootInActiveWindow + getBoundsInScreen, גם בחלונות getWindows()) ולבצע ACTION_CLICK / ACTION_LONG_CLICK.
   - גלילה: למצוא את הצומת הנגלל בנקודה ולבצע ACTION_SCROLL_FORWARD / ACTION_SCROLL_BACKWARD לפי כיוון ההחלקה.
4. לבדוק שקואורדינטות לפי גודל המסך האמיתי (getRealMetrics) ולא רק לפי גודל צילום המסך.
5. לוג "remote: gesture ok/cancelled" ביומן הטאבלט.

הפאנל כבר מוכן: לחיצה = נגיעה, לחיצה ארוכה, גרירה = החלקה, גלגלת = גלילה (commit 1a8784f).

## 2. לחצן שמע צף בצד ימין

- כפתור צף קטן בקצה הימני של המסך (TYPE_ACCESSIBILITY_OVERLAY מהשירות הקיים, כמו Overlay.kt).
- לחיצה פותחת פס קטן: הגברה, החלשה והשתקה (AudioManager STREAM_MUSIC).
- הגדרה בפרופיל: settings.volume_button (כן/לא) ו-settings.volume_button_pos (גובה במסך).
- מכבד lock_volume: אם עוצמה נעולה, הכפתור לא מופיע.
- צריך גם מתג בפאנל בהגדרות הפרופיל.

## 3. לוגו מובנה

- R.drawable.logo נמצא ב-res/drawable (mdpi) ולכן מוגדל ומוקטן באיכות נמוכה. להעביר ל-drawable-nodpi או לגודל הכותרת.
  (בינתיים השרת שולח logo-header.png למיתוגים בלי לוגו.)

## 4. מצב שינה: קוד כניסה בהתעוררות

**מה ראינו (14.12.2026, קבוצת בדיקה):**
- זמן כיבוי המסך של הקבוצה (screen_timeout_sec=300) מגיע לטאבלטים ומיושם (Policy.setScreenTimeout).
- Tab 70 ובדיקה 1 דיווחו מסך כבוי. "טאבלט 32 בית" (alps, בטעינה) דיווח מסך דולק.
- דברים שמחזיקים מסך דלוק ב-v100: התקנה מהחנות (PlayInstaller מחזיק wake lock עד 25 דקות, ומדליק מסך ישן כדי להתקין), וחלון שליטה מרחוק פתוח.
- Policy מבטל את מסך הנעילה של אנדרואיד (setKeyguardDisabled), ולכן אחרי שינה הטאבלט נפתח ישר בלי קוד.
- במסך "המכשיר סגור כרגע" יש כניסה בקוד מנהל רק בחמש נגיעות על הלוגו, בלי כפתור גלוי.

**תיקון מתוכנן:**
1. הגדרה לקבוצה: "קוד כניסה אחרי שינה" (settings.wake_code: כן/לא, הקוד = lock_code של הקבוצה, או exit_code של הפרופיל).
2. BroadcastReceiver ל-ACTION_SCREEN_ON / USER_PRESENT: אם ההגדרה פעילה והמסך היה כבוי יותר מ-X שניות, להציג את מסך נעילת הקוד הקיים (AppTimer.lockNow) מעל הכול.
3. במסך הסגור: כפתור גלוי "🔑 כניסה עם קוד" שפותח את askCode.
4. PlayInstaller: לא להדליק מסך ישן להתקנה מחוץ לחלון הלילה, ולשחרר את ה-wake lock מיד כשההתקנה נכשלת.
5. בפאנל: מתג בכרטיס הקבוצה ליד "😴 כיבוי מסך".
