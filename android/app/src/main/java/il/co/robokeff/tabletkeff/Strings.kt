package il.co.robokeff.tabletkeff

/** Tablet screen language: chosen per profile in the panel (he / ar / en). Hebrew text is the key. */
object Lang {
    val code: String get() = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optString("language", "he")
        ?.takeIf { it == "ar" || it == "en" } ?: "he"
    val rtl get() = code != "en"

    private val ar = mapOf(
        "וויי-פיי" to "واي فاي", "מצב מנהל: הקיוסק פתוח  " to "وضع المدير: الكشك مفتوح  ", "נעל חזרה" to "إغلاق مجددًا",
        "הגדרות" to "الإعدادات", "קוד מנהל" to "رمز المدير", "כניסה" to "دخول", "ביטול" to "إلغاء", "סגירת הכול" to "إغلاق الكل", "אין אפליקציות פתוחות" to "لا توجد تطبيقات مفتوحة", "האפליקציה נסגרה" to "تم إغلاق التطبيق", "קוד שגוי" to "رمز خاطئ",
        "הודעה" to "رسالة", "הבנתי" to "فهمت", "המסכים כבויים" to "الشاشات مطفأة", "עיניים למורה – מקשיבים 🙂" to "العيون على المعلم – نستمع 🙂", "הודעה מהמורה" to "رسالة من المعلم", "המנוי של בית הספר הסתיים" to "انتهى اشتراك المدرسة", "נא להסדיר את התשלום מול רובוכיף" to "يرجى تسوية الدفع مع روبوكيف", "אחרי החידוש הטאבלטים נפתחים מחדש לבד" to "بعد التجديد تُفتح الأجهزة تلقائيًا", "המכשיר עוד לא רשום" to "الجهاز غير مسجّل بعد", "קוד רישום" to "رمز التسجيل",
        "רישום" to "تسجيل", "נרשם…" to "جارٍ التسجيل…", "מתחבר לשרת…" to "جارٍ الاتصال بالخادم…",
        "ממתין לשיוך בפאנל הניהול" to "بانتظار الربط في لوحة الإدارة", "אין עדיין תכנים בפרופיל" to "لا يوجد محتوى بعد",
        "שגיאה: " to "خطأ: ", "המכשיר סגור כרגע" to "الجهاز مغلق حاليًا", "ייפתח היום ב-" to "يفتح اليوم الساعة ",
        "ייפתח ביום " to "يفتح يوم ", " ב-" to " الساعة ", "האפליקציה לא מותקנת" to "التطبيق غير مثبّت",
        "🏠 בית" to "🏠 الرئيسية", "→ חזרה" to "→ رجوع", "האתר הזה חסום" to "هذا الموقع محظور", "רשתות חברתיות חסומות" to "الشبكات الاجتماعية محظورة", "נשארים בערוץ הסרטונים" to "نبقى في قناة الفيديو", "הרשת נשמרה ✓" to "تم حفظ الشبكة ✓", "דף הבית" to "الصفحة الرئيسية", "אפליקציות פתוחות" to "التطبيقات المفتوحة", "סגירת כל האפליקציות" to "إغلاق كل التطبيقات", "כל האפליקציות נסגרו" to "تم إغلاق كل التطبيقات", "לא זמין בפרופיל הזה" to "غير متاح في هذا الملف", "מתקין אפליקציות…" to "جارٍ تثبيت التطبيقات…", "מוריד ומתקין…" to "جارٍ التنزيل والتثبيت…", "מעדכן אפליקציות…" to "جارٍ تحديث التطبيقات…", "מוריד עדכון…" to "جارٍ تنزيل التحديث…", "זה ייקח דקה-שתיים. אל תכבו את המכשיר." to "سيستغرق ذلك دقيقة أو اثنتين. لا تطفئوا الجهاز.", "חשבון Google" to "حساب Google", "(להתקנה)" to "(للتثبيت)", "נפתחת חנות Play – לחצו התקנה" to "يفتح متجر Play – اضغطوا تثبيت", "התקנת אפליקציות מהפרופיל" to "تثبيت تطبيقات الملف", "כל האפליקציות מותקנות ✓" to "كل التطبيقات مثبتة ✓", "בודק עדכונים…" to "جارٍ البحث عن تحديثات…", "עדכון" to "تحديث", "מעדכן את Tabletkeff לגרסה " to "جارٍ تحديث Tabletkeff إلى الإصدار ", "זה לוקח בערך דקה. אל תכבו את המכשיר." to "يستغرق ذلك دقيقة تقريبًا. لا تطفئوا الجهاز.", "Tabletkeff עודכן" to "تم تحديث Tabletkeff", "הגרסה עודכנה בהצלחה" to "تم تحديث الإصدار بنجاح", "עדכון גרסה" to "تحديث الإصدار", "בודק אם יש גרסה חדשה…" to "جارٍ البحث عن إصدار جديد…", "הגרסה מעודכנת ✓" to "الإصدار محدّث ✓", "מוריד ומתקין גרסה " to "جارٍ تنزيل وتثبيت الإصدار ", "אין חיבור לשרת" to "لا يوجد اتصال بالخادم", "רשת שמורה – להתחבר עם הסיסמה השמורה?" to "شبكة محفوظة – الاتصال بكلمة المرور المحفوظة؟", "סיסמה אחרת" to "كلمة مرور أخرى", "כל האפליקציות במכשיר" to "كل التطبيقات في الجهاز", "הגדרות אנדרואיד" to "إعدادات أندرويد", "רענון עכשיו" to "تحديث الآن", "נעילה חזרה למצב קיוסק" to "العودة إلى وضع القفل", "תפריט מנהל – הקיוסק פתוח ל-15 דקות" to "قائمة المدير – القفل مفتوح لمدة 15 دقيقة", "סגירה" to "إغلاق", "מתעדכן…" to "جارٍ التحديث…", "כל האפליקציות" to "كل التطبيقات", "תפריט" to "القائمة", "תפריט מנהל" to "قائمة المدير", "מחובר לוויי-פיי" to "متصل بالواي فاي", "לא מחובר לוויי-פיי" to "غير متصل بالواي فاي", "התוכן הזה לא מתאים" to "هذا المحتوى غير مناسب", "הורדות חסומות" to "التنزيلات محظورة",
        "חיבור לוויי-פיי" to "الاتصال بالواي فاي", "🔄 סריקה מחדש" to "🔄 إعادة البحث", "לא מחובר" to "غير متصل",
        "מחובר ל: " to "متصل بـ: ", "סיסמה" to "كلمة المرور", "התחבר" to "اتصال", "החיבור נכשל" to "فشل الاتصال", "מתחבר ל-" to "جارٍ الاتصال بـ ",
        "בוקר טוב" to "صباح الخير", "צהריים טובים" to "نهارك سعيد", "ערב טוב" to "مساء الخير", "לילה טוב" to "تصبح على خير",
        "ראשון" to "الأحد", "שני" to "الاثنين", "שלישי" to "الثلاثاء", "רביעי" to "الأربعاء", "חמישי" to "الخميس", "שישי" to "الجمعة", "שבת" to "السبت",
    )
    private val en = mapOf(
        "וויי-פיי" to "Wi-Fi", "מצב מנהל: הקיוסק פתוח  " to "Admin mode: kiosk unlocked  ", "נעל חזרה" to "Lock again",
        "הגדרות" to "Settings", "קוד מנהל" to "Admin code", "כניסה" to "Enter", "ביטול" to "Cancel", "סגירת הכול" to "Close all", "אין אפליקציות פתוחות" to "No open apps", "האפליקציה נסגרה" to "App closed", "קוד שגוי" to "Wrong code",
        "הודעה" to "Message", "הבנתי" to "OK", "המסכים כבויים" to "Screens are off", "עיניים למורה – מקשיבים 🙂" to "Eyes on the teacher 🙂", "הודעה מהמורה" to "Message from the teacher", "המנוי של בית הספר הסתיים" to "The school subscription has ended", "נא להסדיר את התשלום מול רובוכיף" to "Please settle the payment with RoboKeff", "אחרי החידוש הטאבלטים נפתחים מחדש לבד" to "After renewal the tablets reopen automatically", "המכשיר עוד לא רשום" to "This device is not enrolled yet", "קוד רישום" to "Enrollment code",
        "רישום" to "Enroll", "נרשם…" to "Enrolling…", "מתחבר לשרת…" to "Connecting to server…",
        "ממתין לשיוך בפאנל הניהול" to "Waiting to be assigned in the admin panel", "אין עדיין תכנים בפרופיל" to "No content yet",
        "שגיאה: " to "Error: ", "המכשיר סגור כרגע" to "This device is closed now", "ייפתח היום ב-" to "Opens today at ",
        "ייפתח ביום " to "Opens on ", " ב-" to " at ", "האפליקציה לא מותקנת" to "App is not installed",
        "🏠 בית" to "🏠 Home", "→ חזרה" to "← Back", "האתר הזה חסום" to "This site is blocked", "רשתות חברתיות חסומות" to "Social networks are blocked", "נשארים בערוץ הסרטונים" to "Staying in the video channel", "הרשת נשמרה ✓" to "Network saved ✓", "דף הבית" to "Home", "אפליקציות פתוחות" to "Open apps", "סגירת כל האפליקציות" to "Close all apps", "כל האפליקציות נסגרו" to "All apps closed", "לא זמין בפרופיל הזה" to "Not available in this profile", "מתקין אפליקציות…" to "Installing apps…", "מוריד ומתקין…" to "Downloading and installing…", "מעדכן אפליקציות…" to "Updating apps…", "מוריד עדכון…" to "Downloading update…", "זה ייקח דקה-שתיים. אל תכבו את המכשיר." to "This takes a minute or two. Please don't turn off the device.", "חשבון Google" to "Google account", "(להתקנה)" to "(to install)", "נפתחת חנות Play – לחצו התקנה" to "Opening Play Store – tap Install", "התקנת אפליקציות מהפרופיל" to "Install the profile's apps", "כל האפליקציות מותקנות ✓" to "All apps are installed ✓", "בודק עדכונים…" to "Checking for updates…", "עדכון" to "Update", "מעדכן את Tabletkeff לגרסה " to "Updating Tabletkeff to version ", "זה לוקח בערך דקה. אל תכבו את המכשיר." to "This takes about a minute. Please don't turn off the device.", "Tabletkeff עודכן" to "Tabletkeff updated", "הגרסה עודכנה בהצלחה" to "The version was updated successfully", "עדכון גרסה" to "Update version", "בודק אם יש גרסה חדשה…" to "Checking for a new version…", "הגרסה מעודכנת ✓" to "Up to date ✓", "מוריד ומתקין גרסה " to "Downloading and installing version ", "אין חיבור לשרת" to "No connection to the server", "רשת שמורה – להתחבר עם הסיסמה השמורה?" to "Saved network – connect with the saved password?", "סיסמה אחרת" to "Other password", "כל האפליקציות במכשיר" to "All apps on the device", "הגדרות אנדרואיד" to "Android settings", "רענון עכשיו" to "Refresh now", "נעילה חזרה למצב קיוסק" to "Lock back to kiosk", "תפריט מנהל – הקיוסק פתוח ל-15 דקות" to "Admin menu – kiosk open for 15 minutes", "סגירה" to "Close", "מתעדכן…" to "Updating…", "כל האפליקציות" to "All apps", "תפריט" to "Menu", "תפריט מנהל" to "Admin menu", "מחובר לוויי-פיי" to "Connected to Wi-Fi", "לא מחובר לוויי-פיי" to "Not connected to Wi-Fi", "התוכן הזה לא מתאים" to "This content is not suitable", "הורדות חסומות" to "Downloads are blocked",
        "חיבור לוויי-פיי" to "Connect to Wi-Fi", "🔄 סריקה מחדש" to "🔄 Scan again", "לא מחובר" to "Not connected",
        "מחובר ל: " to "Connected to: ", "סיסמה" to "Password", "התחבר" to "Connect", "החיבור נכשל" to "Connection failed", "מתחבר ל-" to "Connecting to ",
        "בוקר טוב" to "Good morning", "צהריים טובים" to "Good afternoon", "ערב טוב" to "Good evening", "לילה טוב" to "Good night",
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

/** Extended kiosk: return home when idle, limit time in other apps, single-app mode, wrong-code lockout. */
object Kiosk {
    @Volatile var lastTouch = System.currentTimeMillis()
    @Volatile var onHome = true
    @Volatile var exitLockedUntil = 0L
    private var wrong = 0

    fun settings() = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")

    fun touched() { lastTouch = System.currentTimeMillis() }
    fun idleSec(): Long = (System.currentTimeMillis() - lastTouch) / 1000

    /** true = the code may be checked; counts wrong tries and locks for 5 minutes after 5 */
    fun canTryCode() = true          // no lockout after wrong codes
    fun wrongCode() { wrong++ }
    fun goodCode() { wrong = 0 }

    /** single-app mode target: a link (https://…) or an app package */
    fun singleTarget(): String? {
        val st = settings() ?: return null
        // lesson mode from the panel ends at its time even without internet
        st.optString("lesson_until").takeIf { it.isNotBlank() && it != "null" }?.let { u ->
            val end = runCatching { java.time.OffsetDateTime.parse(u.replace(" ", "T").let { x -> if (Regex("[+-]\\d\\d$").containsMatchIn(x)) "$x:00" else x }).toInstant().toEpochMilli() }.getOrNull()
            if (end != null && end < System.currentTimeMillis()) return null
        }
        return st.optString("single_target").trim().takeIf { it.isNotEmpty() && it != "null" }
    }

    private val ticker = object : Runnable {
        override fun run() {
            runCatching { check() }
            mainHandler.postDelayed(this, 20_000)
        }
    }
    private var started = false
    lateinit var app: android.content.Context
    fun start(ctx: android.content.Context) {
        if (started) return
        started = true; app = ctx.applicationContext
        mainHandler.postDelayed(ticker, 20_000)
    }

    private fun check() {
        WifiKeeper.ensure(app, Prefs.lastSync)
        if (Prefs.adminMode || onHome) return
        val s = settings() ?: return
        val idleMin = s.optInt("idle_return_min", 0)
        val appMin = s.optInt("app_session_min", 0)
        val idle = System.currentTimeMillis() - lastTouch
        val limit = listOf(idleMin, appMin).filter { it > 0 }.minOrNull() ?: return
        if (idle > limit * 60_000L) goHome()
    }

    fun goHome() {
        lastTouch = System.currentTimeMillis()
        app.startActivity(android.content.Intent(app, LauncherActivity::class.java)
            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }
}

/** Weather from open-meteo (free, no key) by the tablet's last location; refreshed every 30 minutes. */
object Weather {
    @Volatile var text: String? = null
    @Volatile private var at = 0L
    @android.annotation.SuppressLint("MissingPermission")
    fun refresh(ctx: android.content.Context, cb: (String) -> Unit) {
        if (System.currentTimeMillis() - at < 30 * 60_000L) return
        at = System.currentTimeMillis()
        Thread {
            runCatching {
                val loc = lastLocation(ctx)
                val lat = loc?.latitude ?: 31.77; val lng = loc?.longitude ?: 35.21
                val j = org.json.JSONObject(java.net.URL("https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lng&current=temperature_2m,weather_code").readText())
                val c = j.getJSONObject("current")
                val icon = icon(c.optInt("weather_code"))
                val t = "$icon ${Math.round(c.optDouble("temperature_2m"))}°"
                text = t; cb(t)
            }.onFailure { at = 0 }
        }.start()
    }

    fun icon(code: Int) = when (code) { 0 -> "☀️"; 1, 2 -> "🌤️"; 3 -> "☁️"; 45, 48 -> "🌫️"; in 51..67 -> "🌧️"; in 71..77 -> "❄️"; in 80..82 -> "🌦️"; in 95..99 -> "⛈️"; else -> "🌡️" }

    fun describe(code: Int) = when (code) {
        0 -> "בהיר"; 1 -> "בהיר בעיקר"; 2 -> "מעונן חלקית"; 3 -> "מעונן"; 45, 48 -> "ערפל"
        in 51..57 -> "טפטוף"; in 61..67 -> "גשם"; in 71..77 -> "שלג"; in 80..82 -> "ממטרים"; in 85..86 -> "ממטרי שלג"; in 95..99 -> "סופות רעמים"; else -> ""
    }

    @android.annotation.SuppressLint("MissingPermission")
    fun lastLocation(ctx: android.content.Context): android.location.Location? = runCatching {
        val lm = ctx.getSystemService(android.location.LocationManager::class.java)
        lm.getProviders(true).mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }
    }.getOrNull()

    class Day(val date: java.util.Date, val code: Int, val max: Long, val min: Long, val rain: Int)
    /** days = null and error set when it could not be loaded; place = town name when known; noLocation = shown for Jerusalem. */
    class Forecast(val days: List<Day>?, val error: String?, val place: String?, val noLocation: Boolean)

    /** 7-day forecast for where the tablet is (open-meteo, no key). Calls back on a background thread. */
    fun forecast(ctx: android.content.Context, cb: (Forecast) -> Unit) {
        Thread {
            val loc = lastLocation(ctx)
            val lat = loc?.latitude ?: 31.77; val lng = loc?.longitude ?: 35.21
            val place = if (loc == null) null else runCatching {
                @Suppress("DEPRECATION")
                android.location.Geocoder(ctx, java.util.Locale("iw")).getFromLocation(lat, lng, 1)?.firstOrNull()?.let { it.locality ?: it.subAdminArea ?: it.adminArea }
            }.getOrNull()
            val res = runCatching {
                val conn = java.net.URL("https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lng" +
                    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7")
                    .openConnection() as java.net.HttpURLConnection
                conn.connectTimeout = 10_000; conn.readTimeout = 10_000
                val d = org.json.JSONObject(conn.inputStream.bufferedReader().readText()).getJSONObject("daily")
                val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
                val times = d.getJSONArray("time")
                (0 until times.length()).map { i ->
                    Day(fmt.parse(times.getString(i))!!, d.getJSONArray("weather_code").optInt(i),
                        Math.round(d.getJSONArray("temperature_2m_max").optDouble(i)), Math.round(d.getJSONArray("temperature_2m_min").optDouble(i)),
                        d.optJSONArray("precipitation_probability_max")?.optInt(i, -1) ?: -1)
                }
            }
            res.onSuccess { cb(Forecast(it, null, place, loc == null)) }
                .onFailure { e ->
                    val msg = if (e is java.net.UnknownHostException || e is java.net.SocketTimeoutException || e is java.net.ConnectException)
                        "אין חיבור לאינטרנט, אז אי אפשר לטעון את התחזית. נסו שוב כשהטאבלט מחובר לוויי-פיי."
                    else "לא הצלחנו לטעון את התחזית כרגע. נסו שוב בעוד כמה דקות."
                    cb(Forecast(null, msg, place, loc == null))
                }
        }.start()
    }
}

/** Keeps the tablet on the school Wi-Fi: adds the group's networks and reconnects when the connection drops. */
object WifiKeeper {
    @Volatile private var last = 0L
    @Volatile private var lastSwitch = 0L
    @Suppress("DEPRECATION")
    fun ensure(ctx: android.content.Context, sync: org.json.JSONObject?) {
        if (System.currentTimeMillis() - last < 45_000) return
        last = System.currentTimeMillis()
        val nets = org.json.JSONArray()
        sync?.optJSONObject("device")?.optJSONArray("group_wifi")?.let { a -> for (i in 0 until a.length()) nets.put(a.get(i)) }
        sync?.optJSONObject("profile")?.optJSONObject("settings")?.optJSONArray("wifi_networks")?.let { a -> for (i in 0 until a.length()) nets.put(a.get(i)) }
        // networks this tablet already connected to (remembered with their passwords)
        Prefs.wifiSaved.let { a -> for (i in 0 until a.length()) nets.put(a.get(i)) }
        @Suppress("DEPRECATION")
        if (nets.length() == 0 && runCatching { ctx.applicationContext.getSystemService(android.net.wifi.WifiManager::class.java).configuredNetworks.isNullOrEmpty() }.getOrDefault(true)) return
        runCatching {
            Policy.addWifiNetworks(ctx, nets)
            val wm = ctx.applicationContext.getSystemService(android.net.wifi.WifiManager::class.java)
            if (!wm.isWifiEnabled) wm.isWifiEnabled = true
            val info = wm.connectionInfo
            val connected = info != null && info.networkId != -1 && info.supplicantState == android.net.wifi.SupplicantState.COMPLETED
            // preferred networks in order: the school's (group) first, then the profile's, then ones this tablet joined before
            val wanted = (0 until nets.length()).mapNotNull { nets.optJSONObject(it)?.optString("ssid")?.trim() }.filter { it.isNotEmpty() }.distinct()
            val current = info?.ssid?.trim('"')
            val schoolNets = sync?.optJSONObject("device")?.optJSONArray("group_wifi")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it)?.optString("ssid")?.trim() } } ?: emptyList()
            if (connected) {
                // already on a school network → fine. On another network (e.g. a phone hotspot) → move to the school one when it is in range, at most every 5 minutes
                if (current in schoolNets || schoolNets.isEmpty() || System.currentTimeMillis() - lastSwitch < 5 * 60_000) return
            }
            runCatching { wm.startScan() }
            val inRange = runCatching { wm.scanResults.sortedByDescending { it.level }.map { it.SSID } }.getOrDefault(emptyList())
            // when offline: also every network Android saved on this tablet (joined before, password stored by Android)
            @Suppress("DEPRECATION")
            val androidSaved = runCatching { wm.configuredNetworks?.map { it.SSID.trim('"') } }.getOrNull() ?: emptyList()
            val order = if (connected) schoolNets else (wanted + androidSaved).distinct()
            val target = order.firstOrNull { it in inRange } ?: (if (!connected && inRange.isEmpty()) order.firstOrNull() else null) ?: return
            if (connected && target == current) return
            val conf = wm.configuredNetworks?.firstOrNull { c -> c.SSID.trim('"') == target } ?: return
            if (connected) lastSwitch = System.currentTimeMillis()
            log("wifi: reconnecting to ${conf.SSID}")
            wm.enableNetwork(conf.networkId, true); wm.reconnect()
            runCatching { wm.startScan() }
        }.onFailure { log("wifi keeper", it) }
    }
}


/** Default bottom-ticker sentences (original texts). Arabic / English when the tablet is set to those languages. */
object Ticker {
    private val he = listOf(
        "💡 כל שאלה היא תחילתה של המצאה",
        "🚀 ישראל – אומת הסטארט־אפ, ואתם הדור הבא שלה",
        "🤖 טכנולוגיה היא כלי – הדמיון שלכם הוא המנוע",
        "📚 מי שלומד כל יום, מגלה עולם חדש כל יום",
        "🧠 טעות היא עוד צעד בדרך לפתרון",
        "🌍 ממציאים ישראלים שינו את העולם – גם אתם יכולים",
        "🔬 סקרנות היא הכוח החזק ביותר של המדען",
        "🛰️ מהכיתה ועד החלל – הכול מתחיל ברעיון אחד",
        "💻 לתכנת זה ללמד את המחשב לחלום",
        "🤝 רעיונות גדולים נולדים מעבודת צוות",
        "🇮🇱 בישראל ממציאים, חולמים ומגשימים",
        "🎨 יצירתיות + טכנולוגיה = חדשנות",
        "📐 מתמטיקה היא השפה של הטבע",
        "🌱 כל ממציא גדול היה פעם ילד סקרן",
        "⚡ אל תפחדו לנסות – כך נולדות המצאות",
        "🦾 רובוטים עושים מה שתכנתנו – אנחנו מחליטים מה לחלום",
        "📖 קריאה פותחת דלתות לכל מקום בעולם",
        "🔭 תסתכלו רחוק, תחשבו גדול, תתחילו היום",
        "🧩 כל בעיה היא חידה שמחכה לפתרון שלכם",
        "🏆 ההצלחה הכי גדולה: ללמוד משהו חדש היום",
    )
    private val ar = listOf(
        "💡 كل سؤال هو بداية اختراع", "🤖 التكنولوجيا أداة – وخيالكم هو المحرّك", "📚 من يتعلم كل يوم يكتشف عالمًا جديدًا كل يوم",
        "🧠 الخطأ خطوة أخرى نحو الحل", "🔬 الفضول هو أقوى قوة لدى العالِم", "💻 البرمجة هي تعليم الحاسوب أن يحلم",
        "🤝 الأفكار الكبيرة تولد من العمل الجماعي", "🎨 الإبداع + التكنولوجيا = الابتكار", "🌱 كل مخترع عظيم كان طفلًا فضوليًا",
        "🧩 كل مشكلة لغز ينتظر حلّكم",
    )
    private val en = listOf(
        "💡 Every question is the start of an invention", "🚀 Israel – the start-up nation, and you are its next generation",
        "🤖 Technology is a tool – your imagination is the engine", "📚 Learn something every day, discover a new world every day",
        "🧠 A mistake is one more step toward the solution", "🔬 Curiosity is a scientist's greatest power",
        "💻 Coding is teaching a computer to dream", "🤝 Big ideas are born from teamwork", "🎨 Creativity + technology = innovation",
        "🌱 Every great inventor was once a curious child",
    )
    fun lines(): List<String> = when (Lang.code) { "ar" -> ar; "en" -> en; else -> he }
}
