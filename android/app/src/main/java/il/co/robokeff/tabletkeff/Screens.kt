package il.co.robokeff.tabletkeff

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.net.wifi.ScanResult
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast

private fun Activity.topBar(title: String, onBack: (() -> Unit)? = null): LinearLayout =
    LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(Brand.NAVY)
        setPadding(dp(12), dp(8), dp(12), dp(8))
        fun btn(t: String, color: Int, click: () -> Unit) = addView(TextView(context).apply {
            text = t; textSize = 18f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
            background = rounded(color, dp(18).toFloat())
            setPadding(dp(18), dp(8), dp(18), dp(8))
            setOnClickListener { click() }
        }, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(10) })
        btn(tr("🏠 בית"), Brand.PINK) { finish() }
        if (onBack != null) btn(tr("→ חזרה"), Brand.BLUE, onBack)
        addView(TextView(context).apply {
            text = title; textSize = 16f; setTextColor(Color.WHITE); maxLines = 1
            setPadding(dp(12), 0, dp(12), 0)
        }, LinearLayout.LayoutParams(0, -2, 1f))
    }

/** Locked in-app browser for links from the profile. */
class WebActivity : Activity() {
    private lateinit var web: WebView
    private val allowed = mutableSetOf<String>()
    private var restrict = false
    private var ytMode = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        applyOrientation(this)
        val url = intent.getStringExtra("url") ?: return finish()
        val settings = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")
        restrict = settings?.optBoolean("restrict_sites", false) ?: false
        Uri.parse(url).host?.let { allowed += it.removePrefix("www.") }
        // every link in the profile is allowed, also the ones hidden from the home screen
        Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("links")?.let { a ->
            for (i in 0 until a.length()) a.optJSONObject(i)?.optString("url")?.let { u ->
                Uri.parse(u.trim()).host?.removePrefix("www.")?.let { allowed += it }
            }
        }
        settings?.optJSONArray("allowed_domains")?.let { a ->
            for (i in 0 until a.length()) a.optString(i).trim().removePrefix("www.").takeIf { it.isNotEmpty() }?.let { allowed += it }
        }

        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportMultipleWindows(false)
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val host = req.url.host?.removePrefix("www.") ?: return true
                if (req.url.scheme !in listOf("http", "https")) return true
                // clean YouTube player: nothing may navigate away (logo, title, "watch on YouTube", suggestions)
                if (ytMode && req.isForMainFrame) return true
                val profile = Prefs.lastSync?.optJSONObject("profile")
                // video channel: students stay in the curated player, never jump to youtube.com
                if ((view.url ?: "").contains("/tabletkeff/videos") && Regex("(^|\\.)(youtube\\.com|youtu\\.be|youtube-nocookie\\.com)$").containsMatchIn(host)) {
                    Toast.makeText(this@WebActivity, tr("נשארים בערוץ הסרטונים"), Toast.LENGTH_SHORT).show()
                    return true
                }
                Filter.blockReason(req.url, profile)?.let { why ->
                    Toast.makeText(this@WebActivity, why, Toast.LENGTH_SHORT).show()
                    if (!view.canGoBack() || settings?.optBoolean("blocked_go_home", true) != false) finish()
                    return true
                }
                Filter.safeUrl(req.url, profile)?.let { view.loadUrl(it.toString()); return true }
                if (restrict && allowed.none { host == it || host.endsWith(".$it") }) {
                    Toast.makeText(this@WebActivity, tr("האתר הזה חסום"), Toast.LENGTH_SHORT).show()
                    // unapproved site: back to the home screen (unless the profile says only block)
                    if (settings?.optBoolean("blocked_go_home", true) != false) finish()
                    return true
                }
                return false
            }
        }
        web.setDownloadListener { _, _, _, _, _ ->
            Toast.makeText(this, tr("הורדות חסומות"), Toast.LENGTH_SHORT).show()
        }

        val single = intent.getBooleanExtra("single", false)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        // address is never shown by default: the bar shows the page's name instead
        val hideBar = settings?.optBoolean("hide_url_bar", true) != false
        val bar = topBar(if (hideBar) "" else url, if (single) null else ({ if (web.canGoBack()) web.goBack() else finish() }))
        val titleView = bar.getChildAt(bar.childCount - 1) as? TextView
        web.webChromeClient = object : android.webkit.WebChromeClient() {
            // full-screen video (YouTube's ⛶ button, the video channel)
            private var full: View? = null
            override fun onShowCustomView(v: View, cb: CustomViewCallback) {
                full = v
                (window.decorView as android.widget.FrameLayout).addView(v, android.widget.FrameLayout.LayoutParams(-1, -1))
                v.setBackgroundColor(android.graphics.Color.BLACK)
            }
            override fun onHideCustomView() {
                full?.let { (window.decorView as android.widget.FrameLayout).removeView(it) }; full = null
            }
            // camera only for RoboKeff's code scanner page; every other site is refused
            override fun onPermissionRequest(request: android.webkit.PermissionRequest) {
                val page = web.url ?: ""
                val wantsOnlyCamera = request.resources.all { it == android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE }
                if (!wantsOnlyCamera || !Scanner.isScanner(page) || request.origin.host != Scanner.HOST) { request.deny(); return }
                if (Scanner.ensureCamera(this@WebActivity)) request.grant(arrayOf(android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                else request.deny()
            }
            override fun onReceivedTitle(view: WebView, title: String?) {
                val t = title?.takeIf { it.isNotBlank() && !it.startsWith("http") && !it.contains("://") }
                titleView?.text = if (hideBar) (t ?: "") else (view.url ?: "")
            }
        }
        if (single) {
            // single-app mode: no home button; 5 quick taps on the bar = back to home (admin code is asked there)
            bar.getChildAt(0)?.visibility = View.GONE
            var taps = 0; var first = 0L
            bar.setOnClickListener {
                val now = System.currentTimeMillis(); if (now - first > 3000) { first = now; taps = 0 }
                if (++taps >= 5) { Kiosk.onHome = true; startActivity(android.content.Intent(this, LauncherActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP)); finish() }
            }
        }
        col.addView(bar)
        col.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(col)
        val first = Uri.parse(url)
        val prof = Prefs.lastSync?.optJSONObject("profile")
        Filter.blockReason(first, prof)?.let { Toast.makeText(this, it, Toast.LENGTH_SHORT).show(); finish(); return }
        // YouTube: only the video, in a clean full-window player
        if (YouTube.isYouTube(first) && YouTube.playable(url) && settings?.optBoolean("youtube_clean", true) != false) {
            ytMode = true
            web.setBackgroundColor(android.graphics.Color.BLACK)
            web.loadDataWithBaseURL(YouTube.BASE, YouTube.html(url, intent.getStringExtra("title").orEmpty()), "text/html", "utf-8", null)
            return
        }
        web.loadUrl((Filter.safeUrl(first, prof) ?: first).toString())
    }

    // single-app / lesson mode: when the panel ends it, go back to the home screen
    private val singleWatch = object : Runnable {
        override fun run() {
            if (intent.getBooleanExtra("single", false) && !Prefs.adminMode && Kiosk.singleTarget() == null) { finish(); return }
            mainHandler.postDelayed(this, 15_000)
        }
    }
    override fun onPause() { super.onPause(); mainHandler.removeCallbacks(singleWatch) }

    override fun onResume() {
        super.onResume()
        mainHandler.removeCallbacks(singleWatch); mainHandler.postDelayed(singleWatch, 15_000)
        // schedule closed → back to home (which shows the closed screen)
        if (!Prefs.adminMode && !Schedule.isOpen(Prefs.lastSync)) finish()
    }

    @Deprecated("handled with web history")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else finish()
    }

    override fun onUserInteraction() { super.onUserInteraction(); Kiosk.touched() }

    override fun onDestroy() {
        if (::web.isInitialized) {
            // privacy between students: forget logins and site data when leaving the site
            if (Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("clear_web_on_exit", true) != false) {
                runCatching { android.webkit.CookieManager.getInstance().removeAllCookies(null); android.webkit.WebStorage.getInstance().deleteAllData(); web.clearCache(true); web.clearHistory() }
            }
            web.destroy()
        }
        super.onDestroy()
    }
}

/** Wi-Fi picker inside the kiosk, so nobody needs the system settings. */
@Suppress("DEPRECATION")
class WifiActivity : Activity() {
    private lateinit var wm: WifiManager
    private lateinit var current: TextView
    private val nets = mutableListOf<ScanResult>()
    private lateinit var adapter: ArrayAdapter<String>
    private val names = mutableListOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        wm = applicationContext.getSystemService(WifiManager::class.java)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.WHITE) }
        col.addView(topBar(tr("חיבור לוויי-פיי")))
        current = TextView(this).apply { textSize = 18f; setTextColor(Brand.NAVY); setPadding(dp(20), dp(16), dp(20), dp(8)) }
        col.addView(current)
        col.addView(TextView(this).apply {
            text = tr("🔄 סריקה מחדש"); textSize = 18f; setTextColor(Color.WHITE)
            background = rounded(Brand.GREEN, dp(18).toFloat())
            setPadding(dp(18), dp(10), dp(18), dp(10))
            setOnClickListener { scan() }
        }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(20) })
        adapter = object : ArrayAdapter<String>(this, android.R.layout.simple_list_item_1, names) {
            override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
                (super.getView(position, convertView, parent) as TextView).apply {
                    textSize = 20f; setTextColor(Brand.NAVY); setPadding(dp(24), dp(18), dp(24), dp(18))
                }
        }
        val list = ListView(this).apply {
            adapter = this@WifiActivity.adapter
            setOnItemClickListener { _, _, pos, _ -> pick(nets[pos]) }
        }
        col.addView(list, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(col)
        if (!wm.isWifiEnabled) runCatching { wm.isWifiEnabled = true }
        scan()
    }

    private fun scan() {
        runCatching { wm.startScan() }
        mainHandler.postDelayed({ refresh() }, 2500)
        refresh()
    }

    @SuppressLint("MissingPermission")
    private fun refresh() {
        val ssid = wm.connectionInfo?.ssid?.trim('"')
        current.text = if (ssid.isNullOrBlank() || ssid == "<unknown ssid>") tr("לא מחובר") else tr("מחובר ל: ") + ssid
        val res = runCatching { wm.scanResults }.getOrDefault(emptyList())
            .filter { it.SSID.isNotBlank() }
            .groupBy { it.SSID }.map { g -> g.value.maxBy { it.level } }
            .sortedByDescending { it.level }
        nets.clear(); nets += res
        names.clear(); names += res.map { (if (secured(it)) "🔒 " else "📶 ") + it.SSID }
        adapter.notifyDataSetChanged()
    }

    private fun secured(r: ScanResult) = r.capabilities.contains("WPA") || r.capabilities.contains("WEP") || r.capabilities.contains("SAE")

    private fun pick(r: ScanResult) {
        if (!secured(r)) return connect(r.SSID, "")
        // a remembered network: connect with the saved password, no typing
        val known = (0 until Prefs.wifiSaved.length()).mapNotNull { Prefs.wifiSaved.optJSONObject(it) }.firstOrNull { it.optString("ssid") == r.SSID }
            ?: Prefs.lastSync?.optJSONObject("device")?.optJSONArray("group_wifi")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) }.firstOrNull { it.optString("ssid") == r.SSID } }
        if (known != null && known.optString("password").isNotEmpty()) {
            AlertDialog.Builder(this).setTitle(r.SSID).setMessage(tr("רשת שמורה – להתחבר עם הסיסמה השמורה?"))
                .setPositiveButton(tr("התחבר")) { _, _ -> connect(r.SSID, known.optString("password")) }
                .setNeutralButton(tr("סיסמה אחרת")) { _, _ -> askPass(r) }
                .setNegativeButton(tr("ביטול"), null).show()
            return
        }
        askPass(r)
    }

    private fun askPass(r: ScanResult) {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            hint = tr("סיסמה")
        }
        AlertDialog.Builder(this).setTitle(r.SSID).setView(input)
            .setPositiveButton(tr("התחבר")) { _, _ -> connect(r.SSID, input.text.toString()) }
            .setNegativeButton(tr("ביטול"), null).show()
    }

    private fun connect(ssid: String, pass: String) {
        // replace an older saved copy of this network (the password may have changed)
        runCatching { wm.configuredNetworks?.filter { it.SSID.trim('"') == ssid }?.forEach { wm.removeNetwork(it.networkId) } }
        val conf = WifiConfiguration().apply {
            SSID = "\"$ssid\""
            if (pass.isEmpty()) allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE)
            else preSharedKey = "\"$pass\""
        }
        val id = wm.addNetwork(conf)
        if (id == -1) {
            Toast.makeText(this, tr("החיבור נכשל"), Toast.LENGTH_LONG).show(); return
        }
        wm.disconnect(); wm.enableNetwork(id, true); wm.reconnect()
        Toast.makeText(this, tr("מתחבר ל-") + ssid + "…", Toast.LENGTH_SHORT).show()
        // once really connected: remember the network + password (tablet and school)
        fun check(left: Int) {
            val info = wm.connectionInfo
            val ok = info != null && info.supplicantState == android.net.wifi.SupplicantState.COMPLETED && info.ssid?.trim('"') == ssid
            if (ok) { Wifi.learn(ssid, pass); Toast.makeText(this, tr("הרשת נשמרה ✓"), Toast.LENGTH_SHORT).show(); refresh(); Sync.now(this) }
            else if (left > 0) mainHandler.postDelayed({ check(left - 1) }, 3000)
            else refresh()
        }
        mainHandler.postDelayed({ check(6) }, 3000)
    }
}

/** RoboKeff's code scanner page (scanner.html): the only web page that may use the camera. */
object Scanner {
    const val HOST = "robokeff.github.io"
    fun isScanner(url: String?): Boolean {
        val u = runCatching { Uri.parse(url ?: return false) }.getOrNull() ?: return false
        return u.scheme == "https" && u.host == HOST && u.path == "/tabletkeff/scanner.html"
    }
    /** As device owner the app gives itself the camera permission, with no question to the student. */
    fun ensureCamera(ctx: android.content.Context): Boolean {
        val cam = android.Manifest.permission.CAMERA
        if (ctx.checkSelfPermission(cam) == android.content.pm.PackageManager.PERMISSION_GRANTED) return true
        if (Policy.isOwner(ctx)) runCatching {
            Policy.dpm(ctx).setPermissionGrantState(Policy.admin(ctx), ctx.packageName, cam, android.app.admin.DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
        }
        return ctx.checkSelfPermission(cam) == android.content.pm.PackageManager.PERMISSION_GRANTED
    }
}
