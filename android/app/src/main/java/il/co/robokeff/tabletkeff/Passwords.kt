package il.co.robokeff.tabletkeff

import android.content.Context
import android.net.Uri
import org.json.JSONObject

/**
 * "Block saving passwords" with exceptions (panel: profile → settings → 🔑).
 * The block itself is the Android restriction no_autofill (settings.restrictions.no_autofill), applied on every sync.
 * Exceptions come in settings.password_allow: [{kind: "site"|"app", value, name}].
 * The block is lifted only while an allowed app is on screen, or while our browser shows an allowed site
 * (sub-domains included), and comes back as soon as the student leaves it.
 */
object Passwords {
    @Volatile private var frontPkg: String? = null
    @Volatile private var browserHost: String? = null
    @Volatile private var lifted = false

    private fun settings(): JSONObject? = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
    fun blocked(s: JSONObject?) = s?.optJSONObject("restrictions")?.optBoolean("no_autofill", false) == true

    private fun allow(s: JSONObject?, kind: String): List<String> {
        val a = s?.optJSONArray("password_allow") ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .filter { it.optString("kind") == kind }
            .map { it.optString("value").trim().lowercase().removePrefix("www.") }
            .filter { it.isNotEmpty() && it != "null" }
    }
    fun appAllowed(s: JSONObject?, pkg: String) = allow(s, "app").contains(pkg.lowercase())
    fun hostAllowed(s: JSONObject?, host: String?): Boolean {
        val h = host?.lowercase()?.removePrefix("www.") ?: return false
        return allow(s, "site").any { h == it || h.endsWith(".$it") }
    }
    /** For our browser: should the page be hidden from the autofill service? */
    fun siteBlocked(url: String?): Boolean {
        val s = settings(); if (!blocked(s)) return false
        return !hostAllowed(s, url?.let { runCatching { Uri.parse(it).host }.getOrNull() })
    }

    fun onWindow(ctx: Context, pkg: String?) {
        if (pkg == null || pkg == "android" || pkg == "com.android.systemui" || pkg == "com.google.android.gms" ||
            pkg.contains("inputmethod") || pkg.contains("keyboard")) return   // keyboards and the autofill popup itself
        frontPkg = pkg
        update(ctx)
    }
    fun onPage(ctx: Context, url: String?) { browserHost = url?.let { runCatching { Uri.parse(it).host }.getOrNull() }; update(ctx) }
    fun leftBrowser(ctx: Context) { browserHost = null; update(ctx) }

    /** Re-applies the block: called on window changes, page changes and after every sync. */
    fun update(ctx: Context) {
        runCatching {
            if (!Policy.isOwner(ctx)) return
            val s = settings()
            if (!blocked(s)) { lifted = false; return }   // not blocked: the sync already cleared it
            val pkg = frontPkg
            val ok = when {
                pkg == null -> false
                pkg == ctx.packageName -> browserHost != null && hostAllowed(s, browserHost)
                else -> appAllowed(s, pkg)
            }
            val d = Policy.dpm(ctx); val a = Policy.admin(ctx)
            if (ok) d.clearUserRestriction(a, "no_autofill") else d.addUserRestriction(a, "no_autofill")
            if (ok != lifted) { lifted = ok; log("passwords: saving " + (if (ok) "allowed for " + (if (pkg == ctx.packageName) browserHost else pkg) else "blocked again")) }
        }
    }
}
