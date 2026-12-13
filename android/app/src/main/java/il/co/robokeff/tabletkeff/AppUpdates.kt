package il.co.robokeff.tabletkeff

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Nightly window for updating the store apps.
 * Profile settings: app_updates = "night" (default) | "off", app_updates_from / app_updates_to = hours (default 1–5).
 * Inside the window the install block is lifted (Policy), so the store can update apps in the background,
 * and once a night the agent also presses "Update" on each app's store page when the tablet is idle.
 * Outside the window every sync puts the block back.
 */
object AppUpdates {
    fun inWindow(s: JSONObject?): Boolean {
        if ((s?.optString("app_updates", "night") ?: "night") == "off") return false
        val from = (s?.optInt("app_updates_from", 1) ?: 1).coerceIn(0, 23)
        val to = (s?.optInt("app_updates_to", 5) ?: 5).coerceIn(0, 23)
        if (from == to) return false
        val h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        return if (from < to) h in from until to else (h >= from || h < to)
    }

    fun inWindow(): Boolean = inWindow(Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings"))

    fun maybeRun(ctx: Context, profile: JSONObject) {
        if (!inWindow(profile.optJSONObject("settings"))) return
        // not while someone is using the tablet: on the home screen and untouched for 10 minutes
        if (Prefs.adminMode || !Kiosk.onHome || Kiosk.idleSec() < 600) return
        // the night is named after its evening, so 23:00 and 03:00 count as the same night
        val night = SimpleDateFormat("yyyyMMdd", Locale.US).format(Date(System.currentTimeMillis() - 12 * 3600_000L))
        if (Prefs.appUpdatesNight == night) return
        val r = PlayInstaller.updateAll(ctx, profile)
        log("nightly app updates: $r")
        if (r.startsWith("started") || r == "none") Prefs.appUpdatesNight = night
    }
}
