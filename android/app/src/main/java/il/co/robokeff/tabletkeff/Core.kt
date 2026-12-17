package il.co.robokeff.tabletkeff

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.util.Log
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar

const val TAG = "Tabletkeff"

/** Brand colours from the Tabletkeff logo */
object Brand {
    const val NAVY = 0xFF1E2B3E.toInt()
    const val BLUE = 0xFF5AB9E9.toInt()
    const val PINK = 0xFFD85984.toInt()
    const val GREEN = 0xFF8EB946.toInt()
    const val YELLOW = 0xFFF2B945.toInt()
    val TILES = intArrayOf(BLUE, PINK, GREEN, YELLOW)
}

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Prefs.init(this)
        Crash.install(this)
        if (Policy.isOwner(this)) runCatching { Policy.applyBaseline(this) }
        Sync.start(this)
        Kiosk.start(this)
        Remote.start(this)
        Live.start(this)
        WifiGuard.start(this)
        Care.startAutoRam(this)
        Remote.autoEnableA11y(this)
        WakeSyncReceiver.schedule(this, 1)
    }
}

val mainHandler = Handler(Looper.getMainLooper())

/** Everything the agent remembers between reboots (works offline). */
object Prefs {
    private lateinit var sp: SharedPreferences
    fun init(ctx: Context) {
        if (!::sp.isInitialized) sp = ctx.getSharedPreferences("tk", Context.MODE_PRIVATE)
    }

    var enrollSecret: String?
        get() = sp.getString("enroll_secret", null)
        set(v) = sp.edit().putString("enroll_secret", v).apply()
    var deviceId: String?
        get() = sp.getString("device_id", null)
        set(v) = sp.edit().putString("device_id", v).apply()
    var deviceSecret: String?
        get() = sp.getString("device_secret", null)
        set(v) = sp.edit().putString("device_secret", v).apply()
    /** last successful sync answer, used when there is no internet */
    var lastSync: JSONObject?
        get() = sp.getString("last_sync", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        set(v) = sp.edit().putString("last_sync", v?.toString()).apply()
    var managedApps: Set<String>
        get() = sp.getStringSet("managed_apps", emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("managed_apps", v).apply()
    var adminUntil: Long
        get() = sp.getLong("admin_until", 0)
        set(v) = sp.edit().putLong("admin_until", v).apply()
    var wallpaperUrl: String?
        get() = sp.getString("wallpaper_url", null)
        set(v) = sp.edit().putString("wallpaper_url", v).apply()
    var exitFails: Int
        get() = sp.getInt("exit_fails", 0)
        set(v) = sp.edit().putInt("exit_fails", v).apply()
    var logoUrl: String?
        get() = sp.getString("logo_url", null)
        set(v) = sp.edit().putString("logo_url", v).apply()
    var usage: org.json.JSONArray
        get() = sp.getString("usage", null)?.let { runCatching { org.json.JSONArray(it) }.getOrNull() } ?: org.json.JSONArray()
        set(v) = sp.edit().putString("usage", v.toString()).apply()
    var ssUrls: String
        get() = sp.getString("ss_urls", "") ?: ""
        set(v) = sp.edit().putString("ss_urls", v).apply()
    var ssVideo: String
        get() = sp.getString("ss_video", "") ?: ""
        set(v) = sp.edit().putString("ss_video", v).apply()
    var wifiSaved: org.json.JSONArray
        get() = sp.getString("wifi_saved", null)?.let { runCatching { org.json.JSONArray(it) }.getOrNull() } ?: org.json.JSONArray()
        set(v) = sp.edit().putString("wifi_saved", v.toString()).apply()
    var wifiPending: org.json.JSONArray
        get() = sp.getString("wifi_pending", null)?.let { runCatching { org.json.JSONArray(it) }.getOrNull() } ?: org.json.JSONArray()
        set(v) = sp.edit().putString("wifi_pending", v.toString()).apply()
    var lastVersion: Int
        get() = sp.getInt("last_version", 0)
        set(v) = sp.edit().putInt("last_version", v).apply()
    var updatingTo: Int
        get() = sp.getInt("updating_to", 0)
        set(v) = sp.edit().putInt("updating_to", v).apply()
    /** the night (yyyyMMdd of its evening) on which the nightly app-update pass already ran */
    var appUpdatesNight: String
        get() = sp.getString("app_updates_night", "") ?: ""
        set(v) = sp.edit().putString("app_updates_night", v).apply()
    /** When the "add Google account" screen was last opened (kept across restarts of the app). */
    var accountOpenedAt: Long
        get() = sp.getLong("account_opened_at", 0L)
        set(v) = sp.edit().putLong("account_opened_at", v).apply()
    var accountPending: Boolean
        get() = sp.getBoolean("account_pending", false)
        set(v) = sp.edit().putBoolean("account_pending", v).apply()
    var accountAsked: Boolean
        get() = sp.getBoolean("account_asked", false)
        set(v) = sp.edit().putBoolean("account_asked", v).apply()
    var a11yPending: Boolean
        get() = sp.getBoolean("a11y_pending", false)
        set(v) = sp.edit().putBoolean("a11y_pending", v).apply()
    var dnsHost: String
        get() = sp.getString("dns_host", "") ?: ""
        set(v) = sp.edit().putString("dns_host", v).apply()
    var permsDone: Boolean
        get() = sp.getBoolean("perms_done", false)
        set(v) = sp.edit().putBoolean("perms_done", v).apply()
    var lastError: String?
        get() = sp.getString("last_error", null)
        set(v) = sp.edit().putString("last_error", v).apply()

    val adminMode get() = System.currentTimeMillis() < adminUntil

    fun saveExtras(b: PersistableBundle?) {
        b ?: return
        b.getString("enroll_secret")?.let { enrollSecret = it }
    }
}

/** Calls the Supabase RPC functions (device_enroll / device_sync / device_ack). */
object Api {
    fun rpc(fn: String, body: JSONObject): String {
        val c = URL("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/$fn").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 15000
            c.readTimeout = 20000
            c.doOutput = true
            c.setRequestProperty("apikey", BuildConfig.SUPABASE_KEY)
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)
                ?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) throw IOException("HTTP $code: $text")
            return text
        } finally {
            c.disconnect()
        }
    }
}

/** Opening hours: manual override from the panel wins, otherwise the profile schedule. */
object Schedule {
    fun isOpen(sync: JSONObject?, now: Calendar = Calendar.getInstance()): Boolean {
        // school subscription ended (contract set to block): closed until it is renewed
        if (subBlocked(sync)) return false
        val dev = sync?.optJSONObject("device")
        // a timed lock/unlock that already ended counts as no override (works offline too)
        val ended = dev?.optString("manual_until")?.takeIf { it.isNotBlank() && it != "null" }?.let { u ->
            runCatching { java.time.OffsetDateTime.parse(u.replace(" ", "T").let { x -> if (Regex("[+-]\\d\\d$").containsMatchIn(x)) "$x:00" else x }).toInstant().toEpochMilli() < System.currentTimeMillis() }.getOrDefault(false)
        } ?: false
        if (dev != null && !dev.isNull("manual_state") && !ended) {
            when (dev.optString("manual_state")) {
                "open" -> return true
                "closed" -> return false
            }
        }
        val sch = sync?.optJSONObject("profile")?.optJSONObject("schedule") ?: return true
        if (!sch.optBoolean("enabled")) return true
        val day = sch.optJSONObject("days")
            ?.optJSONObject((now.get(Calendar.DAY_OF_WEEK) - 1).toString()) ?: return false
        val cur = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        return ranges(day).any { (o, c) -> cur in o until c }
    }

    /** A day can have several activity windows (breaks in between); old format = one open/close. */
    fun ranges(day: JSONObject): List<Pair<Int, Int>> {
        val out = mutableListOf<Pair<Int, Int>>()
        day.optJSONArray("ranges")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { r ->
            val o = mins(r.optString("open")); val c = mins(r.optString("close")); if (o != null && c != null && c > o) out += o to c } }
        if (out.isEmpty()) { val o = mins(day.optString("open")); val c = mins(day.optString("close")); if (o != null && c != null) out += o to c }
        return out.sortedBy { it.first }
    }

    fun subBlocked(sync: JSONObject?) = sync?.optJSONObject("subscription")?.let { it.optBoolean("expired") && it.optString("action") == "block" } == true

    fun mins(s: String): Int? {
        val p = s.split(":")
        if (p.size != 2) return null
        return (p[0].toIntOrNull() ?: return null) * 60 + (p[1].toIntOrNull() ?: return null)
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        Prefs.init(ctx)
        Sync.now(ctx)
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}

fun log(msg: String, e: Throwable? = null) {
    if (e != null) Log.w(TAG, msg, e) else Log.i(TAG, msg)
}

val isAtLeast33 get() = Build.VERSION.SDK_INT >= 33


/**
 * Crash reports: an unexpected error is saved on the tablet (the app restarts by itself as the home screen)
 * and sent to the panel on the next sync, so problems show up before a school calls.
 */
object Crash {
    private const val KEY = "tk_crashes"
    fun install(ctx: Context) {
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            runCatching {
                val sp = ctx.getSharedPreferences(KEY, Context.MODE_PRIVATE)
                val arr = org.json.JSONArray(sp.getString("list", "[]"))
                val sw = java.io.StringWriter(); e.printStackTrace(java.io.PrintWriter(sw))
                arr.put(org.json.JSONObject().put("at", System.currentTimeMillis()).put("thread", t.name)
                    .put("message", (e.javaClass.simpleName + ": " + (e.message ?: "")).take(300)).put("stack", sw.toString().take(4000))
                    .put("version", BuildConfig.VERSION_NAME))
                while (arr.length() > 10) arr.remove(0)
                sp.edit().putString("list", arr.toString()).commit()
            }
            prev?.uncaughtException(t, e)
        }
    }
    /** pending reports, removed once the server has them */
    fun pending(ctx: Context): org.json.JSONArray = runCatching { org.json.JSONArray(ctx.getSharedPreferences(KEY, Context.MODE_PRIVATE).getString("list", "[]")) }.getOrDefault(org.json.JSONArray())
    fun sent(ctx: Context) { ctx.getSharedPreferences(KEY, Context.MODE_PRIVATE).edit().putString("list", "[]").apply() }
}
