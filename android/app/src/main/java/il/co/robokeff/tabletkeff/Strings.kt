package il.co.robokeff.tabletkeff

/** Tablet screen language: chosen per profile in the panel (he / ar / en). Hebrew text is the key. */
object Lang {
    val code: String get() = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optString("language", "he")
        ?.takeIf { it == "ar" || it == "en" } ?: "he"
    val rtl get() = code != "en"

    private val ar = mapOf(
        "וויי-פיי" to "واي فاي", "מצב מנהל: הקיוסק פתוח  " to "وضع المدير: الكشك مفتوح  ", "נעל חזרה" to "إغلاق مجددًا",
        "הגדרות" to "الإعدادات", "קוד מנהל" to "رمز المدير", "כניסה" to "دخول", "ביטול" to "إلغاء", "קוד שגוי" to "رمز خاطئ",
        "הודעה" to "رسالة", "הבנתי" to "فهمت", "המכשיר עוד לא רשום" to "الجهاز غير مسجّل بعد", "קוד רישום" to "رمز التسجيل",
        "רישום" to "تسجيل", "נרשם…" to "جارٍ التسجيل…", "מתחבר לשרת…" to "جارٍ الاتصال بالخادم…",
        "ממתין לשיוך בפאנל הניהול" to "بانتظار الربط في لوحة الإدارة", "אין עדיין תכנים בפרופיל" to "لا يوجد محتوى بعد",
        "שגיאה: " to "خطأ: ", "המכשיר סגור כרגע" to "الجهاز مغلق حاليًا", "ייפתח היום ב-" to "يفتح اليوم الساعة ",
        "ייפתח ביום " to "يفتح يوم ", " ב-" to " الساعة ", "האפליקציה לא מותקנת" to "التطبيق غير مثبّت",
        "🏠 בית" to "🏠 الرئيسية", "→ חזרה" to "→ رجوع", "האתר הזה חסום" to "هذا الموقع محظور", "הורדות חסומות" to "التنزيلات محظورة",
        "חיבור לוויי-פיי" to "الاتصال بالواي فاي", "🔄 סריקה מחדש" to "🔄 إعادة البحث", "לא מחובר" to "غير متصل",
        "מחובר ל: " to "متصل بـ: ", "סיסמה" to "كلمة المرور", "התחבר" to "اتصال", "החיבור נכשל" to "فشل الاتصال", "מתחבר ל-" to "جارٍ الاتصال بـ ",
        "ראשון" to "الأحد", "שני" to "الاثنين", "שלישי" to "الثلاثاء", "רביעי" to "الأربعاء", "חמישי" to "الخميس", "שישי" to "الجمعة", "שבת" to "السبت",
    )
    private val en = mapOf(
        "וויי-פיי" to "Wi-Fi", "מצב מנהל: הקיוסק פתוח  " to "Admin mode: kiosk unlocked  ", "נעל חזרה" to "Lock again",
        "הגדרות" to "Settings", "קוד מנהל" to "Admin code", "כניסה" to "Enter", "ביטול" to "Cancel", "קוד שגוי" to "Wrong code",
        "הודעה" to "Message", "הבנתי" to "OK", "המכשיר עוד לא רשום" to "This device is not enrolled yet", "קוד רישום" to "Enrollment code",
        "רישום" to "Enroll", "נרשם…" to "Enrolling…", "מתחבר לשרת…" to "Connecting to server…",
        "ממתין לשיוך בפאנל הניהול" to "Waiting to be assigned in the admin panel", "אין עדיין תכנים בפרופיל" to "No content yet",
        "שגיאה: " to "Error: ", "המכשיר סגור כרגע" to "This device is closed now", "ייפתח היום ב-" to "Opens today at ",
        "ייפתח ביום " to "Opens on ", " ב-" to " at ", "האפליקציה לא מותקנת" to "App is not installed",
        "🏠 בית" to "🏠 Home", "→ חזרה" to "← Back", "האתר הזה חסום" to "This site is blocked", "הורדות חסומות" to "Downloads are blocked",
        "חיבור לוויי-פיי" to "Connect to Wi-Fi", "🔄 סריקה מחדש" to "🔄 Scan again", "לא מחובר" to "Not connected",
        "מחובר ל: " to "Connected to: ", "סיסמה" to "Password", "התחבר" to "Connect", "החיבור נכשל" to "Connection failed", "מתחבר ל-" to "Connecting to ",
        "ראשון" to "Sunday", "שני" to "Monday", "שלישי" to "Tuesday", "רביעי" to "Wednesday", "חמישי" to "Thursday", "שישי" to "Friday", "שבת" to "Saturday",
    )

    fun tr(he: String): String = when (code) { "ar" -> ar[he] ?: he; "en" -> en[he] ?: he; else -> he }
}

fun tr(he: String) = Lang.tr(he)

/** What students opened on the tablet, sent with the next sync (kept offline until then). */
object Usage {
    private const val MAX = 500
    fun add(kind: String, title: String, target: String) {
        runCatching {
            val arr = Prefs.usage
            arr.put(org.json.JSONObject().put("kind", kind).put("title", title).put("target", target)
                .put("at", java.time.Instant.now().toString()))
            while (arr.length() > MAX) arr.remove(0)
            Prefs.usage = arr
        }
    }
}
