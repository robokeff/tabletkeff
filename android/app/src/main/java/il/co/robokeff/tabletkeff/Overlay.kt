package il.co.robokeff.tabletkeff

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Classroom overlays drawn by the accessibility service, above every app and the closed screen:
 *  - blackout: "screens off" for the whole class – a dark screen with a message, touches blocked,
 *    until the teacher turns the screens on (or 90 minutes pass)
 *  - message: a big card with the teacher's text
 * Without the accessibility service: blackout falls back to turning the screen off, message to a dialog.
 */
object Overlay {
    private var black: View? = null
    private val LINES = listOf("עיניים למורה – מקשיבים 🙂", "רגע של הקשבה 🤫", "מניחים את הטאבלט ומקשיבים 🙏", "עכשיו מדברים ביחד – בלי מסכים 💬", "מרימים יד לפני שמדברים ✋")
    private var msg: View? = null
    private fun sp(ctx: Context) = ctx.getSharedPreferences("tk_overlay", Context.MODE_PRIVATE)
    private fun dp(ctx: Context, v: Int) = (v * ctx.resources.displayMetrics.density).toInt()

    fun blackout(ctx: Context, on: Boolean, text: String?, minutes: Int) {
        val until = if (on) System.currentTimeMillis() + minutes.coerceIn(1, 180) * 60_000L else 0L
        sp(ctx).edit().putLong("black_until", until).putString("black_text", text ?: "").apply()
        restore(ctx)
    }

    /** called on every window change / start: keep the blackout as long as it should last */
    fun restore(ctx: Context) {
        val svc = KioskAccessibilityService.instance
        val until = sp(ctx).getLong("black_until", 0)
        val want = until > System.currentTimeMillis() && !Prefs.adminMode
        mainHandler.post {
            if (!want) { black?.let { v -> runCatching { (svc ?: ctx).getSystemService(WindowManager::class.java).removeView(v) } }; black = null; return@post }
            if (black != null) return@post
            if (svc == null) { runCatching { if (Policy.isOwner(ctx)) Policy.dpm(ctx).lockNow() }; return@post }
            val t = sp(ctx).getString("black_text", "").orEmpty().ifBlank { tr(LINES.random()) }
            val v = LinearLayout(svc).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                setBackgroundColor(0xF20B1220.toInt()); isClickable = true; isFocusable = true
                addView(TextView(svc).apply { text = "🌙"; textSize = 96f; gravity = Gravity.CENTER })
                addView(TextView(svc).apply { text = tr("המסכים כבויים"); textSize = 40f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER; setPadding(0, dp(svc, 10), 0, dp(svc, 8)) })
                addView(TextView(svc).apply { text = t; textSize = 26f; setTextColor(0xFFB8D8F0.toInt()); gravity = Gravity.CENTER; setPadding(dp(svc, 30), 0, dp(svc, 30), 0) })
            }
            val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT)
            runCatching { svc.getSystemService(WindowManager::class.java).addView(v, lp); black = v }
            // turn it off by itself when the time is up
            mainHandler.postDelayed({ restore(ctx) }, (until - System.currentTimeMillis()).coerceAtLeast(1000))
        }
    }

    /** big message card; true if shown as an overlay */
    fun message(ctx: Context, text: String): Boolean {
        val svc = KioskAccessibilityService.instance ?: return false
        mainHandler.post {
            msg?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }; msg = null
            fun close() { msg?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }; msg = null }
            val card = LinearLayout(svc).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                background = rounded(Color.WHITE, dp(svc, 26).toFloat()); elevation = dp(svc, 12).toFloat()
                setPadding(dp(svc, 34), dp(svc, 24), dp(svc, 34), dp(svc, 20))
                addView(TextView(svc).apply { this.text = "💬 " + tr("הודעה מהמורה"); textSize = 20f; setTextColor(0xFFD85984.toInt()); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER })
                addView(TextView(svc).apply { this.text = text; textSize = 32f; setTextColor(0xFF1E2B3E.toInt()); gravity = Gravity.CENTER; setPadding(0, dp(svc, 12), 0, dp(svc, 16)) })
                addView(TextView(svc).apply {
                    this.text = tr("הבנתי"); textSize = 20f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
                    background = rounded(0xFF8EB946.toInt(), dp(svc, 14).toFloat()); setPadding(dp(svc, 40), dp(svc, 10), dp(svc, 40), dp(svc, 10))
                    setOnClickListener { close() }
                })
            }
            val wrap = LinearLayout(svc).apply { gravity = Gravity.CENTER; setBackgroundColor(0x661E2B3E); addView(card, LinearLayout.LayoutParams(dp(svc, 600), -2)) }
            val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT)
            runCatching { svc.getSystemService(WindowManager::class.java).addView(wrap, lp); msg = wrap }
            mainHandler.postDelayed({ if (msg === wrap) close() }, 90_000)
        }
        return true
    }
}
