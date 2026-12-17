package il.co.robokeff.tabletkeff

import android.accessibilityservice.AccessibilityService
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/**
 * Floating volume button on the right edge of the screen (home screen, apps and sites).
 * Tap 🔊 → ＋ / － appear for a few seconds; each press moves the volume one step and shows Android's slider.
 * Hidden when the profile locks the volume (lock_volume / mute) or turns it off (settings.volume_button = false).
 * Drawn by the accessibility service, so it needs no extra permission.
 */
object VolumeButton {
    private var view: LinearLayout? = null
    private var plus: View? = null
    private var minus: View? = null
    private val collapse = Runnable { setOpen(false) }

    fun onWindow(svc: AccessibilityService, pkg: String?, cls: String?) {
        if (pkg == null || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "com.android.systemui") return
        val s = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        val show = s?.optBoolean("volume_button", true) != false && s?.optBoolean("lock_volume", false) != true && s?.optBoolean("mute", false) != true
        mainHandler.post { if (show) show(svc) else hide(svc) }
    }

    private fun dp(svc: AccessibilityService, v: Int) = (v * svc.resources.displayMetrics.density).toInt()

    private fun btn(svc: AccessibilityService, label: String, desc: String, onClick: () -> Unit) = TextView(svc).apply {
        text = label; textSize = 22f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        contentDescription = desc
        setPadding(dp(svc, 10), dp(svc, 8), dp(svc, 10), dp(svc, 8))
        setOnClickListener { onClick() }
    }

    private fun step(svc: AccessibilityService, dir: Int) {
        runCatching {
            svc.getSystemService(AudioManager::class.java).adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI)
        }.onFailure { Toast.makeText(svc, tr("עוצמת הקול נעולה"), Toast.LENGTH_SHORT).show() }
        mainHandler.removeCallbacks(collapse); mainHandler.postDelayed(collapse, 4_000)
    }

    private fun setOpen(open: Boolean) {
        plus?.visibility = if (open) View.VISIBLE else View.GONE
        minus?.visibility = if (open) View.VISIBLE else View.GONE
    }

    private fun show(svc: AccessibilityService) {
        if (view != null) return
        val col = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            background = GradientDrawable().apply { setColor(0xCC1E2B3E.toInt()); cornerRadius = dp(svc, 24).toFloat() }
            setPadding(dp(svc, 2), dp(svc, 4), dp(svc, 2), dp(svc, 4))
        }
        val p = btn(svc, "＋", tr("הגברת עוצמת הקול")) { step(svc, AudioManager.ADJUST_RAISE) }
        val main = btn(svc, "🔊", tr("עוצמת הקול")) {
            val open = plus?.visibility != View.VISIBLE
            setOpen(open)
            mainHandler.removeCallbacks(collapse); if (open) mainHandler.postDelayed(collapse, 4_000)
        }
        val m = btn(svc, "－", tr("הנמכת עוצמת הקול")) { step(svc, AudioManager.ADJUST_LOWER) }
        col.addView(p); col.addView(main); col.addView(m)
        plus = p; minus = m; setOpen(false)
        val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.RIGHT or Gravity.CENTER_VERTICAL; x = dp(svc, 6); y = 0
        }
        runCatching { svc.getSystemService(WindowManager::class.java).addView(col, lp); view = col }
    }

    fun hide(svc: AccessibilityService) {
        mainHandler.removeCallbacks(collapse)
        view?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }
        view = null; plus = null; minus = null
    }
}
