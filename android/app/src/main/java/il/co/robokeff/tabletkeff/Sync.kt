package il.co.robokeff.tabletkeff

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.LocationManager
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Talks to the server every N seconds, applies the profile and runs commands. */
object Sync {
    private val exec = Executors.newSingleThreadScheduledExecutor()
    private var started = false
    @Volatile var intervalSec = 60L
    @Volatile private var lastAppsAt = 0L
    @Volatile private var forceApps = false
    /** The kiosk screen registers here to redraw after each sync */
    @Volatile var onChange: (() -> Unit)? = null
    /** The kiosk screen registers here to show messages from the panel */
    @Volatile var onMessage: ((String) -> Unit)? = null
    /** The kiosk screen registers here so the panel can open/close admin mode remotely */
    @Volatile var onAdminMode: ((Boolean) -> Unit)? = null

    fun start(ctx: Context) {
        if (started) return
        started = true
        loop(ctx.applicationContext, 3)
    }

    private fun loop(ctx: Context, delay: Long) {
        exec.schedule({
            runOnce(ctx)
            loop(ctx, intervalSec)
        }, delay, TimeUnit.SECONDS)
    }

    fun now(ctx: Context) {
        val app = ctx.applicationContext
        exec.execute { runOnce(app) }
    }

    /** Runs one sync and waits for it (used by the wake-up alarm while the screen is off). */
    fun nowBlocking(ctx: Context, timeoutSec: Long = 25) {
        val app = ctx.applicationContext
        runCatching { exec.submit { runOnce(app) }.get(timeoutSec, TimeUnit.SECONDS) }
    }

    private fun runOnce(ctx: Context) {
        Prefs.init(ctx)
        try {
            if (Prefs.deviceId == null && Prefs.enrollSecret == null) {
                // no QR (e.g. installed through another MDM): try open enrollment, if the admin turned it on
                runCatching {
                    val r = JSONObject(Api.rpc("device_enroll_open", JSONObject().put("p_info", Telemetry.basic(ctx).put("hybrid", !Policy.isOwner(ctx)))))
                    Prefs.deviceId = r.getString("device_id"); Prefs.deviceSecret = r.getString("device_secret")
                    log("enrolled (open) ${Prefs.deviceId}")
                }
            }
            if (Prefs.deviceId == null) {
                val secret = Prefs.enrollSecret ?: return
                val r = JSONObject(Api.rpc("device_enroll", JSONObject()
                    .put("p_enroll_secret", secret)
                    .put("p_info", Telemetry.basic(ctx))))
                Prefs.deviceId = r.getString("device_id")
                Prefs.deviceSecret = r.getString("device_secret")
                log("enrolled ${Prefs.deviceId}")
            }
            val fails = Prefs.exitFails
            val learned = Prefs.wifiPending
            val resp = withProfile(JSONObject(Api.rpc("device_sync", JSONObject()
                .put("p_device_id", Prefs.deviceId)
                .put("p_secret", Prefs.deviceSecret)
                .put("p_info", Telemetry.collect(ctx).put("exit_fails_new", fails).put("wifi_learned", learned).put("profile_hash", knownHash())))))
            if (fails > 0) Prefs.exitFails = (Prefs.exitFails - fails).coerceAtLeast(0)
            // crash reports saved since the last sync
            Crash.pending(ctx).takeIf { it.length() > 0 }?.let { c ->
                runCatching { Api.rpc("device_crash", JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret).put("p_reports", c)); Crash.sent(ctx) }
            }
            // quick commands (screen on/off, message, ring) right away – before the slower uploads and policies
            val quick = setOf("message", "buzz", "lock", "wake", "blackout")
            resp.optJSONArray("commands")?.let { c -> for (i in 0 until c.length()) c.optJSONObject(i)?.takeIf { it.optString("type") in quick }?.let { runCommand(ctx, it) } }
            // Wi-Fi networks learned on the tablet are now saved on the server (tablet + school)
            if (learned.length() > 0) Prefs.wifiPending = org.json.JSONArray()
            // keep the server copy locally too, so it works even after the app data is cleared
            resp.optJSONObject("device")?.optJSONArray("saved_wifi")?.let { Prefs.wifiSaved = Wifi.merge(Prefs.wifiSaved, it) }
            // extra details (storage, memory, IP…) every sync, installed apps every 6 hours or on request
            runCatching {
                val wantApps = forceApps || System.currentTimeMillis() - lastAppsAt > 6 * 3600_000L
                Api.rpc("device_details", JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret)
                    .put("p_info", Telemetry.details(ctx)).put("p_apps", if (wantApps) Telemetry.apps(ctx) else JSONObject.NULL))
                if (wantApps) { lastAppsAt = System.currentTimeMillis(); forceApps = false }
            }.onFailure { log("details failed", it) }
            val usage = Prefs.usage
            if (usage.length() > 0) runCatching {
                Api.rpc("device_usage", JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret).put("p_events", usage))
                val now = Prefs.usage
                val rest = org.json.JSONArray(); for (i in usage.length() until now.length()) rest.put(now.get(i))
                Prefs.usage = rest
            }.onFailure { log("usage upload failed", it) }
            Prefs.lastSync = resp
            Prefs.lastError = null
            intervalSec = resp.optLong("sync_interval_sec", 60).coerceIn(15, 900)
            applyProfile(ctx, resp)
            val cmds = resp.optJSONArray("commands")
            if (cmds != null) for (i in 0 until cmds.length()) cmds.getJSONObject(i).takeIf { it.optString("type") !in quick }?.let { runCommand(ctx, it) }
            selfUpdate(ctx, resp.optJSONObject("agent"))
        } catch (e: Exception) {
            log("sync failed", e)
            Prefs.lastError = e.message
            // device was deleted in the panel → enroll again as a new pending device
            if (e.message?.contains("unauthorized") == true) {
                Prefs.deviceId = null
                Prefs.deviceSecret = null
            }
        }
        mainHandler.post { onChange?.invoke() }
    }

    // ---------- profile ----------
    private fun applyProfile(ctx: Context, resp: JSONObject) {
        val profile = resp.optJSONObject("profile")
        mainHandler.post { Policy.setLockPackages(ctx) }
        if (profile == null) return
        val settings = profile.optJSONObject("settings") ?: JSONObject()
        Policy.setScreenTimeout(ctx, settings.optInt("screen_timeout_sec", 0))
        Policy.applyDeviceSettings(ctx, settings)
        runCatching { Filter.apply(ctx, profile) }

        // apps: install missing or outdated, remove ones that left the profile
        val wanted = mutableSetOf<String>()
        val apps = profile.optJSONArray("apps")
        if (apps != null) for (i in 0 until apps.length()) {
            val a = apps.optJSONObject(i) ?: continue
            val pkg = a.optString("package").trim()
            if (pkg.isEmpty()) continue
            wanted += pkg
            val url = a.optString("apk_url").trim()
            val want = a.optLong("version_code", 0)
            val have = Installer.installedVersion(ctx, pkg)
            if (url.isNotEmpty() && (have == null || (want > 0 && have < want))) {
                runCatching { Installer.installFromUrl(ctx, url) }.onFailure { log("install $pkg failed", it) }
            }
        }
        // every app of the profile (APK and Play) gets its permissions in advance – no prompts on the tablet
        val camBlocked = settings.optBoolean("block_camera", false)
        if (apps != null) for (i in 0 until apps.length()) apps.optJSONObject(i)?.let { ap ->
            val pk = ap.optString("package").trim()
            if (pk.isNotEmpty() && Installer.installedVersion(ctx, pk) != null)
                runCatching { Care.grantAll(ctx, pk, if (camBlocked) ap.optBoolean("camera_ok", false) else null) }
        }
        val managed = Prefs.managedApps
        (managed - wanted).forEach { pkg ->
            if (Installer.installedVersion(ctx, pkg) != null) Installer.uninstall(ctx, pkg)
        }
        Prefs.managedApps = wanted
        // Play-store apps (no APK): install them through the store by itself
        runCatching { PlayInstaller.check(ctx, profile) }
        // installed store apps: once a night, inside the update window, press "Update" on their store pages
        runCatching { AppUpdates.maybeRun(ctx, profile) }

        // screen-saver images
        val ss = settings.optJSONObject("screensaver")
        val imgs = ss?.optJSONArray("images")
        val want = mutableListOf<String>(); if (imgs != null) for (i in 0 until imgs.length()) imgs.optString(i).takeIf { it.startsWith("http") }?.let { want += it }
        if (want.joinToString("|") != Prefs.ssUrls) {
            val dir = File(ctx.filesDir, "ss"); dir.deleteRecursively(); dir.mkdirs()
            want.forEachIndexed { i, u -> runCatching { Installer.download(u, File(dir, "$i.img")) } }
            Prefs.ssUrls = want.joinToString("|")
        }
        // screen-saver video (a group's screensaver can be one looping video instead of pictures)
        val vUrl = ss?.takeIf { it.optBoolean("enabled") }?.optString("video")?.takeIf { it.startsWith("http") } ?: ""
        if (vUrl != Prefs.ssVideo) {
            val vdir = File(ctx.filesDir, "ssv"); vdir.deleteRecursively(); vdir.mkdirs()
            val ok = vUrl.isEmpty() || runCatching { Installer.download(vUrl, File(vdir, "video")) }.isSuccess
            if (ok) Prefs.ssVideo = vUrl else File(vdir, "video").delete()
        }

        // link icons for the home-screen tiles (cached by URL, only new ones are downloaded)
        runCatching {
            val dir = File(ctx.filesDir, "icons").apply { mkdirs() }
            val keep = mutableSetOf<String>()
            val links = org.json.JSONArray()
            profile.optJSONArray("links")?.let { a -> for (i in 0 until a.length()) links.put(a.get(i)) }
            // app icons too (shown for apps that still need to be installed)
            profile.optJSONArray("apps")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.optString("icon_url")?.let { u -> links.put(JSONObject().put("icon", u)) } }
            for (i in 0 until links.length()) {
                val u = links.optJSONObject(i)?.optString("icon")?.trim().orEmpty()
                if (!u.startsWith("http")) continue
                val f = File(dir, Icons.name(u)); keep += f.name
                if (!f.exists() || f.length() == 0L) runCatching { Installer.download(u, f) }.onFailure { f.delete() }
            }
            dir.listFiles()?.filter { it.name !in keep }?.forEach { it.delete() }
            mainHandler.post { onChange?.invoke() }
        }

        // brand logo
        val brand = profile.optJSONObject("brand")
        val logo = brand?.optString("logo_url")?.trim().orEmpty().let { if (it == "null") "" else it }
        if (logo.isNotEmpty() && logo != Prefs.logoUrl) {
            runCatching { Installer.download(logo, File(ctx.filesDir, "brand_logo.img")); Prefs.logoUrl = logo }
                .onFailure { log("logo failed", it) }
        } else if (logo.isEmpty() && Prefs.logoUrl != null) {
            File(ctx.filesDir, "brand_logo.img").delete(); Prefs.logoUrl = null
        }

        // wallpaper: profile setting wins, otherwise the brand's
        val wp = settings.optString("wallpaper_url").trim().ifEmpty {
            brand?.optString("wallpaper_url")?.trim().orEmpty().let { if (it == "null") "" else it }
        }
        if (wp.isNotEmpty() && wp != Prefs.wallpaperUrl) {
            runCatching {
                val f = File(ctx.filesDir, "wallpaper.img")
                Installer.download(wp, f)
                BitmapFactory.decodeFile(f.path)?.let { bmp ->
                    runCatching { WallpaperManager.getInstance(ctx).setBitmap(bmp) }
                }
                Prefs.wallpaperUrl = wp
            }.onFailure { log("wallpaper failed", it) }
        } else if (wp.isEmpty() && Prefs.wallpaperUrl != null) {
            File(ctx.filesDir, "wallpaper.img").delete()
            Prefs.wallpaperUrl = null
        }
    }

    // ---------- commands from the panel ----------
    internal fun runCommand(ctx: Context, cmd: JSONObject) {
        val id = cmd.getLong("id")
        val p = cmd.optJSONObject("payload") ?: JSONObject()
        val d = Policy.dpm(ctx)
        val a = Policy.admin(ctx)
        var ok = true
        var result = "בוצע"
        try {
            when (cmd.getString("type")) {
                "refresh" -> {}
                "restart_app" -> {
                    ack(id, true, "מפעיל מחדש")
                    val am = ctx.getSystemService(android.app.AlarmManager::class.java)
                    val pi = PendingIntent.getActivity(ctx, 7, Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
                    am.set(android.app.AlarmManager.RTC, System.currentTimeMillis() + 1500, pi)
                    android.os.Process.killProcess(android.os.Process.myPid()); return
                }
                "sync_apps" -> { forceApps = true; lastAppsAt = 0 }
                "message" -> { Remote.poke(ctx)
                    val text = p.optString("text")
                    if (!Overlay.message(ctx, text)) mainHandler.post {
                        ctx.startActivity(Intent(ctx, LauncherActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                        mainHandler.postDelayed({ onMessage?.invoke(text) }, 900)
                    } }
                "blackout" -> { Remote.poke(ctx); Overlay.blackout(ctx, p.optBoolean("on", true), p.optString("text"), p.optInt("minutes", 60)) }
                "lock" -> d.lockNow()
                "wake" -> {
                    Overlay.blackout(ctx, false, null, 0)
                    val pm = ctx.getSystemService(android.os.PowerManager::class.java)
                    @Suppress("DEPRECATION")
                    pm.newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "tk:wake").acquire(10_000)
                    mainHandler.post { ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
                }
                "buzz" -> { Remote.poke(ctx); mainHandler.post { Buzzer.buzz(ctx, p.optInt("seconds", 15)) } }
                "add_google_account" -> { PlayInstaller.openAddAccount(ctx); result = if (PlayInstaller.googleAccount(ctx) != null) "כבר מחובר חשבון" else "נפתח מסך הוספת חשבון" }
                "install_play" -> {
                    PlayInstaller.retryFailed()
                    // go to the home screen and start now (admin asked from the panel)
                    mainHandler.post { ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
                    Prefs.lastSync?.optJSONObject("profile")?.let { prof -> mainHandler.postDelayed({ Thread { PlayInstaller.check(ctx, prof, force = true) }.start() }, 2500) }
                    result = "ההתקנה מהחנות התחילה"
                }
                "update_apps" -> {
                    val prof = Prefs.lastSync?.optJSONObject("profile")
                        ?: throw IllegalStateException("הטאבלט עוד לא קיבל פרופיל. שייכו אותו לקבוצה שיש לה פרופיל")
                    mainHandler.post { ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
                    val r = PlayInstaller.updateAll(ctx, prof)
                    when {
                        r.startsWith("started:") -> result = "העדכון מהחנות התחיל (" + r.substringAfter(':') + " אפליקציות). המצב של כל אפליקציה יופיע בדף הטאבלט"
                        r == "none" -> result = "אין בטאבלט אפליקציות מהחנות לעדכן"
                        r == "busy" -> { ok = false; result = "הטאבלט באמצע התקנה או עדכון מהחנות. נסו שוב בעוד כמה דקות" }
                        r == "no_account" -> { ok = false; result = "אין חשבון Google בטאבלט, ובלי חשבון החנות לא מעדכנת. חברו חשבון: פעולות ← חיבור חשבון Google" }
                        r == "no_a11y" -> { ok = false; result = "שירות הנגישות של Tabletkeff כבוי בטאבלט, ובלעדיו אי אפשר ללחוץ 'עדכון' בחנות. הפעילו אותו: פעולות ← שליטה מרחוק" }
                        else -> { ok = false; result = r }
                    }
                }
                // remote control needs the accessibility service: open its settings (kiosk opens for 10 min)
                "open_a11y" -> {
                    Prefs.adminUntil = System.currentTimeMillis() + 10 * 60_000L
                    mainHandler.post {
                        ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                        mainHandler.postDelayed({
                            onAdminMode?.invoke(true)
                            mainHandler.postDelayed({ runCatching { ctx.startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }, 800)
                        }, 600)
                    }
                    result = "נפתחו הגדרות הנגישות בטאבלט"
                }
                "code_lock" -> { AppTimer.lockNow(); result = "המסך ננעל בקוד" }
                "code_unlock" -> { AppTimer.unlockNow(); result = "המסך נפתח" }
                "free_ram" -> { val mb = Care.freeRam(ctx); val (f, t) = Care.ramInfo(ctx); result = "שוחררו $mb MB · פנוי עכשיו $f מתוך $t MB" }
                "wipe_media" -> {
                    if (!Care.canWipeMedia()) { ack(id, false, "צריך קודם לאשר לטאבלטכיף 'גישה לכל הקבצים' – בפאנל: הרשאות מיוחדות ← Tabletkeff"); return }
                    result = "נמחקו ${Care.wipeMedia(ctx, p.optBoolean("downloads", false))} קבצים"
                }
                "special_access" -> result = Care.openSpecial(ctx, p.optString("package").ifEmpty { ctx.packageName }, onAdminMode)
                "unlock_kiosk" -> {
                    val m = p.optInt("minutes", 15)
                    Prefs.adminUntil = if (m <= 0) Long.MAX_VALUE else System.currentTimeMillis() + m * 60_000L
                    mainHandler.post {
                        ctx.startActivity(Intent(ctx, LauncherActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                        mainHandler.postDelayed({ onAdminMode?.invoke(true) }, 600)
                    }
                }
                "relock" -> {
                    Prefs.adminUntil = 0
                    mainHandler.post {
                        ctx.startActivity(Intent(ctx, LauncherActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                        mainHandler.postDelayed({ onAdminMode?.invoke(false) }, 600)
                    }
                }
                "reboot" -> { ack(id, true, "מאתחל"); d.reboot(a); return }
                "wipe" -> { ack(id, true, "מאפס"); d.wipeData(android.app.admin.DevicePolicyManager.WIPE_RESET_PROTECTION_DATA); return }
                "clear_app" -> {
                    val pkg = p.optString("package")
                    d.clearApplicationUserData(a, pkg, exec) { _, s -> log("cleared $pkg=$s") }
                }
                "install" -> Installer.installFromUrl(ctx, p.getString("apk_url"))
                "uninstall" -> Installer.uninstall(ctx, p.getString("package"))
                "update_agent" -> {
                    val url = Prefs.lastSync?.optJSONObject("agent")?.optString("apk_url").orEmpty()
                    if (url.isEmpty()) throw IllegalStateException("אין קובץ עדכון")
                    announceUpdate(Prefs.lastSync?.optJSONObject("agent")?.optInt("version_code", 0) ?: 0)
                    Installer.installFromUrl(ctx, url)
                }
                else -> { ok = false; result = "פקודה לא מוכרת" }
            }
        } catch (e: Exception) {
            ok = false
            result = e.message ?: e.toString()
        }
        ack(id, ok, result)
    }

    private fun ack(id: Long, ok: Boolean, result: String) {
        runCatching {
            Api.rpc("device_ack", JSONObject()
                .put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret)
                .put("p_command_id", id).put("p_ok", ok).put("p_result", result))
        }.onFailure { log("ack failed", it) }
    }

    private var lastUpdateTry = 0
    private var lastUpdateAt = 0L
    /** Home screen shows a "updating…" window while the new version downloads and installs. */
    @Volatile var onUpdating: ((Int) -> Unit)? = null
    private fun announceUpdate(v: Int) {
        Prefs.updatingTo = v
        mainHandler.post { onUpdating?.invoke(v) }
    }

    /** Admin menu "update version": check the server now and install a newer Tabletkeff if there is one. */
    /** Delta sync: the server leaves the (large) profile out when we already have this version. */
    private fun knownHash(): String = Prefs.lastSync?.takeIf { it.optJSONObject("profile") != null }?.optString("profile_hash").orEmpty()
    private fun withProfile(resp: JSONObject): JSONObject {
        if (resp.optBoolean("profile_same")) Prefs.lastSync?.optJSONObject("profile")?.let { resp.put("profile", it) }
        return resp
    }

    fun updateNow(ctx: Context, done: (String) -> Unit) {
        exec.execute {
            val msg = runCatching {
                val r = withProfile(JSONObject(Api.rpc("device_sync", JSONObject().put("p_device_id", Prefs.deviceId).put("p_secret", Prefs.deviceSecret)
                    .put("p_info", Telemetry.collect(ctx).put("profile_hash", knownHash())))))
                Prefs.lastSync = r
                val a = r.optJSONObject("agent")
                val v = a?.optInt("version_code", 0) ?: 0
                val url = a?.optString("apk_url").orEmpty()
                if (v > BuildConfig.VERSION_CODE && url.startsWith("https")) {
                    announceUpdate(v)
                    Installer.installFromUrl(ctx, url)
                    tr("מוריד ומתקין גרסה ") + v + "…"
                } else tr("הגרסה מעודכנת ✓") + " (v" + BuildConfig.VERSION_CODE + ")"
            }.getOrElse { tr("אין חיבור לשרת") + ": " + (it.message ?: "") }
            mainHandler.post { done(msg) }
        }
    }

    private fun selfUpdate(ctx: Context, agent: JSONObject?) {
        agent ?: return
        val v = agent.optInt("version_code", 0)
        val url = agent.optString("apk_url")
        // retry a failed update every 10 minutes (before: only once until the app restarted → stuck on the old version)
        if (v > BuildConfig.VERSION_CODE && url.startsWith("https") && (v != lastUpdateTry || System.currentTimeMillis() - lastUpdateAt > 10 * 60_000L)) {
            lastUpdateTry = v; lastUpdateAt = System.currentTimeMillis()
            log("self update to $v")
            announceUpdate(v)
            runCatching { Installer.installFromUrl(ctx, url) }.onFailure { log("self update failed", it) }
        }
    }
}

/** Loud alarm sound so a lost tablet can be found. */
object Buzzer {
    private var player: android.media.Ringtone? = null
    fun buzz(ctx: Context, seconds: Int) {
        runCatching {
            val am = ctx.getSystemService(android.media.AudioManager::class.java)
            am.setStreamVolume(android.media.AudioManager.STREAM_ALARM,
                am.getStreamMaxVolume(android.media.AudioManager.STREAM_ALARM), 0)
            val uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM)
                ?: android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE)
            player?.stop()
            player = android.media.RingtoneManager.getRingtone(ctx, uri)?.apply {
                audioAttributes = android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_ALARM).build()
                isLooping = true
                play()
            }
            mainHandler.postDelayed({ player?.stop() }, seconds.coerceIn(3, 60) * 1000L)
        }.onFailure { log("buzz failed", it) }
    }
}

/** Battery, location, Wi-Fi, versions. */
object Telemetry {
    fun basic(ctx: Context): JSONObject = JSONObject()
        .put("manufacturer", Build.MANUFACTURER)
        .put("model", Build.MODEL)
        .put("android_version", Build.VERSION.RELEASE)
        .put("app_version", BuildConfig.VERSION_CODE)
        .put("app_updated_at", runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime }.getOrDefault(0L))

    @Suppress("DEPRECATION")
    fun details(ctx: Context): JSONObject {
        val j = JSONObject()
        j.put("remote_ready", KioskAccessibilityService.instance != null)
        j.put("live", Live.connected)
        j.put("google_account", PlayInstaller.googleAccount(ctx) ?: JSONObject.NULL)
        j.put("play_status", JSONObject(PlayInstaller.status as Map<*, *>))
        // Wi-Fi: current network + every network Android has saved on this tablet
        runCatching {
            @Suppress("DEPRECATION")
            val wm = ctx.applicationContext.getSystemService(android.net.wifi.WifiManager::class.java)
            @Suppress("DEPRECATION") val info = wm.connectionInfo
            val cur = info?.ssid?.trim('"')?.takeIf { it.isNotBlank() && it != "<unknown ssid>" && info.networkId != -1 }
            if (cur != null) j.put("wifi_current", JSONObject().put("ssid", cur).put("rssi", info.rssi).put("level", android.net.wifi.WifiManager.calculateSignalLevel(info.rssi, 5)).put("mbps", info.linkSpeed))
            @Suppress("DEPRECATION")
            val saved = wm.configuredNetworks?.map { it.SSID.trim('"') }?.filter { it.isNotBlank() }?.distinct() ?: emptyList()
            val withPass = (0 until Prefs.wifiSaved.length()).mapNotNull { Prefs.wifiSaved.optJSONObject(it) }.filter { it.optString("password").isNotEmpty() }.map { it.optString("ssid") }.toSet()
            j.put("wifi_configured", org.json.JSONArray(saved.map { JSONObject().put("ssid", it).put("has_password", it in withPass) }))
            val inRange = runCatching { wm.scanResults.sortedByDescending { it.level }.map { it.SSID }.filter { it.isNotBlank() }.distinct().take(15) }.getOrDefault(emptyList())
            j.put("wifi_in_range", org.json.JSONArray(inRange))
        }
        runCatching {
            val st = android.os.StatFs(android.os.Environment.getDataDirectory().path)
            j.put("storage_total_gb", st.totalBytes / 1e9).put("storage_free_gb", st.availableBytes / 1e9)
        }
        runCatching {
            val mi = android.app.ActivityManager.MemoryInfo()
            ctx.getSystemService(android.app.ActivityManager::class.java).getMemoryInfo(mi)
            j.put("ram_total_gb", mi.totalMem / 1e9).put("ram_free_gb", mi.availMem / 1e9)
        }
        runCatching {
            val wm = ctx.applicationContext.getSystemService(WifiManager::class.java)
            val ci = wm.connectionInfo
            j.put("wifi_rssi", ci.rssi).put("wifi_speed_mbps", ci.linkSpeed)
            val ip = ci.ipAddress
            if (ip != 0) j.put("ip", "${ip and 255}.${ip shr 8 and 255}.${ip shr 16 and 255}.${ip shr 24 and 255}")
            j.put("mac", ci.macAddress)
        }
        runCatching { j.put("serial", Build.getSerial()) }
        j.put("uptime_min", android.os.SystemClock.elapsedRealtime() / 60000)
        j.put("security_patch", Build.VERSION.SECURITY_PATCH)
        j.put("sdk", Build.VERSION.SDK_INT)
        j.put("brand", Build.BRAND)
        j.put("device_owner", Policy.isOwner(ctx))
        j.put("kiosk_locked", !Prefs.adminMode)
        j.put("files_access", Care.canWipeMedia())
        runCatching {
            val pm = ctx.getSystemService(android.os.PowerManager::class.java)
            j.put("screen_on", pm.isInteractive)
        }
        runCatching {
            val dm = ctx.resources.displayMetrics
            j.put("screen", "${dm.widthPixels}x${dm.heightPixels}")
        }
        j.put("agent_version", BuildConfig.VERSION_NAME)
        return j
    }

    fun apps(ctx: Context): org.json.JSONArray {
        val pm = ctx.packageManager
        val arr = org.json.JSONArray()
        pm.getInstalledPackages(0).forEach { p ->
            val ai = p.applicationInfo ?: return@forEach
            val system = (ai.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
            if (system && pm.getLaunchIntentForPackage(p.packageName) == null) return@forEach
            arr.put(JSONObject().put("package", p.packageName).put("name", pm.getApplicationLabel(ai).toString())
                .put("version", p.versionName ?: "").put("code", p.longVersionCode).put("system", system))
        }
        return arr
    }

    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    fun collect(ctx: Context): JSONObject {
        val j = basic(ctx)
        ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let { b ->
            val level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            if (level >= 0) j.put("battery", level * 100 / scale)
            j.put("charging", b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0)
        }
        runCatching {
            val lm = ctx.getSystemService(LocationManager::class.java)
            val best = lm.getProviders(true).mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
                .maxByOrNull { it.time }
            if (best != null) j.put("lat", best.latitude).put("lng", best.longitude)
            // ask for a fresh fix for next time
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.getCurrentLocation(LocationManager.NETWORK_PROVIDER, null, ctx.mainExecutor) { }
            }
        }
        runCatching {
            val wm = ctx.applicationContext.getSystemService(WifiManager::class.java)
            val ssid = wm.connectionInfo?.ssid?.trim('"')
            if (!ssid.isNullOrBlank() && ssid != "<unknown ssid>") j.put("ssid", ssid)
        }
        j.put("kiosk_state", when {
            Prefs.adminMode -> "admin"
            Schedule.isOpen(Prefs.lastSync) -> "open"
            else -> "closed"
        })
        return j
    }
}

/** Silent install / uninstall (allowed because we are device owner). */
object Installer {
    fun installedVersion(ctx: Context, pkg: String): Long? = try {
        ctx.packageManager.getPackageInfo(pkg, 0).longVersionCode
    } catch (e: PackageManager.NameNotFoundException) {
        null
    }

    fun download(url: String, to: File) {
        var u = URL(url)
        var redirects = 0
        while (true) {
            val c = u.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = true
            c.connectTimeout = 20000
            c.readTimeout = 60000
            val code = c.responseCode
            if (code in 300..399 && redirects++ < 5) {
                u = URL(u, c.getHeaderField("Location")); c.disconnect(); continue
            }
            if (code !in 200..299) { c.disconnect(); throw IllegalStateException("הורדה נכשלה ($code)") }
            c.inputStream.use { input -> to.outputStream().use { input.copyTo(it) } }
            c.disconnect()
            return
        }
    }

    fun installFromUrl(ctx: Context, url: String) {
        val f = File(ctx.cacheDir, "dl-${System.currentTimeMillis()}.apk")
        try {
            if (url.endsWith(".parts.json")) {
                // a big APK uploaded in parts (storage allows 50MB per file): download every part and join them
                val tmp = File(ctx.cacheDir, "parts-${System.currentTimeMillis()}.json")
                download(url, tmp)
                val j = org.json.JSONObject(tmp.readText()); tmp.delete()
                val parts = j.getJSONArray("parts")
                f.outputStream().use { out ->
                    for (i in 0 until parts.length()) {
                        val p = File(ctx.cacheDir, "part-$i")
                        download(parts.getString(i), p)
                        p.inputStream().use { it.copyTo(out) }
                        p.delete()
                    }
                }
                if (j.optLong("size", 0) > 0 && f.length() != j.optLong("size")) throw IllegalStateException("קובץ חלקי (${f.length()})")
            } else download(url, f)
            install(ctx, f)
        } finally {
            f.delete()
        }
    }

    private fun install(ctx: Context, apk: File) {
        Policy.allowInstalls(ctx, true)
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        val sid = pi.createSession(params)
        pi.openSession(sid).use { s ->
            s.openWrite("app.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                s.fsync(out)
            }
            s.commit(statusIntent(ctx, sid).intentSender)
        }
    }

    fun uninstall(ctx: Context, pkg: String) {
        ctx.packageManager.packageInstaller.uninstall(pkg, statusIntent(ctx, pkg.hashCode()).intentSender)
    }

    private fun statusIntent(ctx: Context, code: Int) = PendingIntent.getBroadcast(
        ctx, code, Intent(ctx, InstallResultReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
    )
}

class InstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)
        log("install status=$status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) Policy.allowInstalls(ctx, false)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION")
            val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
            confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { ctx.startActivity(it) }
        }
        mainHandler.post { Sync.onChange?.invoke() }
    }
}


/** Home-screen link icons, cached on disk by URL. */
object Icons {
    fun name(url: String): String = java.security.MessageDigest.getInstance("MD5").digest(url.toByteArray()).joinToString("") { "%02x".format(it) } + ".img"
    private val mem = android.util.LruCache<String, android.graphics.Bitmap>(120)
    fun get(ctx: Context, url: String?): android.graphics.Bitmap? {
        if (url.isNullOrBlank()) return null
        mem.get(url)?.let { return it }
        val f = File(File(ctx.filesDir, "icons"), name(url))
        if (!f.exists()) return null
        val o = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeFile(f.path, o)
        var sample = 1; while (o.outWidth / sample > 512 || o.outHeight / sample > 512) sample *= 2
        val b = android.graphics.BitmapFactory.decodeFile(f.path, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        // tiny favicons (16px) look broken: treat as missing
        if (b.width < 24) return null
        mem.put(url, b); return b
    }
}


/** Wi-Fi networks + passwords remembered on the tablet. */
object Wifi {
    fun merge(a: org.json.JSONArray, b: org.json.JSONArray): org.json.JSONArray {
        val m = LinkedHashMap<String, JSONObject>()
        for (arr in listOf(a, b)) for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { n -> n.optString("ssid").trim().takeIf { it.isNotEmpty() }?.let { m[it] = JSONObject().put("ssid", it).put("password", n.optString("password")) } }
        return org.json.JSONArray(m.values.toList())
    }
    /** Called after a successful manual connection: remember here and report to the panel. */
    fun learn(ssid: String, password: String) {
        val one = org.json.JSONArray().put(JSONObject().put("ssid", ssid).put("password", password))
        Prefs.wifiSaved = merge(Prefs.wifiSaved, one)
        Prefs.wifiPending = merge(Prefs.wifiPending, one)
    }
}


/**
 * Keeps the tablet reachable while the screen is off: Android "Doze" freezes normal timers,
 * but an allow-while-idle alarm wakes us every few minutes (and briefly allows network), so
 * commands from the panel still arrive.
 */
class WakeSyncReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val pending = goAsync()
        Thread {
            try { Prefs.init(ctx); Sync.nowBlocking(ctx) } finally { schedule(ctx); pending.finish() }
        }.start()
    }
    companion object {
        fun schedule(ctx: Context, minutes: Long = 5) {
            val am = ctx.getSystemService(android.app.AlarmManager::class.java) ?: return
            val pi = PendingIntent.getBroadcast(ctx, 41, Intent(ctx, WakeSyncReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            runCatching { am.setAndAllowWhileIdle(android.app.AlarmManager.ELAPSED_REALTIME_WAKEUP, android.os.SystemClock.elapsedRealtime() + minutes * 60_000, pi) }
        }
    }
}
