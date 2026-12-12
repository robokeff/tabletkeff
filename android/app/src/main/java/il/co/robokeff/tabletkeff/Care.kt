package il.co.robokeff.tabletkeff

import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.PermissionInfo
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import java.io.File

/** Tablet care: approve app permissions in advance, free memory, delete photos, special-access screens. */
object Care {
    private val h = Handler(Looper.getMainLooper())
    @Volatile private var lastAuto = 0L

    // ---------- permissions approved in advance (like Scalefusion) ----------
    /** Every runtime permission the app asks for is granted by the device owner, so it never shows a prompt. */
    fun grantAll(ctx: Context, pkg: String, camera: Boolean? = null) {
        if (!Policy.isOwner(ctx)) return
        val d = ctx.getSystemService(DevicePolicyManager::class.java)
        val a = Policy.admin(ctx)
        val info: PackageInfo = runCatching { ctx.packageManager.getPackageInfo(pkg, PackageManager.GET_PERMISSIONS) }.getOrNull() ?: return
        info.requestedPermissions?.forEach { perm ->
            val pi = runCatching { ctx.packageManager.getPermissionInfo(perm, 0) }.getOrNull() ?: return@forEach
            if (pi.protection == PermissionInfo.PROTECTION_DANGEROUS) {
                // camera: only the apps the profile allows, when the camera is blocked for the rest
                val state = if (perm == android.Manifest.permission.CAMERA && camera == false) DevicePolicyManager.PERMISSION_GRANT_STATE_DENIED
                    else DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
                runCatching { d.setPermissionGrantState(a, pkg, perm, state) }
            }
        }
    }

    /** Special accesses Android lets only a person turn on (over other apps, all files, battery, system settings, usage). */
    fun missingSpecial(ctx: Context, pkg: String): List<Pair<String, Intent>> {
        val req = runCatching { ctx.packageManager.getPackageInfo(pkg, PackageManager.GET_PERMISSIONS).requestedPermissions?.toSet() }.getOrNull() ?: emptySet()
        val u = Uri.parse("package:$pkg")
        val out = mutableListOf<Pair<String, Intent>>()
        val ops = ctx.getSystemService(android.app.AppOpsManager::class.java)
        val uid = runCatching { ctx.packageManager.getApplicationInfo(pkg, 0).uid }.getOrDefault(-1)
        fun allowed(op: String) = runCatching { ops.unsafeCheckOpNoThrow(op, uid, pkg) == android.app.AppOpsManager.MODE_ALLOWED }.getOrDefault(false)
        if ("android.permission.SYSTEM_ALERT_WINDOW" in req && !allowed(android.app.AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW))
            out += "תצוגה מעל אפליקציות" to Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, u)
        if ("android.permission.MANAGE_EXTERNAL_STORAGE" in req && !allowed("android:manage_external_storage"))
            out += "גישה לכל הקבצים" to Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, u)
        if ("android.permission.WRITE_SETTINGS" in req && !allowed(android.app.AppOpsManager.OPSTR_WRITE_SETTINGS))
            out += "שינוי הגדרות מערכת" to Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, u)
        if ("android.permission.PACKAGE_USAGE_STATS" in req && !allowed(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS))
            out += "גישה לנתוני שימוש" to Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        val pm = ctx.getSystemService(android.os.PowerManager::class.java)
        if ("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" in req && !pm.isIgnoringBatteryOptimizations(pkg))
            out += "בלי חיסכון סוללה" to Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        return out
    }

    /** Opens the special-access screens of one app on the tablet, settings allowed for 10 minutes, then it locks back. */
    fun openSpecial(ctx: Context, pkg: String, onAdmin: ((Boolean) -> Unit)?): String {
        val list = missingSpecial(ctx, pkg)
        val screens = if (list.isEmpty()) listOf("מסך האפליקציה" to Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))) else list
        Prefs.adminUntil = System.currentTimeMillis() + 10 * 60_000L
        h.post {
            ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
            h.postDelayed({
                onAdmin?.invoke(true)
                // started last = shown first; "back" moves to the next screen
                h.postDelayed({ screens.reversed().forEach { (_, i) -> runCatching { ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } } }, 800)
            }, 600)
        }
        return if (list.isEmpty()) "אין הרשאות מיוחדות חסרות – נפתח מסך האפליקציה" else "נפתחו בטאבלט: " + list.joinToString(", ") { it.first } + " (ההגדרות פתוחות ל-10 דקות)"
    }

    // ---------- memory ----------
    /** Closes everything running in the background (not the app on screen, not Tabletkeff). → MB freed */
    fun freeRam(ctx: Context): Long {
        val am = ctx.getSystemService(ActivityManager::class.java)
        val before = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }.availMem
        val pm = ctx.packageManager
        pm.getInstalledApplications(0).forEach { ai ->
            if (ai.packageName != ctx.packageName && ai.packageName != "android")
                runCatching { am.killBackgroundProcesses(ai.packageName) }
        }
        runCatching { Runtime.getRuntime().gc() }
        val after = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }.availMem
        return ((after - before) / 1048576).coerceAtLeast(0)
    }

    fun ramInfo(ctx: Context): Pair<Long, Long> {
        val m = ActivityManager.MemoryInfo().also { ctx.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        return (m.availMem / 1048576) to (m.totalMem / 1048576)
    }

    /** Every 15 minutes: when free memory drops under 20%, refresh it by itself. */
    fun startAutoRam(ctx: Context) {
        val app = ctx.applicationContext
        val tick = object : Runnable {
            override fun run() {
                Thread {
                    runCatching {
                        val (free, total) = ramInfo(app)
                        // low memory, or once an hour while nobody uses the tablet (home screen)
                        val hourly = Kiosk.onHome && System.currentTimeMillis() - lastAuto > 60 * 60_000L
                        if ((total > 0 && free * 100 / total < 20) || hourly) { freeRam(app); lastAuto = System.currentTimeMillis() }
                    }
                }.start()
                h.postDelayed(this, 15 * 60_000L)
            }
        }
        h.postDelayed(tick, 5 * 60_000L)
    }

    // ---------- photos and videos ----------
    fun canWipeMedia() = Environment.isExternalStorageManager()

    /** Deletes photos, videos, screenshots and recordings (and downloads when asked). → files deleted */
    fun wipeMedia(ctx: Context, downloads: Boolean): Int {
        val root = Environment.getExternalStorageDirectory()
        val dirs = mutableListOf(Environment.DIRECTORY_DCIM, Environment.DIRECTORY_PICTURES, Environment.DIRECTORY_MOVIES,
            Environment.DIRECTORY_SCREENSHOTS, Environment.DIRECTORY_RECORDINGS, "Screenshots", "Recordings")
        if (downloads) dirs += Environment.DIRECTORY_DOWNLOADS
        var n = 0
        val gone = mutableListOf<String>()
        dirs.distinct().map { File(root, it) }.filter { it.exists() }.forEach { d ->
            d.walkBottomUp().forEach { f ->
                if (f == d) return@forEach
                if (f.isFile) { if (f.delete()) { n++; gone += f.absolutePath } } else f.delete()
            }
        }
        // the gallery forgets the deleted files
        runCatching {
            listOf(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, MediaStore.Video.Media.EXTERNAL_CONTENT_URI).forEach { uri ->
                gone.chunked(200).forEach { part ->
                    ctx.contentResolver.delete(uri, MediaStore.MediaColumns.DATA + " IN (" + part.joinToString(",") { "?" } + ")", part.toTypedArray())
                }
            }
        }
        runCatching { MediaScannerConnection.scanFile(ctx, dirs.map { File(root, it).absolutePath }.toTypedArray(), null, null) }
        return n
    }
}
