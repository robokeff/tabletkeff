package il.co.robokeff.tabletkeff

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Path
import android.os.Bundle
import android.util.Base64
import android.view.Display
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Remote screen control from the panel.
 * Idle: asks the server every few seconds whether the admin opened a remote session.
 * Active: sends a screenshot ~3 times a second and performs the taps / swipes / keys the admin sends.
 * Uses the Tabletkeff accessibility service (screenshots + gestures); it must be turned on once per tablet.
 */
object Remote {
    @Volatile private var started = false
    /** true while the admin watches: screen capture must stay allowed even if the profile blocks screenshots */
    @Volatile var sessionActive = false
    private val exec = Executors.newSingleThreadExecutor()
    private var screenW = 0; private var screenH = 0

    fun start(ctx: Context) {
        if (started) return; started = true
        val app = ctx.applicationContext
        Thread {
            var active = false
            while (true) {
                try {
                    if (Prefs.deviceId == null || Prefs.deviceSecret == null) { Thread.sleep(15_000); continue }
                    val svc = KioskAccessibilityService.instance
                    val body = JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret)
                    if (active) {
                        if (svc == null) body.put("p_status", "no_a11y")
                        else {
                            val q = lastQuality
                            shot(svc, q)?.let { (b64, w, h) -> body.put("p_frame", b64).put("p_w", w).put("p_h", h).put("p_status", "ok") }
                        }
                    }
                    val r = JSONObject(Api.rpc("device_remote", body))
                    val was = active
                    active = r.optBoolean("active")
                    if (active && !was) { log("remote: session started"); autoEnableA11y(app); setCapture(app, true); poke(app) }
                    if (!active && was) setCapture(app, false)
                    // teacher's classroom view: a small picture of this screen every few seconds
                    val watch = !active && r.optBoolean("watch")
                    if (watch != watching) { watching = watch; if (!active) setCapture(app, watch) }
                    if (watch && svc != null && System.currentTimeMillis() - lastThumb > 4_000) {
                        lastThumb = System.currentTimeMillis()
                        val pm = app.getSystemService(android.os.PowerManager::class.java)
                        val b64 = if (pm.isInteractive) shot(svc, 38, 360)?.first else ""
                        runCatching { Api.rpc("device_thumb", JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret).put("p_thumb", b64 ?: "")) }
                    }
                    lastQuality = r.optInt("quality", 50).coerceIn(20, 90)
                    r.optJSONArray("events")?.let { evs ->
                        // works even before the accessibility service is on
                        for (i in 0 until evs.length()) if (evs.optJSONObject(i)?.optString("t") == "open_a11y") openA11y(app)
                        if (svc != null) handle(app, svc, evs)
                    }
                    // while the admin is watching the screen stays on
                    if (active && System.currentTimeMillis() - keptOn > 5_000) {
                        keptOn = System.currentTimeMillis()
                        runCatching { @Suppress("DEPRECATION") app.getSystemService(android.os.PowerManager::class.java).newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK, "tk:remote-on").acquire(7_000) }
                    }
                    pause(if (active) 250 else if (watching) 4_000 else 6_000)
                } catch (t: Throwable) {
                    runCatching { Thread.sleep(if (active) 1_500 else 10_000) }
                }
            }
        }.apply { isDaemon = true; name = "tk-remote" }.start()
    }
    @Volatile private var lastQuality = 50
    private val waiter = Object()
    @Volatile private var keptOn = 0L
    @Volatile private var watching = false
    @Volatile private var lastThumb = 0L

    /** The panel opened a remote session (or sent a tap): turn the screen on and check right away. */
    fun poke(ctx: Context) {
        runCatching {
            val pm = ctx.getSystemService(android.os.PowerManager::class.java)
            if (!pm.isInteractive) {
                @Suppress("DEPRECATION")
                pm.newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "tk:remote").acquire(15_000)
            }
        }
        synchronized(waiter) { waiter.notifyAll() }
    }
    private fun pause(ms: Long) = synchronized(waiter) { waiter.wait(ms) }

    /** "block screenshots" in the profile also blacks out the remote view: lift it only during the session. */
    private fun setCapture(ctx: Context, on: Boolean) {
        sessionActive = on
        runCatching {
            if (!Policy.isOwner(ctx)) return
            val block = !on && Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("block_screenshots", false) == true
            Policy.dpm(ctx).setScreenCaptureDisabled(Policy.admin(ctx), block)
        }
    }

    /**
     * Turns our accessibility service on by itself – possible only if the tablet granted
     * WRITE_SECURE_SETTINGS once (adb). Android does not let a device owner do it otherwise.
     */
    fun autoEnableA11y(ctx: Context): Boolean {
        if (KioskAccessibilityService.instance != null) return true
        if (ctx.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") != android.content.pm.PackageManager.PERMISSION_GRANTED) return false
        return runCatching {
            val me = android.content.ComponentName(ctx, KioskAccessibilityService::class.java).flattenToString()
            val cur = android.provider.Settings.Secure.getString(ctx.contentResolver, android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
            if (!cur.split(':').contains(me)) android.provider.Settings.Secure.putString(ctx.contentResolver, android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, if (cur.isBlank()) me else "$cur:$me")
            android.provider.Settings.Secure.putInt(ctx.contentResolver, android.provider.Settings.Secure.ACCESSIBILITY_ENABLED, 1)
            true
        }.getOrDefault(false)
    }

    fun openA11y(ctx: Context) {
        if (autoEnableA11y(ctx)) return
        Prefs.a11yPending = true
        Prefs.adminUntil = System.currentTimeMillis() + 10 * 60_000L
        mainHandler.post {
            ctx.startActivity(android.content.Intent(ctx, LauncherActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
            mainHandler.postDelayed({
                Sync.onAdminMode?.invoke(true)
                mainHandler.postDelayed({
                    val comp = android.content.ComponentName(ctx, KioskAccessibilityService::class.java)
                    val direct = if (android.os.Build.VERSION.SDK_INT >= 33) android.content.Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                        .putExtra(android.content.Intent.EXTRA_COMPONENT_NAME, comp.flattenToString()).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK) else null
                    runCatching { ctx.startActivity(direct ?: throw IllegalStateException()) }.onFailure {
                        runCatching { ctx.startActivity(android.content.Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
                    }
                }, 800)
            }, 600)
        }
    }

    /** Screenshot through the accessibility service → JPEG (max 900px wide) → base64. */
    private fun shot(svc: KioskAccessibilityService, quality: Int, maxWidth: Int = 0): Triple<String, Int, Int>? {
        if (android.os.Build.VERSION.SDK_INT < 30) return null
        val latch = CountDownLatch(1)
        var out: Triple<String, Int, Int>? = null
        svc.takeScreenshot(Display.DEFAULT_DISPLAY, exec, object : AccessibilityService.TakeScreenshotCallback {
            override fun onSuccess(res: AccessibilityService.ScreenshotResult) {
                runCatching {
                    val hw = Bitmap.wrapHardwareBuffer(res.hardwareBuffer, res.colorSpace) ?: return@runCatching
                    val soft = hw.copy(Bitmap.Config.ARGB_8888, false); hw.recycle(); res.hardwareBuffer.close()
                    screenW = soft.width; screenH = soft.height
                    val maxW = if (maxWidth > 0) maxWidth else if (quality >= 70) 1280 else 900
                    val scale = minOf(1f, maxW.toFloat() / soft.width)
                    val bmp = if (scale < 1f) Bitmap.createScaledBitmap(soft, (soft.width * scale).toInt(), (soft.height * scale).toInt(), true) else soft
                    val bos = ByteArrayOutputStream()
                    bmp.compress(Bitmap.CompressFormat.JPEG, quality, bos)
                    out = Triple(Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP), soft.width, soft.height)
                    if (bmp !== soft) bmp.recycle(); soft.recycle()
                }
                latch.countDown()
            }
            override fun onFailure(code: Int) { latch.countDown() }
        })
        latch.await(3, TimeUnit.SECONDS)
        return out
    }

    /** Events from the panel. x / y are 0..1 of the screen. */
    private fun handle(ctx: Context, svc: KioskAccessibilityService, evs: JSONArray) {
        val w = if (screenW > 0) screenW else ctx.resources.displayMetrics.widthPixels
        val h = if (screenH > 0) screenH else ctx.resources.displayMetrics.heightPixels
        for (i in 0 until evs.length()) {
            val e = evs.optJSONObject(i) ?: continue
            runCatching {
                when (e.optString("t")) {
                    "tap", "long" -> {
                        val x = (e.optDouble("x") * w).toFloat(); val y = (e.optDouble("y") * h).toFloat()
                        val p = Path().apply { moveTo(x, y) }
                        val dur = if (e.optString("t") == "long") 900L else 60L
                        svc.dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(p, 0, dur)).build(), null, null)
                    }
                    "swipe" -> {
                        val p = Path().apply {
                            moveTo((e.optDouble("x") * w).toFloat(), (e.optDouble("y") * h).toFloat())
                            lineTo((e.optDouble("x2") * w).toFloat(), (e.optDouble("y2") * h).toFloat())
                        }
                        val dur = e.optLong("ms", 300).coerceIn(80, 2000)
                        svc.dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(p, 0, dur)).build(), null, null)
                    }
                    "key" -> when (e.optString("k")) {
                        "back" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
                        "home" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
                        "recents" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)
                        "notifications" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)
                        "settings" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS)
                        "lock" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN)
                        "shot" -> svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_TAKE_SCREENSHOT)
                        else -> {}
                    }
                    "text" -> {
                        // type into the focused field (adds to what is there)
                        val node = svc.rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                        if (node != null) {
                            val cur = if (e.optBoolean("replace")) "" else (node.text?.toString().orEmpty().takeIf { node.isShowingHintText.not() } ?: "")
                            val args = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cur + e.optString("s")) }
                            node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                        }
                    }
                    "enter" -> {
                        val node = svc.rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                        if (node != null && android.os.Build.VERSION.SDK_INT >= 30) node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
                    }
                    "wake" -> {
                        val pm = ctx.getSystemService(android.os.PowerManager::class.java)
                        @Suppress("DEPRECATION")
                        pm.newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "tk:remote").acquire(3000)
                    }
                    else -> {}
                }
                Unit
            }
        }
    }
}
