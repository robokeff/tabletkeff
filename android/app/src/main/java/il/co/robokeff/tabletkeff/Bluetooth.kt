package il.co.robokeff.tabletkeff

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject

/**
 * Bluetooth for keyboards, mice, headphones and speakers, from a button next to Wi-Fi on the home screen.
 * Profile settings: "show_bluetooth" shows the button (off by default), "block_bluetooth" hides it and
 * blocks Bluetooth altogether (Policy.applyDeviceSettings). Robots that talk their own BLE protocol (M5 etc.)
 * are connected inside their own app, not here.
 *
 * Android's own pairing confirmation lives in Settings / the Bluetooth app. Under the kiosk lock-task those
 * windows are refused, so while a pairing is running they are let in for a short window (Policy.setLockPackages).
 */
object Bt {
    private const val SYSTEM_WINDOW = 120_000L
    @Volatile private var systemUntil = 0L

    val systemWindowOpen: Boolean get() = System.currentTimeMillis() < systemUntil

    fun adapter(ctx: Context): BluetoothAdapter? =
        runCatching { ctx.getSystemService(BluetoothManager::class.java)?.adapter }.getOrNull()

    fun blocked(settings: JSONObject?) = settings?.optBoolean("block_bluetooth", false) == true

    /** The home-screen button: only when the profile asks for it and Bluetooth is not blocked (admin always sees it). */
    fun showButton(profile: JSONObject?): Boolean {
        val s = profile?.optJSONObject("settings")
        if (blocked(s)) return false
        return Prefs.adminMode || s?.optBoolean("show_bluetooth", false) == true
    }

    fun permissionsOk(ctx: Context): Boolean =
        if (Build.VERSION.SDK_INT >= 31) neededPermissions().all { ctx.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        else true

    fun neededPermissions(): Array<String> =
        if (Build.VERSION.SDK_INT >= 31) arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN)
        else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)

    /** Let Android's pairing / "turn on Bluetooth" windows through the kiosk for a short while. */
    fun openSystemWindow(ctx: Context) {
        systemUntil = System.currentTimeMillis() + SYSTEM_WINDOW
        Policy.setLockPackages(ctx)
        mainHandler.postDelayed({ if (!systemWindowOpen) Policy.setLockPackages(ctx) }, SYSTEM_WINDOW + 1000)
    }

    fun closeSystemWindow(ctx: Context) {
        if (systemUntil == 0L) return
        systemUntil = 0L
        Policy.setLockPackages(ctx)
    }

    /** A Bluetooth symbol is not an emoji, so the type of the device decides the icon. */
    @SuppressLint("MissingPermission")
    fun icon(d: BluetoothDevice): String {
        val c = runCatching { d.bluetoothClass }.getOrNull() ?: return "🔷"
        return when (c.majorDeviceClass) {
            BluetoothClass.Device.Major.AUDIO_VIDEO -> "🎧"
            BluetoothClass.Device.Major.PERIPHERAL -> when {
                c.deviceClass and 0x80 != 0 && c.deviceClass and 0x40 == 0 -> "🖱"
                else -> "⌨️"
            }
            BluetoothClass.Device.Major.COMPUTER -> "💻"
            BluetoothClass.Device.Major.PHONE -> "📱"
            BluetoothClass.Device.Major.TOY -> "🤖"
            else -> "🔷"
        }
    }
}

@SuppressLint("MissingPermission")
class BluetoothActivity : Activity() {
    private var bt: BluetoothAdapter? = null
    private lateinit var status: TextView
    private lateinit var toggle: TextView
    private lateinit var scanBtn: TextView
    private lateinit var list: LinearLayout
    private val found = linkedMapOf<String, BluetoothDevice>()
    private val connected = mutableSetOf<String>()      // from ACL connect/disconnect broadcasts
    private val proxies = mutableMapOf<Int, BluetoothProfile>()
    private var pairing: String? = null
    private var scanning = false

    private val profiles = listOf(BluetoothProfile.A2DP, BluetoothProfile.HEADSET, 4 /* HID host (keyboards, mice) */)

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val d = device(i)
            when (i.action) {
                BluetoothDevice.ACTION_FOUND -> d?.let { if (it.bondState != BluetoothDevice.BOND_BONDED) found[it.address] = it }
                BluetoothAdapter.ACTION_DISCOVERY_STARTED -> scanning = true
                BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> scanning = false
                BluetoothAdapter.ACTION_STATE_CHANGED -> if (bt?.isEnabled == true) { Bt.closeSystemWindow(this@BluetoothActivity); scan() }
                BluetoothDevice.ACTION_ACL_CONNECTED -> d?.let { connected += it.address }
                BluetoothDevice.ACTION_ACL_DISCONNECTED -> d?.let { connected -= it.address }
                BluetoothDevice.ACTION_BOND_STATE_CHANGED -> if (d != null) bondChanged(d, i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, -1), i.getIntExtra(BluetoothDevice.EXTRA_PREVIOUS_BOND_STATE, -1))
            }
            refresh()
        }
    }

    @Suppress("DEPRECATION")
    private fun device(i: Intent): BluetoothDevice? =
        if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
        else i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        bt = Bt.adapter(this)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.WHITE) }
        col.addView(topBar(tr("בלוטות' – מקלדת, עכבר, אוזניות")))
        status = TextView(this).apply { textSize = 18f; setTextColor(Brand.NAVY); setPadding(dp(20), dp(16), dp(20), dp(8)) }
        col.addView(status)
        val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(20), 0, dp(20), dp(8)) }
        fun pill(t: String, color: Int, click: () -> Unit) = TextView(this).apply {
            text = t; textSize = 18f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
            background = rounded(color, dp(18).toFloat()); setPadding(dp(18), dp(10), dp(18), dp(10))
            setOnClickListener { click() }
        }
        toggle = pill(tr("הפעלת בלוטות'"), Brand.BLUE) { turnOn() }
        scanBtn = pill(tr("🔄 חיפוש מכשירים"), Brand.GREEN) { scan() }
        buttons.addView(toggle, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(10) })
        buttons.addView(scanBtn)
        col.addView(buttons)
        col.addView(TextView(this).apply {
            text = tr("כדי לחבר מכשיר חדש: הדליקו אותו במצב צימוד (בדרך כלל לחיצה ארוכה על כפתור הבלוטות' שלו) ובחרו אותו ברשימה. במקלדת: אם מופיע מספר, הקלידו אותו במקלדת ולחצו Enter.")
            textSize = 15f; setTextColor(0xFF6B7A90.toInt()); setPadding(dp(20), dp(4), dp(20), dp(10))
        })
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(ScrollView(this).apply { addView(list) }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(col)

        val f = IntentFilter().apply {
            addAction(BluetoothDevice.ACTION_FOUND); addAction(BluetoothAdapter.ACTION_DISCOVERY_STARTED)
            addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED); addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(BluetoothDevice.ACTION_ACL_CONNECTED); addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED)
            addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, f, Context.RECEIVER_EXPORTED) else registerReceiver(receiver, f)

        if (!Bt.permissionsOk(this)) requestPermissions(Bt.neededPermissions(), 7)
        else start()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        start()
    }

    private fun start() {
        openProxies()
        refresh()
        if (bt?.isEnabled == true) scan()
    }

    private fun openProxies() {
        val a = bt ?: return
        if (!Bt.permissionsOk(this)) return
        profiles.forEach { p ->
            runCatching {
                a.getProfileProxy(this, object : BluetoothProfile.ServiceListener {
                    override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) { proxies[profile] = proxy; refresh() }
                    override fun onServiceDisconnected(profile: Int) { proxies.remove(profile) }
                }, p)
            }
        }
    }

    private fun isConnected(d: BluetoothDevice): Boolean {
        if (d.address in connected) return true
        if (proxies.values.any { runCatching { it.getConnectionState(d) == BluetoothProfile.STATE_CONNECTED }.getOrDefault(false) }) return true
        return runCatching { d.javaClass.getMethod("isConnected").invoke(d) as Boolean }.getOrDefault(false)
    }

    private fun name(d: BluetoothDevice) = runCatching { d.name }.getOrNull()?.takeIf { it.isNotBlank() } ?: tr("מכשיר ללא שם")

    private fun refresh() {
        if (isFinishing) return
        val a = bt
        val blocked = Bt.blocked(Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings"))
        val problem = when {
            a == null -> tr("בטאבלט הזה אין בלוטות'")
            blocked -> tr("הבלוטות' חסום בפרופיל של הטאבלט הזה. אפשר לבטל את החסימה בפאנל הניהול.")
            !Bt.permissionsOk(this) -> tr("ל-Tabletkeff חסרה הרשאת בלוטות'. פנו למנהל המערכת.")
            !a.isEnabled -> tr("הבלוטות' כבוי")
            else -> null
        }
        status.text = problem ?: if (scanning) tr("מחפש מכשירים…") else tr("הבלוטות' פועל")
        toggle.visibility = if (a != null && !blocked && Bt.permissionsOk(this) && !a.isEnabled) View.VISIBLE else View.GONE
        scanBtn.visibility = if (problem == null) View.VISIBLE else View.GONE
        scanBtn.text = if (scanning) tr("⏹ עצירת החיפוש") else tr("🔄 חיפוש מכשירים")
        list.removeAllViews()
        if (problem != null || a == null) return

        val paired = runCatching { a.bondedDevices.toList() }.getOrDefault(emptyList())
            .sortedByDescending { isConnected(it) }
        section(tr("המכשירים שלי"))
        if (paired.isEmpty()) note(tr("עוד לא חובר אף מכשיר"))
        paired.forEach { d ->
            val on = isConnected(d)
            row(Bt.icon(d) + "  " + name(d), if (on) tr("מחובר ✓") else tr("שמור, לא מחובר"), if (on) 0xFF2B8A3E.toInt() else 0xFF6B7A90.toInt()) { pairedMenu(d) }
        }
        section(tr("מכשירים שנמצאו"))
        val near = found.values.filter { it.bondState != BluetoothDevice.BOND_BONDED }
            .sortedBy { runCatching { it.name }.getOrNull().isNullOrBlank() }
        if (near.isEmpty()) note(if (scanning) tr("מחפש…") else tr("לא נמצאו מכשירים. ודאו שהמכשיר דולק ובמצב צימוד ולחצו 'חיפוש מכשירים'."))
        near.forEach { d ->
            val busy = d.address == pairing || d.bondState == BluetoothDevice.BOND_BONDING
            row(Bt.icon(d) + "  " + name(d), if (busy) tr("מצמד…") else tr("לחצו לחיבור"), Brand.BLUE) { if (!busy) pair(d) }
        }
    }

    private fun section(t: String) = list.addView(TextView(this).apply {
        text = t; textSize = 17f; setTextColor(Brand.NAVY); typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(20), dp(18), dp(20), dp(6))
    })

    private fun note(t: String) = list.addView(TextView(this).apply {
        text = t; textSize = 16f; setTextColor(0xFF6B7A90.toInt()); setPadding(dp(24), dp(6), dp(24), dp(10))
    })

    private fun row(title: String, sub: String, subColor: Int, click: () -> Unit) = list.addView(LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
        background = rounded(0xFFF3F8FC.toInt(), dp(16).toFloat())
        setPadding(dp(20), dp(16), dp(20), dp(16))
        addView(TextView(context).apply { text = title; textSize = 20f; setTextColor(Brand.NAVY) }, LinearLayout.LayoutParams(0, -2, 1f))
        addView(TextView(context).apply { text = sub; textSize = 16f; setTextColor(subColor); typeface = Typeface.DEFAULT_BOLD })
        setOnClickListener { click() }
    }, LinearLayout.LayoutParams(-1, -2).apply { setMargins(dp(20), dp(4), dp(20), dp(4)) })

    private fun turnOn() {
        val a = bt ?: return
        @Suppress("DEPRECATION")
        val ok = runCatching { a.enable() }.getOrDefault(false)
        if (ok) { status.text = tr("מדליק את הבלוטות'…"); return }
        // newer Android: only Android's own window can turn it on
        Bt.openSystemWindow(this)
        runCatching { startActivity(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) }
            .onFailure { Bt.closeSystemWindow(this); toast(tr("לא הצלחנו להדליק את הבלוטות'. פנו למנהל המערכת.")) }
    }

    private fun scan() {
        val a = bt ?: return
        if (!a.isEnabled || !Bt.permissionsOk(this)) { refresh(); return }
        if (scanning) { runCatching { a.cancelDiscovery() }; scanning = false; refresh(); return }
        found.clear()
        val ok = runCatching { a.startDiscovery() }.getOrDefault(false)
        if (!ok) toast(tr("החיפוש לא התחיל. נסו שוב בעוד רגע."))
        scanning = ok
        refresh()
    }

    private fun pair(d: BluetoothDevice) {
        runCatching { bt?.cancelDiscovery() }   // discovery slows pairing down
        Bt.openSystemWindow(this)
        pairing = d.address
        val ok = runCatching { d.createBond() }.getOrDefault(false)
        if (!ok) {
            pairing = null; Bt.closeSystemWindow(this)
            toast(tr("הצימוד לא התחיל. ודאו שהמכשיר במצב צימוד ונסו שוב."))
        } else toast(tr("מתחבר ל-") + name(d) + "… " + tr("אם מופיע חלון אישור – לחצו 'צימוד'."))
        refresh()
    }

    private fun bondChanged(d: BluetoothDevice, state: Int, prev: Int) {
        if (state == BluetoothDevice.BOND_BONDING) return
        if (d.address == pairing || prev == BluetoothDevice.BOND_BONDING) {
            pairing = null
            Bt.closeSystemWindow(this)
            if (state == BluetoothDevice.BOND_BONDED) { found.remove(d.address); toast(name(d) + " " + tr("חובר ✓")) }
            else if (prev == BluetoothDevice.BOND_BONDING) toast(tr("הצימוד נכשל. ודאו שהמכשיר במצב צימוד (בדרך כלל לחיצה ארוכה על כפתור הבלוטות' שלו) ונסו שוב."))
        }
    }

    private fun pairedMenu(d: BluetoothDevice) {
        val on = isConnected(d)
        AlertDialog.Builder(this).setTitle(Bt.icon(d) + "  " + name(d))
            .setMessage(if (on) tr("המכשיר מחובר.") else tr("המכשיר שמור אבל לא מחובר. בדרך כלל מספיק להדליק אותו והוא מתחבר לבד."))
            .setPositiveButton(if (on) tr("ניתוק") else tr("חיבור מחדש")) { _, _ -> if (on) disconnect(d) else reconnect(d) }
            .setNeutralButton(tr("שכחת המכשיר")) { _, _ -> forget(d) }
            .setNegativeButton(tr("סגירה"), null).show()
    }

    /** connect()/disconnect() on the profiles are hidden in the SDK; Android may refuse them, then we say so. */
    private fun profileCall(d: BluetoothDevice, method: String): Boolean = proxies.values.map { p ->
        runCatching { p.javaClass.getMethod(method, BluetoothDevice::class.java).invoke(p, d) as Boolean }.getOrDefault(false)
    }.any { it }

    private fun reconnect(d: BluetoothDevice) {
        if (profileCall(d, "connect")) toast(tr("מתחבר ל-") + name(d) + "…")
        else toast(tr("לא הצלחנו לחבר מכאן. הדליקו את המכשיר והוא יתחבר לבד, או בחרו 'שכחת המכשיר' וחברו אותו מחדש."))
        mainHandler.postDelayed({ refresh() }, 3000)
    }

    private fun disconnect(d: BluetoothDevice) {
        if (profileCall(d, "disconnect")) toast(name(d) + " " + tr("נותק"))
        else toast(tr("לא הצלחנו לנתק מכאן. אפשר לכבות את המכשיר, או לבחור 'שכחת המכשיר'."))
        mainHandler.postDelayed({ refresh() }, 2000)
    }

    private fun forget(d: BluetoothDevice) {
        val ok = runCatching { d.javaClass.getMethod("removeBond").invoke(d) as Boolean }.getOrDefault(false)
        toast(if (ok) name(d) + " " + tr("נשכח. אפשר לחבר אותו מחדש מהרשימה.") else tr("לא הצלחנו לשכוח את המכשיר. נסו שוב."))
        mainHandler.postDelayed({ refresh() }, 1500)
    }

    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_LONG).show()

    override fun onDestroy() {
        runCatching { unregisterReceiver(receiver) }
        runCatching { bt?.cancelDiscovery() }
        proxies.forEach { (p, proxy) -> runCatching { bt?.closeProfileProxy(p, proxy) } }
        Bt.closeSystemWindow(this)
        super.onDestroy()
    }
}
