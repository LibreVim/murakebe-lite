package app.mihrab

import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import fi.iki.elonen.NanoHTTPD

@CapacitorPlugin(name = "Mihrab")
class MihrabPlugin : Plugin() {
    private var server: MihrabServer? = null
    private var activeDownload: AndroidDownloader? = null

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
        activeDownload?.cancel()
        activeDownload = null
        server?.stop()
        server = null
        call.resolve()
    }

    @PluginMethod
    fun download(call: PluginCall) {
        val id = call.getString("id")?.trim().orEmpty()
        if (!Extractors.isVideoId(id)) {
            call.reject("Invalid video id")
            return
        }

        val kind = call.getString("kind") ?: "mp4"
        if (kind != "mp4" && kind != "mp3") {
            call.reject("Invalid download format")
            return
        }

        val height = call.getInt("height") ?: 1080
        val bitrate = call.getInt("bitrate") ?: 192

        activeDownload?.cancel()
        val downloader = AndroidDownloader(context.applicationContext)
        activeDownload = downloader

        Thread {
            try {
                val (filename, location) = downloader.run(id, kind, height, bitrate) { phase, received, total ->
                    activity.runOnUiThread {                        notifyListeners(
                            "downloadProgress",
                            JSObject()
                                .put("id", id)
                                .put("kind", kind)
                                .put("phase", phase)
                                .put("received", received)
                                .put("total", total),
                        )
                    }
                }
                activity.runOnUiThread {
                    call.resolve(
                        JSObject().put("filename", filename).put("location", location),
                    )
                }
            } catch (error: DownloadCancelledException) {
                call.reject("cancelled")
            } catch (error: Exception) {
                Log.w(TAG, "download failed for $id", error)
                call.reject(error.message ?: "The download failed", error)
            } finally {
                if (activeDownload === downloader) activeDownload = null
            }
        }.start()
    }

    @PluginMethod
    fun cancelDownload(call: PluginCall) {
        activeDownload?.cancel()
        activeDownload = null
        call.resolve()
    }

    private fun result(server: MihrabServer): JSObject =
        JSObject()
            .put("port", server.listeningPort)
            .put("baseUrl", "http://127.0.0.1:${server.listeningPort}")

    override fun handleOnDestroy() {
        activeDownload?.cancel()
        activeDownload = null
        server?.stop()
        server = null
        super.handleOnDestroy()
    }

    companion object {
        private const val TAG = "MihrabPlugin"
    }
}
