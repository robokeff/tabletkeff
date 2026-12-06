package il.co.robokeff.tabletkeff

import android.content.Context
import org.json.JSONObject
import java.io.DataInputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.URL
import java.security.SecureRandom
import java.util.Base64
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Instant commands: a small WebSocket to Supabase Realtime. When the panel sends a command
 * (or changes the profile) the server broadcasts "cmd" on channel dev-<id>, and we sync right away
 * instead of waiting for the next sync. No external library: a minimal RFC 6455 client.
 * If the socket drops (Doze, network change) we reconnect; the normal sync keeps working anyway.
 */
object Live {
    @Volatile private var started = false
    @Volatile var connected = false; private set
    private val rnd = SecureRandom()

    fun start(ctx: Context) {
        if (started) return; started = true
        val app = ctx.applicationContext
        Thread {
            var backoff = 3_000L
            while (true) {
                try {
                    val id = Prefs.deviceId
                    if (id == null) { Thread.sleep(15_000); continue }
                    session(app, id)
                    backoff = 3_000L
                } catch (t: Throwable) {
                    connected = false
                }
                runCatching { Thread.sleep(backoff) }
                backoff = minOf(backoff * 2, 60_000L)
            }
        }.apply { isDaemon = true; name = "tk-live" }.start()
    }

    private fun session(ctx: Context, deviceId: String) {
        val host = URL(BuildConfig.SUPABASE_URL).host
        val sock = SSLSocketFactory.getDefault().createSocket() as SSLSocket
        sock.connect(InetSocketAddress(host, 443), 15_000)
        sock.soTimeout = 40_000
        sock.startHandshake()
        sock.use { s ->
            val out = s.getOutputStream(); val inp = DataInputStream(s.getInputStream())
            val key = Base64.getEncoder().encodeToString(ByteArray(16).also { rnd.nextBytes(it) })
            val path = "/realtime/v1/websocket?apikey=${BuildConfig.SUPABASE_KEY}&vsn=1.0.0"
            out.write(("GET $path HTTP/1.1\r\nHost: $host\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                "Sec-WebSocket-Key: $key\r\nSec-WebSocket-Version: 13\r\n\r\n").toByteArray()); out.flush()
            // read the HTTP answer headers
            val head = StringBuilder()
            while (!head.endsWith("\r\n\r\n")) head.append(inp.readUnsignedByte().toChar())
            if (!head.startsWith("HTTP/1.1 101")) throw IllegalStateException("ws: ${head.lineSequence().first()}")

            var ref = 1
            val topic = "realtime:dev-$deviceId"
            send(out, JSONObject().put("topic", topic).put("event", "phx_join").put("ref", "${ref++}")
                .put("payload", JSONObject().put("config", JSONObject().put("broadcast", JSONObject().put("self", false)).put("private", false))).toString())
            connected = true; log("live: connected")
            var lastBeat = System.currentTimeMillis()
            while (true) {
                if (System.currentTimeMillis() - lastBeat > 25_000) {
                    send(out, JSONObject().put("topic", "phoenix").put("event", "heartbeat").put("ref", "${ref++}").put("payload", JSONObject()).toString())
                    lastBeat = System.currentTimeMillis()
                }
                val msg = try { read(inp, out) } catch (e: java.net.SocketTimeoutException) { null } ?: continue
                val j = runCatching { JSONObject(msg) }.getOrNull() ?: continue
                if (j.optString("event") == "broadcast" && j.optString("topic") == topic) {
                    val t = j.optJSONObject("payload")?.optJSONObject("payload")?.optString("t")
                    if (t == "remote") Remote.poke(ctx) else { log("live: wake ($t)"); Quick.run(ctx) }
                }
                if (j.optString("event") == "phx_close" || j.optString("event") == "phx_error") throw IllegalStateException("closed")
            }
        }
    }

    private fun send(out: OutputStream, text: String) = synchronized(out) {
        val data = text.toByteArray()
        val mask = ByteArray(4).also { rnd.nextBytes(it) }
        val f = java.io.ByteArrayOutputStream()
        f.write(0x81)
        when {
            data.size < 126 -> f.write(0x80 or data.size)
            data.size < 65536 -> { f.write(0x80 or 126); f.write(data.size shr 8); f.write(data.size and 0xff) }
            else -> { f.write(0x80 or 127); for (i in 7 downTo 0) f.write(((data.size.toLong() shr (8 * i)) and 0xff).toInt()) }
        }
        f.write(mask)
        for (i in data.indices) f.write(data[i].toInt() xor mask[i % 4].toInt())
        out.write(f.toByteArray()); out.flush()
    }

    /** One message (text); answers pings, returns null for control frames. */
    private fun read(inp: DataInputStream, out: OutputStream): String? {
        val b0 = inp.readUnsignedByte(); val b1 = inp.readUnsignedByte()
        val op = b0 and 0x0f
        var len = (b1 and 0x7f).toLong()
        if (len == 126L) len = inp.readUnsignedShort().toLong() else if (len == 127L) len = inp.readLong()
        val mask = if (b1 and 0x80 != 0) ByteArray(4).also { inp.readFully(it) } else null
        val data = ByteArray(len.toInt()); inp.readFully(data)
        if (mask != null) for (i in data.indices) data[i] = (data[i].toInt() xor mask[i % 4].toInt()).toByte()
        return when (op) {
            0x1 -> String(data)
            0x8 -> throw IllegalStateException("ws closed")
            0x9 -> { synchronized(out) { out.write(byteArrayOf(0x8A.toByte(), (0x80 or data.size).toByte(), 0, 0, 0, 0)); out.write(data); out.flush() }; null }
            else -> null
        }
    }
}
