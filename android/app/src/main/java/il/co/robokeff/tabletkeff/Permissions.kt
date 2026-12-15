package il.co.robokeff.tabletkeff

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.app.Activity
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** One permission line on the setup screen. */
internal class Perm(
    val icon: String,
    val title: String,
    val desc: String,
    val required: Boolean,
    val granted: (Context) -> Boolean,
    val open: (Activity) -> Unit,
)

object Perms {
    fun hasRuntime(ctx: Context, p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    fun usageAccess(ctx: Context): Boolean = runCatching {
        val ops = ctx.getSystemService(AppOpsManager::class.java)
        ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), ctx.packageName) == AppOpsManager.MODE_ALLOWED
    }.getOrDefault(false)

    fun isHome(ctx: Context): Boolean = runCatching {
        val r = ctx.packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)
        r?.activityInfo?.packageName == ctx.packageName
    }.getOrDefault(false)

    fun a11y(ctx: Context): Boolean {
        val s = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return s.contains("${ctx.packageName}/") && s.contains("KioskAccessibilityService")
    }

    fun notifListener(ctx: Context): Boolean {
        val s = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: return false
        return s.contains(ctx.packageName)
    }

    fun battery(ctx: Context) = ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName)

    fun admin(ctx: Context) = Policy.isOwner(ctx) || Policy.dpm(ctx).isAdminActive(Policy.admin(ctx))

    /** Everything the setup screen needs is done (or the device owner covers it). */
    fun requiredDone(ctx: Context) = list().filter { it.required }.all { it.granted(ctx) }

    private fun settings(a: Activity, action: String, pkg: Boolean = true) = runCatching {
        a.startActivity(Intent(action).apply { if (pkg) data = Uri.parse("package:${a.packageName}") })
    }.recoverCatching { a.startActivity(Intent(action)) }.recoverCatching { a.startActivity(Intent(Settings.ACTION_SETTINGS)) }

    private fun list(): List<Perm> = listOf(
        Perm("🛡️", "מנהל מכשיר", "Tabletkeff מנהלת את הטאבלט: נעילה, קיוסק, התקנות ואיפוס. מתקבל אוטומטית בסריקת QR.", true,
            { admin(it) }, { a ->
                a.startActivity(Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                    .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, ComponentName(a, AdminReceiver::class.java))
                    .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Tabletkeff צריכה הרשאת מנהל כדי לנעול את הטאבלט לתכנים של בית הספר."))
            }),
        Perm("📍", "מיקום", "כדי לראות את הטאבלט על המפה ולהתריע כשהוא יוצא מבית הספר.", true,
            { Policy.isOwner(it) || hasRuntime(it, Manifest.permission.ACCESS_FINE_LOCATION) },
            { it.requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 1) }),
        Perm("📱", "פרטי מכשיר", "מספר סידורי ומצב הרשת, לזיהוי הטאבלט בפאנל.", false,
            { Policy.isOwner(it) || hasRuntime(it, Manifest.permission.READ_PHONE_STATE) },
            { it.requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), 2) }),
        Perm("🔔", "התראות", "להודעות מהמנהל ולשירות שרץ ברקע.", false,
            { Policy.isOwner(it) || Build.VERSION.SDK_INT < 33 || hasRuntime(it, Manifest.permission.POST_NOTIFICATIONS) },
            { if (Build.VERSION.SDK_INT >= 33) it.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 3) }),
        Perm("🏠", "מסך הבית", "Tabletkeff היא מסך הבית של הטאבלט. מתקבל אוטומטית בסריקת QR.", true,
            { isHome(it) || Policy.isOwner(it) }, { settings(it, Settings.ACTION_HOME_SETTINGS, false) }),
        Perm("♿", "שירות קיוסק (נגישות)", "שומר שהתלמידים יישארו רק באתרים ובאפליקציות שאושרו, גם בלי מנהל מכשיר.", false,
            { Policy.isOwner(it) || a11y(it) }, { settings(it, Settings.ACTION_ACCESSIBILITY_SETTINGS, false) }),
        Perm("📊", "גישה לנתוני שימוש", "לדוחות השימוש ולחסימה של אפליקציות לא מאושרות.", false,
            { Policy.isOwner(it) || usageAccess(it) }, { settings(it, Settings.ACTION_USAGE_ACCESS_SETTINGS) }),
        Perm("🔕", "גישה להתראות", "חוסמת התראות של אפליקציות אחרות בזמן השיעור.", false,
            { Policy.isOwner(it) || notifListener(it) }, { settings(it, "android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS", false) }),
        Perm("🪟", "תצוגה מעל אפליקציות", "למסך הסגירה ולהודעות שקופצות מעל כל אפליקציה.", false,
            { Policy.isOwner(it) || Settings.canDrawOverlays(it) }, { settings(it, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) }),
        Perm("⚙️", "שינוי הגדרות מערכת", "לבהירות, לזמן כיבוי המסך ולעוצמת הקול מהפאנל.", false,
            { Policy.isOwner(it) || Settings.System.canWrite(it) }, { settings(it, Settings.ACTION_MANAGE_WRITE_SETTINGS) }),
        Perm("🔋", "פעולה ברקע (ללא חיסכון סוללה)", "כדי שהטאבלט יסתנכרן עם הפאנל גם כשהמסך כבוי.", false,
            { Policy.isOwner(it) || battery(it) }, { a -> runCatching { a.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${a.packageName}"))) } }),
        Perm("📦", "התקנת אפליקציות", "להתקנה ולעדכון של אפליקציות בית הספר. מנהל מכשיר מתקין בלי אישור.", false,
            { Policy.isOwner(it) || it.packageManager.canRequestPackageInstalls() }, { settings(it, Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES) }),
    )

    internal fun items() = list()
}

/** Setup screen like other MDMs: every permission with its status and a button to approve it. */
class PermissionsActivity : Activity() {
    private lateinit var listBox: LinearLayout
    private lateinit var doneBtn: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        Policy.setLockPackages(this)   // lets the system settings screens open while approving
        window.decorView.layoutDirection = View.LAYOUT_DIRECTION_RTL
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(0xFFF3F8FC.toInt()) }
        col.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Brand.NAVY)
            setPadding(dp(24), dp(20), dp(24), dp(20))
            addView(TextView(context).apply { text = "הרשאות Tabletkeff"; textSize = 26f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD })
            addView(TextView(context).apply {
                text = "כדי לנהל את הטאבלט Tabletkeff צריכה את האישורים האלה. לוחצים על כל שורה שלא מסומנת ✓ ומאשרים."
                textSize = 16f; setTextColor(0xFFCFE0F3.toInt()); setPadding(0, dp(6), 0, 0)
            })
        })
        listBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(12), dp(16), dp(12)) }
        col.addView(ScrollView(this).apply { addView(listBox) }, LinearLayout.LayoutParams(-1, 0, 1f))
        doneBtn = TextView(this).apply {
            textSize = 20f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
            setPadding(dp(20), dp(16), dp(20), dp(16))
            setOnClickListener {
                if (Perms.requiredDone(this@PermissionsActivity)) {
                    Prefs.permsDone = true
                    Policy.setLockPackages(this@PermissionsActivity)
                    Sync.now(this@PermissionsActivity)
                    finish()
                }
            }
        }
        col.addView(doneBtn, LinearLayout.LayoutParams(-1, -2).apply { setMargins(dp(16), dp(8), dp(16), dp(16)) })
        setContentView(col)
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        render()
    }

    private fun render() {
        listBox.removeAllViews()
        Perms.items().forEach { p ->
            val ok = p.granted(this)
            listBox.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = rounded(Color.WHITE, dp(16).toFloat())
                setPadding(dp(16), dp(14), dp(16), dp(14))
                elevation = dp(2).toFloat()
                addView(TextView(context).apply { text = p.icon; textSize = 28f; setPadding(0, 0, 0, 0) }, LinearLayout.LayoutParams(dp(48), -2))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(TextView(context).apply {
                        text = p.title + if (p.required) "  •  חובה" else ""
                        textSize = 18f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD
                    })
                    addView(TextView(context).apply { text = p.desc; textSize = 14f; setTextColor(0xFF6B7A8F.toInt()) })
                }, LinearLayout.LayoutParams(0, -2, 1f))
                addView(TextView(context).apply {
                    text = if (ok) "✓" else "אישור"
                    textSize = if (ok) 26f else 16f
                    gravity = Gravity.CENTER
                    setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
                    background = rounded(if (ok) Brand.GREEN else Brand.BLUE, dp(22).toFloat())
                    setPadding(dp(16), dp(8), dp(16), dp(8))
                })
                if (!ok) setOnClickListener { runCatching { p.open(this@PermissionsActivity) } }
            }, LinearLayout.LayoutParams(-1, -2).apply { setMargins(0, 0, 0, dp(10)) })
        }
        val ready = Perms.requiredDone(this)
        val missing = Perms.items().count { !it.granted(this) }
        doneBtn.text = when {
            !ready -> "יש לאשר את ההרשאות המסומנות \"חובה\""
            missing > 0 -> "המשך ($missing אישורים אופציונליים חסרים)"
            else -> "הכול מאושר ✓  המשך"
        }
        doneBtn.background = rounded(if (ready) Brand.GREEN else 0xFFB0BCC9.toInt(), dp(16).toFloat())
    }
}

/** Kiosk without device owner: if an unapproved app comes to the front, go back to the home screen. */
class KioskAccessibilityService : AccessibilityService() {
    companion object { @Volatile var instance: KioskAccessibilityService? = null }
    override fun onServiceConnected() {
        super.onServiceConnected(); instance = this
        runCatching { Prefs.init(this); Rotation.update(this); Overlay.restore(this) }
        // turned on from the panel ("open accessibility settings"): lock the kiosk again right away
        Prefs.init(this)
        if (Prefs.a11yPending) {
            Prefs.a11yPending = false
            Prefs.adminUntil = 0
            mainHandler.postDelayed({
                startActivity(Intent(this, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
                mainHandler.postDelayed({ Sync.onAdminMode?.invoke(false) }, 700)
            }, 1200)
        }
    }
    override fun onUnbind(intent: Intent?): Boolean { instance = null; return super.onUnbind(intent) }
    override fun onDestroy() { instance = null; super.onDestroy() }

    /** The tablet maker's "automatic cleanup of background apps" popup: press "Cancel" by itself. */
    fun dismissCleanupPopup() {
        val root = rootInActiveWindow ?: return
        val txt = Regex("ניקוי אוטומטי|ניקוי היישומים ברקע|ניקוי יישומים|יכול לעזור לחסוך|auto.?clean|clean up background|background apps will be cleaned", RegexOption.IGNORE_CASE)
        fun has(n: android.view.accessibility.AccessibilityNodeInfo?, d: Int = 0): Boolean {
            if (n == null || d > 12) return false
            if (txt.containsMatchIn(n.text?.toString() ?: "")) return true
            for (i in 0 until n.childCount) if (has(n.getChild(i), d + 1)) return true
            return false
        }
        if (!has(root)) return
        val cancel = Regex("^(ביטול|בטל|לבטל|לא תודה|לא עכשיו|סגירה|סגור|cancel|no thanks|not now|close)$", RegexOption.IGNORE_CASE)
        fun find(n: android.view.accessibility.AccessibilityNodeInfo?, d: Int = 0): android.view.accessibility.AccessibilityNodeInfo? {
            if (n == null || d > 12) return null
            if (cancel.matches(n.text?.toString()?.trim() ?: "")) return n
            for (i in 0 until n.childCount) find(n.getChild(i), d + 1)?.let { return it }
            return null
        }
        var b = find(root)
        while (b != null && !b.isClickable) b = b.parent
        b?.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)
    }

    override fun onAccessibilityEvent(e: AccessibilityEvent?) {
        if (e?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        Prefs.init(this)
        runCatching { NavBar.onWindow(this, e.packageName?.toString(), e.className?.toString()) }
        runCatching { Passwords.onWindow(this, e.packageName?.toString()) }
        runCatching { VolumeButton.onWindow(this, e.packageName?.toString(), e.className?.toString()) }
        runCatching { AppTimer.onWindow(this, e.packageName?.toString()) }
        runCatching { dismissCleanupPopup() }
        runCatching { Rotation.update(this) }
        runCatching { Overlay.restore(this) }
        if (e.packageName?.toString() == "com.google.android.gms") runCatching { PlayInstaller.fillEmail(this) }
        if (Prefs.adminMode || Policy.isOwner(this)) return  // device owner already locks with lock-task
        val pkg = e.packageName?.toString() ?: return
        if (pkg == packageName || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "android") return
        if (pkg == "com.android.systemui") {
            if (Build.VERSION.SDK_INT >= 31) performGlobalAction(GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE)
            return
        }
        val allowed = mutableSetOf<String>()
        Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps")?.let { a ->
            for (i in 0 until a.length()) a.optJSONObject(i)?.optString("package")?.let { allowed += it }
        }
        if (pkg in allowed) return
        log("kiosk: blocked $pkg")
        startActivity(Intent(this, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
    }

    override fun onInterrupt() {}
}

/** Hides notifications of other apps while the kiosk is locked. */
class TkNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        Prefs.init(this)
        if (Prefs.adminMode || sbn.packageName == packageName) return
        runCatching { cancelNotification(sbn.key) }
    }
}
