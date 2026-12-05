# Tabletkeff

מערכת ניהול מכשירים (MDM) של רובוכיף לטאבלטים בבתי ספר.

- `android/` — אפליקציית הסוכן לטאבלט (Device Owner, Kotlin). נבנית אוטומטית ל-APK בכל דחיפה.
- `panel/` — פאנל הניהול (React + Supabase). מתפרסם אוטומטית ל-GitHub Pages.
- `supabase/migrations/` — מבנה מסד הנתונים.

## סודות שצריך להגדיר ב-GitHub (Settings → Secrets → Actions)
- `KEYSTORE_B64` — מפתח החתימה של האפליקציה (base64)
- `KEYSTORE_PASSWORD` — הסיסמה שלו
- `PUBLISH_TOKEN` — מאפשר לבנייה לעדכן את הטאבלטים על גרסה חדשה

**חשוב:** שמרו גיבוי של מפתח החתימה. בלעדיו אי אפשר לעדכן את האפליקציה במכשירים שכבר רשומים.
