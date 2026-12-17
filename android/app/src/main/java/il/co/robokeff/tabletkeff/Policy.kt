package il.co.robokeff.tabletkeff

import android.Manifest
import android.app.Activity
import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.os.PersistableBundle
import android.os.UserManager
import android.provider.Settings

/** Device-owner policies: kiosk lock, restrictions, home screen. */
object Policy {
    fun admin(ctx: Context) = ComponentName(ctx, AdminReceiver::class.java)
    fun dpm(ctx: Context): DevicePolicyManager = ctx.getSystemService(DevicePolicyManager::class.java)
    fun isOwner(ctx: Context) = dpm(ctx).isDeviceOwnerApp(ctx.packageName)

    private val restrictions = listOf(
        UserManager.DISALLOW_FACTORY_RESET,
        UserManager.DISALLOW_SAFE_BOOT,
        UserManager.DISALLOW_ADD_USER,
        UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA,
        UserManager.DISALLOW_USB_FILE_TRANSFER,
        UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
    )

    fun applyBaseline(ctx: Context) {
        if (!isOwner(ctx)) return
        val d = dpm(ctx)
        val a = admin(ctx)
        restrictions.forEach { r -> runCatching { d.addUserRestriction(a, r) } }
        runCatching { d.setPermissionPolicy(a, DevicePolicyManager.PERMISSION_POLICY_AUTO_GRANT) }
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.READ_PHONE_STATE).forEach {
            runCatching {
                d.setPermissionGrantState(a, ctx.packageName, it, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
            }
        }
        runCatching { d.setLocationEnabled(a, true) }
        // school tablets (approved by the admin): a factory reset must not lock the tablet to the school's Google
        // account (FRP), otherwise after a reset the setup demands that account and the sign-in check can fail
        runCatching {
            d.setFactoryResetProtectionPolicy(a, android.app.admin.FactoryResetProtectionPolicy.Builder()
                .setFactoryResetProtectionEnabled(false).build())
        }
        // nobody can uninstall Tabletkeff itself, and it keeps every permission it asks for without prompts
        runCatching { d.setUninstallBlocked(a, ctx.packageName, true) }
        runCatching {
            ctx.packageManager.getPackageInfo(ctx.packageName, android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions?.forEach { perm ->
                runCatching { d.setPermissionGrantState(a, ctx.packageName, perm, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED) }
            }
        }
        runCatching { d.setStatusBarDisabled(a, true) }
        runCatching { d.setKeyguardDisabled(a, true) }
        runCatching {
            val f = IntentFilter(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
                addCategory(Intent.CATEGORY_DEFAULT)
            }
            d.addPersistentPreferredActivity(a, f, ComponentName(ctx, LauncherActivity::class.java))
        }
        runCatching {
            // the system overview also brings up Android's taskbar (Chrome, Settings, all apps…), so it is off
            // unless the profile asks for it; our own ▦ list in the floating buttons replaces it
            val recents = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("system_recents", false) == true
            d.setLockTaskFeatures(
                a,
                DevicePolicyManager.LOCK_TASK_FEATURE_HOME or DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS or
                    (if (recents) DevicePolicyManager.LOCK_TASK_FEATURE_OVERVIEW else 0)
            )
        }
        lockDown(ctx, !Prefs.adminMode)
    }

    /** Status bar on/off and which packages may run inside the kiosk. */
    fun lockDown(ctx: Context, locked: Boolean) {
        if (!isOwner(ctx)) return
        runCatching { dpm(ctx).setStatusBarDisabled(admin(ctx), locked) }
        setLockPackages(ctx)
    }

    fun setLockPackages(ctx: Context) {
        if (!isOwner(ctx)) return
        val apps = mutableListOf(ctx.packageName)
        val list = Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps")
        if (list != null) for (i in 0 until list.length()) {
            list.optJSONObject(i)?.optString("package")?.takeIf { it.isNotBlank() }?.let { apps += it }
        }
        if (Prefs.adminMode || !Prefs.permsDone) apps += "com.android.settings"
        // adding the Google account: Google's sign-in screens live in these packages. Without them in the lock-task
        // list the sign-in window opened and closed at once (the kiosk lock refused it)
        // the store while it installs apps: a sync in the middle re-applies this list and used to throw the store
        // out of the kiosk → every install ended in "failed: timeout"
        if (PlayInstaller.storeOpen) apps += listOf("com.android.vending", "com.google.android.gms", "com.google.android.gsf")
        if (Prefs.adminMode || Prefs.accountPending) apps += listOf("com.google.android.gms", "com.google.android.gsf", "com.google.android.gsf.login",
            "com.android.vending", "com.google.android.setupwizard", "com.android.settings")
        // pairing a Bluetooth keyboard / headphones: Android's own confirm window must be let in for a moment
        if (Bt.systemWindowOpen) apps += listOf("com.android.settings", "com.android.bluetooth", "com.google.android.bluetooth")
        runCatching { dpm(ctx).setLockTaskPackages(admin(ctx), apps.distinct().toTypedArray()) }
    }

    /** Camera, screenshots, brightness and Android system-update window from the profile. */
    fun applyDeviceSettings(ctx: Context, s: org.json.JSONObject) {
        runCatching {
            if (isOwner(ctx)) dpm(ctx).setLockTaskFeatures(admin(ctx), DevicePolicyManager.LOCK_TASK_FEATURE_HOME or DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS or
                (if (s.optBoolean("system_recents", false)) DevicePolicyManager.LOCK_TASK_FEATURE_OVERVIEW else 0))
        }
        if (!isOwner(ctx)) return
        val d = dpm(ctx); val a = admin(ctx)
        // camera blocked, except for apps the profile allows ("camera_ok"): then the camera stays on and only those apps get it
        val camApps = Prefs.lastSync?.optJSONObject("profile")?.optJSONArray("apps")?.let { l -> (0 until l.length()).any { l.optJSONObject(it)?.optBoolean("camera_ok") == true } } == true
        runCatching { d.setCameraDisabled(a, s.optBoolean("block_camera", false) && !camApps) }
        runCatching { d.setScreenCaptureDisabled(a, s.optBoolean("block_screenshots", false) && !Remote.sessionActive) }
        fun restrict(key: String, on: Boolean) = runCatching { if (on) d.addUserRestriction(a, key) else d.clearUserRestriction(a, key) }
        restrict(UserManager.DISALLOW_BLUETOOTH, s.optBoolean("block_bluetooth", false))
        restrict(UserManager.DISALLOW_CONFIG_BLUETOOTH, s.optBoolean("block_bluetooth", false))
        restrict(UserManager.DISALLOW_CONFIG_WIFI, s.optBoolean("lock_wifi", false))
        if (android.os.Build.VERSION.SDK_INT >= 33) restrict("no_change_wifi_state", s.optBoolean("lock_wifi", false))
        restrict(UserManager.DISALLOW_ADJUST_VOLUME, s.optBoolean("lock_volume", false))
        restrict(UserManager.DISALLOW_CONFIG_LOCATION, s.optBoolean("lock_location", true))
        restrict(UserManager.DISALLOW_SHARE_LOCATION, false)
        runCatching { d.setMasterVolumeMuted(a, s.optBoolean("mute", false)) }
        // Wi-Fi must stay on so the tablet keeps syncing
        if (s.optBoolean("keep_wifi_on", true)) runCatching {
            @Suppress("DEPRECATION")
            val wm = ctx.applicationContext.getSystemService(android.net.wifi.WifiManager::class.java)
            @Suppress("DEPRECATION") if (!wm.isWifiEnabled) wm.isWifiEnabled = true
        }
        restrict(UserManager.DISALLOW_UNINSTALL_APPS, s.optBoolean("block_uninstall", true))
        // while the store is still downloading/installing in the background, a sync must not block installs again
        // (that was the "failed: timeout": the download finished but Android refused to install it)
        // …and during the nightly app-update window (otherwise the store cannot update the installed apps either).
        // Every sync re-applies this line, so the block always comes back once the window is over, even after a crash.
        restrict(UserManager.DISALLOW_INSTALL_APPS, s.optBoolean("block_installs", true) && !PlayInstaller.busy && !AppUpdates.inWindow(s))
        // advanced Android restrictions chosen in the panel: { "no_config_date_time": true, ... }
        s.optJSONObject("restrictions")?.let { r -> r.keys().forEach { k -> restrict(k, r.optBoolean(k)) } }
        // password-saving exceptions: lift the block again if an allowed app / site is on screen right now
        Passwords.update(ctx)
        runCatching { d.setDeviceOwnerLockScreenInfo(a, s.optString("lockscreen_message").takeIf { it.isNotBlank() && it != "null" }) }
        runCatching { d.setGlobalSetting(a, Settings.Global.STAY_ON_WHILE_PLUGGED_IN, if (s.optBoolean("stay_on_charging", false)) "7" else "0") }
        // the short enrollment QR no longer carries a time zone: Israel unless the profile says otherwise
        (s.optString("timezone").takeIf { it.isNotBlank() && it != "null" } ?: "Asia/Jerusalem").let { tz ->
            if (java.util.TimeZone.getDefault().id != tz) runCatching { d.setTimeZone(a, tz) } }
        val vol = s.optInt("volume_level", -1)
        if (vol >= 0) runCatching {
            val am = ctx.getSystemService(android.media.AudioManager::class.java)
            val max = am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC)
            am.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, (max * vol / 100f).toInt(), 0)
        }
        addWifiNetworks(ctx, s.optJSONArray("wifi_networks"))
        val b = s.optInt("brightness", 0)
        if (b > 0) runCatching {
            d.setSystemSetting(a, Settings.System.SCREEN_BRIGHTNESS_MODE, "0")
            d.setSystemSetting(a, Settings.System.SCREEN_BRIGHTNESS, b.coerceIn(10, 255).toString())
        }
        keepScreenNormal(ctx, s)
        runCatching {
            val pol = when (s.optString("os_updates", "night")) {
                "auto" -> android.app.admin.SystemUpdatePolicy.createAutomaticInstallPolicy()
                "postpone" -> android.app.admin.SystemUpdatePolicy.createPostponeInstallPolicy()
                else -> android.app.admin.SystemUpdatePolicy.createWindowedInstallPolicy(0, 300)
            }
            d.setSystemUpdatePolicy(a, pol)
        }
    }

    /** Wi-Fi networks from the profile are added to the tablet once (device owner may do this). */
    @Suppress("DEPRECATION")
    fun addWifiNetworks(ctx: Context, arr: org.json.JSONArray?) {
        arr ?: return
        val wm = ctx.applicationContext.getSystemService(android.net.wifi.WifiManager::class.java)
        val existing = runCatching { wm.configuredNetworks?.map { it.SSID.trim('"') } }.getOrNull() ?: emptyList()
        for (i in 0 until arr.length()) {
            val n = arr.optJSONObject(i) ?: continue
            val ssid = n.optString("ssid").trim(); if (ssid.isEmpty() || ssid in existing) continue
            val pass = n.optString("password")
            val conf = android.net.wifi.WifiConfiguration().apply {
                SSID = "\"$ssid\""
                if (pass.isEmpty()) allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.NONE) else preSharedKey = "\"$pass\""
            }
            runCatching { val id = wm.addNetwork(conf); if (id != -1) wm.enableNetwork(id, false) }
        }
    }

    /** Our installer needs installs allowed for a moment when "block installs" is on. */
    fun allowInstalls(ctx: Context, allow: Boolean) {
        if (!isOwner(ctx)) return
        val blocked = Prefs.lastSync?.optJSONObject("profile")?.optJSONObject("settings")?.optBoolean("block_installs", true) ?: true
        runCatching {
            if (allow) dpm(ctx).clearUserRestriction(admin(ctx), UserManager.DISALLOW_INSTALL_APPS)
            else if (blocked && !PlayInstaller.busy && !AppUpdates.inWindow()) dpm(ctx).addUserRestriction(admin(ctx), UserManager.DISALLOW_INSTALL_APPS)
        }
    }

    fun setScreenTimeout(ctx: Context, seconds: Int) {
        if (!isOwner(ctx) || seconds <= 0) return
        runCatching {
            dpm(ctx).setSystemSetting(admin(ctx), Settings.System.SCREEN_OFF_TIMEOUT, (seconds * 1000).toString())
        }
    }
    /**
     * Keeps the screen readable: dark mode, colour inversion/correction, extra dim, magnification,
     * screen reader (TalkBack / Select to Speak), the volume-key accessibility shortcut and the maker's
     * screen saver are turned back off on every sync. Our own accessibility service stays on.
     * Profile setting "screen_guard": false turns this off.
     * Other apps' accessibility services: only ours may be turned on (system ones like TalkBack can't be blocked
     * this way, so they are switched off below where the tablet allows it).
     * Writing these settings needs WRITE_SECURE_SETTINGS (cable/adb installs); without it only the block above applies.
     */
    fun keepScreenNormal(ctx: Context, s: org.json.JSONObject) {
        if (!s.optBoolean("screen_guard", true)) return
        runCatching { dpm(ctx).setPermittedAccessibilityServices(admin(ctx), listOf(ctx.packageName)) }
        if (ctx.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") != android.content.pm.PackageManager.PERMISSION_GRANTED) return
        val cr = ctx.contentResolver
        fun off(k: String) = runCatching { if (Settings.Secure.getInt(cr, k, 0) != 0) Settings.Secure.putInt(cr, k, 0) }
        listOf("accessibility_display_inversion_enabled", "accessibility_display_daltonizer_enabled", "reduce_bright_colors_activated",
            "accessibility_display_magnification_enabled", "accessibility_display_magnification_navbar_enabled",
            "high_text_contrast_enabled", "screensaver_enabled", "screensaver_activate_on_dock", "screensaver_activate_on_sleep",
            "accessibility_shortcut_on_lock_screen").forEach(::off)
        runCatching { Settings.Secure.putString(cr, "accessibility_shortcut_target_service", "") }
        runCatching { Settings.Secure.putString(cr, "accessibility_shortcut_target_magnification_controller", "") }
        // dark mode off ("1" = always light)
        runCatching { if (Settings.Secure.getInt(cr, "ui_night_mode", 1) != 1) Settings.Secure.putInt(cr, "ui_night_mode", 1) }
        runCatching { ctx.getSystemService(android.app.UiModeManager::class.java).nightMode = android.app.UiModeManager.MODE_NIGHT_NO }
        // any screen reader or other accessibility app: only ours stays on
        runCatching {
            val me = android.content.ComponentName(ctx, KioskAccessibilityService::class.java).flattenToString()
            val cur = Settings.Secure.getString(cr, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
            val keep = cur.split(':').filter { it.isNotBlank() && it.startsWith(ctx.packageName + "/") }.ifEmpty { if (cur.contains(me)) listOf(me) else emptyList() }
            if (keep.joinToString(":") != cur) Settings.Secure.putString(cr, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, keep.joinToString(":"))
        }
    }
}

@Suppress("DEPRECATION")
private fun Intent.adminExtras(): PersistableBundle? =
    if (isAtLeast33) getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, PersistableBundle::class.java)
    else getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)

class AdminReceiver : DeviceAdminReceiver() {
    override fun onProfileProvisioningComplete(ctx: Context, intent: Intent) {
        Prefs.init(ctx)
        Prefs.saveExtras(intent.adminExtras())
        Policy.applyBaseline(ctx)
        Sync.now(ctx)
        ctx.startActivity(Intent(ctx, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

/** Android 12+: setup wizard asks which mode we want → fully managed. */
class ProvisioningModeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        Prefs.saveExtras(intent.adminExtras())
        setResult(
            RESULT_OK,
            Intent().putExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_MODE,
                DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE
            )
        )
        finish()
    }
}

/** Android 12+: last provisioning step, apply our policies. */
class PolicyComplianceActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        Prefs.saveExtras(intent.adminExtras())
        runCatching { Policy.applyBaseline(this) }
        Sync.now(this)
        setResult(RESULT_OK)
        finish()
    }

}
