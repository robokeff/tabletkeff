package il.co.robokeff.tabletkeff

import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.GridLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Time limit per app (set in the profile, "limit_min"): after that many minutes in the app a lock screen
 * covers it, and only the school's code opens another round. Leaving the app for 30 minutes starts fresh.
 */
object AppTimer {
    private val h = Handler(Looper.getMainLooper())
    private var cur: String? = null
    private var since = 0L
    private val used = mutableMapOf<String, Long>()      // ms used since the last code
    private val lastSeen = mutableMapOf<String, Long>()
    private var lock: View? = null
    private var lockPkg: String? = null
    private var started = false

    private fun limitMs(pkg: String): Long {
        val a = Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps") ?: return 0
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { if (it.optString("package") == pkg) return it.optLong("limit_min", 0) * 60_000L }
        return 0
    }

    private fun code() = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        ?.optString("exit_code")?.takeIf { it.isNotBlank() } ?: "1234"

    /** Called on every window change from the accessibility service. */
    fun onWindow(svc: KioskAccessibilityService, pkg: String?) {
        if (pkg == null || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "com.android.systemui") return
        if (!started) { started = true; tick() }
        val now = System.currentTimeMillis()
        if (pkg == cur) return
        add(now)
        cur = pkg; since = now
        if ((lastSeen[pkg] ?: 0L) < now - 30 * 60_000L) used.remove(pkg)   // a new session
        if (lockPkg != null && pkg != lockPkg) hide()
        check(svc)
    }

    private fun add(now: Long) {
        val c = cur ?: return
        used[c] = (used[c] ?: 0L) + (now - since); since = now; lastSeen[c] = now
    }

    private fun tick() {
        add(System.currentTimeMillis())
        KioskAccessibilityService.instance?.let { check(it) }
        h.postDelayed({ tick() }, 15_000)
    }

    private fun check(svc: KioskAccessibilityService) {
        val c = cur ?: return
        if (Prefs.adminMode || lock != null) return
        val lim = limitMs(c)
        if (lim > 0 && (used[c] ?: 0L) >= lim) show(svc, c)
    }

    private fun show(svc: KioskAccessibilityService, pkg: String) {
        fun dp(v: Int) = (v * svc.resources.displayMetrics.density).toInt()
        fun rnd(bg: Int, r: Int) = GradientDrawable().apply { cornerRadius = dp(r).toFloat(); setColor(bg) }
        var typed = ""
        val dots = TextView(svc).apply { textSize = 34f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER; text = "····"; setPadding(0, dp(6), 0, dp(10)) }
        val note = TextView(svc).apply { textSize = 16f; setTextColor(0xFFC0392B.toInt()); gravity = Gravity.CENTER }
        fun redraw() { dots.text = if (typed.isEmpty()) "····" else "●".repeat(typed.length) }
        val pad = GridLayout(svc).apply { columnCount = 3 }
        (listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓")).forEach { k ->
            pad.addView(TextView(svc).apply {
                text = k; textSize = 28f; gravity = Gravity.CENTER; typeface = Typeface.DEFAULT_BOLD
                setTextColor(if (k == "✓") Color.WHITE else Brand.NAVY)
                background = rnd(if (k == "✓") Brand.BLUE else 0xFFEEF2F6.toInt(), 18)
                setOnClickListener {
                    when (k) {
                        "⌫" -> typed = typed.dropLast(1)
                        "✓" -> if (typed == code()) { used[pkg] = 0L; lastSeen[pkg] = System.currentTimeMillis(); hide(); return@setOnClickListener }
                               else { typed = ""; note.text = tr("קוד שגוי") }
                        else -> if (typed.length < 8) typed += k
                    }
                    redraw()
                }
            }, GridLayout.LayoutParams().apply { width = dp(96); height = dp(72); setMargins(dp(6), dp(6), dp(6), dp(6)) })
        }
        val box = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; isClickable = true
            setBackgroundColor(0xF01E2B3E.toInt())
            addView(LinearLayout(svc).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
                background = rnd(Color.WHITE, 28); setPadding(dp(30), dp(24), dp(30), dp(20))
                addView(TextView(svc).apply { text = "⏱"; textSize = 54f; gravity = Gravity.CENTER })
                addView(TextView(svc).apply { text = tr("הזמן באפליקציה הסתיים"); textSize = 26f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER })
                addView(TextView(svc).apply { text = tr("כדי להמשיך, המורה מקיש/ה את הקוד"); textSize = 17f; setTextColor(0xFF6B7A90.toInt()); gravity = Gravity.CENTER })
                addView(dots); addView(note); addView(pad)
                addView(TextView(svc).apply {
                    text = "🏠 " + tr("למסך הבית"); textSize = 18f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER; setPadding(0, dp(14), 0, 0)
                    setOnClickListener { hide(); runCatching { svc.startActivity(Intent(svc, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } }
                })
            }, LinearLayout.LayoutParams(-2, -2))
        }
        val lp = WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT)
        runCatching { svc.getSystemService(WindowManager::class.java).addView(box, lp); lock = box; lockPkg = pkg }
    }

    private fun hide() {
        val v = lock ?: return
        lock = null; lockPkg = null
        runCatching { KioskAccessibilityService.instance?.getSystemService(WindowManager::class.java)?.removeView(v) }
    }
}
