package il.co.robokeff.tabletkeff

import android.accessibilityservice.AccessibilityService
import android.content.pm.ActivityInfo
import android.graphics.PixelFormat
import android.view.View
import android.view.WindowManager

/**
 * "Force landscape" for apps that only open upright: an invisible 1×1 window drawn by our accessibility
 * service above every app asks for landscape, and Android rotates the whole screen to match.
 * Off in admin mode, so the admin can use settings normally.
 */
object Rotation {
    private var view: View? = null

    fun update(svc: AccessibilityService) {
        val s = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        val want = s?.optBoolean("force_landscape", false) == true && s.optBoolean("landscape", true) && !Prefs.adminMode
        mainHandler.post { if (want) show(svc) else hide(svc) }
    }

    private fun show(svc: AccessibilityService) {
        if (view != null) return
        val v = View(svc)
        val lp = WindowManager.LayoutParams(1, 1, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT).apply { screenOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE }
        runCatching { svc.getSystemService(WindowManager::class.java).addView(v, lp); view = v }
    }

    fun hide(svc: AccessibilityService) {
        view?.let { runCatching { svc.getSystemService(WindowManager::class.java).removeView(it) } }
        view = null
    }
}
