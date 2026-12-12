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
    private const val ALL = "*"   // locked from the panel: stays until the code or "open" from the panel

    /** Lock the screen now (from the panel, per group). */
    fun lockNow() = h.post { hide(); KioskAccessibilityService.instance?.let { show(it, ALL) } }
    /** Open it from the panel. */
    fun unlockNow() = h.post { if (lockPkg == ALL) hide(); cur?.let { used[it] = 0L } }

    private fun limitMs(pkg: String): Long {
        val a = Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps") ?: return 0
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { if (it.optString("package") == pkg) return it.optLong("limit_min", 0) * 60_000L }
        return 0
    }

    // the school's lock code (separate from the exit code); old servers send only the exit code
    private fun code(): String {
        val st = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        return st?.optString("lock_code")?.takeIf { it.isNotBlank() } ?: st?.optString("exit_code")?.takeIf { it.isNotBlank() } ?: "1234"
    }

    /** Called on every window change from the accessibility service. */
    fun onWindow(svc: KioskAccessibilityService, pkg: String?) {
        if (pkg == null || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "com.android.systemui") return
        if (!started) { started = true; tick() }
        val now = System.currentTimeMillis()
        if (pkg == cur) return
        add(now)
        cur = pkg; since = now
        if ((lastSeen[pkg] ?: 0L) < now - 30 * 60_000L) used.remove(pkg)   // a new session
        if (lockPkg != null && lockPkg != ALL && pkg != lockPkg) hide()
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
        val land = svc.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        var typed = ""
        // four code boxes that fill up as the teacher types
        val boxes = LinearLayout(svc).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; layoutDirection = View.LAYOUT_DIRECTION_LTR }
        val note = TextView(svc).apply { textSize = 15f; setTextColor(0xFFE94E77.toInt()); gravity = Gravity.CENTER; minHeight = dp(22) }
        fun redraw() {
            boxes.removeAllViews()
            val n = maxOf(4, typed.length)
            for (k in 0 until n) boxes.addView(TextView(svc).apply {
                text = if (k < typed.length) "●" else ""; textSize = 22f; gravity = Gravity.CENTER; setTextColor(Brand.NAVY)
                background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(if (k < typed.length) 0xFFE6F4FC.toInt() else Color.WHITE)
                    setStroke(dp(2), if (k == typed.length) Brand.BLUE else 0xFFD5DEE8.toInt()) }
            }, LinearLayout.LayoutParams(dp(52), dp(58)).apply { setMargins(dp(5), 0, dp(5), 0) })
        }
        redraw()
        val pad = GridLayout(svc).apply { columnCount = 3; layoutDirection = View.LAYOUT_DIRECTION_LTR }
        listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓").forEach { k ->
            pad.addView(TextView(svc).apply {
                text = k; textSize = 26f; gravity = Gravity.CENTER; typeface = Typeface.DEFAULT_BOLD
                setTextColor(when (k) { "✓" -> Color.WHITE; "⌫" -> 0xFF6B7A90.toInt(); else -> Brand.NAVY })
                background = when (k) { "✓" -> rnd(0xFF6FB23A.toInt(), 40); "⌫" -> rnd(0xFFF1F4F8.toInt(), 40); else -> rnd(0xFFEEF6FC.toInt(), 40) }
                setOnClickListener {
                    when (k) {
                        "⌫" -> typed = typed.dropLast(1)
                        "✓" -> if (typed == code()) { used[pkg] = 0L; cur?.let { c -> used[c] = 0L }; lastSeen[pkg] = System.currentTimeMillis(); hide(); return@setOnClickListener }
                               else { typed = ""; note.text = tr("קוד שגוי, נסו שוב") }
                        else -> { note.text = ""; if (typed.length < 8) typed += k }
                    }
                    redraw()
                }
            }, GridLayout.LayoutParams().apply { width = dp(80); height = dp(66); setMargins(dp(7), dp(6), dp(7), dp(6)) })
        }
        val head = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            addView(android.widget.ImageView(svc).apply { setImageResource(R.drawable.logo); adjustViewBounds = true },
                LinearLayout.LayoutParams(-2, dp(if (land) 96 else 110)))
            addView(TextView(svc).apply {
                text = "🔒"; textSize = 30f; gravity = Gravity.CENTER
                background = rnd(0xFFEEF6FC.toInt(), 40); setPadding(dp(14), dp(8), dp(14), dp(8))
            }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(10) })
            addView(TextView(svc).apply { text = tr("הטאבלט נעול"); textSize = 30f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER; setPadding(0, dp(10), 0, dp(2)) })
            addView(TextView(svc).apply { text = tr(if (pkg == ALL) "המסך ננעל על ידי המורה" else "הזמן באפליקציה הסתיים"); textSize = 17f; setTextColor(0xFF6B7A90.toInt()); gravity = Gravity.CENTER })
            addView(TextView(svc).apply { text = tr("כדי להמשיך, המורה מקיש/ה קוד"); textSize = 17f; setTextColor(Brand.BLUE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER; setPadding(0, dp(4), 0, 0) })
        }
        val entry = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            addView(boxes); addView(note, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) }); addView(pad)
            if (pkg != ALL) addView(TextView(svc).apply {
                text = "🏠  " + tr("חזרה למסך הבית"); textSize = 17f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER
                background = GradientDrawable().apply { cornerRadius = dp(24).toFloat(); setStroke(dp(2), 0xFFD5DEE8.toInt()) }
                setPadding(dp(22), dp(10), dp(22), dp(10))
                setOnClickListener { hide(); runCatching { svc.startActivity(Intent(svc, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } }
            }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(10) })
        }
        val card = LinearLayout(svc).apply {
            orientation = if (land) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL; gravity = Gravity.CENTER
            background = rnd(Color.WHITE, 32); elevation = dp(16).toFloat()
            setPadding(dp(34), dp(26), dp(34), dp(24))
            addView(head, LinearLayout.LayoutParams(-2, -2).apply { if (land) marginEnd = dp(40) else bottomMargin = dp(16) })
            addView(entry)
        }
        val box = android.widget.FrameLayout(svc).apply {
            isClickable = true
            background = android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
                intArrayOf(0xF21E2B3E.toInt(), 0xF22B4466.toInt(), 0xF21E2B3E.toInt()))
            addView(card, android.widget.FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
            addView(TextView(svc).apply { text = "Tabletkeff · RoboKeff"; textSize = 13f; setTextColor(0x99FFFFFF.toInt()); gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(14)) },
                android.widget.FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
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
