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
