package app.mihrab

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import fi.iki.elonen.NanoHTTPD

@CapacitorPlugin(name = "Mihrab")
class MihrabPlugin : Plugin() {
    private var server: MihrabServer? = null

    @PluginMethod
    fun start(call: PluginCall) {
        val existing = server
        if (existing != null && existing.isAlive) {
            call.resolve(result(existing))
            return
        }

        try {
            val created = MihrabServer()
            created.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
            server = created
            call.resolve(result(created))
        } catch (error: Exception) {
            call.reject("Could not start the local server", error)
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        server?.stop()
        server = null
        call.resolve()
    }

    private fun result(server: MihrabServer): JSObject =
        JSObject()
            .put("port", server.listeningPort)
            .put("baseUrl", "http://127.0.0.1:${server.listeningPort}")

    override fun handleOnDestroy() {
        server?.stop()
        server = null
        super.handleOnDestroy()
    }
}
