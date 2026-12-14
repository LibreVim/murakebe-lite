package io.github.subhanmammadli.murakebe

import android.util.Log
import fi.iki.elonen.NanoHTTPD
import okhttp3.Request
import org.json.JSONObject
import java.io.FilterInputStream
import java.net.URI
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * A tiny loopback HTTP server exposing the same `/api` contract as the desktop server.
 * The Capacitor web UI talks to it over 127.0.0.1 so playback and extraction stay on device.
 */
class MurakebeServer : NanoHTTPD("127.0.0.1", 0) {

    private data class ExternalMedia(val post: ExternalPost, val expires: Long)

    private val externalMedia = ConcurrentHashMap<String, ExternalMedia>()

    override fun serve(session: IHTTPSession): Response {
        val method = session.method
        if (method == Method.OPTIONS) {
            return withCors(newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, ""))
        }

        val segments = (session.uri ?: "/").trim('/').split('/').filter { it.isNotEmpty() }

        return try {
            when {
                method != Method.GET && method != Method.HEAD ->
                    withCors(apiError(405, "method_not_allowed", "Method not allowed"))

                segments == listOf("api", "health") ->
                    withCors(json(200, health()))

                segments == listOf("api", "resolve") ->
                    withCors(resolve(session))

                segments == listOf("api", "external") ->
                    withCors(external(session))

                segments.size == 4 && segments[0] == "api" && segments[1] == "external" &&
                    segments[2] == "media" ->
                    externalMedia(session, segments[3], method == Method.HEAD)

                segments == listOf("api", "search") ->
                    withCors(search(session))

                segments == listOf("api", "channels") ->
                    withCors(channels(session))

                segments.size == 4 && segments[0] == "api" && segments[1] == "channel" &&
                    segments[3] == "videos" ->
                    withCors(channelVideos(session, segments[2]))

                segments.size == 3 && segments[0] == "api" && segments[1] == "channel" ->
                    withCors(channel(segments[2]))

                segments.size == 3 && segments[0] == "api" && segments[1] == "playlist" ->
                    withCors(playlist(segments[2]))

                segments.size == 3 && segments[0] == "api" && segments[1] == "video" ->
                    withCors(video(segments[2]))

                segments.size == 4 && segments[0] == "api" && segments[1] == "subtitles" ->
                    subtitles(segments[2], segments[3])

                segments.size == 3 && segments[0] == "api" && segments[1] == "stream" ->
                    withCors(streamInfo(segments[2]))

                segments.size == 4 && segments[0] == "api" && segments[1] == "stream" &&
                    segments[3] == "manifest.mpd" ->
                    withCors(manifest(segments[2]))

                segments.size == 4 && segments[0] == "api" && segments[1] == "stream" &&
                    segments[3] == "media" ->
                    media(session, segments[2], method == Method.HEAD)

                else -> withCors(apiError(404, "not_found", "Not found"))
            }
        } catch (error: NotFoundException) {
            withCors(apiError(404, "not_found", error.message ?: "Not found"))
        } catch (error: InvalidContinuationException) {
            withCors(
                apiError(
                    400,
                    "invalid_continuation",
                    "This list has expired. Reload to start again.",
                ),
            )
        } catch (error: StreamUnavailableException) {
            withCors(apiError(error.status, error.code, error.message ?: "Stream unavailable"))
        } catch (error: Exception) {
            Log.w(TAG, "request failed: ${session.uri}", error)
            val message = error.message.orEmpty()
            val unavailable = listOf(
                "unavailable",
                "private",
                "removed",
                "does not exist",
                "not available",
                "age restricted",
                "sign in",
            ).any { message.contains(it, ignoreCase = true) }

            if (unavailable) {
                withCors(apiError(404, "not_found", "This video is not available"))
            } else {
                withCors(
                    apiError(
                        502,
                        "request_failed",
                        message.ifBlank { "Something went wrong. Try again in a moment." },
                    ),
                )
            }
        }
    }

    private fun health(): JSONObject =
        JSONObject()
            .put("ok", true)
            .put("version", VERSION)
            .put("ytDlp", JSONObject.NULL)

    /** Expands short TikTok/Instagram share links so the single-post embed can open. */
    private fun resolve(session: IHTTPSession): Response {
        val raw = session.parameters["url"]?.firstOrNull()?.trim().orEmpty()
        if (raw.isEmpty()) {
            return apiError(400, "invalid_request", "Paste a TikTok or Instagram video link.")
        }

        val candidate = if (raw.startsWith("http://") || raw.startsWith("https://")) {
            raw
        } else {
            "https://$raw"
        }
        val host = try {
            URI(candidate).host?.lowercase()
        } catch (_: Exception) {
            null
        }
        val allowed = host != null && (
            host == "tiktok.com" || host.endsWith(".tiktok.com") ||
                host == "instagram.com" || host.endsWith(".instagram.com")
            )
        if (!allowed) {
            return apiError(400, "invalid_request", "Paste a TikTok or Instagram video link.")
        }

        return try {
            val request = Request.Builder()
                .url(candidate)
                .header("User-Agent", RESOLVE_USER_AGENT)
                .header("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
                .get()
                .build()
            Http.client.newCall(request).execute().use { response ->
                val finalUrl = response.request.url.toString()
                if (response.code >= 400) {
                    apiError(502, "resolve_failed", "The link could not be opened.")
                } else {
                    json(200, JSONObject().put("url", finalUrl))
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "link resolution failed", error)
            apiError(502, "resolve_failed", "The link could not be opened.")
        }
    }

    private fun external(session: IHTTPSession): Response {
        val raw = session.parameters["url"]?.firstOrNull()?.trim().orEmpty()
        if (raw.isEmpty()) {
            return apiError(400, "invalid_request", "Paste a TikTok or Instagram video link.")
        }

        val post = ExternalExtractor.extract(raw)
        val token = UUID.randomUUID().toString().replace("-", "")
        externalMedia[token] = ExternalMedia(post, System.currentTimeMillis() + 30L * 60 * 1000)

        // Drop expired tokens so the map cannot grow forever.
        val now = System.currentTimeMillis()
        externalMedia.entries.removeIf { it.value.expires < now }

        return json(
            200,
            JSONObject()
                .put("platform", post.platform)
                .put("id", post.id)
                .put("title", post.title)
                .put("uploader", post.uploader ?: JSONObject.NULL)
                .put("durationSeconds", post.durationSeconds ?: JSONObject.NULL)
                .put("thumbnail", post.thumbnail ?: JSONObject.NULL)
                .put("mediaUrl", "/api/external/media/$token"),
        )
    }

    private fun externalMedia(session: IHTTPSession, token: String, head: Boolean): Response {
        val entry = externalMedia[token]
        if (entry == null || entry.expires < System.currentTimeMillis()) {
            externalMedia.remove(token)
            throw NotFoundException("This post link has expired")
        }

        val builder = Request.Builder()
            .url(entry.post.url)
            .header("Accept-Encoding", "identity")
        entry.post.headers.forEach { (name, value) -> builder.header(name, value) }
        session.headers["range"]?.let { builder.header("Range", it) }

        val upstream = Http.mediaClient.newCall(
            builder.method(if (head) "HEAD" else "GET", null).build(),
        ).execute()

        if (upstream.code !in 200..299) {
            val code = upstream.code
            upstream.close()
            throw StreamUnavailableException(
                "Media origin returned $code",
                if (code == 416) 416 else 502,
                "external_failed",
            )
        }

        val body = upstream.body
        val length = body.contentLength()
        val mime = upstream.header("Content-Type") ?: "video/mp4"
        val stream = object : FilterInputStream(body.byteStream()) {
            override fun close() {
                try {
                    super.close()
                } finally {
                    upstream.close()
                }
            }
        }

        val response = if (length >= 0) {
            newFixedLengthResponse(status(upstream.code), mime, stream, length)
        } else {
            newChunkedResponse(status(upstream.code), mime, stream)
        }

        upstream.header("Content-Range")?.let { response.addHeader("Content-Range", it) }
        response.addHeader("Accept-Ranges", upstream.header("Accept-Ranges") ?: "bytes")
        response.addHeader("Cache-Control", "private, max-age=1800")
        return withCors(response)
    }

    private fun search(session: IHTTPSession): Response {
        val query = session.parameters["q"]?.firstOrNull()?.trim().orEmpty()
        if (query.isEmpty()) {
            return apiError(400, "invalid_request", "Missing search query")
        }
        return try {
            json(200, Extractors.search(query.take(200), continuation(session)))
        } catch (error: InvalidContinuationException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "search failed", error)
            apiError(502, "search_failed", "Search is unavailable right now. Try again in a moment.")
        }
    }

    private fun channels(session: IHTTPSession): Response {
        val query = session.parameters["q"]?.firstOrNull()?.trim().orEmpty()
        if (query.isEmpty()) {
            return apiError(400, "invalid_request", "Missing search query")
        }

        return try {
            json(200, Extractors.searchChannels(query.take(200), continuation(session)))
        } catch (error: InvalidContinuationException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "channel search failed", error)
            apiError(502, "search_failed", "Channel search is unavailable right now. Try again in a moment.")
        }
    }

    private fun continuation(session: IHTTPSession): String? =
        session.parameters["continuation"]?.firstOrNull()?.trim()?.takeIf {
            it.isNotEmpty() && it.length <= 128
        }

    private fun channelVideos(session: IHTTPSession, id: String): Response {
        if (!Extractors.isChannelId(id)) {
            return apiError(400, "invalid_request", "Invalid channel id")
        }
        val token = continuation(session)
            ?: return apiError(400, "invalid_request", "Missing continuation")

        return try {
            json(200, Extractors.channelVideos(id, token))
        } catch (error: InvalidContinuationException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "channel videos failed for $id", error)
            apiError(502, "channel_failed", "Could not load more videos. Try again in a moment.")
        }
    }

    private fun playlist(id: String): Response {
        if (!Extractors.isPlaylistId(id)) {
            return apiError(400, "invalid_request", "Invalid playlist id")
        }

        return try {
            json(200, Extractors.playlist(id))
        } catch (error: NotFoundException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "playlist lookup failed for $id", error)
            apiError(502, "playlist_failed", "Could not load this playlist. Try again in a moment.")
        }
    }

    private fun subtitles(id: String, language: String): Response {
        if (!Extractors.isVideoId(id) || !Extractors.isSubtitleLanguage(language)) {
            return apiError(400, "invalid_request", "Invalid subtitle request")
        }

        return try {
            val body = Extractors.subtitleVtt(id, language)
            newFixedLengthResponse(status(200), VTT_MIME, body).also { response ->
                response.addHeader("Cache-Control", "private, max-age=1800")
                withCors(response)
            }
        } catch (error: NotFoundException) {
            withCors(apiError(404, "not_found", "This subtitle track is not available"))
        } catch (error: Exception) {
            Log.w(TAG, "subtitle failed for $id/$language", error)
            withCors(apiError(502, "subtitle_failed", "This subtitle track could not be loaded."))
        }
    }

    private fun channel(id: String): Response {
        if (!Extractors.isChannelId(id)) {
            return apiError(400, "invalid_request", "Invalid channel id")
        }

        return try {
            json(200, Extractors.channel(id))
        } catch (error: NotFoundException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "channel lookup failed for $id", error)
            val message = error.message.orEmpty()
            if (isUnavailable(message)) {
                throw NotFoundException("This channel is not available")
            }
            apiError(502, "channel_failed", "Could not load this channel. Try again in a moment.")
        }
    }

    private fun video(id: String): Response {
        if (!Extractors.isVideoId(id)) {
            return apiError(400, "invalid_request", "Invalid video id")
        }

        return try {
            json(200, Extractors.video(id))
        } catch (error: NotFoundException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "video lookup failed for $id", error)
            val message = error.message.orEmpty()
            if (isUnavailable(message)) {
                throw NotFoundException("This video is not available")
            }
            apiError(502, "video_failed", "Could not load this video. Try again in a moment.")
        }
    }

    private fun streamInfo(id: String): Response {
        if (!Extractors.isVideoId(id)) {
            return apiError(400, "invalid_request", "Invalid video id")
        }
        return try {
            json(200, Extractors.streamInfoJson(id))
        } catch (error: StreamUnavailableException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "stream info failed for $id", error)
            val message = error.message.orEmpty()
            if (isBotCheck(message)) {
                throw StreamUnavailableException(
                    "YouTube requires bot verification from this network",
                    503,
                    "stream_blocked",
                )
            }
            if (isUnavailable(message)) {
                throw StreamUnavailableException("This video is not available", 404, "not_found")
            }
            throw StreamUnavailableException(
                message.ifBlank { "Could not prepare this video" },
                502,
            )
        }
    }

    private fun manifest(id: String): Response {
        if (!Extractors.isVideoId(id)) {
            return apiError(400, "invalid_request", "Invalid video id")
        }

        return try {
            val manifest = Extractors.manifest(id)
            newFixedLengthResponse(status(200), DASH_MIME, manifest).also { response ->
                response.addHeader("Cache-Control", "private, max-age=300")
            }
        } catch (error: StreamUnavailableException) {
            throw error
        } catch (error: Exception) {
            Log.w(TAG, "manifest failed for $id", error)
            throw StreamUnavailableException(
                error.message.orEmpty().ifBlank { "Could not prepare this video" },
                502,
            )
        }
    }

    private fun media(session: IHTTPSession, id: String, head: Boolean): Response {
        val itag = session.parameters["itag"]?.firstOrNull().orEmpty()
        if (!Extractors.isVideoId(id) || itag.isEmpty()) {
            return apiError(400, "invalid_request", "Invalid media request")
        }

        val range = session.headers["range"]
        var resolved = Extractors.resolve(id)
        var track = resolved.findTrack(itag)
            ?: throw NotFoundException("Unknown stream format")

        var upstream = fetchWithRetry(track.url, range, head, MEDIA_RETRY_DELAYS)

        if (upstream.code == 403 || upstream.code == 410) {
            upstream.close()
            Extractors.invalidate(id)
            resolved = Extractors.resolve(id)
            track = resolved.findTrack(itag)
                ?: throw NotFoundException("Unknown stream format")
            upstream = fetchWithRetry(track.url, range, head, REFRESH_RETRY_DELAYS)
        }

        if (upstream.code !in 200..299) {
            val code = upstream.code
            upstream.close()
            throw StreamUnavailableException(
                "Media origin returned $code",
                if (code == 416) 416 else 502,
            )
        }

        val body = upstream.body
        val length = body.contentLength()
        val mime = upstream.header("Content-Type") ?: track.mimeType
        val stream = object : FilterInputStream(body.byteStream()) {
            override fun close() {
                try {
                    super.close()
                } finally {
                    upstream.close()
                }
            }
        }

        val response = if (length >= 0) {
            newFixedLengthResponse(status(upstream.code), mime, stream, length)
        } else {
            newChunkedResponse(status(upstream.code), mime, stream)
        }

        upstream.header("Content-Range")?.let { response.addHeader("Content-Range", it) }
        response.addHeader("Accept-Ranges", upstream.header("Accept-Ranges") ?: "bytes")
        response.addHeader("Cache-Control", "private, max-age=3600")
        return withCors(response)
    }

    private fun fetch(url: String, range: String?, head: Boolean): okhttp3.Response {
        val builder = okhttp3.Request.Builder()
            .url(url)
            .header("Accept-Encoding", "identity")

        if (range != null) builder.header("Range", range)

        return Http.mediaClient.newCall(
            builder.method(if (head) "HEAD" else "GET", null).build(),
        ).execute()
    }

    private fun fetchWithRetry(
        url: String,
        range: String?,
        head: Boolean,
        delays: LongArray,
    ): okhttp3.Response {
        var response = fetch(url, range, head)
        for (delay in delays) {
            if (response.code != 403 && response.code != 410) return response
            response.close()
            Thread.sleep(delay)
            response = fetch(url, range, head)
        }
        return response
    }

    private fun isUnavailable(message: String): Boolean =
        listOf(
            "unavailable",
            "private",
            "removed",
            "does not exist",
            "not available",
            "age restricted",
        ).any { message.contains(it, ignoreCase = true) }

    private fun isBotCheck(message: String): Boolean =
        message.contains("sign in to confirm", ignoreCase = true) ||
            message.contains("not a bot", ignoreCase = true)

    private fun json(code: Int, payload: JSONObject): Response =
        newFixedLengthResponse(status(code), JSON_MIME, payload.toString())

    private fun apiError(code: Int, error: String, message: String): Response =
        json(code, JSONObject().put("error", error).put("message", message))

    private fun withCors(response: Response): Response {
        response.addHeader("Access-Control-Allow-Origin", "*")
        response.addHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        response.addHeader("Access-Control-Allow-Headers", "Range, Content-Type, Accept")
        response.addHeader(
            "Access-Control-Expose-Headers",
            "Content-Length, Content-Range, Accept-Ranges",
        )
        response.addHeader("Access-Control-Max-Age", "86400")
        return response
    }

    private fun status(code: Int): Response.IStatus = object : Response.IStatus {
        override fun getRequestStatus(): Int = code
        override fun getDescription(): String =
            if (STATUS_TEXT[code] != null) "$code ${STATUS_TEXT[code]}" else code.toString()
    }

    companion object {
        private const val TAG = "MurakebeServer"
        private const val VERSION = "0.1.0"
        private const val JSON_MIME = "application/json; charset=utf-8"
        private const val DASH_MIME = "application/dash+xml; charset=utf-8"
        private const val VTT_MIME = "text/vtt; charset=utf-8"
        private const val RESOLVE_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Chrome/140.0 Mobile Safari/537.36"

        private val MEDIA_RETRY_DELAYS = longArrayOf(400, 1200)
        private val REFRESH_RETRY_DELAYS = longArrayOf(600, 1500, 3000, 5000)

        private val STATUS_TEXT = mapOf(
            200 to "OK",
            206 to "Partial Content",
            400 to "Bad Request",
            404 to "Not Found",
            405 to "Method Not Allowed",
            416 to "Range Not Satisfiable",
            422 to "Unprocessable Entity",
            500 to "Internal Server Error",
            502 to "Bad Gateway",
        )
    }
}
