package io.github.subhanmammadli.murakebe

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.arthenica.ffmpegkit.FFmpegKit
import com.arthenica.ffmpegkit.ReturnCode
import okhttp3.Request
import java.io.File
import java.util.UUID

class DownloadCancelledException : Exception("Download cancelled")

/**
 * Renders a download on device: NewPipe gives direct stream URLs, OkHttp fetches
 * them, and FFmpegKit merges or converts. Finished files land in the public
 * Downloads/Murakebe folder on Android 10+, and in the app's Downloads folder on
 * older releases where public storage needs a runtime permission.
 */
class AndroidDownloader(private val context: Context) {
    @Volatile
    private var cancelled = false

    @Volatile
    private var call: okhttp3.Call? = null

    fun cancel() {
        cancelled = true
        call?.cancel()
        FFmpegKit.cancel()
    }

    fun run(
        id: String,
        kind: String,
        height: Int,
        bitrate: Int,
        onProgress: (phase: String, received: Long, total: Long) -> Unit,
    ): Pair<String, String> {
        val includeVideo = kind != "mp3"
        onProgress("preparing", 0, 0)

        val source = Extractors.downloadSource(id, height, includeVideo)
        val title = displayName(source.title, id)
        val work = File(context.cacheDir, "murakebe-download-${UUID.randomUUID()}")
        work.mkdirs()

        try {
            return if (!includeVideo) {
                mp3(source, title, bitrate, work, onProgress)
            } else {
                mp4(source, title, work, onProgress)
            }
        } finally {
            work.deleteRecursively()
            call = null
        }
    }

    private fun mp4(
        source: Extractors.DownloadSource,
        title: String,
        work: File,
        onProgress: (String, Long, Long) -> Unit,
    ): Pair<String, String> {
        if (source.progressiveUrl != null) {
            val file = File(work, "source.mp4")
            val total = lengthOf(source.progressiveUrl)
            download(source.progressiveUrl, file, 0, total, onProgress)
            check()
            return publish(file, "$title.mp4", "video/mp4")
        }

        val videoUrl = source.videoUrl
            ?: throw StreamUnavailableException("No downloadable stream was found for this video")
        val audioUrl = source.audioUrl
            ?: throw StreamUnavailableException("No downloadable audio was found for this video")

        val videoFile = File(work, "video.mp4")
        val audioFile = File(work, "audio.m4a")
        val videoSize = lengthOf(videoUrl)
        val audioSize = lengthOf(audioUrl)
        val total = videoSize + audioSize

        download(videoUrl, videoFile, 0, total, onProgress, videoSize)
        download(audioUrl, audioFile, videoSize, total, onProgress, audioSize)
        check()

        onProgress("converting", total, total)
        val output = File(work, "result.mp4")
        val session = FFmpegKit.execute(
            "-y -i \"${videoFile.absolutePath}\" -i \"${audioFile.absolutePath}\" " +
                "-c copy -movflags +faststart \"${output.absolutePath}\"",
        )
        if (!ReturnCode.isSuccess(session.returnCode) || !output.exists()) {
            throw StreamUnavailableException("The video could not be assembled", 502)
        }
        check()
        return publish(output, "$title.mp4", "video/mp4")
    }

    private fun mp3(
        source: Extractors.DownloadSource,
        title: String,
        bitrate: Int,
        work: File,
        onProgress: (String, Long, Long) -> Unit,
    ): Pair<String, String> {
        val audioUrl = source.audioUrl
        val progressiveUrl = source.progressiveUrl
        val url = audioUrl ?: progressiveUrl
            ?: throw StreamUnavailableException("No downloadable audio was found for this video")
        val input = File(work, if (audioUrl != null) "audio.m4a" else "source.mp4")
        val total = lengthOf(url)
        download(url, input, 0, total, onProgress)
        check()

        onProgress("converting", total, total)
        val output = File(work, "result.mp3")
        val session = FFmpegKit.execute(
            "-y -i \"${input.absolutePath}\" -vn -c:a libmp3lame -b:a ${normalizeBitrate(bitrate)}k " +
                "\"${output.absolutePath}\"",
        )
        if (!ReturnCode.isSuccess(session.returnCode) || !output.exists()) {
            throw StreamUnavailableException("The audio could not be converted", 502)
        }
        check()
        return publish(output, "$title.mp3", "audio/mpeg")
    }

    private fun download(
        url: String,
        target: File,
        offset: Long,
        total: Long,
        onProgress: (String, Long, Long) -> Unit,
        fallbackSize: Long = 0,
    ) {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", USER_AGENT)
            .header("Referer", "https://www.youtube.com/")
            .header("Accept-Encoding", "identity")
            .header("Range", "bytes=0-")
            .build()

        val active = Http.mediaClient.newCall(request)
        call = active

        active.execute().use { response ->
            if (!response.isSuccessful) {
                throw StreamUnavailableException("The video source returned ${response.code}", 502)
            }
            val body = response.body
                ?: throw StreamUnavailableException("The video source was empty", 502)
            val reportedTotal = total.takeIf { it > 0 } ?: (offset + (fallbackSize.takeIf { it > 0 } ?: body.contentLength()))
            var received = offset

            body.byteStream().use { input ->
                target.outputStream().use { output ->
                    val buffer = ByteArray(256 * 1024)
                    while (true) {
                        check()
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        received += read
                        onProgress("downloading", received, reportedTotal)
                    }
                }
            }
        }
        call = null
    }

    private fun lengthOf(url: String): Long {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", USER_AGENT)
            .header("Range", "bytes=0-0")
            .build()
        return runCatching {
            Http.mediaClient.newCall(request).execute().use { response ->
                val range = response.header("Content-Range")
                range?.substringAfterLast('/')?.toLongOrNull()
                    ?: response.body.contentLength()
            }
        }.getOrDefault(0L).coerceAtLeast(0L)
    }

    private fun publish(file: File, filename: String, mimeType: String): Pair<String, String> {
        check()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, filename)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(
                    MediaStore.Downloads.RELATIVE_PATH,
                    "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER",
                )
                put(MediaStore.Downloads.IS_PENDING, 1)
            }

            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw StreamUnavailableException("Downloads is not available", 502)

            try {
                resolver.openOutputStream(uri)?.use { output ->
                    file.inputStream().use { input -> input.copyTo(output) }
                } ?: throw StreamUnavailableException("Downloads is not available", 502)

                val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                resolver.update(uri, done, null, null)
            } catch (error: Exception) {
                resolver.delete(uri, null, null)
                throw error
            }

            return filename to "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER"
        }

        val directory = File(
            context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                ?: File(context.filesDir, "Downloads"),
            FOLDER,
        )
        directory.mkdirs()
        val target = File(directory, filename)
        file.copyTo(target, overwrite = true)
        return filename to target.absolutePath
    }

    private fun check() {
        if (cancelled) throw DownloadCancelledException()
    }

    private fun normalizeBitrate(value: Int): Int =
        listOf(320, 256, 192, 128).minBy { kotlin.math.abs(it - value) }

    private fun displayName(title: String, id: String): String {
        val cleaned = title
            .replace(Regex("[/\\\\:*?\"<>|\\p{Cntrl}]"), "_")
            .replace(Regex("\\s+"), " ")
            .trim()
            .ifBlank { "video" }
            .take(110)
        return "$cleaned [$id]"
    }

    companion object {
        private const val FOLDER = "Murakebe"
        private const val USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Chrome/140.0 Mobile Safari/537.36"
    }
}
