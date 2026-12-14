package io.github.subhanmammadli.murakebe

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import fi.iki.elonen.NanoHTTPD
import org.json.JSONObject

@CapacitorPlugin(name = "Murakebe")
class MurakebePlugin : Plugin() {
    private var server: MurakebeServer? = null
    private var activeDownload: AndroidDownloader? = null

    @PluginMethod
    fun start(call: PluginCall) {
        val existing = server
        if (existing != null && existing.isAlive) {
            call.resolve(result(existing))
            return
        }

        try {
            val created = MurakebeServer()
            created.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
            server = created
            Log.i("MurakebePlugin", "local API listening on 127.0.0.1:${created.listeningPort}")
            call.resolve(result(created))
        } catch (error: Exception) {
            call.reject("Could not start the local server", error)
        }
    }

    /** Opens the system screen where the user can make Murakebe handle web links. */
    @PluginMethod
    fun openLinkSettings(call: PluginCall) {
        val packageUri = Uri.parse("package:${context.packageName}")
        val intent = Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, packageUri)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            try {
                context.startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
            } catch (error: Exception) {
                call.reject("Could not open link settings", error)
                return
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        activeDownload?.cancel()
        activeDownload = null
        server?.stop()
        server = null
        call.resolve()
    }

    /** Returns and clears a link that arrived through Android's share sheet. */
    @PluginMethod
    fun consumeSharedLink(call: PluginCall) {
        val url = pendingShare
        pendingShare = null
        call.resolve(JSObject().put("url", url ?: JSONObject.NULL))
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
                    activity.runOnUiThread {
                        notifyListeners(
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

    private fun result(server: MurakebeServer): JSObject =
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
        private const val TAG = "MurakebePlugin"

        private var pendingShare: String? = null

        /** Called from MainActivity when a link arrives through the share sheet. */
        fun recordShare(url: String) {
            pendingShare = url
        }
    }
}
