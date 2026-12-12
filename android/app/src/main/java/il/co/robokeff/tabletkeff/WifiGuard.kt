package il.co.robokeff.tabletkeff

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/**
 * When the tablet has no Wi-Fi (e.g. it was carried to another room), a card pops up – also over the closed
 * screen – with "connect to Wi-Fi" (our own Wi-Fi screen, allowed by the kiosk) and "close".
 * After "close" it comes back every 20 minutes while there is still no connection.
 */
object WifiGuard {
    private const val FIRST_DELAY = 45_000L          // a short drop is not worth a popup
    private const val REPEAT = 20 * 60_000L
    @Volatile private var lostAt = 0L
    @Volatile private var lastShown = 0L
    private var card: View? = null
    private lateinit var app: Context

    fun start(ctx: Context) {
        app = ctx.applicationContext
        runCatching {
            val cm = app.getSystemService(ConnectivityManager::class.java)
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(n: Network) { check() }
                override fun onLost(n: Network) { check() }
                override fun onCapabilitiesChanged(n: Network, c: NetworkCapabilities) { check() }
            })
        }
        tick()
    }

    private fun tick() { check(); mainHandler.postDelayed({ tick() }, 60_000) }

    fun online(ctx: Context = app): Boolean = runCatching {
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        val c = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }.getOrDefault(true)

    private fun check() { mainHandler.post {
        if (online()) { lostAt = 0; lastShown = 0; hide(); return@post }
        val now = System.currentTimeMillis()
        if (lostAt == 0L) { lostAt = now; mainHandler.postDelayed({ check() }, FIRST_DELAY + 1000); return@post }
        if (card == null && now - lostAt >= FIRST_DELAY && now - lastShown >= REPEAT && !Prefs.adminMode) show()
    } }

    private fun show() {
        val svc = KioskAccessibilityService.instance ?: return
        lastShown = System.currentTimeMillis()
        fun dp(v: Int) = (v * svc.resources.displayMetrics.density).toInt()
        fun pill(bg: Int) = GradientDrawable().apply { cornerRadius = dp(26).toFloat(); setColor(bg) }
        val box = LinearLayout(svc).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            setBackgroundColor(0x99000000.toInt()); isClickable = true
            addView(LinearLayout(svc).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                background = GradientDrawable().apply { cornerRadius = dp(28).toFloat(); setColor(Color.WHITE) }
                setPadding(dp(36), dp(28), dp(36), dp(24)); elevation = dp(10).toFloat()
                addView(TextView(svc).apply { text = "📶"; textSize = 64f; gravity = Gravity.CENTER })
                addView(TextView(svc).apply { text = tr("הטאבלט לא מחובר לוויי-פיי"); textSize = 28f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(6)) })
                addView(TextView(svc).apply { text = tr("בלי חיבור אי אפשר לקבל אתרים, אפליקציות ושליטה מהמורה"); textSize = 18f; setTextColor(0xFF6B7A90.toInt()); gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(18)) })
                addView(TextView(svc).apply {
                    text = tr("חיבור לוויי-פיי"); textSize = 22f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
                    background = pill(Brand.BLUE); setPadding(dp(30), dp(14), dp(30), dp(14))
                    setOnClickListener {
                        hide()
                        runCatching { svc.startActivity(Intent(svc, WifiActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)) }
                    }
                }, LinearLayout.LayoutParams(-1, -2))
                addView(TextView(svc).apply {
                    text = tr("סגירה"); textSize = 18f; setTextColor(Brand.NAVY); gravity = Gravity.CENTER
                    setPadding(dp(30), dp(14), dp(30), dp(6))
                    setOnClickListener { hide() }   // comes back in 20 minutes if still offline
                }, LinearLayout.LayoutParams(-1, -2))
            }, LinearLayout.LayoutParams(dp(520), -2))
        }
        val lp = WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT)
        runCatching { svc.getSystemService(WindowManager::class.java).addView(box, lp); card = box }
    }

    private fun hide() {
        val v = card ?: return
        card = null
        runCatching { (KioskAccessibilityService.instance ?: app).getSystemService(WindowManager::class.java).removeView(v) }
    }
}
