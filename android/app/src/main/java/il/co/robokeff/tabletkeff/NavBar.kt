package il.co.robokeff.tabletkeff

import android.accessibilityservice.AccessibilityService
import android.app.ActivityManager
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/**
 * Floating navigation buttons over apps and sites opened from the kiosk:
 * ◀ back · ⌂ home · ▦ open apps (switch / swipe closed) · ✕ close all.
 * Drawn by the accessibility service, so it needs no extra permission.
 */
object NavBar {
    private var view: View? = null
    private var lastPkg: String? = null

    fun onWindow(svc: AccessibilityService, pkg: String?, cls: String?) {
        if (pkg == null || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "com.android.systemui") return
        lastPkg = pkg
        val settings = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        val enabled = settings?.optBoolean("nav_bar", true) != false
        // not on our home screen; yes on other apps and on our browser screen
        // our own screens already have back / home buttons; the bar is for other apps
        val show = enabled && pkg != svc.packageName && pkg != "com.android.vending" && pkg != "android" && !Prefs.adminMode
        mainHandler.post { if (show) show(svc, settings?.optString("nav_bar_pos", "left") ?: "left") else hide(svc) }
    }

    private fun btn(svc: AccessibilityService, label: String, desc: String, onClick: () -> Unit) = TextView(svc).apply {
        text = label; textSize = 22f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        contentDescription = desc
        setPadding(dp(svc, 14), dp(svc, 6), dp(svc, 14), dp(svc, 6))
        setOnClickListener { onClick() }
    }
    private fun dp(svc: AccessibilityService, v: Int) = (v * svc.resources.displayMetrics.density).toInt()

    private fun show(svc: AccessibilityService, pos: String) {
        if (view != null) return
        val bar = LinearLayout(svc).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER
            background = GradientDrawable().apply { setColor(0xCC1E2B3E.toInt()); cornerRadius = dp(svc, 26).toFloat() }
            setPadding(dp(svc, 6), dp(svc, 2), dp(svc, 6), dp(svc, 2))
            addView(btn(svc, "◀", tr("חזרה")) { svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK) })
            addView(btn(svc, "⌂", tr("דף הבית")) { goHome(svc) })
            addView(btn(svc, "▦", tr("אפליקציות פתוחות")) {
                if (!svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)) Toast.makeText(svc, tr("לא זמין בפרופיל הזה"), Toast.LENGTH_SHORT).show()
            })
            addView(btn(svc, "✕", tr("סגירת כל האפליקציות")) { closeAll(svc) })
        }
        val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.BOTTOM or (if (pos == "right") Gravity.RIGHT else if (pos == "center") Gravity.CENTER_HORIZONTAL else Gravity.LEFT)
            x = dp(svc, 12); y = dp(svc, 56)
        }
        runCatching { svc.getSystemService(WindowManager::class.java).addView(bar, lp); view = bar }
    }

    fun hide(svc: AccessibilityService) {
        view?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }
        view = null
    }

    fun goHome(svc: android.content.Context) {
        svc.startActivity(Intent(svc, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }

    /** Back to home and free the memory of every app the profile allows. */
    fun closeAll(ctx: android.content.Context) {
        goHome(ctx)
        mainHandler.postDelayed({
            val am = ctx.getSystemService(ActivityManager::class.java)
            val pk = mutableListOf("com.android.chrome", "com.google.android.youtube")
            Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.optString("package")?.let { pk += it } }
            pk.distinct().forEach { runCatching { am.killBackgroundProcesses(it) } }
            // our own browser screens
            runCatching { am.appTasks.forEach { t -> if (t.taskInfo.baseActivity?.className?.endsWith("LauncherActivity") != true) t.finishAndRemoveTask() } }
            Toast.makeText(ctx, tr("כל האפליקציות נסגרו"), Toast.LENGTH_SHORT).show()
        }, 600)
    }
}
