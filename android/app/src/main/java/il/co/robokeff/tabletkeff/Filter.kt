package il.co.robokeff.tabletkeff

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.UserManager
import org.json.JSONObject

/**
 * Content filter for kids:
 *  - system-wide family DNS (blocks adult content, forces SafeSearch and YouTube restricted mode)
 *  - social networks blocked in the browser and their apps hidden
 *  - extra blocked domains and words chosen in the panel
 * Links the admin put in the profile are never blocked.
 */
object Filter {
    val SOCIAL_DOMAINS = listOf(
        "facebook.com", "fb.com", "fb.watch", "messenger.com", "instagram.com", "threads.net",
        "tiktok.com", "tiktokv.com", "snapchat.com", "twitter.com", "x.com", "t.co",
        "reddit.com", "pinterest.com", "tumblr.com", "discord.com", "discord.gg",
        "telegram.org", "t.me", "web.telegram.org", "whatsapp.com", "web.whatsapp.com",
        "linkedin.com", "vk.com", "ok.ru", "likee.video", "kwai.com", "bereal.com",
        "omegle.com", "ome.tv", "chatroulette.com", "twitch.tv", "kick.com", "roblox.com",
        "wechat.com", "weibo.com", "quora.com", "ask.fm", "tellonym.me", "yubo.live",
    )
    /** Built-in apps that show up in Android's taskbar and app list; hidden unless the profile includes them. */
    val SYSTEM_APPS = listOf(
        "com.android.chrome", "com.google.android.youtube", "com.google.android.apps.youtube.music", "com.google.android.apps.youtube.kids",
        "com.google.android.apps.nbu.files", "com.google.android.contacts", "com.android.contacts", "com.google.android.apps.photos",
        "com.google.android.gm", "com.google.android.apps.maps", "com.google.android.apps.messaging", "com.google.android.dialer",
        "com.google.android.calendar", "com.google.android.apps.docs", "com.google.android.videos", "com.google.android.apps.tachyon",
        "com.google.android.googlequicksearchbox", "com.google.android.apps.googleassistant", "com.google.android.keep",
        "com.android.camera", "com.android.camera2", "com.google.android.GoogleCamera", "com.mediatek.camera", "com.android.gallery3d",
        "com.android.browser", "com.android.email", "com.android.calendar", "com.android.music", "com.android.soundrecorder",
        "com.android.deskclock", "com.google.android.deskclock", "com.android.calculator2", "com.google.android.calculator", "com.android.fmradio",
    )
    val SOCIAL_APPS = listOf(
        "com.facebook.katana", "com.facebook.lite", "com.facebook.orca", "com.facebook.mlite",
        "com.instagram.android", "com.instagram.lite", "com.instagram.barcelona",
        "com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.zhiliaoapp.musically.go",
        "com.snapchat.android", "com.twitter.android", "com.twitter.android.lite",
        "com.reddit.frontpage", "com.pinterest", "com.tumblr", "com.discord",
        "org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram",
        "com.whatsapp", "com.whatsapp.w4b", "com.linkedin.android", "com.vkontakte.android",
        "video.like", "com.kwai.video", "com.bereal.ft", "tv.twitch.android.app",
        "com.tencent.mm", "com.roblox.client", "com.yubo.android",
    )
    // strong adult words in URLs (EN/HE). DNS does the real work; this is a second layer in the browser.
    private val ADULT_WORDS = listOf("porn", "xxx", "xvideos", "xnxx", "hentai", "nsfw", "sex", "escort", "onlyfans", "nude", "erotic", "פורנו", "סקס", "עירום", "ליווי")
    // gambling / adult categories by known domains
    private val ADULT_DOMAINS = listOf("pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "onlyfans.com", "chaturbate.com", "stripchat.com", "bet365.com", "888.com", "pokerstars.com")

    private val DNS = mapOf(
        "family" to "family-filter-dns.cleanbrowsing.org",  // adult + proxies + mixed content, SafeSearch + YouTube restricted
        "adult" to "adult-filter-dns.cleanbrowsing.org",    // adult only, SafeSearch
    )

    private fun hostMatch(host: String, list: Collection<String>) = list.any { host == it || host.endsWith(".$it") }
    private fun strList(s: JSONObject?, k: String): List<String> {
        val a = s?.optJSONArray(k) ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optString(it).trim().lowercase().removePrefix("www.").takeIf { x -> x.isNotEmpty() } }
    }

    /** Hosts the admin explicitly put in the profile (always allowed). */
    fun profileHosts(profile: JSONObject?): Set<String> {
        val out = mutableSetOf<String>()
        profile?.optJSONArray("links")?.let { a ->
            for (i in 0 until a.length()) a.optJSONObject(i)?.optString("url")?.let { u -> Uri.parse(u.trim()).host?.lowercase()?.removePrefix("www.")?.let { out += it } }
        }
        return out
    }

    /** Returns a reason if the URL must be blocked, null when it's fine. */
    fun blockReason(url: Uri, profile: JSONObject?): String? {
        val s = profile?.optJSONObject("settings")
        val host = url.host?.lowercase()?.removePrefix("www.") ?: return null
        val explicit = profileHosts(profile)
        // an exact link from the profile wins, unless the admin listed it as blocked
        val extraBlocked = strList(s, "blocked_domains")
        if (hostMatch(host, extraBlocked)) return tr("האתר הזה חסום")
        if (explicit.contains(host)) return null
        if (s?.optBoolean("block_social", true) != false && hostMatch(host, SOCIAL_DOMAINS)) return tr("רשתות חברתיות חסומות")
        if ((s?.optString("content_filter", "family") ?: "family") != "off") {
            val full = url.toString().lowercase()
            if (hostMatch(host, ADULT_DOMAINS) || ADULT_WORDS.any { full.contains(it) } ||
                strList(s, "blocked_words").any { it.isNotEmpty() && full.contains(it) }) return tr("התוכן הזה לא מתאים")
        }
        return null
    }

    /** Google / Bing / DuckDuckGo / YouTube: force safe search in the browser too. */
    fun safeUrl(url: Uri, profile: JSONObject?): Uri? {
        val s = profile?.optJSONObject("settings")
        if ((s?.optString("content_filter", "family") ?: "family") == "off") return null
        val host = url.host?.lowercase() ?: return null
        fun withParam(k: String, v: String) = if (url.getQueryParameter(k) == v) null else url.buildUpon().apply {
            clearQuery(); url.queryParameterNames.filter { it != k }.forEach { n -> url.getQueryParameters(n).forEach { appendQueryParameter(n, it) } }
            appendQueryParameter(k, v)
        }.build()
        return when {
            host.contains("google.") && (url.path?.startsWith("/search") == true || url.path == "/") && url.getQueryParameter("q") != null -> withParam("safe", "active")
            host.endsWith("bing.com") && url.path?.startsWith("/search") == true -> withParam("adlt", "strict")
            host.endsWith("duckduckgo.com") && url.getQueryParameter("q") != null -> withParam("kp", "1")
            else -> null
        }
    }

    /** Device level: family DNS + hide social apps + Chrome policy. Runs on the sync thread. */
    fun apply(ctx: Context, profile: JSONObject) {
        if (!Policy.isOwner(ctx)) return
        val d = Policy.dpm(ctx); val a = Policy.admin(ctx)
        val s = profile.optJSONObject("settings") ?: JSONObject()
        val level = s.optString("content_filter", "family")
        // 1) private DNS for the whole tablet (all apps, not only our browser)
        runCatching {
            // "block ads": AdGuard DNS blocks ad and tracker servers in every app (family = also adult content + safe search)
            val host = if (s.optBoolean("block_ads", false)) (if (level == "off") "dns.adguard-dns.com" else "family.adguard-dns.com") else DNS[level]
            if (host != null) {
                if (Prefs.dnsHost != host) { val r = d.setGlobalPrivateDnsModeSpecifiedHost(a, host); if (r == 0) Prefs.dnsHost = host }
                d.addUserRestriction(a, UserManager.DISALLOW_CONFIG_PRIVATE_DNS)
            } else if (Prefs.dnsHost.isNotEmpty()) {
                d.clearUserRestriction(a, UserManager.DISALLOW_CONFIG_PRIVATE_DNS)
                d.setGlobalPrivateDnsModeOpportunistic(a); Prefs.dnsHost = ""
            }
        }
        // 2) social apps: hidden unless the admin put that app in the profile
        val wanted = mutableSetOf<String>()
        profile.optJSONArray("apps")?.let { arr -> for (i in 0 until arr.length()) arr.optJSONObject(i)?.optString("package")?.let { wanted += it } }
        val blockSocial = s.optBoolean("block_social", true)
        val extraApps = strList(s, "blocked_apps")
        for (pkg in (SOCIAL_APPS + extraApps).distinct()) runCatching {
            val hide = (blockSocial && pkg in SOCIAL_APPS || pkg in extraApps) && pkg !in wanted
            if (d.isApplicationHidden(a, pkg) != hide) d.setApplicationHidden(a, pkg, hide)
        }
        // 2b) built-in apps (Chrome, YouTube, camera, files…): hidden unless in the profile; camera apps found by intent too
        runCatching {
            val hideSys = s.optBoolean("hide_system_apps", true)
            val cams = runCatching { ctx.packageManager.queryIntentActivities(android.content.Intent(android.provider.MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA), android.content.pm.PackageManager.MATCH_DISABLED_COMPONENTS).map { it.activityInfo.packageName } }.getOrDefault(emptyList())
            for (pkg in (SYSTEM_APPS + cams).distinct()) runCatching {
                if (pkg == ctx.packageName || pkg.contains("settings") || pkg == "com.android.vending" || pkg == "com.google.android.gms") return@runCatching
                val hide = hideSys && pkg !in wanted
                if (d.isApplicationHidden(a, pkg) != hide) d.setApplicationHidden(a, pkg, hide)
            }
        }
        // 3) Chrome (if a profile installs it): same rules through managed configuration
        runCatching {
            val b = Bundle()
            if (level != "off") { b.putBoolean("ForceGoogleSafeSearch", true); b.putInt("ForceYouTubeRestrict", 2); b.putInt("IncognitoModeAvailability", 1) }
            val block = (if (blockSocial) SOCIAL_DOMAINS else emptyList()) + strList(s, "blocked_domains")
            if (block.isNotEmpty()) b.putStringArray("URLBlocklist", block.toTypedArray())
            // "block saving passwords" also in Chrome (unless Chrome itself is an exception)
            if (Passwords.blocked(s) && !Passwords.appAllowed(s, "com.android.chrome")) b.putBoolean("PasswordManagerEnabled", false)
            d.setApplicationRestrictions(a, "com.android.chrome", b)
        }
    }
}
