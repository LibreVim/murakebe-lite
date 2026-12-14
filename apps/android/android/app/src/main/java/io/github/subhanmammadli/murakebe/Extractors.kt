package io.github.subhanmammadli.murakebe

import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.schabi.newpipe.extractor.InfoItem
import org.schabi.newpipe.extractor.ListExtractor.InfoItemsPage
import org.schabi.newpipe.extractor.MediaFormat
import org.schabi.newpipe.extractor.Page
import org.schabi.newpipe.extractor.Image
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.channel.ChannelInfo
import org.schabi.newpipe.extractor.channel.ChannelInfoItem
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabInfo
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabs
import org.schabi.newpipe.extractor.linkhandler.ListLinkHandler
import org.schabi.newpipe.extractor.localization.ContentCountry
import org.schabi.newpipe.extractor.localization.Localization
import org.schabi.newpipe.extractor.playlist.PlaylistInfo
import org.schabi.newpipe.extractor.playlist.PlaylistInfoItem
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import org.schabi.newpipe.extractor.stream.StreamType
import org.schabi.newpipe.extractor.stream.SubtitlesStream
import org.schabi.newpipe.extractor.stream.VideoStream
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class StreamUnavailableException(
    message: String,
    val status: Int = 422,
    val code: String = "stream_unavailable",
) : Exception(message)

class NotFoundException(message: String) : Exception(message)

class InvalidContinuationException : Exception("This continuation is no longer valid")

object Extractors {
    private const val CACHE_TTL_MS = 45L * 60 * 1000
    private const val CONTINUATION_TTL_MS = 15L * 60 * 1000
    private const val WATCH_URL = "https://www.youtube.com/watch?v="
    private const val USER_AGENT =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"

    private val VIDEO_ID = Regex("^[A-Za-z0-9_-]{11}$")
    private val CHANNEL_ID = Regex("^[A-Za-z0-9_-]{10,64}$")
    private val PLAYLIST_ID = Regex("^[A-Za-z0-9_-]{10,128}$")
    private val VIDEO_ID_IN_URL = Regex("(?:[?&]v=|youtu\\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})")
    private val CHANNEL_ID_IN_URL = Regex("youtube\\.com/(?:channel|user|c)/([^/?#]+)")
    private val PLAYLIST_ID_IN_URL = Regex("[?&]list=([A-Za-z0-9_-]+)")
    private val SUBTITLE_LANGUAGE = Regex("^[A-Za-z0-9_-]{1,24}$")

    @Volatile
    private var initialized = false

    private val cache = ConcurrentHashMap<String, Resolved>()
    private val locks = ConcurrentHashMap<String, Any>()

    /** Continuations live in memory only: the client sees an opaque token. */
    private enum class Feed { SEARCH_VIDEOS, SEARCH_CHANNELS, CHANNEL_VIDEOS }

    private data class Continuation(
        val feed: Feed,
        val page: Page,
        val query: String? = null,
        val handler: ListLinkHandler? = null,
        val createdAt: Long = System.currentTimeMillis(),
    )

    private val continuations = object : LinkedHashMap<String, Continuation>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Continuation>): Boolean =
            size > 300
    }

    private fun remember(
        feed: Feed,
        page: Page?,
        query: String? = null,
        handler: ListLinkHandler? = null,
    ): String? {
        if (page == null || !Page.isValid(page)) return null
        val token = UUID.randomUUID().toString()
        synchronized(continuations) {
            continuations[token] = Continuation(feed, page, query, handler)
        }
        return token
    }

    private fun recall(token: String, feed: Feed): Continuation? {
        synchronized(continuations) {
            val entry = continuations[token] ?: return null
            if (entry.feed != feed) return null
            if (System.currentTimeMillis() - entry.createdAt > CONTINUATION_TTL_MS) {
                continuations.remove(token)
                return null
            }
            return entry
        }
    }

    data class Subtitle(
        val language: String,
        val label: String,
        val url: String,
        val ext: String,
        val automatic: Boolean,
    )

    data class Track(
        val itag: String,
        val url: String,
        val mimeType: String,
        val codecs: String,
        val height: Int?,
        val width: Int?,
        val fps: Int?,
        val bandwidth: Int,
        val asr: Int?,
        val initRange: String,
        val indexRange: String,
    )

    data class Progressive(
        val itag: String,
        val url: String,
        val mimeType: String,
        val height: Int?,
    )

    data class Resolved(
        val id: String,
        val title: String,
        val durationSeconds: Long?,
        val video: List<Track>,
        val audio: Track?,
        val progressive: Progressive?,
        val subtitles: List<Subtitle>,
        val expiresAt: Long,
    ) {
        fun findTrack(itag: String): Track? =
            video.firstOrNull { it.itag == itag } ?: audio?.takeIf { it.itag == itag }
    }

    data class DownloadSource(
        val title: String,
        val videoUrl: String?,
        val audioUrl: String?,
        val progressiveUrl: String?,
    )

    fun downloadSource(id: String, height: Int, includeVideo: Boolean): DownloadSource {
        val resolved = resolve(id)
        val audio = resolved.audio

        if (!includeVideo) {
            val progressive = resolved.progressive
            return DownloadSource(
                title = resolved.title,
                videoUrl = null,
                audioUrl = audio?.url,
                progressiveUrl = if (audio == null) progressive?.url else null,
            )
        }

        val candidates = resolved.video.filter { it.height != null }
        val chosen = candidates
            .filter { (it.height ?: 0) <= height }
            .maxByOrNull { it.height ?: 0 }
            ?: candidates.minByOrNull { it.height ?: 0 }

        if (chosen != null && audio != null) {
            return DownloadSource(
                title = resolved.title,
                videoUrl = chosen.url,
                audioUrl = audio.url,
                progressiveUrl = null,
            )
        }

        val progressive = resolved.progressive
            ?: throw StreamUnavailableException("No downloadable stream was found for this video")
        return DownloadSource(
            title = resolved.title,
            videoUrl = null,
            audioUrl = null,
            progressiveUrl = progressive.url,
        )
    }

    fun isVideoId(value: String): Boolean = VIDEO_ID.matches(value)

    fun isChannelId(value: String): Boolean = CHANNEL_ID.matches(value)

    fun isPlaylistId(value: String): Boolean = PLAYLIST_ID.matches(value)

    fun isSubtitleLanguage(value: String): Boolean = SUBTITLE_LANGUAGE.matches(value)

    private fun ensureInitialized() {
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            NewPipe.init(DownloaderImpl(), Localization("en"), ContentCountry("US"))
            initialized = true
        }
    }

    fun search(query: String, continuation: String? = null): JSONObject {
        ensureInitialized()
        val handler = ServiceList.YouTube.searchQHFactory.fromQuery(query, listOf("videos"), "")

        val page: InfoItemsPage<InfoItem>
        if (continuation == null) {
            val info = SearchInfo.getInfo(ServiceList.YouTube, handler)
            page = InfoItemsPage(info.relatedItems, info.nextPage, emptyList())
        } else {
            val saved = recall(continuation, Feed.SEARCH_VIDEOS)
                ?: throw InvalidContinuationException()
            page = SearchInfo.getMoreItems(ServiceList.YouTube, handler, saved.page)
        }

        val results = JSONArray()
        val seen = LinkedHashSet<String>()

        for (item in page.items) {
            if (item !is StreamInfoItem) continue
            val json = streamItemJson(item) ?: continue
            val id = json.getString("id")
            if (!seen.add(id)) continue
            results.put(json)
            if (seen.size >= 24) break
        }

        return JSONObject()
            .put("query", query)
            .put("results", results)
            .put(
                "continuation",
                remember(Feed.SEARCH_VIDEOS, page.nextPage, query) ?: JSONObject.NULL,
            )
    }

    fun searchChannels(query: String, continuation: String? = null): JSONObject {
        ensureInitialized()
        val handler = ServiceList.YouTube.searchQHFactory.fromQuery(query, listOf("channels"), "")

        val page: InfoItemsPage<InfoItem>
        if (continuation == null) {
            val info = SearchInfo.getInfo(ServiceList.YouTube, handler)
            page = InfoItemsPage(info.relatedItems, info.nextPage, emptyList())
        } else {
            val saved = recall(continuation, Feed.SEARCH_CHANNELS)
                ?: throw InvalidContinuationException()
            page = SearchInfo.getMoreItems(ServiceList.YouTube, handler, saved.page)
        }

        val results = JSONArray()
        val seen = LinkedHashSet<String>()

        for (item in page.items) {
            if (item !is ChannelInfoItem) continue
            val id = channelId(item.url) ?: continue
            if (!seen.add(id)) continue

            results.put(
                JSONObject()
                    .put("id", id)
                    .put("name", item.name?.takeIf { it.isNotBlank() } ?: "Unknown")
                    .put("avatar", bestThumb(item.thumbnails) ?: JSONObject.NULL)
                    .put("handle", JSONObject.NULL)
                    .put("subscribersText", subscribersText(item.subscriberCount) ?: JSONObject.NULL)
                    .put("videosText", videosText(item.streamCount) ?: JSONObject.NULL)
                    .put("description", textOrNull(item.description) ?: JSONObject.NULL),
            )

            if (seen.size >= 20) break
        }

        return JSONObject()
            .put("query", query)
            .put("results", results)
            .put(
                "continuation",
                remember(Feed.SEARCH_CHANNELS, page.nextPage, query) ?: JSONObject.NULL,
            )
    }

    fun channel(id: String): JSONObject {
        ensureInitialized()
        val url = "https://www.youtube.com/channel/$id"
        val info = ChannelInfo.getInfo(ServiceList.YouTube, url)
        val name = info.name?.takeIf { it.isNotBlank() }
            ?: throw NotFoundException("This channel is not available")
        val avatar = bestThumb(info.avatars)
        val channelJson = JSONObject()
            .put("id", id)
            .put("name", name)
            .put("avatar", avatar ?: JSONObject.NULL)

        val videosTab = channelTabHandler(info, url, ChannelTabs.VIDEOS)
        val videos = JSONArray()
        var videosContinuation: String? = null
        val seen = LinkedHashSet<String>()

        if (videosTab != null) {
            val tabInfo = runCatching {
                ChannelTabInfo.getInfo(ServiceList.YouTube, videosTab)
            }.getOrNull()

            for (item in tabInfo?.relatedItems.orEmpty()) {
                if (item !is StreamInfoItem) continue
                val json = streamItemJson(item, channelJson) ?: continue
                val videoId = json.getString("id")
                if (!seen.add(videoId)) continue
                videos.put(json)
                if (seen.size >= 40) break
            }

            videosContinuation = remember(
                Feed.CHANNEL_VIDEOS,
                tabInfo?.nextPage,
                handler = videosTab,
            )
        }

        val shorts = JSONArray()
        val shortsTab = channelTabHandler(info, url, ChannelTabs.SHORTS)
        if (shortsTab != null) {
            val tabInfo = runCatching {
                ChannelTabInfo.getInfo(ServiceList.YouTube, shortsTab)
            }.getOrNull()

            val seenShorts = LinkedHashSet<String>()
            for (item in tabInfo?.relatedItems.orEmpty()) {
                if (item !is StreamInfoItem) continue
                val json = streamItemJson(item, channelJson) ?: continue
                val videoId = json.getString("id")
                if (!seenShorts.add(videoId)) continue
                shorts.put(json)
                if (seenShorts.size >= 24) break
            }
        }

        val playlists = JSONArray()
        val playlistsTab = channelTabHandler(info, url, ChannelTabs.PLAYLISTS)
        if (playlistsTab != null) {
            val tabInfo = runCatching {
                ChannelTabInfo.getInfo(ServiceList.YouTube, playlistsTab)
            }.getOrNull()

            for (item in tabInfo?.relatedItems.orEmpty()) {
                if (item !is PlaylistInfoItem) continue
                val playlistId = playlistId(item.url) ?: continue
                playlists.put(
                    JSONObject()
                        .put("id", playlistId)
                        .put("title", item.name?.takeIf { it.isNotBlank() } ?: "Untitled")
                        .put("thumbnail", bestThumb(item.thumbnails) ?: JSONObject.NULL)
                        .put("videoCountText", videosText(item.streamCount) ?: JSONObject.NULL),
                )
            }
        }

        return JSONObject()
            .put("id", id)
            .put("name", name)
            .put("avatar", avatar ?: JSONObject.NULL)
            .put("handle", JSONObject.NULL)
            .put("subscribersText", subscribersText(info.subscriberCount) ?: JSONObject.NULL)
            .put("videosText", JSONObject.NULL)
            .put("description", textOrNull(info.description) ?: JSONObject.NULL)
            .put("banner", bestThumb(info.banners) ?: JSONObject.NULL)
            .put("videos", videos)
            .put("shorts", shorts)
            .put("posts", runCatching { communityPosts(id) }.getOrElse { JSONArray() })
            .put("playlists", playlists)
            .put("videosContinuation", videosContinuation ?: JSONObject.NULL)
    }

    /**
     * Community posts are not exposed by NewPipeExtractor, so read the public
     * channel `/posts` page and pick its server-rendered post cards.
     */
    private fun communityPosts(channelId: String, limit: Int = 12): JSONArray {
        val posts = JSONArray()
        val html = runCatching {
            val request = Request.Builder()
                .url("https://www.youtube.com/channel/$channelId/posts")
                .header("User-Agent", USER_AGENT)
                .header("Accept-Language", "en-US,en;q=0.9")
                .get()
                .build()
            Http.client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@use null
                response.body.string()
            }
        }.getOrNull() ?: return posts

        val marker = "var ytInitialData = "
        val start = html.indexOf(marker)
        if (start < 0) return posts
        val end = html.indexOf(";</script>", start)
        if (end < 0) return posts

        val root = runCatching {
            JSONObject(html.substring(start + marker.length, end))
        }.getOrNull() ?: return posts

        collectPosts(root, posts, limit)
        return posts
    }

    private fun collectPosts(node: Any?, out: JSONArray, limit: Int) {
        if (out.length() >= limit) return
        when (node) {
            is JSONObject -> {
                node.optJSONObject("backstagePostRenderer")?.let { post ->
                    postJson(post)?.let { out.put(it) }
                }
                val keys = node.keys()
                while (keys.hasNext() && out.length() < limit) {
                    collectPosts(node.opt(keys.next()), out, limit)
                }
            }

            is JSONArray -> {
                var index = 0
                while (index < node.length() && out.length() < limit) {
                    collectPosts(node.opt(index), out, limit)
                    index++
                }
            }
        }
    }

    private fun postJson(post: JSONObject): JSONObject? {
        val id = post.optString("postId").takeIf { it.isNotBlank() } ?: return null
        val text = textOf(post.optJSONObject("contentText"))
        val thumbnail = firstThumbnail(post.opt("backstageAttachment"))
        if (text.isNullOrBlank() && thumbnail == null) return null

        return JSONObject()
            .put("id", id)
            .put("text", text.orEmpty())
            .put("publishedText", textOf(post.optJSONObject("publishedTimeText")) ?: JSONObject.NULL)
            .put("likesText", textOf(post.optJSONObject("voteCount")) ?: JSONObject.NULL)
            .put("thumbnail", thumbnail ?: JSONObject.NULL)
    }

    private fun textOf(node: JSONObject?): String? {
        if (node == null) return null
        node.optString("simpleText").takeIf { it.isNotBlank() }?.let { return it }
        val runs = node.optJSONArray("runs") ?: return null
        val builder = StringBuilder()
        for (index in 0 until runs.length()) {
            builder.append(runs.optJSONObject(index)?.optString("text").orEmpty())
        }
        return builder.toString().trim().takeIf { it.isNotEmpty() }
    }

    /** Finds the first image URL inside an attachment, skipping the author avatar. */
    private fun firstThumbnail(node: Any?): String? {
        when (node) {
            is JSONObject -> {
                val thumbs = node.optJSONArray("thumbnails")
                if (thumbs != null && thumbs.length() > 0) {
                    thumbs.optJSONObject(thumbs.length() - 1)
                        ?.optString("url")
                        ?.takeIf { it.startsWith("http") }
                        ?.let { return it }
                }
                val keys = node.keys()
                while (keys.hasNext()) {
                    firstThumbnail(node.opt(keys.next()))?.let { return it }
                }
            }

            is JSONArray -> {
                for (index in 0 until node.length()) {
                    firstThumbnail(node.opt(index))?.let { return it }
                }
            }
        }
        return null
    }

    fun channelVideos(id: String, continuation: String): JSONObject {
        ensureInitialized()
        val saved = recall(continuation, Feed.CHANNEL_VIDEOS)
            ?: throw InvalidContinuationException()
        val handler = saved.handler
            ?: throw InvalidContinuationException()

        val page = ChannelTabInfo.getMoreItems(ServiceList.YouTube, handler, saved.page)
        val channelJson = JSONObject()
            .put("id", id)
            .put("name", "")
            .put("avatar", JSONObject.NULL)

        val videos = JSONArray()
        val seen = LinkedHashSet<String>()
        for (item in page.items) {
            if (item !is StreamInfoItem) continue
            val json = streamItemJson(item) ?: continue
            if (!seen.add(json.getString("id"))) continue
            videos.put(json)
        }

        return JSONObject()
            .put("videos", videos)
            .put(
                "continuation",
                remember(Feed.CHANNEL_VIDEOS, page.nextPage, handler = handler) ?: JSONObject.NULL,
            )
    }

    private fun channelTabHandler(
        info: ChannelInfo,
        url: String,
        filter: String,
    ): ListLinkHandler? =
        info.tabs.orEmpty().firstOrNull { it.contentFilters.contains(filter) }
            ?: runCatching {
                ServiceList.YouTube.channelTabLHFactory.fromUrl("$url/${tabPath(filter)}")
            }.getOrNull()

    private fun tabPath(filter: String): String = when (filter) {
        ChannelTabs.PLAYLISTS -> "playlists"
        ChannelTabs.SHORTS -> "shorts"
        ChannelTabs.LIVESTREAMS -> "streams"
        ChannelTabs.CHANNELS -> "channels"
        ChannelTabs.ALBUMS -> "albums"
        else -> "videos"
    }

    private fun playlistId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return PLAYLIST_ID_IN_URL.find(url)?.groupValues?.get(1)
    }

    private fun streamItemJson(item: StreamInfoItem, channel: JSONObject? = null): JSONObject? {
        val id = extractVideoId(item.url) ?: return null
        val duration = item.duration.takeIf { it > 0 }?.toLong()

        return JSONObject()
            .put("id", id)
            .put("title", item.name?.takeIf { it.isNotBlank() } ?: "Untitled")
            .put(
                "channel",
                channel ?: channelJson(item.uploaderUrl, item.uploaderName, item.uploaderAvatars),
            )
            .put(
                "thumbnail",
                bestThumb(item.thumbnails) ?: "https://i.ytimg.com/vi/$id/hqdefault.jpg",
            )
            .put("durationSeconds", duration ?: JSONObject.NULL)
            .put("durationText", formatDuration(duration) ?: JSONObject.NULL)
            .put("viewsText", viewsText(item.viewCount) ?: JSONObject.NULL)
            .put("publishedText", textOrNull(item.textualUploadDate) ?: JSONObject.NULL)
            .put("live", item.streamType == StreamType.LIVE_STREAM)
    }

    fun video(id: String): JSONObject {
        ensureInitialized()
        val info = streamInfo(id)
        val title = info.name?.takeIf { it.isNotBlank() } ?: throw NotFoundException("This video is not available")
        val duration = info.duration.takeIf { it > 0 }?.toLong()

        return JSONObject()
            .put("id", id)
            .put("title", title)
            .put("description", info.description?.content ?: "")
            .put("channel", channelJson(info.uploaderUrl, info.uploaderName, info.uploaderAvatars))
            .put(
                "thumbnail",
                bestThumb(info.thumbnails) ?: "https://i.ytimg.com/vi/$id/hqdefault.jpg",
            )
            .put("durationSeconds", duration ?: JSONObject.NULL)
            .put("durationText", formatDuration(duration) ?: JSONObject.NULL)
            .put("viewsText", viewsText(info.viewCount) ?: JSONObject.NULL)
            .put("publishedText", publishedText(info.textualUploadDate) ?: JSONObject.NULL)
            .put("live", info.streamType == StreamType.LIVE_STREAM)
    }

    fun playlist(id: String): JSONObject {
        ensureInitialized()
        val info = PlaylistInfo.getInfo(
            ServiceList.YouTube,
            "https://www.youtube.com/playlist?list=$id",
        )
        val title = info.name?.takeIf { it.isNotBlank() }
            ?: throw NotFoundException("This playlist is not available")

        val videos = JSONArray()
        val seen = LinkedHashSet<String>()
        for (item in info.relatedItems.orEmpty()) {
            if (item !is StreamInfoItem) continue
            val json = streamItemJson(item) ?: continue
            if (!seen.add(json.getString("id"))) continue
            videos.put(json)
            if (seen.size >= 200) break
        }

        return JSONObject()
            .put("id", id)
            .put("title", title)
            .put("description", info.description?.content ?: JSONObject.NULL)
            .put(
                "channel",
                channelJson(info.uploaderUrl, info.uploaderName, info.uploaderAvatars),
            )
            .put("thumbnail", bestThumb(info.thumbnails) ?: JSONObject.NULL)
            .put("videoCountText", videosText(info.streamCount) ?: JSONObject.NULL)
            .put("viewsText", JSONObject.NULL)
            .put("updatedText", JSONObject.NULL)
            .put("videos", videos)
    }

    fun streamInfoJson(id: String): JSONObject {
        val resolved = resolve(id)

        if (resolved.video.isNotEmpty() && resolved.audio != null) {
            val maxHeight = resolved.video.maxOfOrNull { it.height ?: 0 }?.takeIf { it > 0 }
            val qualities = JSONArray()
            for (track in resolved.video) {
                val height = track.height ?: continue
                qualities.put(
                    JSONObject()
                        .put("height", height)
                        .put("width", track.width ?: JSONObject.NULL)
                        .put("itag", track.itag),
                )
            }

            return JSONObject()
                .put("mode", "dash")
                .put("manifestUrl", "/api/stream/$id/manifest.mpd")
                .put("maxHeight", maxHeight ?: JSONObject.NULL)
                .put("qualities", qualities)
                .put("subtitles", subtitlesJson(id, resolved))
        }

        val progressive =
            resolved.progressive
                ?: throw StreamUnavailableException("No playable stream was found for this video")

        return JSONObject()
            .put("mode", "progressive")
            .put("url", "/api/stream/$id/media?itag=${progressive.itag}")
            .put("mimeType", progressive.mimeType)
            .put("height", progressive.height ?: JSONObject.NULL)
            .put("subtitles", subtitlesJson(id, resolved))
    }

    private fun subtitlesJson(id: String, resolved: Resolved): JSONArray {
        val array = JSONArray()
        for (track in resolved.subtitles) {
            array.put(
                JSONObject()
                    .put("language", track.language)
                    .put("label", track.label)
                    .put("url", "/api/subtitles/$id/${track.language}")
                    .put("automatic", track.automatic),
            )
        }
        return array
    }

    fun subtitleVtt(id: String, language: String): String {
        val resolved = resolve(id)
        val track = resolved.subtitles.firstOrNull { it.language.equals(language, true) }
            ?: throw NotFoundException("This subtitle track is not available")

        val request = okhttp3.Request.Builder()
            .url(track.url)
            .header("User-Agent", USER_AGENT)
            .header("Accept-Encoding", "identity")
            .build()

        var upstream = Http.mediaClient.newCall(request).execute()
        if (upstream.code == 403 || upstream.code == 410) {
            upstream.close()
            invalidate(id)
            upstream = Http.mediaClient.newCall(request).execute()
        }

        upstream.use { response ->
            if (!response.isSuccessful) {
                throw StreamUnavailableException("Caption origin returned ${response.code}", 502)
            }
            val body = response.body.string()
            val normalized = if (body.trimStart().startsWith("WEBVTT")) {
                body
            } else {
                json3ToVtt(body)
                    ?: throw StreamUnavailableException("Caption track could not be read", 502)
            }
            return normalized
        }
    }

    private fun json3ToVtt(body: String): String? {
        val root = runCatching { JSONObject(body) }.getOrNull() ?: return null
        val events = root.optJSONArray("events") ?: return null
        val cues = StringBuilder()

        for (index in 0 until events.length()) {
            val event = events.optJSONObject(index) ?: continue
            if (!event.has("tStartMs")) continue
            val start = event.optLong("tStartMs")
            val duration = event.optLong("dDurationMs", 2000).takeIf { it > 0 } ?: 2000
            val segs = event.optJSONArray("segs") ?: continue

            val text = buildString {
                for (segmentIndex in 0 until segs.length()) {
                    append(segs.optJSONObject(segmentIndex)?.optString("utf8").orEmpty())
                }
            }.replace(Regex("\\s+"), " ").trim()

            if (text.isEmpty()) continue
            val escaped = text
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")

            cues.append(vttTime(start)).append(" --> ").append(vttTime(start + duration)).append('\n')
            cues.append(escaped).append("\n\n")
        }

        return if (cues.isEmpty()) null else "WEBVTT\n\n$cues"
    }

    private fun vttTime(milliseconds: Long): String {
        val total = milliseconds.coerceAtLeast(0)
        val hours = total / 3_600_000
        val minutes = (total % 3_600_000) / 60_000
        val seconds = (total % 60_000) / 1000
        val millis = total % 1000
        return String.format(Locale.US, "%02d:%02d:%02d.%03d", hours, minutes, seconds, millis)
    }

    fun manifest(id: String): String {
        val stream = resolve(id)
        if (stream.video.isEmpty() || stream.audio == null) {
            throw StreamUnavailableException("Adaptive playback is not available for this video")
        }

        val maxHeight = stream.video.maxOfOrNull { it.height ?: 0 } ?: 0
        val maxWidth = stream.video.maxOfOrNull { it.width ?: 0 } ?: 0
        val audio = stream.audio

        val videoRepresentations =
            stream.video.joinToString("\n") { representation(it, "v${it.height ?: it.itag}", id) }

        val widthAttribute = if (maxWidth > 0) " maxWidth=\"$maxWidth\"" else ""
        val heightAttribute = if (maxHeight > 0) " maxHeight=\"$maxHeight\"" else ""

        return """<?xml version="1.0" encoding="utf-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="${durationAttribute(stream.durationSeconds)}" minBufferTime="PT4S">
<Period id="0" start="PT0S">
<AdaptationSet id="1" contentType="video" mimeType="video/mp4" segmentAlignment="true" startWithSAP="1" subsegmentAlignment="true" subsegmentStartsWithSAP="1"$widthAttribute$heightAttribute>
$videoRepresentations
</AdaptationSet>
<AdaptationSet id="2" contentType="audio" mimeType="audio/mp4" segmentAlignment="true" startWithSAP="1" subsegmentAlignment="true" subsegmentStartsWithSAP="1">
${representation(audio, "a${audio.itag}", id)}
</AdaptationSet>
</Period>
</MPD>
"""
    }

    fun resolve(id: String): Resolved {
        ensureInitialized()
        val now = System.currentTimeMillis()
        cache[id]?.takeIf { it.expiresAt > now }?.let { return it }

        val lock = locks.getOrPut(id) { Any() }
        try {
            synchronized(lock) {
                val fresh = System.currentTimeMillis()
                cache[id]?.takeIf { it.expiresAt > fresh }?.let { return it }

                val resolved = extract(id)
                cache[id] = resolved
                prune(now)
                return resolved
            }
        } finally {
            locks.remove(id, lock)
        }
    }

    fun invalidate(id: String) {
        cache.remove(id)
    }

    private fun prune(now: Long) {
        if (cache.size <= 40) return
        cache.entries.removeIf { it.value.expiresAt <= now }
        if (cache.size > 40) {
            cache.entries
                .sortedBy { it.value.expiresAt }
                .take(cache.size - 40)
                .forEach { cache.remove(it.key) }
        }
    }

    private fun extract(id: String): Resolved {
        val info = streamInfo(id)
        val duration = info.duration.takeIf { it > 0 }?.toLong()

        val videoOnly = runCatching { info.videoOnlyStreams.orEmpty() }.getOrElse { emptyList() }
        val audioStreams = runCatching { info.audioStreams.orEmpty() }.getOrElse { emptyList() }
        val muxed = runCatching { info.videoStreams.orEmpty() }.getOrElse { emptyList() }

        var video = videoOnly
            .filter { it.codec?.startsWith("avc1", ignoreCase = true) == true }
            .filter { it.height in 1..1080 }
            .groupBy { it.height }
            .values
            .mapNotNull { group -> group.maxByOrNull { it.bitrate } }
            .sortedByDescending { it.height }
            .take(4)
            .mapNotNull { stream -> runCatching { videoTrack(stream) }.getOrNull() }

        var audio = audioStreams
            .filter { it.codec?.startsWith("mp4a", ignoreCase = true) == true }
            .maxByOrNull { it.bitrate }
            ?.let { stream -> runCatching { audioTrack(stream) }.getOrNull() }

        if (video.isEmpty() || audio == null) {
            video = emptyList()
            audio = null
        }

        val progressive = muxed
            .filter { it.format?.mimeType?.startsWith("video/") == true }
            .let { list ->
                list.firstOrNull { it.itag == 22 }
                    ?: list.firstOrNull { it.itag == 18 }
                    ?: list.maxByOrNull { it.height }
            }
            ?.let {
                Progressive(
                    itag = it.itag.toString(),
                    url = it.content,
                    mimeType = "video/mp4",
                    height = it.height.takeIf { height -> height > 0 },
                )
            }

        if (video.isEmpty() && progressive == null) {
            throw StreamUnavailableException(
                if (info.streamType == StreamType.LIVE_STREAM) {
                    "Live streams are not supported yet"
                } else {
                    "No playable stream was found for this video"
                },
            )
        }

        return Resolved(
            id = id,
            title = info.name ?: "",
            durationSeconds = duration,
            video = video,
            audio = audio,
            progressive = progressive,
            subtitles = subtitleSources(info),
            expiresAt = System.currentTimeMillis() + CACHE_TTL_MS,
        )
    }

    /**
     * Manual captions first, then automatic ones, and `vtt` before any other
     * format so the browser can consume the track without conversion.
     */
    private fun subtitleSources(info: StreamInfo): List<Subtitle> {
        val available = runCatching { info.subtitles }.getOrElse { emptyList() }

        val byLanguage = LinkedHashMap<String, SubtitlesStream>()
        for (stream in available) {
            val language = stream.languageTag?.takeIf { it.isNotBlank() } ?: continue
            if (language == "live_chat" || language.endsWith("-orig")) continue
            if (!SUBTITLE_LANGUAGE.matches(language)) continue

            val current = byLanguage[language]
            if (current == null || (current.format != MediaFormat.VTT && stream.format == MediaFormat.VTT)) {
                byLanguage[language] = stream
            }
        }

        return byLanguage.map { (language, stream) ->
            Subtitle(
                language = language,
                label = stream.displayLanguageName?.takeIf { it.isNotBlank() } ?: language,
                url = stream.content.orEmpty(),
                ext = stream.format?.suffix ?: "vtt",
                automatic = stream.isAutoGenerated,
            )
        }.filter { it.url.isNotBlank() }
            .sortedWith(compareBy({ it.automatic }, { it.label.lowercase(Locale.ROOT) }))
    }

    private fun videoTrack(stream: VideoStream): Track? {
        val ranges = configureRanges(
            stream.content,
            stream.initStart,
            stream.initEnd,
            stream.indexStart,
            stream.indexEnd,
        ) ?: return null

        return Track(
            itag = stream.itag.toString(),
            url = stream.content,
            mimeType = "video/mp4",
            codecs = stream.codec?.takeIf { it.isNotBlank() } ?: "avc1.4D401F",
            height = stream.height.takeIf { it > 0 },
            width = stream.width.takeIf { it > 0 },
            fps = stream.fps.takeIf { it > 0 },
            bandwidth = stream.bitrate.takeIf { it > 0 } ?: 1,
            asr = null,
            initRange = ranges.first,
            indexRange = ranges.second,
        )
    }

    private fun audioTrack(stream: AudioStream): Track? {
        val ranges = configureRanges(
            stream.content,
            stream.initStart,
            stream.initEnd,
            stream.indexStart,
            stream.indexEnd,
        ) ?: return null

        return Track(
            itag = stream.itag.toString(),
            url = stream.content,
            mimeType = "audio/mp4",
            codecs = stream.codec?.takeIf { it.isNotBlank() } ?: "mp4a.40.2",
            height = null,
            width = null,
            fps = null,
            bandwidth = stream.bitrate.takeIf { it > 0 } ?: 128_000,
            asr = stream.itagItem?.sampleRate?.takeIf { it > 0 },
            initRange = ranges.first,
            indexRange = ranges.second,
        )
    }

    private fun configureRanges(
        url: String,
        initStart: Int,
        initEnd: Int,
        indexStart: Int,
        indexEnd: Int,
    ): Pair<String, String>? {
        if (initStart >= 0 && initEnd >= initStart && indexStart > initEnd && indexEnd >= indexStart) {
            return "$initStart-$initEnd" to "$indexStart-$indexEnd"
        }
        return fetchRanges(url)
    }

    private fun fetchRanges(url: String): Pair<String, String>? {
        val request = okhttp3.Request.Builder()
            .url(url)
            .header("Range", "bytes=0-262143")
            .header("Accept-Encoding", "identity")
            .build()

        return runCatching {
            Http.mediaClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null
                parseSegmentRanges(response.body.bytes())
            }
        }.getOrNull()
    }

    private fun parseSegmentRanges(bytes: ByteArray): Pair<String, String>? {
        var offset = 0
        var moovEnd = -1

        while (offset + 8 <= bytes.size) {
            var size = readUInt32(bytes, offset).toLong()
            val type = String(bytes, offset + 4, 4, Charsets.ISO_8859_1)
            var headerSize = 8

            if (size == 1L) {
                if (offset + 16 > bytes.size) break
                size = readUInt64(bytes, offset + 8)
                if (size <= 0 || size > Int.MAX_VALUE) break
                headerSize = 16
            } else if (size == 0L) {
                size = (bytes.size - offset).toLong()
            }

            if (size < headerSize) break

            val end = offset + size.toInt() - 1
            if (type == "moov") {
                moovEnd = end
            } else if (type == "sidx" && moovEnd >= 0) {
                return "0-$moovEnd" to "${moovEnd + 1}-$end"
            }

            offset += size.toInt()
        }

        return null
    }

    private fun readUInt32(bytes: ByteArray, offset: Int): Long =
        ((bytes[offset].toLong() and 0xFF) shl 24) or
            ((bytes[offset + 1].toLong() and 0xFF) shl 16) or
            ((bytes[offset + 2].toLong() and 0xFF) shl 8) or
            (bytes[offset + 3].toLong() and 0xFF)

    private fun readUInt64(bytes: ByteArray, offset: Int): Long =
        (readUInt32(bytes, offset) shl 32) or readUInt32(bytes, offset + 4)

    private fun representation(track: Track, representationId: String, videoId: String): String {
        val attributes = StringBuilder()
            .append("id=\"").append(representationId).append('"')
            .append(" bandwidth=\"").append(track.bandwidth).append('"')
            .append(" codecs=\"").append(xmlEscape(track.codecs)).append('"')

        track.width?.let { attributes.append(" width=\"").append(it).append('"') }
        track.height?.let { attributes.append(" height=\"").append(it).append('"') }
        track.fps?.let { attributes.append(" frameRate=\"").append(it).append('"') }
        track.asr?.let { attributes.append(" audioSamplingRate=\"").append(it).append('"') }

        return """<Representation $attributes>
<BaseURL>/api/stream/$videoId/media?itag=${track.itag}</BaseURL>
<SegmentBase indexRange="${track.indexRange}" indexRangeExact="true"><Initialization range="${track.initRange}"/></SegmentBase>
</Representation>"""
    }

    private fun durationAttribute(seconds: Long?): String {
        val value = seconds?.takeIf { it > 0 } ?: 0
        return String.format(Locale.US, "PT%.3fS", value.toDouble())
    }

    private fun xmlEscape(value: String): String =
        value
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")

    private fun streamInfo(id: String): StreamInfo {
        ensureInitialized()
        return StreamInfo.getInfo(ServiceList.YouTube, WATCH_URL + id)
    }

    private fun extractVideoId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return VIDEO_ID_IN_URL.find(url)?.groupValues?.get(1)
    }

    private fun channelJson(uploaderUrl: String?, name: String?, avatars: List<Image>?): JSONObject =
        JSONObject()
            .put("id", channelId(uploaderUrl) ?: JSONObject.NULL)
            .put("name", name?.takeIf { it.isNotBlank() } ?: "Unknown")
            .put("avatar", bestThumb(avatars) ?: JSONObject.NULL)

    private fun channelId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return CHANNEL_ID_IN_URL.find(url)?.groupValues?.get(1)
    }

    private fun bestThumb(images: List<Image>?): String? {
        if (images.isNullOrEmpty()) return null
        return images.maxByOrNull { if (it.width > 0) it.width.toLong() else 0L }?.url
    }

    private fun textOrNull(value: String?): String? = value?.trim()?.takeIf { it.isNotEmpty() }

    private fun formatDuration(totalSeconds: Long?): String? {
        if (totalSeconds == null || totalSeconds < 0) return null
        val seconds = totalSeconds
        val hours = seconds / 3600
        val minutes = (seconds % 3600) / 60
        val remainder = seconds % 60
        return if (hours > 0) {
            String.format(Locale.US, "%d:%02d:%02d", hours, minutes, remainder)
        } else {
            String.format(Locale.US, "%d:%02d", minutes, remainder)
        }
    }

    private fun viewsText(count: Long): String? {
        if (count <= 0) return null
        return "${compactCount(count)} views"
    }

    private fun subscribersText(count: Long): String? {
        if (count <= 0) return null
        return "${compactCount(count)} subscribers"
    }

    private fun videosText(count: Long): String? {
        if (count <= 0) return null
        return "${compactCount(count)} ${if (count == 1L) "video" else "videos"}"
    }

    private fun compactCount(count: Long): String = when {
        count >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", count / 1_000_000_000.0)
        count >= 1_000_000 -> String.format(Locale.US, "%.1fM", count / 1_000_000.0)
        count >= 1_000 -> String.format(Locale.US, "%.1fK", count / 1_000.0)
        else -> count.toString()
    }

    private fun publishedText(value: String?): String? {
        val text = textOrNull(value) ?: return null
        val instant = runCatching { OffsetDateTime.parse(text).toInstant() }.getOrNull() ?: return text
        return relativeTime(instant)
    }

    private fun relativeTime(instant: Instant): String {
        val seconds = Duration.between(instant, Instant.now()).seconds
        if (seconds < 60) return "just now"

        val units = listOf(
            "year" to 31_536_000L,
            "month" to 2_592_000L,
            "week" to 604_800L,
            "day" to 86_400L,
            "hour" to 3_600L,
            "minute" to 60L,
        )

        for ((name, size) in units) {
            if (seconds >= size) {
                val amount = Math.round(seconds.toDouble() / size)
                return "$amount $name${if (amount == 1L) "" else "s"} ago"
            }
        }

        return "just now"
    }
}
