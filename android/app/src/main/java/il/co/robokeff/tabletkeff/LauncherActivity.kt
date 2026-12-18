package il.co.robokeff.tabletkeff

import android.app.Activity
import android.app.ActivityManager
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.GridView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.VideoView
import android.widget.Toast
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

fun Context.dp(v: Int) = (v * resources.displayMetrics.density).toInt()

fun rounded(color: Int, radius: Float) = GradientDrawable().apply {
    setColor(color); cornerRadius = radius
}

fun applyOrientation(a: Activity) {
    val land = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("landscape", true) ?: true
    a.requestedOrientation = if (land) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
}

/** The kiosk home screen. */
private const val LANDING_URL = "https://robokeff.github.io/tabletkeff/"

class LauncherActivity : Activity() {
    private data class Tile(val title: String, val color: Int, val link: String? = null, val pkg: String? = null, val icon: String? = null, val missing: Boolean = false,
                                  val folder: String? = null, val emoji: String? = null, val fcolor: Int? = null)

    private lateinit var root: FrameLayout
    private lateinit var grid: GridView
    private lateinit var status: TextView
    private lateinit var clock: TextView
    private lateinit var info: LinearLayout
    private lateinit var closed: LinearLayout
    private lateinit var closedText: TextView
    private lateinit var closedLogo: View
    private lateinit var subBox: LinearLayout
    private lateinit var subText: TextView
    private lateinit var subPhone: TextView
    private lateinit var adminBar: LinearLayout
    private lateinit var header: LinearLayout
    private lateinit var logoView: ImageView
    private lateinit var brandTitle: TextView
    private lateinit var wifiBtn: TextView
    private lateinit var btBtn: TextView
    private lateinit var saver: ImageView
    private lateinit var saverVideoBox: FrameLayout
    private lateinit var saverVideo: VideoView
    private var saverIdx = 0
    private val saverTick = object : Runnable {
        override fun run() { checkSaver(); updateWifiBtn(); updateBtBtn(); mainHandler.postDelayed(this, 5_000) }
    }
    private lateinit var dateView: TextView
    private lateinit var tickerView: TextView
    private lateinit var updBtn: TextView
    private lateinit var weatherView: TextView
    private lateinit var batteryView: TextView
    private lateinit var greetView: TextView
    private var tileStyle = "icon"
    private var tileGap = 6
    private var wasOpen: Boolean? = null
    private var tileText = 18f
    private var iconSize = 64
    private var tileRadius = 24
    private var tileColors = Brand.TILES
    private var tiles = listOf<Tile>()
    private var logoTaps = 0
    private var firstTap = 0L
    private val ticker = object : Runnable {
        override fun run() { render(); mainHandler.postDelayed(this, 30_000) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        adbEnroll(intent)
        window.decorView.layoutDirection = View.LAYOUT_DIRECTION_RTL
        // draw under the bottom navigation bar, so the sentence ticker can live inside it
        runCatching {
            window.setDecorFitsSystemWindows(false)
            window.navigationBarColor = Color.TRANSPARENT
            window.isNavigationBarContrastEnforced = false
        }
        buildUi()
    }

    /** Installed with a cable (ADB, no camera): the PC script passes the enrollment code once. */
    private fun adbEnroll(i: Intent?) {
        val code = i?.getStringExtra("enroll_secret")?.trim().orEmpty()
        if (code.isEmpty() || Prefs.deviceId != null || !Policy.isOwner(this)) return
        Prefs.enrollSecret = code
        runCatching { Policy.applyBaseline(this) }
        Sync.now(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        adbEnroll(intent)
    }

    override fun onResume() {
        super.onResume()
        applyOrientation(this)
        window.decorView.layoutDirection = if (Lang.rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        Sync.onChange = { render(); if (Kiosk.onHome && singlePending == null) maybeSingleApp(); maybeAskAccount() }
        Sync.onMessage = { showMessage(it) }
        Sync.onUpdating = { v -> showUpdating(v) }
        // Google account for Play installs: ask once right after setup, relock when it's added
        PlayInstaller.checkAccountDone(this)
        if (!Prefs.accountAsked && Prefs.deviceId != null && PlayInstaller.googleAccount(this) == null && Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("google_account_setup", true) != false) {
            Prefs.accountAsked = true
            mainHandler.postDelayed({ PlayInstaller.openAddAccount(this) }, 2500)
        }
        checkUpdated()
        Sync.onAdminMode = { open ->
            if (open) {
                Policy.lockDown(this, false)
                runCatching { stopLockTask() }
            } else relock()
            render()
        }
        // first run (or something required is missing): show the permissions screen before locking
        // device owner (QR): every permission is granted automatically, no screen at all
        if (Policy.isOwner(this)) { if (!Prefs.permsDone) { runCatching { Policy.applyBaseline(this) }; Prefs.permsDone = true; Policy.setLockPackages(this) } }
        else if (!Prefs.permsDone || !Perms.requiredDone(this)) {
            Prefs.permsDone = false
            startActivity(Intent(this, PermissionsActivity::class.java))
            return
        }
        if (!Prefs.adminMode) enterKiosk()
        Kiosk.onHome = true
        render()
        maybeSingleApp()
        mainHandler.removeCallbacks(ticker)
        mainHandler.postDelayed(ticker, 30_000)
        mainHandler.removeCallbacks(saverTick)
        mainHandler.postDelayed(saverTick, 5_000)
        Sync.now(this)
        watchWifi(true)
    }

    // ---- Wi-Fi button: green when connected to Wi-Fi ----
    private var netCb: android.net.ConnectivityManager.NetworkCallback? = null
    private fun watchWifi(on: Boolean) {
        val cm = getSystemService(android.net.ConnectivityManager::class.java) ?: return
        netCb?.let { runCatching { cm.unregisterNetworkCallback(it) } }; netCb = null
        if (on) {
            val cb = object : android.net.ConnectivityManager.NetworkCallback() {
                override fun onAvailable(n: android.net.Network) { mainHandler.post { updateWifiBtn() } }
                override fun onLost(n: android.net.Network) { mainHandler.post { updateWifiBtn() }; mainHandler.postDelayed({ updateWifiBtn() }, 1500) }
                override fun onCapabilitiesChanged(n: android.net.Network, c: android.net.NetworkCapabilities) { mainHandler.post { updateWifiBtn() } }
            }
            val req = android.net.NetworkRequest.Builder().addTransportType(android.net.NetworkCapabilities.TRANSPORT_WIFI).build()
            runCatching { cm.registerNetworkCallback(req, cb); netCb = cb }
        }
        updateWifiBtn()
    }
    @Suppress("DEPRECATION")
    private fun wifiConnected(): Boolean {
        // the real Wi-Fi association state (a lost network can linger in ConnectivityManager for a while)
        val wm = applicationContext.getSystemService(android.net.wifi.WifiManager::class.java) ?: return false
        if (!wm.isWifiEnabled) return false
        val info = wm.connectionInfo ?: return false
        if (info.networkId == -1 || info.supplicantState != android.net.wifi.SupplicantState.COMPLETED) return false
        val cm = getSystemService(android.net.ConnectivityManager::class.java) ?: return true
        return cm.allNetworks.any { n -> cm.getNetworkCapabilities(n)?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true }
    }
    /** Blue while Bluetooth is on, grey while it is off. */
    private fun updateBtBtn() {
        if (!::btBtn.isInitialized || btBtn.visibility != View.VISIBLE) return
        val on = Bt.adapter(this)?.isEnabled == true
        btBtn.background = rounded(if (on) Brand.BLUE else 0xFF9AA5B4.toInt(), dp(20).toFloat())
    }
    private fun updateWifiBtn() {
        if (!::wifiBtn.isInitialized) return
        val on = wifiConnected()
        @Suppress("DEPRECATION")
        val ssid = if (on) runCatching { getSystemService(android.net.wifi.WifiManager::class.java)?.connectionInfo?.ssid?.trim('"')?.takeIf { it.isNotBlank() && it != "<unknown ssid>" } }.getOrNull() else null
        // small pill: icon + network name (shortened)
        wifiBtn.text = if (on) "📶 " + (ssid ?: tr("וויי-פיי")) else "✕ " + tr("וויי-פיי")
        wifiBtn.textSize = 13f
        wifiBtn.maxWidth = dp(150); wifiBtn.isSingleLine = true; wifiBtn.ellipsize = android.text.TextUtils.TruncateAt.END
        wifiBtn.setPadding(dp(10), dp(4), dp(10), dp(4))
        wifiBtn.background = rounded(if (on) Brand.GREEN else 0xFFE0565B.toInt(), dp(20).toFloat())
        wifiBtn.contentDescription = if (on) tr("מחובר לוויי-פיי") else tr("לא מחובר לוויי-פיי")
    }

    override fun onUserInteraction() { super.onUserInteraction(); Kiosk.touched() }

    /** Screen saver: after N idle minutes on the home screen show the profile's pictures one after another. */
    private var saverShownAt = 0L
    private fun checkSaver() {
        val ss = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optJSONObject("screensaver")
        val files = File(filesDir, "ss").listFiles()?.sortedBy { it.name } ?: emptyList()
        val video = File(filesDir, "ssv/video").takeIf { it.length() > 0 && Prefs.ssVideo.isNotEmpty() }
        if (ss?.optBoolean("enabled") != true || (files.isEmpty() && video == null) || Prefs.adminMode) { hideSaver(); return }
        val idle = System.currentTimeMillis() - Kiosk.lastTouch
        // a video plays on a loop, muted, until someone touches the screen
        if (video != null) {
            if (saverVideoBox.visibility != View.VISIBLE && idle > ss.optInt("idle_min", 3) * 60_000L) {
                saver.visibility = View.GONE
                saverVideoBox.visibility = View.VISIBLE
                runCatching {
                    saverVideo.setVideoPath(video.path)
                    saverVideo.setOnPreparedListener { mp -> mp.isLooping = true; mp.setVolume(0f, 0f); saverVideo.start() }
                    saverVideo.setOnErrorListener { _, _, _ -> hideSaver(); true }
                }.onFailure { hideSaver() }
            }
            return
        }
        saverVideoBox.visibility = View.GONE
        if (saver.visibility != View.VISIBLE) {
            if (idle > ss.optInt("idle_min", 3) * 60_000L) { saver.visibility = View.VISIBLE; saverShownAt = 0 } else return
        }
        val per = ss.optInt("seconds", 8) * 1000L
        if (System.currentTimeMillis() - saverShownAt >= per) {
            saverShownAt = System.currentTimeMillis()
            saverIdx = (saverIdx + 1) % files.size
            BitmapFactory.decodeFile(files[saverIdx].path)?.let { saver.setImageBitmap(it) }
        }
    }

    private fun hideSaver() {
        if (::saver.isInitialized) saver.visibility = View.GONE
        if (::saverVideoBox.isInitialized && saverVideoBox.visibility != View.GONE) {
            runCatching { saverVideo.stopPlayback() }
            saverVideoBox.visibility = View.GONE
        }
    }

    override fun onPause() {
        super.onPause()
        mainHandler.removeCallbacks(saverTick)
        hideSaver()
        // the screen just went to sleep on the home screen: that's not a student opening an app (installs may still run)
        val asleep = !getSystemService(android.os.PowerManager::class.java).isInteractive
        if (!asleep) { Kiosk.onHome = false; Kiosk.touched() }
        mainHandler.removeCallbacks(ticker)
        watchWifi(false)
    }

    @Deprecated("kiosk: back does nothing on home")
    override fun onBackPressed() { /* stay on home */ }

    // ---------- kiosk ----------
    private fun enterKiosk() {
        if (!Policy.isOwner(this)) return
        Policy.lockDown(this, true)
        val am = getSystemService(ActivityManager::class.java)
        if (am.lockTaskModeState == ActivityManager.LOCK_TASK_MODE_NONE) runCatching { startLockTask() }
    }

    private fun exitKiosk() {
        Prefs.adminUntil = System.currentTimeMillis() + 15 * 60_000
        Policy.lockDown(this, false)
        runCatching { stopLockTask() }
        render()
        adminMenu()
    }

    /** Admin menu (after the right code): exit options, all apps, Wi-Fi, settings. */
    private fun adminMenu() {
        val items = arrayOf(
            "📱 " + tr("כל האפליקציות במכשיר"),
            "⚙️ " + tr("הגדרות אנדרואיד"),
            "📶 " + tr("וויי-פיי"),
            "🔄 " + tr("רענון עכשיו"),
            "📲 " + tr("התקנת אפליקציות מהפרופיל") + " (${missingApps().size})",
            "👤 " + tr("חשבון Google") + " (" + (PlayInstaller.googleAccount(this) ?: "—") + ")",
            "⬆️ " + tr("עדכון גרסה") + " (v" + BuildConfig.VERSION_CODE + ")",
            "🛡️ " + tr("הרשאות"),
            "🔐 " + tr("נעילה חזרה למצב קיוסק"),
        )
        AlertDialog.Builder(this)
            .setTitle("🔓 " + tr("תפריט מנהל – הקיוסק פתוח ל-15 דקות"))
            .setItems(items) { _, i ->
                when (i) {
                    0 -> allApps()
                    1 -> startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    2 -> startActivity(Intent(this, WifiActivity::class.java))
                    3 -> { Sync.now(this); Toast.makeText(this, tr("מתעדכן…"), Toast.LENGTH_SHORT).show() }
                    4 -> if (PlayInstaller.ready(this) && missingApps().isNotEmpty()) { relock(); PlayInstaller.retryFailed(); mainHandler.postDelayed({ Prefs.lastSync?.optJSONObject("profile")?.let { p -> Thread { PlayInstaller.check(this, p, force = true) }.start() } }, 2_000); Toast.makeText(this, tr("מתקין אפליקציות…"), Toast.LENGTH_LONG).show() }
                    else missingApps().firstOrNull()?.let { installFromPlay(it) } ?: Toast.makeText(this, tr("כל האפליקציות מותקנות ✓"), Toast.LENGTH_SHORT).show()
                    5 -> PlayInstaller.openAddAccount(this).also { if (PlayInstaller.googleAccount(this) != null) startActivity(Intent(Settings.ACTION_SYNC_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                    6 -> updateVersion()
                    7 -> startActivity(Intent(this, PermissionsActivity::class.java))
                    8 -> relock()
                }
            }
            .setNegativeButton(tr("סגירה"), null)
            .show()
    }

    private fun missingApps(): List<String> {
        val arr = Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optJSONObject(it)?.optString("package")?.trim()?.takeIf { p -> p.isNotEmpty() && Installer.installedVersion(this, p) == null } }
    }

    /** Admin: open the app's Play Store page with installs allowed (blocked again on the next sync after relock). */
    private fun installFromPlay(pkg: String) {
        Policy.allowInstalls(this, true)
        Toast.makeText(this, tr("נפתחת חנות Play – לחצו התקנה"), Toast.LENGTH_LONG).show()
        val i = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=$pkg")).setPackage("com.android.vending").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { startActivity(i) }.onFailure {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://play.google.com/store/apps/details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
    }

    private fun updateVersion() {
        Toast.makeText(this, tr("בודק אם יש גרסה חדשה…"), Toast.LENGTH_SHORT).show()
        Sync.updateNow(this) { msg -> if (!isFinishing) Toast.makeText(this, msg, Toast.LENGTH_LONG).show() }
    }

    /** Every launchable app on the tablet (admin only). */
    private fun allApps() {
        val pm = packageManager
        val apps = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .filter { it.activityInfo.packageName != packageName }
            .sortedBy { it.loadLabel(pm).toString().lowercase() }
        val grid = GridView(this).apply {
            numColumns = GridView.AUTO_FIT; columnWidth = dp(110); verticalSpacing = dp(10); horizontalSpacing = dp(6)
            stretchMode = GridView.STRETCH_COLUMN_WIDTH; setPadding(dp(10), dp(10), dp(10), dp(10))
            adapter = object : BaseAdapter() {
                override fun getCount() = apps.size
                override fun getItem(p: Int) = apps[p]
                override fun getItemId(p: Int) = p.toLong()
                override fun getView(p: Int, c: View?, parent: ViewGroup?): View = LinearLayout(this@LauncherActivity).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(4), dp(6), dp(4), dp(6))
                    addView(ImageView(context).apply { setImageDrawable(apps[p].loadIcon(pm)) }, LinearLayout.LayoutParams(dp(52), dp(52)))
                    addView(TextView(context).apply { text = apps[p].loadLabel(pm); textSize = 13f; gravity = Gravity.CENTER; maxLines = 2; setTextColor(Brand.NAVY) })
                }
            }
        }
        val dlg = AlertDialog.Builder(this).setTitle("📱 " + tr("כל האפליקציות במכשיר") + " (${apps.size})").setView(grid).setNegativeButton(tr("סגירה"), null).create()
        grid.setOnItemClickListener { _, _, p, _ ->
            dlg.dismiss()
            runCatching { startActivity(pm.getLaunchIntentForPackage(apps[p].activityInfo.packageName)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
        dlg.show()
    }

    private fun relock() {
        Prefs.adminUntil = 0
        enterKiosk()
        render()
    }

    private var singlePending: Runnable? = null
    /** Single-app mode: after 3 seconds open the one link/app (5 taps on the logo first = admin). */
    private fun maybeSingleApp() {
        singlePending?.let { mainHandler.removeCallbacks(it) }
        val target = Kiosk.singleTarget() ?: return
        if (Prefs.adminMode || !Schedule.isOpen(Prefs.lastSync)) return
        val r = Runnable {
            singlePending = null
            if (!isFinishing && !Prefs.adminMode && Kiosk.onHome) {
                if (target.startsWith("http")) startActivity(Intent(this, WebActivity::class.java).putExtra("url", target).putExtra("single", true))
                else packageManager.getLaunchIntentForPackage(target)?.let { startActivity(it) }
            }
        }
        singlePending = r
        mainHandler.postDelayed(r, 3000)
    }

    private var logoLinkPending: Runnable? = null
    /** Logo: one tap on the home-screen logo opens the TabletKeff landing page (or brand.logo_link);
     *  five quick taps still open the admin code. Other logos (closed screen) keep only the five taps. */
    private fun onLogoTap(header: Boolean = false) {
        singlePending?.let { mainHandler.removeCallbacks(it) }
        logoLinkPending?.let { mainHandler.removeCallbacks(it) }; logoLinkPending = null
        if (Prefs.adminMode) { adminMenu(); return }
        val now = System.currentTimeMillis()
        if (now - firstTap > 3000) { firstTap = now; logoTaps = 0 }
        if (++logoTaps < 5) {
            if (header && logoTaps == 1) {
                val r = Runnable {
                    logoLinkPending = null
                    if (logoTaps != 1 || isFinishing) return@Runnable
                    logoTaps = 0; firstTap = 0
                    val url = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("brand")?.optString("logo_link")
                        ?.trim()?.takeIf { it.startsWith("https://") } ?: LANDING_URL
                    Usage.add("link", "logo", url)
                    runCatching { startActivity(Intent(this, WebActivity::class.java).putExtra("url", url).putExtra("title", "Tabletkeff")) }
                }
                logoLinkPending = r
                mainHandler.postDelayed(r, 700)
            }
            return
        }
        askCode()
    }

    /** Admin code dialog (5 taps on the logo, or the ⚙ button). */
    private fun askCode() {
        logoTaps = 0
        val code = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
            ?.optString("exit_code")?.takeIf { it.isNotBlank() } ?: "1234"
        if (!Kiosk.canTryCode()) {
            Toast.makeText(this, "⛔", Toast.LENGTH_SHORT).show(); return
        }
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            gravity = Gravity.CENTER
            textSize = 24f
        }
        AlertDialog.Builder(this)
            .setTitle(tr("קוד מנהל"))
            .setView(input)
            .setPositiveButton(tr("כניסה")) { _, _ ->
                if (input.text.toString() == code) { Kiosk.goodCode(); exitKiosk() }
                else {
                    Kiosk.wrongCode()   // no lockout and no alert to the panel
                    Toast.makeText(this, tr("קוד שגוי"), Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton(tr("ביטול"), null)
            .show()
    }

    /** ⟳ turns into a yellow "update" pill when the panel published a newer version. */
    private fun updateUpdBtn() {
        if (!::updBtn.isInitialized) return
        val latest = Prefs.lastSync?.optJSONObject("agent")?.optInt("version_code", 0) ?: 0
        if (latest > BuildConfig.VERSION_CODE) {
            updBtn.text = "⬆ " + tr("עדכון")
            updBtn.textSize = 16f
            updBtn.setTextColor(Brand.NAVY)
            updBtn.background = rounded(Brand.YELLOW, dp(20).toFloat())
        } else {
            updBtn.text = "⟳"; updBtn.textSize = 22f; updBtn.background = null
        }
    }

    // ---- bottom ticker ----
    private var tickerText = ""
    private fun renderTicker(profile: JSONObject?, w: JSONObject?) {
        if (!::tickerView.isInitialized) return
        val on = w?.optBoolean("ticker", true) != false && profile?.optJSONObject("settings")?.optBoolean("ticker", true) != false
        if (!on) { tickerView.visibility = View.GONE; return }
        val custom = profile?.optJSONObject("settings")?.optJSONArray("ticker_lines")
        val lines = if (custom != null && custom.length() > 0) (0 until custom.length()).map { custom.optString(it) }.filter { it.isNotBlank() } else Ticker.lines()
        val key = (custom?.toString() ?: "default") + Lang.code
        tickerView.visibility = View.VISIBLE
        if (key != tickerText) {
            tickerText = key
            val t = lines.shuffled().joinToString("        ✦        ")
            // long gap at the start so each round starts from the edge
            tickerView.text = "          $t          "
            tickerView.isSelected = true
        }
    }

    // ---- version update windows ----
    private var updDialog: AlertDialog? = null
    private fun showUpdating(v: Int) {
        if (isFinishing) return
        updDialog?.dismiss()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(24), dp(24), dp(24), dp(16))
            addView(android.widget.ProgressBar(context), LinearLayout.LayoutParams(dp(56), dp(56)))
            addView(TextView(context).apply {
                text = tr("מעדכן את Tabletkeff לגרסה ") + v + "…\n" + tr("זה לוקח בערך דקה. אל תכבו את המכשיר.")
                textSize = 20f; gravity = Gravity.CENTER; setTextColor(Brand.NAVY); setPadding(0, dp(14), 0, 0)
            })
        }
        updDialog = AlertDialog.Builder(this).setTitle("⬆️ " + tr("עדכון גרסה")).setView(box).setCancelable(false).create().also { it.show() }
        // if the install did not happen (no network…), close the window after 3 minutes
        mainHandler.postDelayed({ if (Prefs.updatingTo == v) { updDialog?.dismiss(); Prefs.updatingTo = 0 } }, 180_000)
    }
    /**
     * Store apps waiting but no Google account: open the "add account" screen by itself
     * (on the home screen, every 30 minutes at most, 4 times a day), so the tablet does not stay without its apps.
     */
    private var lastAccountAsk = 0L
    private var accountAsks = 0
    private var accountAskDay = 0
    private fun maybeAskAccount() {
        // a sign-in screen that was left without adding an account must not block the next ask
        if (Prefs.accountPending && Kiosk.onHome) PlayInstaller.checkAccountDone(this)
        if (isFinishing || Prefs.adminMode || Prefs.accountPending || !Kiosk.onHome) return
        val prof = Prefs.lastSync?.optJSONObject("profile") ?: return
        if (prof.optJSONObject("settings")?.optBoolean("google_account_setup", true) == false) return
        if (PlayInstaller.googleAccount(this) != null) return
        val play = prof.optJSONArray("apps")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .filter { it.optString("apk_url").isBlank() }.map { it.optString("package") } } ?: return
        if (play.isEmpty()) return
        // an app from the store is already here → the account exists (some tablets hide it from us)
        if (play.any { Installer.installedVersion(this, it) != null }) return
        val day = (System.currentTimeMillis() / 86_400_000L).toInt()
        if (day != accountAskDay) { accountAskDay = day; accountAsks = 0 }
        if (accountAsks >= 4 || System.currentTimeMillis() - lastAccountAsk < 30 * 60_000L) return
        lastAccountAsk = System.currentTimeMillis(); accountAsks++
        Toast.makeText(this, tr("כדי להתקין את האפליקציות צריך לחבר חשבון Google"), Toast.LENGTH_LONG).show()
        mainHandler.postDelayed({ if (!isFinishing && Kiosk.onHome) PlayInstaller.openAddAccount(this) }, 2500)
    }

    private fun checkUpdated() {
        val now = BuildConfig.VERSION_CODE
        val before = Prefs.lastVersion
        Prefs.lastVersion = now
        Prefs.updatingTo = 0
        if (before in 1 until now) {
            val d = AlertDialog.Builder(this)
                .setTitle("✅ " + tr("Tabletkeff עודכן"))
                .setMessage(tr("הגרסה עודכנה בהצלחה") + "\nv$before → v$now")
                .setPositiveButton(tr("הבנתי"), null).create()
            d.show()
            d.findViewById<TextView>(android.R.id.message)?.textSize = 22f
            mainHandler.postDelayed({ runCatching { if (d.isShowing) d.dismiss() } }, 8_000)
        }
    }

    fun showMessage(text: String) {
        if (text.isBlank() || isFinishing) return
        AlertDialog.Builder(this)
            .setTitle(tr("הודעה"))
            .setMessage(text)
            .setPositiveButton(tr("הבנתי"), null)
            .show()
            .findViewById<TextView>(android.R.id.message)?.textSize = 26f
    }

    // ---------- UI ----------
    private fun buildUi() {
        root = FrameLayout(this)
        root.setBackgroundColor(Color.WHITE)

        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(col, FrameLayout.LayoutParams(-1, -1))
        // keep the header below the status bar; the ticker fills the navigation-bar strip at the bottom
        root.setOnApplyWindowInsetsListener { _, ins ->
            val bars = ins.getInsets(android.view.WindowInsets.Type.systemBars())
            col.setPadding(bars.left, bars.top, bars.right, 0)
            if (::tickerView.isInitialized) {
                tickerView.minHeight = maxOf(bars.bottom, dp(34))
                tickerView.setPadding(0, if (bars.bottom > 0) dp(2) else dp(6), 0, if (bars.bottom > 0) dp(2) else dp(6))
            }
            if (::grid.isInitialized) grid.setPadding(grid.paddingLeft, grid.paddingTop, grid.paddingRight, dp(24) + maxOf(bars.bottom, dp(34)))
            ins
        }

        // header
        header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(20), dp(10), dp(20), dp(10))
            setBackgroundColor(0xF2FFFFFF.toInt())
        }
        logoView = ImageView(this).apply {
            setImageResource(R.drawable.logo)
            adjustViewBounds = true
            background = rounded(Color.WHITE, dp(14).toFloat())
            setPadding(dp(6), dp(4), dp(6), dp(4))
            setOnClickListener { onLogoTap(header = true) }
        }
        header.addView(logoView, LinearLayout.LayoutParams(-2, dp(72)))
        brandTitle = TextView(this).apply {
            textSize = 24f; typeface = Typeface.DEFAULT_BOLD; setTextColor(Brand.NAVY)
            setPadding(dp(20), 0, dp(20), 0); maxLines = 1
            gravity = Gravity.CENTER_VERTICAL or Gravity.START
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        // full header height so the long title can shrink to fit (auto-size) instead of being cut
        header.addView(brandTitle, LinearLayout.LayoutParams(0, -1, 1f))
        status = TextView(this).apply { textSize = 15f; setTextColor(Brand.NAVY) }
        header.addView(status)
        weatherView = TextView(this).apply {
            textSize = 18f; setTextColor(Brand.NAVY); setPadding(dp(12), 0, dp(12), 0)
            // tap the weather: the week's forecast for where the tablet is
            setOnClickListener { openForecast() }
        }
        header.addView(weatherView)
        batteryView = TextView(this).apply { textSize = 15f; setTextColor(Brand.NAVY); setPadding(dp(8), 0, dp(8), 0) }
        header.addView(batteryView)
        val clockBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(16), 0, dp(16), 0) }
        clock = TextView(this).apply { textSize = 26f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER }
        dateView = TextView(this).apply { textSize = 13f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER }
        clockBox.addView(clock); clockBox.addView(dateView)
        // tap the date: full-screen Hebrew / Gregorian calendar with the school holidays
        clockBox.setOnClickListener { if (Prefs.adminMode || Schedule.isOpen(Prefs.lastSync)) startActivity(Intent(this, WebActivity::class.java).putExtra("url", "https://robokeff.github.io/tabletkeff/calendar.html?app=1").putExtra("title", tr("לוח שנה"))) }
        header.addView(clockBox)
        wifiBtn = TextView(this).apply {
            text = tr("וויי-פיי")
            textSize = 16f
            setTextColor(Color.WHITE)
            background = rounded(Brand.BLUE, dp(20).toFloat())
            setPadding(dp(18), dp(10), dp(18), dp(10))
            setOnClickListener { startActivity(Intent(this@LauncherActivity, WifiActivity::class.java)) }
        }
        header.addView(wifiBtn)
        // Bluetooth (keyboard, mouse, headphones): shown only when the profile turns it on
        btBtn = TextView(this).apply {
            text = tr("בלוטות'"); textSize = 13f; setTextColor(Color.WHITE); isSingleLine = true
            compoundDrawablePadding = dp(4)
            setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_bluetooth, 0, 0, 0)
            setPadding(dp(10), dp(4), dp(10), dp(4))
            background = rounded(Brand.BLUE, dp(20).toFloat())
            contentDescription = tr("בלוטות'")
            visibility = View.GONE
            setOnClickListener { startActivity(Intent(this@LauncherActivity, BluetoothActivity::class.java)) }
        }
        header.addView(btBtn, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(6) })
        // update button: refresh content now, and install a newer Tabletkeff if there is one
        updBtn = TextView(this).apply {
            text = "⟳"; textSize = 22f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER; typeface = Typeface.DEFAULT_BOLD
            contentDescription = tr("עדכון")
            setPadding(dp(14), dp(6), dp(14), dp(6))
            setOnClickListener {
                Toast.makeText(this@LauncherActivity, tr("בודק עדכונים…"), Toast.LENGTH_SHORT).show()
                animate().rotationBy(-360f).setDuration(700).start()
                // the update button also tries again the store apps that failed before (at the next quiet moment)
                PlayInstaller.retryFailed()
                Sync.now(this@LauncherActivity)
                Sync.updateNow(this@LauncherActivity) { msg -> if (!isFinishing) { Toast.makeText(this@LauncherActivity, msg, Toast.LENGTH_LONG).show(); updateUpdBtn() } }
            }
        }
        header.addView(updBtn, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8) })
        header.addView(TextView(this).apply {
            // version + when this tablet last updated it
            val upd = runCatching { packageManager.getPackageInfo(packageName, 0).lastUpdateTime }.getOrDefault(0L)
            text = "v" + BuildConfig.VERSION_CODE + (if (upd > 0) " · " + java.text.SimpleDateFormat("d.M HH:mm", java.util.Locale.US).format(java.util.Date(upd)) else "")
            textSize = 12f; setTextColor(0xFF6B7A90.toInt()); gravity = Gravity.CENTER
            background = rounded(0xFFEEF2F6.toInt(), dp(10).toFloat()); setPadding(dp(8), dp(2), dp(8), dp(2))
            contentDescription = tr("גרסה")
        }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(4); gravity = Gravity.CENTER_VERTICAL })
        // memory cleanup for the class: closes apps left open in the background
        header.addView(TextView(this).apply {
            text = "🧹"; textSize = 21f; gravity = Gravity.CENTER
            contentDescription = tr("ניקוי זיכרון")
            setPadding(dp(10), dp(6), dp(10), dp(6))
            setOnClickListener {
                animate().rotationBy(25f).setDuration(120).withEndAction { animate().rotationBy(-25f).setDuration(120).start() }.start()
                Thread {
                    val mb = Care.freeRam(this@LauncherActivity); val (f, t) = Care.ramInfo(this@LauncherActivity)
                    runOnUiThread { if (!isFinishing) Toast.makeText(this@LauncherActivity, "🧹 " + tr("הזיכרון נוקה") + " · ${if (mb > 0) "+$mb MB · " else ""}${f * 100 / maxOf(t, 1)}% " + tr("פנוי"), Toast.LENGTH_LONG).show() }
                }.start()
            }
        }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(4) })
        // admin entry: a small gear (protected by the admin code)
        header.addView(TextView(this).apply {
            text = "⚙"; textSize = 22f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER
            // always visible: white circle with a dark ring, on any header colour, dark mode or wallpaper
            background = android.graphics.drawable.GradientDrawable().apply {
                shape = android.graphics.drawable.GradientDrawable.OVAL; setColor(Color.WHITE); setStroke(dp(2), Brand.NAVY) }
            minWidth = dp(44); minHeight = dp(44)
            contentDescription = tr("תפריט מנהל")
            setPadding(dp(14), dp(6), dp(14), dp(6))
            setOnClickListener { if (Prefs.adminMode) adminMenu() else askCode() }
        }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8) })
        col.addView(header, LinearLayout.LayoutParams(-1, -2))

        // admin bar
        adminBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setBackgroundColor(Brand.YELLOW)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            addView(TextView(context).apply { text = tr("מצב מנהל: הקיוסק פתוח  "); textSize = 16f; setTextColor(Brand.NAVY) })
            addView(Button(context).apply { text = tr("נעל חזרה"); setOnClickListener { relock() } })
            addView(Button(context).apply { text = tr("כל האפליקציות"); setOnClickListener { allApps() } })
            addView(Button(context).apply { text = "⬆️ " + tr("עדכון גרסה"); setOnClickListener { updateVersion() } })
            addView(Button(context).apply { text = tr("תפריט"); setOnClickListener { adminMenu() } })
            addView(Button(context).apply {
                text = "הרשאות"
                setOnClickListener { startActivity(Intent(this@LauncherActivity, PermissionsActivity::class.java)) }
            })
            addView(Button(context).apply {
                text = tr("הגדרות")
                setOnClickListener { startActivity(Intent(Settings.ACTION_SETTINGS)) }
            })
        }
        col.addView(adminBar, LinearLayout.LayoutParams(-1, -2))

        greetView = TextView(this).apply {
            textSize = 28f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER; setTextColor(Brand.NAVY)
            setPadding(dp(20), dp(14), dp(20), 0); setShadowLayer(6f, 0f, 1f, 0x66FFFFFF)
        }
        col.addView(greetView, LinearLayout.LayoutParams(-1, -2))

        // tiles
        grid = GridView(this).apply {
            numColumns = GridView.AUTO_FIT
            columnWidth = dp(170)
            horizontalSpacing = dp(6)
            verticalSpacing = dp(6)
            stretchMode = GridView.STRETCH_COLUMN_WIDTH
            setPadding(dp(10), dp(10), dp(10), dp(72))
            clipToPadding = false
            adapter = TileAdapter()
            // many links: the whole grid scrolls (with a visible scrollbar and fast-scroll thumb)
            isVerticalScrollBarEnabled = true
            isScrollbarFadingEnabled = false
            scrollBarStyle = View.SCROLLBARS_OUTSIDE_OVERLAY
            isFastScrollEnabled = true
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
            isNestedScrollingEnabled = true
            setOnItemClickListener { _, _, pos, _ -> open(tiles[pos]) }
        }
        col.addView(grid, LinearLayout.LayoutParams(-1, 0, 1f))

        // bottom ticker: running sentences about education, technology, innovation and Israel
        tickerView = TextView(this).apply {
            textSize = 17f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
            setBackgroundColor(0xCC1E2B3E.toInt())
            setShadowLayer(4f, 0f, 1f, 0xAA000000.toInt())
            setPadding(0, dp(6), 0, dp(6))
            isClickable = false
            gravity = Gravity.CENTER_VERTICAL
            isSingleLine = true; ellipsize = android.text.TextUtils.TruncateAt.MARQUEE
            marqueeRepeatLimit = -1; isSelected = true; isFocusable = false
            setHorizontallyScrolling(true)
        }
        // floats over the bottom of the home screen – the tiles keep the full height (they scroll under it)
        root.addView(tickerView, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))

        // waiting / info panel
        info = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        root.addView(info, FrameLayout.LayoutParams(-1, -1).apply { topMargin = dp(100) })

        // closed overlay
        closed = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Brand.NAVY)
            isClickable = true
            closedLogo = ImageView(context)
            addView((closedLogo as ImageView).apply {
                setImageResource(R.drawable.logo); adjustViewBounds = true
                background = rounded(Color.WHITE, dp(24).toFloat())
                setPadding(dp(20), dp(20), dp(20), dp(20))
                setOnClickListener { onLogoTap() }
            }, LinearLayout.LayoutParams(-2, dp(200)))
            closedText = TextView(context).apply {
                textSize = 30f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
                setPadding(0, dp(30), 0, 0)
            }
            addView(closedText)
            // Wi-Fi works also while closed: a tablet moved to another room can be connected and controlled again
            addView(TextView(context).apply {
                text = "📶  " + tr("חיבור לוויי-פיי"); textSize = 18f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
                background = rounded(0x33FFFFFF, dp(24).toFloat()); setPadding(dp(24), dp(10), dp(24), dp(10))
                setOnClickListener { startActivity(Intent(this@LauncherActivity, WifiActivity::class.java)) }
            }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(24) })
            // subscription ended: a friendly card instead of "closed"
            subBox = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; visibility = View.GONE
                background = rounded(Color.WHITE, dp(28).toFloat())
                setPadding(dp(36), dp(28), dp(36), dp(28)); elevation = dp(8).toFloat()
                addView(ImageView(context).apply { setImageResource(R.drawable.logo); adjustViewBounds = true }, LinearLayout.LayoutParams(-2, dp(110)))
                addView(TextView(context).apply { text = "🔒  " + tr("המנוי של בית הספר הסתיים"); textSize = 30f; setTextColor(0xFFD85984.toInt()); gravity = Gravity.CENTER; typeface = android.graphics.Typeface.DEFAULT_BOLD; setPadding(0, dp(14), 0, dp(8)) })
                subText = TextView(context).apply { textSize = 20f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(16)) }
                addView(subText)
                addView(TextView(context).apply { text = "💳  " + tr("נא להסדיר את התשלום מול רובוכיף"); textSize = 20f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER; background = rounded(0xFFF3F8FC.toInt(), dp(14).toFloat()); setPadding(dp(18), dp(10), dp(18), dp(10)) })
                subPhone = TextView(context).apply { textSize = 22f; setTextColor(0xFF2B8A3E.toInt()); gravity = Gravity.CENTER; typeface = android.graphics.Typeface.DEFAULT_BOLD; setPadding(0, dp(14), 0, 0) }
                addView(subPhone)
                addView(TextView(context).apply { text = "✨ " + tr("אחרי החידוש הטאבלטים נפתחים מחדש לבד"); textSize = 15f; setTextColor(0xFF6B7A90.toInt()); gravity = Gravity.CENTER; setPadding(0, dp(10), 0, 0) })
                setOnClickListener { onLogoTap() }
            }
            addView(subBox, LinearLayout.LayoutParams(dp(620), -2))
        }
        root.addView(closed, FrameLayout.LayoutParams(-1, -1))
        saver = ImageView(this).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            setOnClickListener { visibility = View.GONE; Kiosk.touched() }
        }
        root.addView(saver, FrameLayout.LayoutParams(-1, -1))
        saverVideo = VideoView(this)
        saverVideoBox = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            isClickable = true
            setOnClickListener { hideSaver(); Kiosk.touched() }
            addView(saverVideo, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
        }
        // the video itself takes the touch too, so any touch closes it
        saverVideo.setOnTouchListener { _, e -> if (e.action == android.view.MotionEvent.ACTION_UP) { hideSaver(); Kiosk.touched() }; true }
        root.addView(saverVideoBox, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
    }

    private fun render() {
        val sync = Prefs.lastSync
        val profile = sync?.optJSONObject("profile")
        val dev = sync?.optJSONObject("device")
        clock.text = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        status.text = dev?.optString("name").orEmpty()

        btBtn.visibility = if (Bt.showButton(profile)) View.VISIBLE else View.GONE
        updateBtBtn()
        wifiBtn.visibility = if ((profile?.optJSONObject("settings")?.optBoolean("hide_wifi", false) == true || profile?.optJSONObject("brand")?.optJSONObject("widgets")?.optBoolean("wifi", true) == false) && !Prefs.adminMode) View.GONE else View.VISIBLE

        // brand: header colour, title, logo
        val brand = profile?.optJSONObject("brand")
        val hc = runCatching { Color.parseColor(brand?.optString("header_color")) }.getOrNull()
        val tc = runCatching { Color.parseColor(brand?.optString("text_color")) }.getOrNull() ?: Color.WHITE
        header.setBackgroundColor(hc ?: 0xF2FFFFFF.toInt())
        val fg = if (hc != null) tc else Brand.NAVY
        brandTitle.text = brand?.optString("title")?.takeIf { it.isNotBlank() && it != "null" }.orEmpty()
        brandTitle.setTextColor(fg); status.setTextColor(fg); clock.setTextColor(fg); dateView.setTextColor(fg); batteryView.setTextColor(fg); weatherView.setTextColor(fg)
        // home-screen widgets from the brand
        val w = brand?.optJSONObject("widgets")
        renderTicker(profile, w)
        updateUpdBtn()
        updBtn.setTextColor(if (updBtn.background == null) fg else Brand.NAVY)
        val cal = java.util.Calendar.getInstance()
        clock.visibility = if (w?.optBoolean("clock", true) != false) View.VISIBLE else View.GONE
        clock.textSize = (w?.optInt("clock_size", 26) ?: 26).toFloat()
        dateView.visibility = if (w?.optBoolean("date", true) != false) View.VISIBLE else View.GONE
        dateView.text = "📅 " + tr(arrayOf("ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת")[cal.get(java.util.Calendar.DAY_OF_WEEK) - 1]) + " · " + SimpleDateFormat("d.M.yyyy", Locale.getDefault()).format(Date()) +
            (if (w?.optBoolean("hebrew_date", true) != false) " · " + hebrewDate() else "")
        batteryView.visibility = if (w?.optBoolean("battery", true) != false) View.VISIBLE else View.GONE
        registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let { b ->
            val lv = b.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1) * 100 / b.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100)
            batteryView.text = (if (b.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0) "⚡" else "🔋") + "$lv%"
        }
        if (w?.optBoolean("weather", false) == true) {
            weatherView.visibility = View.VISIBLE
            Weather.text?.let { weatherView.text = it }
            Weather.refresh(this) { t -> runOnUiThread { weatherView.text = t } }
        } else weatherView.visibility = View.GONE
        val hr = cal.get(java.util.Calendar.HOUR_OF_DAY)
        greetView.visibility = if (w?.optBoolean("greeting", false) == true) View.VISIBLE else View.GONE
        greetView.text = w?.optString("greeting_text")?.takeIf { it.isNotBlank() && it != "null" } ?: when (hr) {
            in 5..11 -> tr("בוקר טוב") + " ☀️"; in 12..16 -> tr("צהריים טובים") + " 🌤️"; in 17..20 -> tr("ערב טוב") + " 🌇"; else -> tr("לילה טוב") + " 🌙" }
        tileStyle = brand?.optString("tile_style", "icon")?.takeIf { it != "null" && it.isNotBlank() } ?: "icon"

        // brand sizes
        fun bi(k: String, def: Int) = brand?.optInt(k, def)?.takeIf { it > 0 } ?: def
        brandTitle.textSize = bi("title_size", 24).toFloat()
        // exact header height from the brand; logo, clock and buttons shrink to fit inside it
        val hh = bi("header_height", 88).coerceIn(40, 220)
        logoView.layoutParams = logoView.layoutParams.apply { height = dp(minOf(bi("logo_height", 72), hh - 10)) }
        header.minimumHeight = 0
        header.layoutParams = (header.layoutParams ?: LinearLayout.LayoutParams(-1, -2)).apply { height = dp(hh) }
        header.setPadding(header.paddingLeft, 0, header.paddingRight, 0)
        val small = hh < 70
        clock.textSize = if (small) minOf(clock.textSize / resources.displayMetrics.scaledDensity, (hh * 0.32f)) else clock.textSize / resources.displayMetrics.scaledDensity
        dateView.visibility = if (hh < 60) View.GONE else dateView.visibility
        // the title shrinks by itself (down to 11sp) until it fits in one line, instead of being cut
        val maxTitle = minOf(bi("title_size", 24).toFloat(), hh * 0.34f).toInt().coerceAtLeast(12)
        runCatching { brandTitle.setAutoSizeTextTypeUniformWithConfiguration(11, maxTitle, 1, android.util.TypedValue.COMPLEX_UNIT_SP) }
            .onFailure { brandTitle.textSize = maxTitle.toFloat() }
        tileText = bi("tile_text_size", 18).toFloat(); iconSize = bi("icon_size", 64); tileRadius = bi("tile_radius", 24)
        // the profile's "home screen sizes" (settings) win over the brand
        profile?.optJSONObject("settings")?.let { ps ->
            ps.optInt("home_text_size", 0).takeIf { it in 8..40 }?.let { tileText = it.toFloat() }
            ps.optInt("home_icon_size", 0).takeIf { it in 24..200 }?.let { iconSize = it }
            ps.optInt("home_gap", -1).takeIf { it in 0..60 }?.let { tileGap = it }
        }
        tileColors = brand?.optJSONArray("tile_colors")?.let { a -> IntArray(a.length()) { i -> runCatching { Color.parseColor(a.getString(i)) }.getOrDefault(Brand.TILES[i % 4]) } }
            ?.takeIf { it.isNotEmpty() } ?: Brand.TILES
        val lf = File(filesDir, "brand_logo.img")
        val bmp = if (lf.exists()) BitmapFactory.decodeFile(lf.path) else null
        if (bmp != null) logoView.setImageBitmap(bmp) else logoView.setImageResource(R.drawable.logo)

        // background
        val wp = File(filesDir, "wallpaper.img")
        if (wp.exists()) BitmapFactory.decodeFile(wp.path)?.let { root.background = BitmapDrawable(resources, it) }
        else root.background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(0xFFEAF6FD.toInt(), 0xFFFFFFFF.toInt()))

        adminBar.visibility = if (Prefs.adminMode) View.VISIBLE else View.GONE
        if (!Prefs.adminMode && Prefs.adminUntil != 0L) relock()

        // tiles
        val list = mutableListOf<Tile>()
        var c = 0
        val folders = profile?.optJSONArray("folders")
        val folderIds = HashSet<String>(); val folderApps = HashSet<String>(); val folderIcons = HashMap<String, String>()
        if (folders != null) for (i in 0 until folders.length()) folders.optJSONObject(i)?.let { f ->
            folderIds += f.optString("id")
            f.optJSONArray("apps")?.let { a -> for (j in 0 until a.length()) folderApps += a.optString(j) }
        }
        profile?.optJSONArray("links")?.let { arr ->
            for (i in 0 until arr.length()) {
                val l = arr.optJSONObject(i) ?: continue
                val url = l.optString("url").trim()
                if (url.isEmpty() || !l.optBoolean("show", true)) continue  // hidden = allowed only
                // folders: the server also sends each folder as a link tile (for v100); this version draws real folders instead
                val fid = l.optString("folder").takeIf { it.isNotBlank() && it != "null" }
                if (fid != null) { l.optString("icon").takeIf { it.startsWith("http") }?.let { folderIcons[fid] = it }; continue }
                if (l.optString("in_folder").let { it.isNotBlank() && it != "null" } && folderIds.contains(l.optString("in_folder"))) continue
                list += Tile(l.optString("title").ifBlank { url }, Brand.TILES[c++ % 4], link = url, icon = l.optString("icon").takeIf { it.startsWith("http") })
            }
        }
        profile?.optJSONArray("apps")?.let { arr ->
            for (i in 0 until arr.length()) {
                val a = arr.optJSONObject(i) ?: continue
                val pkg = a.optString("package").trim()
                if (pkg.isEmpty() || pkg in folderApps) continue  // apps inside a folder are shown in the folder
                val installed = Installer.installedVersion(this, pkg) != null
                // Play-store apps that are not on the tablet yet: the admin sees them (to install from Play), students don't
                if (!installed && !Prefs.adminMode) continue
                list += Tile(a.optString("name").ifBlank { pkg }, Brand.TILES[c++ % 4], pkg = pkg, icon = a.optString("icon_url").takeIf { it.startsWith("http") }, missing = !installed)
            }
        }
        // panel can put the apps before the links
        if (profile?.optJSONObject("settings")?.optBoolean("apps_first", false) == true) {
            val apps = list.filter { it.pkg != null }; val rest = list.filter { it.pkg == null }
            list.clear(); list.addAll(apps); list.addAll(rest)
        }
        // folders: one tile each (only if something in it can be shown), at the start or the end as the profile says
        val ftiles = mutableListOf<Tile>()
        if (folders != null) for (i in 0 until folders.length()) folders.optJSONObject(i)?.let { f ->
            val id = f.optString("id"); if (id.isBlank() || folderItems(id).isEmpty()) return@let
            val col = runCatching { Color.parseColor(f.optString("color")) }.getOrNull()
            ftiles += Tile(f.optString("name").ifBlank { tr("תיקייה") }, col ?: Brand.TILES[c++ % 4], folder = id,
                icon = folderIcons[id] ?: f.optString("icon").takeIf { it.startsWith("http") },
                emoji = f.optString("emoji").takeIf { it.isNotBlank() && it != "null" } ?: "📁", fcolor = col)
        }
        if (ftiles.isNotEmpty()) {
            if (profile?.optJSONObject("settings")?.optString("folders_pos", "start") == "end") list.addAll(ftiles)
            else list.addAll(minOf(list.indexOfFirst { it.link?.contains("/tabletkeff/daily") == true } + 1, list.size), ftiles)
        }
        tiles = list
        // compact grid: column width follows the icon and text size, small gaps → as many tiles as possible
        grid.horizontalSpacing = dp(tileGap); grid.verticalSpacing = dp(tileGap)
        grid.columnWidth = dp(if (tileStyle == "icon") maxOf(iconSize + 24, (tileText * 5.2f).toInt()) else maxOf(iconSize + 56, (tileText * 6.5f).toInt()))
        (grid.adapter as BaseAdapter).notifyDataSetChanged()

        // empty / waiting state
        info.removeAllViews()
        info.visibility = if (tiles.isEmpty()) View.VISIBLE else View.GONE
        if (tiles.isEmpty()) buildInfo(sync, dev)

        // schedule
        val open = Prefs.adminMode || Schedule.isOpen(sync)
        closed.visibility = if (open) View.GONE else View.VISIBLE
        // night / closed hours: turn the screen off when the tablet closes (saves battery)
        if (wasOpen == true && !open && profile?.optJSONObject("settings")?.optBoolean("sleep_when_closed", true) != false)
            runCatching { if (Policy.isOwner(this)) Policy.dpm(this).lockNow() }
        wasOpen = open
        if (!open) {
            // locked from the panel until a set time?
            val dv = sync?.optJSONObject("device")
            val until = dv?.optString("manual_until")?.takeIf { dv.optString("manual_state") == "closed" && it.isNotBlank() && it != "null" }
            val untilTxt = until?.let { u -> runCatching {
                val t = java.time.OffsetDateTime.parse(u.replace(" ", "T").let { x -> if (Regex("[+-]\\d\\d$").containsMatchIn(x)) "$x:00" else x })
                tr("ייפתח ב-") + t.atZoneSameInstant(java.time.ZoneId.systemDefault()).toLocalTime().toString().take(5)
            }.getOrNull() }
            closedText.text = tr("המכשיר סגור כרגע") + "\n" + (untilTxt ?: nextOpenText(profile))
        }
        val sub = sync?.optJSONObject("subscription")
        val blocked = !open && Schedule.subBlocked(sync)
        subBox.visibility = if (blocked) View.VISIBLE else View.GONE
        closedText.visibility = if (blocked) View.GONE else View.VISIBLE
        closedLogo.visibility = if (blocked) View.GONE else View.VISIBLE
        closed.setBackgroundColor(if (blocked) 0xFFEAF2F8.toInt() else Brand.NAVY)
        if (blocked) { subText.text = sub?.optString("text").orEmpty(); subPhone.text = "📞  " + sub?.optString("phone").orEmpty() }
        // "warn": the tablets keep working; a reminder pops up once a day
        if (open && !Prefs.adminMode && sub?.optBoolean("expired") == true && sub.optString("action") == "warn") {
            val today = java.time.LocalDate.now().toString()
            val sp = getSharedPreferences("tk_sub", MODE_PRIVATE)
            if (sp.getString("warned", "") != today) {
                sp.edit().putString("warned", today).apply()
                runCatching { android.app.AlertDialog.Builder(this).setTitle("🔔 " + tr("המנוי של בית הספר הסתיים"))
                    .setMessage(sub.optString("text") + "\n\n💳 " + tr("נא להסדיר את התשלום מול רובוכיף") + "\n📞 " + sub.optString("phone"))
                    .setPositiveButton(tr("הבנתי"), null).show() }
            }
        }
    }

    private fun buildInfo(sync: JSONObject?, dev: JSONObject?) {
        fun line(t: String, size: Float = 22f) = info.addView(TextView(this).apply {
            text = t; textSize = size; setTextColor(Brand.NAVY); gravity = Gravity.CENTER
            setPadding(dp(20), dp(8), dp(20), dp(8))
        })
        when {
            Prefs.deviceId == null && Prefs.enrollSecret == null -> {
                line(tr("המכשיר עוד לא רשום"))
                val input = EditText(this).apply { hint = tr("קוד רישום"); gravity = Gravity.CENTER; textSize = 20f }
                info.addView(input, LinearLayout.LayoutParams(dp(320), -2))
                info.addView(Button(this).apply {
                    text = tr("רישום")
                    setOnClickListener {
                        Prefs.enrollSecret = input.text.toString().trim()
                        Sync.now(this@LauncherActivity)
                        Toast.makeText(context, tr("נרשם…"), Toast.LENGTH_SHORT).show()
                    }
                })
            }
            Prefs.deviceId == null -> line(tr("מתחבר לשרת…"))
            sync?.optJSONObject("profile") == null -> {
                line(tr("ממתין לשיוך בפאנל הניהול"))
                line(dev?.optString("name").orEmpty(), 30f)
            }
            else -> line(tr("אין עדיין תכנים בפרופיל"))
        }
        Prefs.lastError?.let { if (Prefs.deviceId == null || sync == null) line(tr("שגיאה: ") + it, 14f) }
    }

    /** e.g. "כ״ו בכסלו תשפ״ז" (ICU Hebrew calendar, Hebrew numerals) */
    private fun hebrewDate(): String = runCatching {
        val c = android.icu.util.HebrewCalendar()
        val y = c.get(android.icu.util.Calendar.EXTENDED_YEAR)
        val leap = ((7 * y + 1) % 19) < 7
        val names = arrayOf("תשרי", "חשוון", "כסלו", "טבת", "שבט", if (leap) "אדר א׳" else "אדר", if (leap) "אדר ב׳" else "אדר", "ניסן", "אייר", "סיוון", "תמוז", "אב", "אלול")
        "${gematria(c.get(android.icu.util.Calendar.DATE))} ב${names[c.get(android.icu.util.Calendar.MONTH)]} ${gematria(y % 1000)}"
    }.getOrDefault("")

    /** 26 → כ״ו, 787 → תשפ״ז (15/16 as ט״ו / ט״ז) */
    private fun gematria(n0: Int): String {
        var n = n0; val sb = StringBuilder()
        for ((v, ch) in listOf(400 to "ת", 300 to "ש", 200 to "ר", 100 to "ק")) while (n >= v) { sb.append(ch); n -= v }
        if (n == 15) { sb.append("טו"); n = 0 } else if (n == 16) { sb.append("טז"); n = 0 }
        for ((v, ch) in listOf(90 to "צ", 80 to "פ", 70 to "ע", 60 to "ס", 50 to "נ", 40 to "מ", 30 to "ל", 20 to "כ", 10 to "י", 9 to "ט", 8 to "ח", 7 to "ז", 6 to "ו", 5 to "ה", 4 to "ד", 3 to "ג", 2 to "ב", 1 to "א")) while (n >= v) { sb.append(ch); n -= v }
        return if (sb.length == 1) "$sb׳" else sb.insert(sb.length - 1, "״").toString()
    }

    private fun nextOpenText(profile: JSONObject?): String {
        val days = profile?.optJSONObject("schedule")?.optJSONObject("days") ?: return ""
        val names = arrayOf("ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת")
        val cal = java.util.Calendar.getInstance()
        val today = cal.get(java.util.Calendar.DAY_OF_WEEK) - 1
        val nowMin = cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
        for (k in 0..7) {
            val d = (today + k) % 7
            val day = days.optJSONObject(d.toString()) ?: continue
            val m = Schedule.ranges(day).map { it.first }.firstOrNull { k > 0 || it > nowMin } ?: continue
            val o = "%02d:%02d".format(m / 60, m % 60)
            return if (k == 0) tr("ייפתח היום ב-") + o else tr("ייפתח ביום ") + tr(names[d]) + tr(" ב-") + o
        }
        return ""
    }

    private fun open(t: Tile) {
        if (!Prefs.adminMode && !Schedule.isOpen(Prefs.lastSync)) return
        Usage.add(if (t.link != null) "link" else "app", t.title, t.link ?: t.pkg ?: "")
        if (t.folder != null) { openFolder(t); return }
        when {
            t.link != null -> startActivity(Intent(this, WebActivity::class.java).putExtra("url", t.link).putExtra("title", t.title))
            t.missing && t.pkg != null -> installFromPlay(t.pkg)
            t.pkg != null -> packageManager.getLaunchIntentForPackage(t.pkg)?.let { startActivity(it) }
                ?: Toast.makeText(this, tr("האפליקציה לא מותקנת"), Toast.LENGTH_SHORT).show()
        }
    }

    /** What is inside a folder: the profile's links (with their title and picture) and the apps on this tablet. */
    private fun folderItems(id: String): List<Tile> {
        val prof = Prefs.lastSync?.optJSONObject("profile") ?: return emptyList()
        val f = prof.optJSONArray("folders")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) }.firstOrNull { it.optString("id") == id } } ?: return emptyList()
        fun key(u: String) = u.trim().replace(Regex("^https?://(www\\.)?", RegexOption.IGNORE_CASE), "").trimEnd('/')
        val out = mutableListOf<Tile>(); var c = 0
        val links = prof.optJSONArray("links")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
        f.optJSONArray("links")?.let { a -> for (j in 0 until a.length()) {
            val u = a.optString(j); val l = links.firstOrNull { key(it.optString("url")) == key(u) && it.optString("folder").let { x -> x.isBlank() || x == "null" } }
            val url = (l?.optString("url") ?: u).trim(); if (url.isEmpty()) continue
            out += Tile(l?.optString("title")?.takeIf { it.isNotBlank() && it != "null" } ?: url, Brand.TILES[c++ % 4], link = url, icon = l?.optString("icon")?.takeIf { it.startsWith("http") })
        } }
        val apps = prof.optJSONArray("apps")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
        f.optJSONArray("apps")?.let { a -> for (j in 0 until a.length()) {
            val pkg = a.optString(j); val ap = apps.firstOrNull { it.optString("package") == pkg } ?: continue
            val installed = Installer.installedVersion(this, pkg) != null
            if (!installed && !Prefs.adminMode) continue
            out += Tile(ap.optString("name").ifBlank { pkg }, Brand.TILES[c++ % 4], pkg = pkg, icon = ap.optString("icon_url").takeIf { it.startsWith("http") }, missing = !installed)
        } }
        return out
    }

    private var forecastDialog: AlertDialog? = null
    /** The week's forecast (7 days) for the tablet's location, in a window over the home screen. */
    private fun openForecast() {
        forecastDialog?.dismiss()
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), dp(16)) }
        val titleView = TextView(this).apply {
            text = "🌤️  " + tr("תחזית לשבוע"); textSize = 22f; typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(dp(16), dp(14), dp(16), dp(4))
        }
        val sub = TextView(this).apply { textSize = 14f; setTextColor(0xCCFFFFFF.toInt()); gravity = Gravity.CENTER; setPadding(dp(16), 0, dp(16), dp(8)) }
        val loading = TextView(this).apply { text = tr("טוען תחזית…"); textSize = 17f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(0, dp(24), 0, dp(24)) }
        list.addView(loading)
        val close = TextView(this).apply {
            text = tr("סגירה"); textSize = 16f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
            background = rounded(Brand.BLUE, dp(20).toFloat()); setPadding(dp(24), dp(10), dp(24), dp(10))
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            background = rounded(0xEE0B2545.toInt(), dp(28).toFloat()); setPadding(0, 0, 0, dp(16))
            addView(titleView); addView(sub)
            addView(ScrollView(this@LauncherActivity).apply { addView(list) }, LinearLayout.LayoutParams(-1, -2))
            addView(close, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(8) })
        }
        val d = AlertDialog.Builder(this).setView(box).create()
        close.setOnClickListener { d.dismiss() }
        d.setOnShowListener { d.window?.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.TRANSPARENT)) }
        d.setOnDismissListener { if (forecastDialog === d) forecastDialog = null }
        forecastDialog = d
        runCatching { d.show() }
        val days = arrayOf("ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת")
        Weather.forecast(this) { f -> runOnUiThread {
            if (forecastDialog !== d) return@runOnUiThread
            sub.text = when {
                f.noLocation -> tr("לא נמצא מיקום לטאבלט, אז מוצגת תחזית לירושלים")
                f.place != null -> "📍 " + f.place
                else -> ""
            }
            sub.visibility = if (sub.text.isNullOrBlank()) View.GONE else View.VISIBLE
            list.removeAllViews()
            if (f.days == null) {
                list.addView(TextView(this).apply { text = "⚠️ " + tr(f.error ?: "לא הצלחנו לטעון את התחזית כרגע."); textSize = 17f; setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(0, dp(24), 0, dp(24)) })
                return@runOnUiThread
            }
            val cal = java.util.Calendar.getInstance()
            f.days.forEachIndexed { i, day ->
                cal.time = day.date
                val name = when (i) { 0 -> tr("היום"); 1 -> tr("מחר"); else -> tr(days[cal.get(java.util.Calendar.DAY_OF_WEEK) - 1]) } +
                    "  " + SimpleDateFormat("d.M", Locale.getDefault()).format(day.date)
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                    setPadding(dp(12), dp(10), dp(12), dp(10))
                    background = rounded(if (i == 0) 0x33FFFFFF else 0x14FFFFFF, dp(16).toFloat())
                }
                fun cell(t: String, size: Float, w: Float, bold: Boolean = false) = TextView(this).apply {
                    text = t; textSize = size; setTextColor(Color.WHITE); isSingleLine = true
                    if (bold) typeface = Typeface.DEFAULT_BOLD
                }.also { row.addView(it, LinearLayout.LayoutParams(0, -2, w)) }
                cell(name, 17f, 2.2f, bold = i == 0)
                cell(Weather.icon(day.code) + "  " + tr(Weather.describe(day.code)), 17f, 2.6f)
                cell("${day.max}° / ${day.min}°", 18f, 1.6f, bold = true)
                cell(if (day.rain >= 0) "💧 ${day.rain}%" else "", 15f, 1.2f)
                list.addView(row, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(6) })
            }
        } }
    }

    private var folderDialog: AlertDialog? = null
    /** A folder opens as a window over the home screen with its apps and links. */
    private fun openFolder(t: Tile) {
        val items = folderItems(t.folder ?: return)
        if (items.isEmpty()) { Toast.makeText(this, tr("התיקייה ריקה"), Toast.LENGTH_SHORT).show(); return }
        folderDialog?.dismiss()
        val g = GridView(this).apply {
            numColumns = GridView.AUTO_FIT
            columnWidth = grid.columnWidth; horizontalSpacing = dp(tileGap); verticalSpacing = dp(tileGap)
            stretchMode = GridView.STRETCH_SPACING_UNIFORM
            setPadding(dp(16), dp(12), dp(16), dp(16)); clipToPadding = false
            adapter = TileAdapter { items }
        }
        val titleView = TextView(this).apply {
            text = (t.emoji?.let { "$it  " } ?: "") + t.title; textSize = 22f; typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE); gravity = Gravity.CENTER; setPadding(dp(16), dp(14), dp(16), dp(10))
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded((t.fcolor ?: Brand.NAVY) and 0x00FFFFFF or 0xEE000000.toInt(), dp(28).toFloat())
            addView(titleView); addView(g, LinearLayout.LayoutParams(-1, -2))
        }
        val d = AlertDialog.Builder(this).setView(box).create()
        g.setOnItemClickListener { _, _, pos, _ -> d.dismiss(); open(items[pos]) }
        d.setOnShowListener { d.window?.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.TRANSPARENT)) }
        d.setOnDismissListener { if (folderDialog === d) folderDialog = null }
        folderDialog = d
        runCatching { d.show() }
    }

    private inner class TileAdapter(private val src: () -> List<Tile> = { tiles }) : BaseAdapter() {
        override fun getCount() = src().size
        override fun getItem(p: Int) = src()[p]
        override fun getItemId(p: Int) = p.toLong()
        override fun getView(p: Int, convert: View?, parent: ViewGroup?): View {
            val t = src()[p]
            val box = LinearLayout(this@LauncherActivity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                val color = tileColors[p % tileColors.size]
                background = when (tileStyle) {
                    "glass" -> rounded((color and 0x00FFFFFF) or 0xB3000000.toInt(), dp(tileRadius).toFloat())
                    "white" -> rounded(0xF2FFFFFF.toInt(), dp(tileRadius).toFloat())
                    "icon" -> null
                    else -> rounded(color, dp(tileRadius).toFloat())
                }
                elevation = if (tileStyle == "icon") 0f else dp(4).toFloat()
                setPadding(dp(4), dp(if (tileStyle == "icon") 4 else 10), dp(4), dp(if (tileStyle == "icon") 4 else 10))
            }
            val icon = if (t.pkg != null) runCatching { packageManager.getApplicationIcon(t.pkg) }.getOrNull() else null
            val circle = tileStyle == "icon" || tileStyle == "white"
            val pic = if (icon == null) Icons.get(this@LauncherActivity, t.icon) else null
            if (pic != null) box.addView(ImageView(this@LauncherActivity).apply {
                // picture/icon of the site: rounded, on a white base so dark logos are visible
                setImageBitmap(pic)
                scaleType = if (pic.width > pic.height * 1.3f) ImageView.ScaleType.CENTER_CROP else ImageView.ScaleType.FIT_CENTER
                background = rounded(Color.WHITE, dp(if (circle) iconSize else 16).toFloat())
                val pad = if (pic.width <= 160) dp(8) else 0
                setPadding(pad, pad, pad, pad)
                clipToOutline = true
                elevation = dp(3).toFloat()
            }, LinearLayout.LayoutParams(dp(if (pic.width > pic.height * 1.3f && !circle) (iconSize * 1.6f).toInt() else iconSize), dp(iconSize)))
            else if (icon != null) box.addView(ImageView(this@LauncherActivity).apply {
                setImageDrawable(icon)
                if (circle) { background = rounded(Color.WHITE, dp(iconSize).toFloat()); setPadding(dp(8), dp(8), dp(8), dp(8)); elevation = dp(4).toFloat() }
            }, LinearLayout.LayoutParams(dp(iconSize), dp(iconSize)))
            else box.addView(TextView(this@LauncherActivity).apply {
                text = t.emoji ?: t.title.take(1); textSize = iconSize * 0.45f; setTextColor(Color.WHITE)
                typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
                if (circle || t.folder != null) { background = rounded(t.fcolor ?: tileColors[p % tileColors.size], dp(if (t.folder != null) 18 else iconSize).toFloat()); elevation = dp(4).toFloat() }
            }, if (circle || t.folder != null) LinearLayout.LayoutParams(dp(iconSize), dp(iconSize)) else LinearLayout.LayoutParams(-2, -2))
            box.addView(TextView(this@LauncherActivity).apply {
                text = if (t.missing) "⬇ " + t.title + "\n" + tr("(להתקנה)") else t.title; textSize = tileText; setTextColor(if (tileStyle == "white") Brand.NAVY else Color.WHITE); gravity = Gravity.CENTER
                if (tileStyle == "icon") setShadowLayer(8f, 0f, 2f, 0xCC000000.toInt())
                typeface = Typeface.DEFAULT_BOLD; maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(0, dp(4), 0, 0)
            })
            val sz = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optString("tile_size", "medium")
            if (t.missing) box.alpha = 0.7f
            // height = icon + two lines of text + a little padding
            box.layoutParams = android.widget.AbsListView.LayoutParams(-1, dp(iconSize + (tileText * 2.9f).toInt() + (if (tileStyle == "icon") 14 else 28)))
            return box
        }
    }
}
