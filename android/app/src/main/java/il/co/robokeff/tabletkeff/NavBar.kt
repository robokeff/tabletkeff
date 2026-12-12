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
    private var list: View? = null
    /** apps opened from the kiosk since boot, newest first (our own list: the system one also shows Android's taskbar) */
    private val opened = LinkedHashSet<String>()

    fun onWindow(svc: AccessibilityService, pkg: String?, cls: String?) {
        if (pkg == null || pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg == "com.android.systemui") return
        // dialogs, ads and Google screens on top of an app must not hide the bar: only our home screen does
        if (pkg == "android" || pkg == "com.google.android.gms" || pkg == "com.android.vending" || pkg.contains("permissioncontroller")) return
        lastPkg = pkg
        if (pkg != svc.packageName && pkg != "android" && !pkg.contains("launcher") && svc.packageManager.getLaunchIntentForPackage(pkg) != null) { opened.remove(pkg); opened.add(pkg) }
        val settings = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        val enabled = settings?.optBoolean("nav_bar", true) != false
        // our own screens: the home screen hides the bar, the website / video screens show it like any app
        val own = pkg == svc.packageName
        if (own && cls != null && !cls.startsWith(svc.packageName)) return   // a dialog or toast of ours: leave the bar as it is
        val ownInner = own && cls != null && !cls.endsWith("LauncherActivity")
        val show = enabled && (!own || ownInner) && !Prefs.adminMode
        mainHandler.post { if (show) show(svc, settings?.optString("nav_bar_pos", "bottom") ?: "bottom") else hide(svc) }
    }

    private fun btn(svc: AccessibilityService, label: String, desc: String, onClick: () -> Unit) = TextView(svc).apply {
        text = label; textSize = 22f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        contentDescription = desc
        setPadding(dp(svc, 14), dp(svc, 6), dp(svc, 14), dp(svc, 6))
        setOnClickListener { onClick() }
    }
    private fun dp(svc: AccessibilityService, v: Int) = (v * svc.resources.displayMetrics.density).toInt()

    private var shownPos: String? = null
    private fun show(svc: AccessibilityService, pos: String) {
        if (view != null && shownPos == pos) return
        if (view != null) hide(svc)
        shownPos = pos
        val strip = pos == "bottom"
        val bar = LinearLayout(svc).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER
            background = GradientDrawable().apply { setColor(if (strip) 0xF21E2B3E.toInt() else 0xCC1E2B3E.toInt()); cornerRadius = if (strip) 0f else dp(svc, 26).toFloat() }
            setPadding(dp(svc, 6), dp(svc, 2), dp(svc, 6), dp(svc, 2))
            if (strip) weightSum = 4f
            addView(btn(svc, "◀", tr("חזרה")) { svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK) })
            addView(btn(svc, "⌂", tr("דף הבית")) { goHome(svc) })
            addView(btn(svc, "▦", tr("אפליקציות פתוחות")) {
                val allow = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("allow_recents", true) != false
                if (!allow) Toast.makeText(svc, tr("לא זמין בפרופיל הזה"), Toast.LENGTH_SHORT).show() else toggleList(svc)
            })
            addView(btn(svc, "✕", tr("סגירת כל האפליקציות")) { closeAll(svc) })
            addView(btn(svc, "🧹", tr("ניקוי זיכרון")) { clean(svc) })
        }
        if (strip) for (i in 0 until bar.childCount) bar.getChildAt(i).layoutParams = LinearLayout.LayoutParams(0, dp(svc, 46), 1f)
        val lp = WindowManager.LayoutParams(if (strip) WindowManager.LayoutParams.MATCH_PARENT else WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT).apply {
            if (strip) { gravity = Gravity.BOTTOM; x = 0; y = 0 }
            else { gravity = Gravity.BOTTOM or (if (pos == "right") Gravity.RIGHT else if (pos == "center") Gravity.CENTER_HORIZONTAL else Gravity.LEFT); x = dp(svc, 12); y = dp(svc, 56) }
        }
        runCatching { svc.getSystemService(WindowManager::class.java).addView(bar, lp); view = bar }
    }

    fun hide(svc: AccessibilityService) {
        view?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }
        view = null; shownPos = null; closeList(svc)
    }

    private fun closeList(svc: android.content.Context) {
        list?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }
        list = null
    }

    /** Card with the open apps: tap to switch, ✕ to close one, or close all. */
    private fun toggleList(svc: AccessibilityService) {
        if (list != null) { closeList(svc); return }
        val pm = svc.packageManager
        val apps = opened.reversed().filter { runCatching { pm.getApplicationInfo(it, 0) }.isSuccess }
        val card = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply { setColor(0xF21E2B3E.toInt()); cornerRadius = dp(svc, 18).toFloat() }
            setPadding(dp(svc, 12), dp(svc, 10), dp(svc, 12), dp(svc, 10))
            addView(TextView(svc).apply { text = tr("אפליקציות פתוחות"); textSize = 17f; setTextColor(Color.WHITE); setPadding(0, 0, 0, dp(svc, 6)) })
            runCatching { val (f, t) = Care.ramInfo(svc); val pct = f * 100 / maxOf(t, 1)
                addView(TextView(svc).apply { text = "🧠 " + tr("זיכרון פנוי") + ": $pct%"; textSize = 14f
                    setTextColor(if (pct < 20) 0xFFFF8FA8.toInt() else 0xFFB8F0C0.toInt()); setPadding(0, 0, 0, dp(svc, 6)) }) }
            if (apps.isEmpty()) addView(TextView(svc).apply { text = tr("אין אפליקציות פתוחות"); setTextColor(0xFFB8C4D6.toInt()); textSize = 15f })
            for (pkg in apps.take(8)) addView(LinearLayout(svc).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(svc, 4), 0, dp(svc, 4))
                val icon = android.widget.ImageView(svc).apply { runCatching { setImageDrawable(pm.getApplicationIcon(pkg)) } }
                addView(icon, LinearLayout.LayoutParams(dp(svc, 36), dp(svc, 36)))
                addView(TextView(svc).apply {
                    text = runCatching { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)) }.getOrDefault(pkg)
                    textSize = 16f; setTextColor(Color.WHITE); setPadding(dp(svc, 10), 0, dp(svc, 10), 0); maxLines = 1
                    setOnClickListener { closeList(svc); runCatching { svc.startActivity(pm.getLaunchIntentForPackage(pkg)!!.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }
                }, LinearLayout.LayoutParams(dp(svc, 190), LinearLayout.LayoutParams.WRAP_CONTENT))
                addView(btn(svc, "✕", tr("סגירה")) { closeList(svc); closeOne(svc, pkg) })
            })
            addView(LinearLayout(svc).apply {
                orientation = LinearLayout.HORIZONTAL
                if (apps.isNotEmpty()) addView(btn(svc, "✕ " + tr("סגירת הכול"), tr("סגירת כל האפליקציות")) { closeList(svc); closeAll(svc) }.apply { textSize = 15f })
                addView(btn(svc, "🧹 " + tr("ניקוי זיכרון"), tr("ניקוי זיכרון")) { closeList(svc); clean(svc) }.apply { textSize = 15f })
                addView(btn(svc, tr("ביטול"), tr("ביטול")) { closeList(svc) }.apply { textSize = 15f })
            })
        }
        val pos = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optString("nav_bar_pos", "bottom") ?: "bottom"
        val lp = WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.BOTTOM or (if (pos == "right") Gravity.RIGHT else if (pos == "center" || pos == "bottom") Gravity.CENTER_HORIZONTAL else Gravity.LEFT)
            x = dp(svc, 12); y = dp(svc, if (pos == "bottom") 54 else 120)
        }
        runCatching { svc.getSystemService(WindowManager::class.java).addView(card, lp); list = card }
    }

    /** Free memory: close everything in the background, keep the app on screen. */
    fun clean(svc: android.content.Context) {
        Thread {
            val mb = Care.freeRam(svc); val (f, t) = Care.ramInfo(svc)
            mainHandler.post { Toast.makeText(svc, "🧹 " + tr("הזיכרון נוקה") + " · ${if (mb > 0) "+$mb MB · " else ""}${f * 100 / maxOf(t, 1)}% " + tr("פנוי"), Toast.LENGTH_LONG).show() }
        }.start()
    }

    /** Close one app: if it is on screen go home first, then free its memory. */
    private fun closeOne(svc: AccessibilityService, pkg: String) {
        val front = lastPkg == pkg
        if (front) goHome(svc)
        mainHandler.postDelayed({
            runCatching { svc.getSystemService(ActivityManager::class.java).killBackgroundProcesses(pkg) }
            opened.remove(pkg)
            Toast.makeText(svc, tr("האפליקציה נסגרה"), Toast.LENGTH_SHORT).show()
        }, if (front) 700 else 0)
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
            (pk + opened).distinct().forEach { runCatching { am.killBackgroundProcesses(it) } }
            opened.clear()
            // our own browser screens
            runCatching { am.appTasks.forEach { t -> if (t.taskInfo.baseActivity?.className?.endsWith("LauncherActivity") != true) t.finishAndRemoveTask() } }
            Toast.makeText(ctx, tr("כל האפליקציות נסגרו"), Toast.LENGTH_SHORT).show()
        }, 600)
    }
}
