package il.co.robokeff.tabletkeff

import android.content.Context
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Fast path for classroom actions: when the live socket says "something changed", ask the server only
 * for the classroom commands (screens off/on, message, ring) and the lock / lesson state – a tiny call –
 * act on it right away, then run the normal (slower) sync in the background.
 */
object Quick {
    private val exec = Executors.newSingleThreadExecutor()

    fun run(ctx: Context) {
        val app = ctx.applicationContext
        exec.execute {
            try {
                val id = Prefs.deviceId ?: return@execute
                val r = JSONObject(Api.rpc("device_quick", JSONObject().put("p_device_id", id).put("p_secret", Prefs.deviceSecret)))
                r.optJSONArray("commands")?.let { c -> for (i in 0 until c.length()) c.optJSONObject(i)?.let { Sync.runCommand(app, it) } }
                // lock / open / lesson: patch the last sync so the home screen reacts now
                Prefs.lastSync?.let { last ->
                    val dev = last.optJSONObject("device") ?: JSONObject().also { last.put("device", it) }
                    val ms0 = dev.opt("manual_state"); val mu0 = dev.opt("manual_until")
                    dev.put("manual_state", r.opt("manual_state") ?: JSONObject.NULL).put("manual_until", r.opt("manual_until") ?: JSONObject.NULL)
                    val st = last.optJSONObject("profile")?.optJSONObject("settings")
                    val lesson = r.optJSONObject("lesson")
                    var changed = ms0?.toString() != dev.opt("manual_state")?.toString() || mu0?.toString() != dev.opt("manual_until")?.toString()
                    if (st != null) {
                        val t0 = st.optString("single_target")
                        if (lesson != null) { st.put("single_target", lesson.optString("target")).put("lesson_until", lesson.optString("until")) }
                        else if (st.has("lesson_until")) { st.remove("single_target"); st.remove("lesson_until") }
                        if (t0 != st.optString("single_target")) changed = true
                    }
                    if (changed) { Prefs.lastSync = last; mainHandler.post { Sync.onChange?.invoke() } }
                }
            } catch (t: Throwable) { log("quick failed", t) }
            Sync.now(app)
        }
    }
}
