package il.co.robokeff.tabletkeff

import android.accounts.AccountManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.net.Uri
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import org.json.JSONObject

/**
 * Installs the profile's Google Play apps by itself:
 * opens the app's Play Store page and presses "Install" through the accessibility service,
 * while a full-screen "installing…" cover keeps students' fingers off the store.
 * Needs: a Google account on the tablet + the accessibility service on.
 */
object PlayInstaller {
    @Volatile private var running = false
    /** while the store installs, the kiosk lock must keep allowing the store */
    val busy get() = running
    /** only while the full-screen cover is up: once it drops, the store leaves the kiosk again
     *  (downloads go on in the background), so students can't reach the store from an ad or a link */
    @Volatile var storeOpen = false
        private set
    /** pkg -> status (installing / installed / failed: reason) – reported to the panel */
    val status = java.util.concurrent.ConcurrentHashMap<String, String>()
    private var cover: android.view.View? = null

    fun googleAccount(ctx: Context): String? = runCatching {
        AccountManager.get(ctx).getAccountsByType("com.google").firstOrNull()?.name
    }.getOrNull()

    fun ready(ctx: Context) = KioskAccessibilityService.instance != null

    /** called after every sync: start installing what is missing */
    /** When a store install first showed as failed; after a while it is tried again by itself (at a quiet moment). */
    private val failedSince = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private const val RETRY_AFTER_MS = 2 * 3600_000L
    private fun retryOldFailures() {
        val now = System.currentTimeMillis()
        status.keys.toList().forEach { pkg ->
            if (status[pkg]?.startsWith("failed") == true) {
                val since = failedSince.getOrPut(pkg) { now }
                if (now - since >= RETRY_AFTER_MS) { status.remove(pkg); failedSince.remove(pkg) }
            } else failedSince.remove(pkg)
        }
    }

    fun check(ctx: Context, profile: JSONObject, force: Boolean = false) {
        if (running) return
        retryOldFailures()
        val apps = profile.optJSONArray("apps") ?: return
        val missing = (0 until apps.length()).mapNotNull { apps.optJSONObject(it) }
            .filter { it.optString("apk_url").isBlank() }
            .map { it.optString("package").trim() }
            .filter { it.isNotEmpty() && Installer.installedVersion(ctx, it) == null && !(status[it] ?: "").startsWith("failed") }
        if (missing.isEmpty()) return
        // no Google account → the store cannot install anything; don't block the tablet with the install screen
        if (googleAccount(ctx) == null) { missing.forEach { status[it] = "waiting: no google account" }; return }
        if (KioskAccessibilityService.instance == null) { missing.forEach { status[it] = "waiting: accessibility off" }; return }
        // not while a student is in the middle of something, and not in admin mode
        // without the "draw over apps" permission there is no cover → wait for a longer quiet time
        val quiet = if (Settings.canDrawOverlays(ctx)) 20 else 45
        // from the panel ("install from store") it starts right away; otherwise wait for a quiet moment on the home screen
        if (!force) {
            val why = when {
                !Kiosk.onHome -> "waiting: someone is using the tablet"
                Kiosk.idleSec() < quiet -> "waiting: quiet moment"
                else -> null
            }
            if (why != null) { missing.forEach { if (status[it] == null || status[it]!!.startsWith("waiting")) status[it] = why }; return }
        }
        running = true
        Thread { try { installAll(ctx.applicationContext, missing) } finally { running = false } }.start()
    }

    fun retryFailed() { status.keys.toList().forEach { if (status[it]?.startsWith("failed") == true) { status.remove(it); failedSince.remove(it) } } }

    private fun installAll(ctx: Context, pkgs: List<String>) {
        log("play install: $pkgs")
        // a sleeping screen: wake it for the install (the store does not work with the screen off), let it sleep again after
        @Suppress("DEPRECATION") val wake = runCatching { ctx.getSystemService(android.os.PowerManager::class.java)
            .newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "tk:play-install")
            .also { it.acquire(25 * 60_000L) } }.getOrNull()
        Policy.allowInstalls(ctx, true)
        storeOpen = true
        allowStore(ctx, true)
        cancelled = false
        mainHandler.post { showCover(ctx) }
        try {
            for (pkg in pkgs) {
                if (cancelled) { status[pkg] = "failed: cancelled"; continue }
                status[pkg] = "installing"
                setCoverText(tr("מתקין אפליקציות…") + "\n" + (pkgs.indexOf(pkg) + 1) + " / " + pkgs.size)
                val ok = installOne(ctx, pkg)
                status[pkg] = if (ok) (if (Installer.installedVersion(ctx, pkg) != null) "installed" else "downloading")
                    else status[pkg]?.takeIf { it.startsWith("failed") } ?: "failed: timeout"
                // the store asked to sign in: the rest would fail the same way, stop now
                if (status[pkg] == "failed: no google account") cancelled = true
            }
        } finally {
            mainHandler.post {
                hideCover(ctx)
                ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            }
            storeOpen = false
            allowStore(ctx, false)
            // the store keeps downloading in the background while the tablet is already free to use
            val queued = pkgs.filter { status[it] == "downloading" }
            val until = System.currentTimeMillis() + 20 * 60_000
            while (queued.any { Installer.installedVersion(ctx, it) == null } && System.currentTimeMillis() < until && !cancelled) Thread.sleep(5000)
            queued.forEach { status[it] = if (Installer.installedVersion(ctx, it) != null) "installed" else "failed: timeout · download started but didn't finish in 20 min" }
            allowStore(ctx, false)
            runCatching { if (wake?.isHeld == true) wake.release() }
            Sync.now(ctx)   // re-applies "block installs" and shows the new tiles
        }
    }

    private fun installOne(ctx: Context, pkg: String): Boolean {
        val open = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).setPackage("com.android.vending")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        mainHandler.post { runCatching { ctx.startActivity(open) } }
        val start = System.currentTimeMillis()
        var clicked = false
        var clickedAt = 0L
        var seen = "no screen"
        while (System.currentTimeMillis() - start < 3 * 60_000) {
            Thread.sleep(1500)
            if (cancelled) return false
            if (Installer.installedVersion(ctx, pkg) != null) return true
            // the maker's "auto cleanup" popup can cover the store page: close it first
            runCatching { KioskAccessibilityService.instance?.dismissCleanupPopup() }
            val root = KioskAccessibilityService.instance?.rootInActiveWindow ?: run { seen = "no window"; null } ?: continue
            seen = (root.packageName?.toString() ?: "?") + ": " + texts(root).joinToString(" | ").take(400)
            if (root.packageName?.toString() != "com.android.vending") { if (!clicked) mainHandler.post { runCatching { ctx.startActivity(open) } }; continue }
            // paid app → stop, an admin has to buy it first
            if (find(root, Regex("^[₪$€]\\s?\\d|^\\d+[.,]\\d+\\s?[₪$€]")) != null && find(root, INSTALL) == null) { status[pkg] = "failed: paid app"; return false }
            if (find(root, Regex("^(לא זמין|not available|غير متوفر)", RegexOption.IGNORE_CASE)) != null) { status[pkg] = "failed: not available"; return false }
            // store asks to sign in → no Google account on this tablet
            if (find(root, Regex("^(כניסה|היכנס|sign in|تسجيل الدخول)$", RegexOption.IGNORE_CASE)) != null && find(root, INSTALL) == null) { status[pkg] = "failed: no google account"; return false }
            val btn = find(root, INSTALL) ?: find(root, ACCEPT) ?: find(root, INSTALL_LOOSE)
            if (btn != null && !clicked) { click(btn); clicked = true; clickedAt = System.currentTimeMillis(); setCoverText(tr("מוריד ומתקין…")) }
            // the download started (no install button any more): go on, the store finishes it in the background
            else if (btn == null && clicked && System.currentTimeMillis() - clickedAt > 4000) return true
            else if (btn != null && clicked && System.currentTimeMillis() - start > 60_000) { click(btn) }   // pressed but nothing happened
        }
        if (Installer.installedVersion(ctx, pkg) != null) return true
        status[pkg] = "failed: timeout · " + (if (clicked) "pressed install, nothing happened · " else "install button not found · ") + seen
        log("play $pkg: ${status[pkg]}")
        return false
    }

    private fun texts(n: android.view.accessibility.AccessibilityNodeInfo?, out: MutableList<String> = mutableListOf(), depth: Int = 0): List<String> {
        if (n == null || depth > 25 || out.size > 12) return out
        (n.text ?: n.contentDescription)?.toString()?.trim()?.takeIf { it.isNotEmpty() && it.length < 40 }?.let { out.add(it) }
        for (i in 0 until n.childCount) texts(n.getChild(i), out, depth + 1)
        return out
    }

    // ---- updates: apps of the profile that are already installed ----

    /**
     * Presses "Update" on the store page of every installed Play app of the profile.
     * Returns: "started:N", "none", "busy", "no_account", "no_a11y".
     * The install block is lifted only while this runs and is always put back at the end.
     */
    fun updateAll(ctx: Context, profile: JSONObject): String {
        if (running) return "busy"
        val apps = profile.optJSONArray("apps") ?: return "none"
        val pkgs = (0 until apps.length()).mapNotNull { apps.optJSONObject(it) }
            .filter { it.optString("apk_url").isBlank() }
            .map { it.optString("package").trim() }
            .filter { it.isNotEmpty() && Installer.installedVersion(ctx, it) != null }
            .distinct()
        if (pkgs.isEmpty()) return "none"
        if (googleAccount(ctx) == null) return "no_account"
        if (KioskAccessibilityService.instance == null) return "no_a11y"
        running = true
        val app = ctx.applicationContext
        Thread {
            try { Thread.sleep(2500); updateRun(app, pkgs) }
            catch (e: Exception) { log("play update crashed", e) }
            finally {
                running = false
                // always lock the store and the install block again, whatever happened above
                runCatching { allowStore(app, false) }
                runCatching { Policy.allowInstalls(app, false) }
                Sync.now(app)
            }
        }.start()
        return "started:" + pkgs.size
    }

    private fun updateRun(ctx: Context, pkgs: List<String>) {
        log("play update: $pkgs")
        @Suppress("DEPRECATION") val wake = runCatching { ctx.getSystemService(android.os.PowerManager::class.java)
            .newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP, "tk:play-update")
            .also { it.acquire(30 * 60_000L) } }.getOrNull()
        val before = pkgs.associateWith { Installer.installedVersion(ctx, it) ?: 0L }
        Policy.allowInstalls(ctx, true)
        storeOpen = true
        allowStore(ctx, true)
        cancelled = false
        mainHandler.post { showCover(ctx) }
        try {
            for (pkg in pkgs) {
                if (cancelled) { status[pkg] = "failed: cancelled"; continue }
                status[pkg] = "checking update"
                setCoverText(tr("מעדכן אפליקציות…") + "\n" + (pkgs.indexOf(pkg) + 1) + " / " + pkgs.size)
                status[pkg] = updateOne(ctx, pkg, before[pkg] ?: 0L)
                if (status[pkg] == "failed: no google account") cancelled = true
            }
        } finally {
            mainHandler.post {
                hideCover(ctx)
                ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            }
            storeOpen = false
            allowStore(ctx, false)
            // the store finishes the downloads in the background: wait for the new versions (up to 20 minutes)
            val queued = pkgs.filter { status[it] == "updating" }
            val until = System.currentTimeMillis() + 20 * 60_000
            fun done(p: String) = (Installer.installedVersion(ctx, p) ?: 0L) > (before[p] ?: 0L)
            while (queued.any { !done(it) } && System.currentTimeMillis() < until && !cancelled) Thread.sleep(5000)
            queued.forEach { status[it] = if (done(it)) "updated" else "failed: timeout · update started but didn't finish in 20 min" }
            runCatching { if (wake?.isHeld == true) wake.release() }
        }
    }

    /** "updated", "updating" (download started), "up to date" or "failed: …" */
    private fun updateOne(ctx: Context, pkg: String, before: Long): String {
        val open = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).setPackage("com.android.vending")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        mainHandler.post { runCatching { ctx.startActivity(open) } }
        val start = System.currentTimeMillis()
        var storeSeenAt = 0L
        var clicked = false
        var clickedAt = 0L
        while (System.currentTimeMillis() - start < 90_000) {
            Thread.sleep(1500)
            if (cancelled) return "failed: cancelled"
            if ((Installer.installedVersion(ctx, pkg) ?: 0L) > before) return "updated"
            runCatching { KioskAccessibilityService.instance?.dismissCleanupPopup() }
            val root = KioskAccessibilityService.instance?.rootInActiveWindow ?: continue
            if (root.packageName?.toString() != "com.android.vending") {
                storeSeenAt = 0L
                if (!clicked) mainHandler.post { runCatching { ctx.startActivity(open) } }
                continue
            }
            if (storeSeenAt == 0L) storeSeenAt = System.currentTimeMillis()
            if (find(root, Regex("^(כניסה|היכנס|sign in|تسجيل الدخول)$", RegexOption.IGNORE_CASE)) != null) return "failed: no google account"
            if (find(root, Regex("^(לא זמין|not available|غير متوفر)", RegexOption.IGNORE_CASE)) != null) return "failed: not available"
            val btn = find(root, UPDATE)
            when {
                btn != null && !clicked -> { click(btn); clicked = true; clickedAt = System.currentTimeMillis(); setCoverText(tr("מוריד עדכון…")) }
                btn == null && clicked && System.currentTimeMillis() - clickedAt > 4000 -> return "updating"
                btn != null && clicked && System.currentTimeMillis() - clickedAt > 30_000 -> { click(btn); clickedAt = System.currentTimeMillis() }
                // the page is up with "Open" and no "Update" for a few seconds: nothing to update
                btn == null && !clicked && find(root, OPEN) != null && System.currentTimeMillis() - storeSeenAt > 5000 -> return "up to date"
            }
        }
        if (clicked) return "updating"
        return "failed: timeout · " + texts(KioskAccessibilityService.instance?.rootInActiveWindow).joinToString(" | ").take(120)
    }

    private val UPDATE = Regex("^(עדכון|עדכן|update|تحديث)$", RegexOption.IGNORE_CASE)
    private val OPEN = Regex("^(פתיחה|פתח|open|فتح|הפעלה|play)$", RegexOption.IGNORE_CASE)

    private val INSTALL = Regex("^(התקנה|התקן|install|تثبيت)$", RegexOption.IGNORE_CASE)
    // some tablets show the button with extra words ("התקנה בטאבלט", "Install on tablet"); never "install on more devices"
    private val INSTALL_LOOSE = Regex("^(התקנה|התקן|להתקנה|install)(\\s|$)(?!.*(מכשירים|devices))", RegexOption.IGNORE_CASE)
    private val ACCEPT = Regex("^(אישור|קבל|accept|continue|המשך|قبول)$", RegexOption.IGNORE_CASE)

    // newer Android (13+) marks the store's nodes "not visible" while our install cover is over them,
    // although the button is there ("התקנה" seen in the screen text on בית 32 / השחר) → fall back to any match
    private fun find(n: AccessibilityNodeInfo?, rx: Regex): AccessibilityNodeInfo? = findIn(n, rx, true) ?: findIn(n, rx, false)
    private fun findIn(n: AccessibilityNodeInfo?, rx: Regex, visibleOnly: Boolean): AccessibilityNodeInfo? {
        if (n == null) return null
        val t = (n.text ?: n.contentDescription)?.toString()?.trim().orEmpty()
        if (t.isNotEmpty() && rx.containsMatchIn(t) && (!visibleOnly || n.isVisibleToUser) && n.isEnabled) return n
        for (i in 0 until n.childCount) findIn(n.getChild(i), rx, visibleOnly)?.let { return it }
        return null
    }
    private fun click(n: AccessibilityNodeInfo) {
        var x: AccessibilityNodeInfo? = n
        while (x != null && !x.isClickable) x = x.parent
        (x ?: n).performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    private fun allowStore(ctx: Context, on: Boolean) = runCatching {
        if (!Policy.isOwner(ctx)) return@runCatching
        val d = Policy.dpm(ctx); val a = Policy.admin(ctx)
        val cur = d.getLockTaskPackages(a).toMutableSet()
        if (on) cur += listOf("com.android.vending", "com.google.android.gms") else cur -= setOf("com.android.vending", "com.google.android.gms")
        d.setLockTaskPackages(a, cur.toTypedArray())
        if (!on) Policy.setLockPackages(ctx)
    }

    // ---- full-screen cover so students can't use the store meanwhile ----
    private var coverText: TextView? = null
    @Volatile private var cancelled = false
    private fun showCover(ctx: Context) {
        if (cover != null || !Settings.canDrawOverlays(ctx)) return
        val wm = ctx.getSystemService(WindowManager::class.java)
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(0xF21E2B3E.toInt())
            addView(ProgressBar(ctx))
            coverText = TextView(ctx).apply { text = tr("מתקין אפליקציות…"); textSize = 26f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(0, 40, 0, 0) }
            addView(coverText)
            addView(TextView(ctx).apply { text = tr("זה ייקח דקה-שתיים. אל תכבו את המכשיר."); textSize = 18f; setTextColor(0xCCFFFFFF.toInt()); gravity = Gravity.CENTER; setPadding(0, 16, 0, 0) })
            // a way out if the store is stuck (e.g. no network or no account): stop and go back home
            addView(TextView(ctx).apply {
                text = tr("✕ ביטול"); textSize = 18f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
                setPadding(48, 20, 48, 20)
                background = android.graphics.drawable.GradientDrawable().apply { cornerRadius = 40f; setStroke(3, 0x99FFFFFF.toInt()) }
                setOnClickListener { cancelled = true; setCoverText(tr("מבטל…")) }
            }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = 60 })
        }
        val lp = WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT)
        runCatching { wm.addView(box, lp); cover = box }
    }
    private fun setCoverText(t: String) = mainHandler.post { coverText?.text = t }
    private fun hideCover(ctx: Context) {
        cover?.let { runCatching { ctx.getSystemService(WindowManager::class.java).removeView(it) } }
        cover = null; coverText = null
    }

    // ---- Google account: right after setup the "add account" screen opens by itself ----
    @Volatile var accountOpenedAt = 0L
    fun openAddAccount(ctx: Context) {
        if (googleAccount(ctx) != null) return
        accountOpenedAt = System.currentTimeMillis()
        Prefs.accountOpenedAt = accountOpenedAt
        emailDone = false
        Prefs.accountPending = true
        Prefs.adminUntil = System.currentTimeMillis() + 10 * 60_000L
        runCatching { if (Policy.isOwner(ctx)) Policy.dpm(ctx).clearUserRestriction(Policy.admin(ctx), android.os.UserManager.DISALLOW_MODIFY_ACCOUNTS) }
        // let Google's sign-in screens run while the kiosk is locked
        runCatching { Policy.setLockPackages(ctx) }
        mainHandler.post {
            Sync.onAdminMode?.invoke(true)
            mainHandler.postDelayed({
                runCatching {
                    ctx.startActivity(Intent(Settings.ACTION_ADD_ACCOUNT).putExtra(Settings.EXTRA_ACCOUNT_TYPES, arrayOf("com.google"))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }, 700)
        }
    }
    /**
     * The admin can set the school's Gmail address in the profile: on the Google sign-in screen we type it and press
     * "Next", so only the password is left to type on each tablet. (The password is never stored in Tabletkeff.)
     */
    @Volatile private var emailFilledAt = 0L
    // typed ONCE per sign-in: never again on later screens (the password page has a hidden email field,
    // and typing there + pressing Next broke the sign-in while it was checking the account)
    @Volatile private var emailDone = false
    fun fillEmail(svc: android.accessibilityservice.AccessibilityService) {
        if (!Prefs.accountPending || emailDone || System.currentTimeMillis() - emailFilledAt < 20_000) return
        val email = (Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optString("google_email", "")?.trim().orEmpty())
            .ifEmpty { Prefs.lastSync?.optString("google_email_default", "")?.trim().orEmpty() }   // tablet not in a group yet
        if (!email.contains("@")) return
        for (delay in listOf(800L, 2000L, 3500L, 5500L, 8000L)) mainHandler.postDelayed({ tryFill(svc, email) }, delay)
    }
    private fun tryFill(svc: android.accessibilityservice.AccessibilityService, email: String) {
        if (emailDone || System.currentTimeMillis() - emailFilledAt < 20_000) return
        val root = svc.rootInActiveWindow ?: return
        if (root.packageName?.toString() != "com.google.android.gms") return
        val fields = mutableListOf<android.view.accessibility.AccessibilityNodeInfo>()
        fun walk(n: android.view.accessibility.AccessibilityNodeInfo?) {
            if (n == null) return
            if (n.isEditable && !n.isPassword) fields += n
            for (i in 0 until n.childCount) walk(n.getChild(i))
        }
        walk(root)
        // only the email screen: exactly one visible text field, and no password field on the screen
        if (hasPassword(root)) { emailDone = true; return }
        val f = fields.filter { it.isVisibleToUser }.singleOrNull() ?: return
        if (f.text?.toString()?.contains("@") == true) { emailDone = true; return }
        f.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_FOCUS)
        f.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_SET_TEXT, android.os.Bundle().apply {
            putCharSequence(android.view.accessibility.AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, email) })
        emailFilledAt = System.currentTimeMillis()
        emailDone = true
        mainHandler.postDelayed({
            val r = svc.rootInActiveWindow ?: return@postDelayed
            for (label in listOf("הבא", "Next", "التالي")) {
                val b = r.findAccessibilityNodeInfosByText(label).firstOrNull { it.isClickable || it.parent?.isClickable == true } ?: continue
                (if (b.isClickable) b else b.parent).performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK); break
            }
        }, 700)
    }
    private fun hasPassword(n: android.view.accessibility.AccessibilityNodeInfo?): Boolean {
        if (n == null) return false
        if (n.isPassword) return true
        for (i in 0 until n.childCount) if (hasPassword(n.getChild(i))) return true
        return false
    }
    /** once the account exists: lock the kiosk again */
    fun checkAccountDone(ctx: Context) {
        if (!Prefs.accountPending) return
        // account visible, or the admin finished the sign-in screens and came back home
        // (the home screen can flash for a moment between Google's sign-in screens: only after 3 minutes
        //  back home without an account do we give up and relock, so a slow sign-in is never cut off)
        // after a restart of the app the time in memory is gone: use the saved one, so a skipped sign-in
        // does not leave the tablet "waiting for the account" forever (then it never asked again)
        val opened = if (accountOpenedAt > 0) accountOpenedAt else Prefs.accountOpenedAt
        val back = System.currentTimeMillis() - opened > 180_000
        if (googleAccount(ctx) == null && !back) return
        accountOpenedAt = 0
        retryFailed()
        Prefs.accountPending = false
        Prefs.adminUntil = 0
        mainHandler.post {
            ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            mainHandler.postDelayed({ Sync.onAdminMode?.invoke(false) }, 600)
        }
    }
}
