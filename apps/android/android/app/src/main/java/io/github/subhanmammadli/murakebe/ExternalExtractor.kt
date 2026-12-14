package io.github.subhanmammadli.murakebe

import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.ConcurrentHashMap

/**
 * Extracts a single public TikTok or Instagram post into a direct MP4 stream.
 *
 * There is no yt-dlp on Android, so this reads the same public pages a browser
 * would: TikTok's server-rendered video page and Instagram's captioned embed.
 * Only single posts are accepted; profiles and feeds never resolve.
 */
data class ExternalPost(
    val platform: String,
    val id: String,
    val title: String,
    val uploader: String?,
    val durationSeconds: Double?,
    val thumbnail: String?,
    val url: String,
    val headers: Map<String, String>,
)

object ExternalExtractor {
    private const val TTL_MS = 30L * 60 * 1000
    private const val DESKTOP_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"
    private const val MOBILE_AGENT =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

    private data class Cached(val post: ExternalPost, val at: Long)

    private val cache = ConcurrentHashMap<String, Cached>()

    fun extract(raw: String): ExternalPost {
        val normalized = normalize(raw)
            ?: throw StreamUnavailableException("Paste a TikTok or Instagram video link.", 400, "invalid_request")

        cache[normalized.url]?.let { cached ->
            if (System.currentTimeMillis() - cached.at < TTL_MS) return cached.post
            cache.remove(normalized.url)
        }

        val post = when (normalized.platform) {
            "tiktok" -> tiktok(normalized.url)
            else -> instagram(normalized.url)
        }
        cache[normalized.url] = Cached(post, System.currentTimeMillis())
        return post
    }

    private fun normalize(raw: String): Normalized? {
        val value = raw.trim()
        if (value.isEmpty()) return null
        val candidate = if (value.startsWith("http://") || value.startsWith("https://")) {
            value
        } else {
            "https://$value"
        }

        val uri = try {
            URI(candidate)
        } catch (_: Exception) {
            return null
        }
        val host = uri.host?.lowercase() ?: return null
        val parts = uri.path.orEmpty().trim('/').split('/').filter { it.isNotEmpty() }

        if (host == "tiktok.com" || host.endsWith(".tiktok.com")) {
            val index = parts.indexOfFirst { it == "video" || it == "photo" }
            val id = if (index >= 0) parts.getOrNull(index + 1) else null
            if (id != null && id.all { it.isDigit() } && id.length >= 6) {
                return Normalized("tiktok", "https://www.tiktok.com/@/video/$id", id)
            }
            // vm.tiktok.com / vt.tiktok.com / /t/... short links resolve below.
            if (host == "vm.tiktok.com" || host == "vt.tiktok.com" || parts.firstOrNull() == "t") {
                val expanded = expand(candidate) ?: return null
                return normalize(expanded)
            }
            return null
        }

        if (host == "instagram.com" || host.endsWith(".instagram.com")) {
            val index = parts.indexOfFirst { it in setOf("p", "reel", "reels", "tv") }
            val kind = if (index >= 0) parts[index] else return null
            val code = parts.getOrNull(index + 1) ?: return null
            if (!code.all { it.isLetterOrDigit() || it == '_' || it == '-' }) return null
            val normalizedKind = if (kind == "reels") "reel" else kind
            return Normalized(
                "instagram",
                "https://www.instagram.com/$normalizedKind/$code/",
                code,
            )
        }

        return null
    }

    /** Follows a short share link once so the post page can be read. */
    private fun expand(url: String): String? =
        try {
            val request = Request.Builder()
                .url(url)
                .header("User-Agent", DESKTOP_AGENT)
                .header("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
                .get()
                .build()
            Http.client.newCall(request).execute().use { response ->
                response.request.url.toString()
            }
        } catch (error: Exception) {
            throw StreamUnavailableException("The link could not be opened.", 502, "external_failed")
        }

    private fun tiktok(url: String): ExternalPost {
        val page = fetchPage(url, DESKTOP_AGENT, "https://www.tiktok.com/")
            ?: throw StreamUnavailableException("This post is not available.", 422, "external_failed")

        val item = tiktokItem(page.html)
            ?: throw StreamUnavailableException(
                "This post is private, removed, or needs a signed-in session.",
                422,
                "external_failed",
            )

        val video = item.optJSONObject("video") ?: JSONObject()
        val playAddr = video.optString("playAddr").ifBlank {
            video.optString("downloadAddr").ifBlank { bitrateUrl(video.optJSONArray("bitrateInfo")) }
        }
        if (playAddr.isBlank()) {
            throw StreamUnavailableException("No playable stream was found for this post.", 422, "external_failed")
        }

        val author = item.optJSONObject("author")
        val duration = video.optDouble("duration", 0.0)

        return ExternalPost(
            platform = "tiktok",
            id = item.optString("id"),
            title = item.optString("desc").ifBlank { "TikTok" },
            uploader = author?.optString("nickname")?.takeIf { it.isNotBlank() }
                ?: author?.optString("uniqueId")?.takeIf { it.isNotBlank() },
            durationSeconds = duration.takeIf { it > 0 },
            thumbnail = video.optString("cover").takeIf { it.isNotBlank() },
            url = playAddr,
            headers = buildMap {
                put("User-Agent", DESKTOP_AGENT)
                put("Referer", "https://www.tiktok.com/")
                // TikTok's CDN rejects signed media requests that arrive without
                // the cookies the page just set (ttwid, tt_chain_token, msToken).
                page.cookieHeader?.let { put("Cookie", it) }
            },
        )
    }

    private fun tiktokItem(html: String): JSONObject? {
        val marker = "id=\"__UNIVERSAL_DATA_FOR_REHYDRATION__\""
        val markerAt = html.indexOf(marker)
        if (markerAt >= 0) {
            val start = html.indexOf('>', markerAt)
            val end = html.indexOf("</script>", start)
            if (start >= 0 && end > start) {
                val item = runCatching {
                    val root = JSONObject(html.substring(start + 1, end))
                    val scope = root.optJSONObject("__DEFAULT_SCOPE__")
                    val detail = scope?.optJSONObject("webapp.video-detail")
                    val info = detail?.optJSONObject("itemInfo")
                    info?.optJSONObject("itemStruct")
                }.getOrNull()
                if (item != null && item.length() > 0) return item
            }
        }

        // Older pages only carry the play address in an inline JSON blob.
        val playAddr = Regex("\"playAddr\"\\s*:\\s*\"([^\"]+)\"").find(html)?.groupValues?.get(1)
            ?: return null
        return JSONObject().put(
            "id",
            Regex("\"id\"\\s*:\\s*\"([0-9]+)\"").find(html)?.groupValues?.get(1).orEmpty(),
        ).put(
            "desc",
            Regex("\"desc\"\\s*:\\s*\"([^\"]*)\"").find(html)?.groupValues?.get(1).orEmpty(),
        ).put("video", JSONObject().put("playAddr", decode(playAddr)))
    }

    private fun bitrateUrl(bitrates: JSONArray?): String {
        if (bitrates == null || bitrates.length() == 0) return ""
        val first = bitrates.optJSONObject(0) ?: return ""
        val addr = first.optJSONObject("PlayAddr") ?: return ""
        val urls = addr.optJSONArray("UrlList") ?: return ""
        return urls.optString(0, "")
    }

    private fun instagram(url: String): ExternalPost {
        val uri = URI(url)
        val parts = uri.path.trim('/').split('/').filter { it.isNotEmpty() }
        val kind = parts.getOrNull(0) ?: "reel"
        val code = parts.getOrNull(1) ?: throw StreamUnavailableException(
            "This post is not available.",
            422,
            "external_failed",
        )

        val embedPage = fetchPage(
            "https://www.instagram.com/$kind/$code/embed/captioned/",
            MOBILE_AGENT,
            null,
        ) ?: throw StreamUnavailableException(
            "This post is not available.",
            422,
            "external_failed",
        )
        val embed = embedPage.html

        val videoUrl = escapedValue(embed, "video_url")
            ?: throw StreamUnavailableException(
                "This post is private, removed, or needs a signed-in session.",
                422,
                "external_failed",
            )

        val username = escapedValue(embed, "username", limit = 80)
        val duration = Regex("\"video_duration\\\\?\"\\s*:\\s*([0-9.]+)")
            .find(embed)?.groupValues?.get(1)?.toDoubleOrNull()
        val thumbnail = escapedValue(embed, "display_url")

        return ExternalPost(
            platform = "instagram",
            id = code,
            title = username?.let { "Instagram post by @$it" } ?: "Instagram post",
            uploader = username,
            durationSeconds = duration?.takeIf { it > 0 },
            thumbnail = thumbnail,
            url = videoUrl,
            headers = buildMap {
                put("User-Agent", MOBILE_AGENT)
                embedPage.cookieHeader?.let { put("Cookie", it) }
            },
        )
    }

    /** Reads `"key":"value"` from an embed page where quotes are backslash-escaped. */
    private fun escapedValue(html: String, key: String, limit: Int = 4000): String? {
        val pattern = Regex("\"$key\\\\?\"\\s*:\\s*\\\\?\"(.*?)\\\\?\"", RegexOption.DOT_MATCHES_ALL)
        val match = pattern.find(html) ?: return null
        val value = decode(match.groupValues[1]).trim()
        return value.takeIf { it.isNotEmpty() && it.length <= limit && !it.contains('\n') }
    }

    /** Collapses the double escaping used inside embed page scripts. */
    private fun decode(value: String): String {
        var decoded = value.replace(Regex("\\\\+(?=/)"), "")
        decoded = Regex("\\\\+u([0-9a-fA-F]{4})").replace(decoded) { match ->
            match.groupValues[1].toInt(16).toChar().toString()
        }
        decoded = decoded.replace(Regex("\\\\+(?=\")"), "")
        return decoded
    }

    private data class Page(val html: String, val cookieHeader: String?)

    private fun fetchPage(url: String, agent: String, referer: String?): Page? {
        val builder = Request.Builder()
            .url(url)
            .header("User-Agent", agent)
            .header("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
            .header("Accept-Language", "en-US,en;q=0.9")
        if (referer != null) builder.header("Referer", referer)

        return Http.client.newCall(builder.get().build()).execute().use { response ->
            if (!response.isSuccessful) {
                throw StreamUnavailableException(
                    "This post is private, removed, or needs a signed-in session.",
                    422,
                    "external_failed",
                )
            }

            // Keep the cookies: TikTok signs its media URLs against them, so
            // the CDN answers 403 without the same jar.
            val cookies = LinkedHashMap<String, String>()
            for (header in response.headers("Set-Cookie")) {
                val pair = header.substringBefore(';').trim()
                val name = pair.substringBefore('=').trim()
                if (name.isNotEmpty() && '=' in pair) cookies[name] = pair
            }

            Page(
                html = response.body.string(),
                cookieHeader = cookies.values.joinToString("; ").takeIf { it.isNotEmpty() },
            )
        }
    }

    private data class Normalized(val platform: String, val url: String, val id: String)
}
