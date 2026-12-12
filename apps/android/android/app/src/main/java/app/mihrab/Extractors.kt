package app.mihrab

import org.json.JSONArray
import org.json.JSONObject
import org.schabi.newpipe.extractor.Image
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.channel.ChannelInfo
import org.schabi.newpipe.extractor.channel.ChannelInfoItem
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabInfo
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabs
import org.schabi.newpipe.extractor.localization.ContentCountry
import org.schabi.newpipe.extractor.localization.Localization
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import org.schabi.newpipe.extractor.stream.StreamType
import org.schabi.newpipe.extractor.stream.VideoStream
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

class StreamUnavailableException(message: String, val status: Int = 422) : Exception(message)

class NotFoundException(message: String) : Exception(message)

object Extractors {
    private const val CACHE_TTL_MS = 45L * 60 * 1000
    private const val WATCH_URL = "https://www.youtube.com/watch?v="

    private val VIDEO_ID = Regex("^[A-Za-z0-9_-]{11}$")
    private val CHANNEL_ID = Regex("^[A-Za-z0-9_-]{10,64}$")
    private val VIDEO_ID_IN_URL = Regex("(?:[?&]v=|youtu\\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})")
    private val CHANNEL_ID_IN_URL = Regex("youtube\\.com/(?:channel|user|c)/([^/?#]+)")

    @Volatile
    private var initialized = false

    private val cache = ConcurrentHashMap<String, Resolved>()
    private val locks = ConcurrentHashMap<String, Any>()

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
        val expiresAt: Long,
    ) {
        fun findTrack(itag: String): Track? =
            video.firstOrNull { it.itag == itag } ?: audio?.takeIf { it.itag == itag }
    }

    fun isVideoId(value: String): Boolean = VIDEO_ID.matches(value)

    fun isChannelId(value: String): Boolean = CHANNEL_ID.matches(value)

    private fun ensureInitialized() {
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            NewPipe.init(DownloaderImpl(), Localization("en"), ContentCountry("US"))
            initialized = true
        }
    }

    fun search(query: String): JSONObject {
        ensureInitialized()
        val handler = ServiceList.YouTube.searchQHFactory.fromQuery(query, listOf("videos"), "")
        val info = SearchInfo.getInfo(ServiceList.YouTube, handler)

        val results = JSONArray()
        val seen = LinkedHashSet<String>()

        for (item in info.relatedItems) {
            if (item !is StreamInfoItem) continue
            val json = streamItemJson(item) ?: continue
            val id = json.getString("id")
            if (!seen.add(id)) continue
            results.put(json)
            if (seen.size >= 24) break
        }

        return JSONObject().put("query", query).put("results", results)
    }

    fun searchChannels(query: String): JSONObject {
        ensureInitialized()
        val handler = ServiceList.YouTube.searchQHFactory.fromQuery(query, listOf("channels"), "")
        val info = SearchInfo.getInfo(ServiceList.YouTube, handler)

        val results = JSONArray()
        val seen = LinkedHashSet<String>()

        for (item in info.relatedItems) {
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

        return JSONObject().put("query", query).put("results", results)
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

        val videos = JSONArray()
        val seen = LinkedHashSet<String>()
        val videosTab = info.tabs.orEmpty().firstOrNull {
            it.contentFilters.contains(ChannelTabs.VIDEOS)
        } ?: runCatching {
            ServiceList.YouTube.channelTabLHFactory.fromUrl("$url/videos")
        }.getOrNull()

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
        }

        val progressive =
            resolved.progressive
                ?: throw StreamUnavailableException("No playable stream was found for this video")

        return JSONObject()
            .put("mode", "progressive")
            .put("url", "/api/stream/$id/media?itag=${progressive.itag}")
            .put("mimeType", progressive.mimeType)
            .put("height", progressive.height ?: JSONObject.NULL)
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
            expiresAt = System.currentTimeMillis() + CACHE_TTL_MS,
        )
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
