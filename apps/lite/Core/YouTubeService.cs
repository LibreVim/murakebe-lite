using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using YoutubeExplode;
using YoutubeExplode.Common;
using YoutubeExplode.Exceptions;
using YoutubeExplode.Search;
using YoutubeExplode.Videos;
using YoutubeExplode.Videos.Streams;

namespace Murakebe.Lite.Core
{
    public sealed class NoPlayableStreamException : Exception
    {
        public NoPlayableStreamException() : base("No playable stream was found.") { }
    }

    /// <summary>
    /// Thin wrapper over YoutubeExplode plus a small InnerTube player call.
    /// Search is video-only and stops at the requested count: there is no home
    /// feed, no recommendations, no comments and no autoplay anywhere in this
    /// class.
    ///
    /// YouTube currently serves many videos as adaptive-only (separate video
    /// and audio URLs, no muxed 360p/720p file). Lite asks the VisionOS
    /// client for the player response, which carries direct URLs for those
    /// adaptive formats. When that response has no muxed file, the Android
    /// client is asked for itag 18 (360p combined MP4) so downloads still
    /// work. A muxed MP4 is preferred; otherwise the best H.264 MP4 video URL
    /// and AAC audio URL are paired through LibVLC's input-slave option.
    /// </summary>
    public sealed class YouTubeService : IDisposable
    {
        private const string AndroidUserAgent = "com.google.android.youtube/20.10.38 (Linux; U; ANDROID 11) gzip";
        private const string VisitorUserAgent = AndroidUserAgent;
        public const string MediaUserAgent =
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
        private const string PlayerEndpoint = "https://www.youtube.com/youtubei/v1/player";

        private static readonly Dictionary<string, object> VisionOsClient = new Dictionary<string, object>
        {
            ["clientName"] = "VISIONOS",
            ["clientVersion"] = "1.02",
            ["deviceMake"] = "Apple",
            ["deviceModel"] = "RealityDevice17,1",
            ["osName"] = "visionOS",
            ["osVersion"] = "26.5.23O471",
            ["hl"] = "en",
            ["gl"] = "US",
            ["utcOffsetMinutes"] = 0,
        };

        // VisionOS exposes adaptive URLs where the web client now returns none.
        // Its response carries no muxed file, though, and Lite treats download
        // as a first-class feature. Android still serves itag 18 (360p MP4),
        // so it is asked only when the VisionOS response has no muxed stream.
        private static readonly Dictionary<string, object> AndroidClient = new Dictionary<string, object>
        {
            ["clientName"] = "ANDROID",
            ["clientVersion"] = "20.10.38",
            ["androidSdkVersion"] = 30,
            ["osName"] = "Android",
            ["osVersion"] = "11",
            ["hl"] = "en",
            ["gl"] = "US",
            ["utcOffsetMinutes"] = 0,
        };

        private readonly YoutubeClient _client = new YoutubeClient();
        private readonly HttpClient _http;
        private string _visitorData;

        public YouTubeService()
        {
            var handler = new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
            };
            _http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(15) };
        }

        public static bool TryParseVideoUrl(string input, out string videoId)
        {
            videoId = null;
            if (string.IsNullOrWhiteSpace(input)) return false;
            var text = input.Trim();
            if (text.IndexOf("youtu.be/", StringComparison.OrdinalIgnoreCase) < 0
                && text.IndexOf("youtube.com/", StringComparison.OrdinalIgnoreCase) < 0
                && text.IndexOf("youtube-nocookie.com/", StringComparison.OrdinalIgnoreCase) < 0)
            {
                return false;
            }
            var parsed = VideoId.TryParse(text);
            if (!parsed.HasValue) return false;
            videoId = parsed.Value.Value;
            return !string.IsNullOrEmpty(videoId);
        }

        public async Task<List<SearchResultItem>> SearchAsync(string query, int limit, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(query)) return new List<SearchResultItem>();
            var results = new List<SearchResultItem>();
            await foreach (var video in _client.Search.GetVideosAsync(query.Trim(), cancellationToken))
            {
                // Live and upcoming broadcasts have no duration and no muxed
                // or adaptive file pair; skipping them keeps results watchable.
                if (!video.Duration.HasValue) continue;
                results.Add(ToSearchItem(video));
                if (results.Count >= limit) break;
            }
            return results;
        }

        public async Task<SearchResultItem> GetVideoInfoAsync(string videoId, CancellationToken cancellationToken)
        {
            var video = await _client.Videos.GetAsync(VideoId.Parse(videoId), cancellationToken);
            return new SearchResultItem
            {
                Id = video.Id.Value,
                Title = video.Title,
                Channel = video.Author.ChannelTitle,
                Duration = video.Duration,
            };
        }

        /// <summary>Fetches the still frame used as the player poster.</summary>
        public async Task<byte[]> GetThumbnailAsync(string videoId, CancellationToken cancellationToken, bool wide = false)
        {
            if (string.IsNullOrEmpty(videoId)) return null;
            var names = wide
                ? new[] { "mqdefault.jpg", "hqdefault.jpg" }
                : new[] { "hqdefault.jpg", "mqdefault.jpg" };
            foreach (var name in names)
            {
                try
                {
                    using (var response = await _http
                        .GetAsync("https://i.ytimg.com/vi/" + videoId + "/" + name, cancellationToken)
                        .ConfigureAwait(false))
                    {
                        if (!response.IsSuccessStatusCode) continue;
                        var bytes = await response.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
                        if (bytes != null && bytes.Length > 1000) return bytes;
                    }
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch
                {
                    // A missing thumbnail is not an error: the player is black.
                }
            }
            return null;
        }

        public async Task<ResolvedVideo> ResolveAsync(string videoId, CancellationToken cancellationToken)        {
            var id = VideoId.Parse(videoId);
            // The Android answer is only needed for a muxed stream. Ask both
            // clients at once so the extra request costs no wall-clock time.
            var androidTask = TryGetAndroidResponseAsync(id.Value, cancellationToken);
            var player = await GetPlayerResponseAsync(id.Value, VisionOsClient, MediaUserAgent, cancellationToken).ConfigureAwait(false);

            var title = id.Value;
            var author = "";
            var duration = TimeSpan.Zero;
            JsonElement details;
            if (player.TryGetProperty("videoDetails", out details) && details.ValueKind == JsonValueKind.Object)
            {
                title = ReadString(details, "title") ?? id.Value;
                author = ReadString(details, "author") ?? "";
                var lengthText = ReadString(details, "lengthSeconds");
                double lengthSeconds;
                if (!string.IsNullOrEmpty(lengthText)
                    && double.TryParse(lengthText, NumberStyles.Float, CultureInfo.InvariantCulture, out lengthSeconds)
                    && lengthSeconds > 0)
                {
                    duration = TimeSpan.FromSeconds(lengthSeconds);
                }
            }

            var muxedCandidates = ParseMuxedCandidates(player);
            var adaptive = ParseAdaptiveCandidates(player);
            if (muxedCandidates.Count == 0 || adaptive.Count == 0)
            {
                var android = await androidTask.ConfigureAwait(false);
                if (android.HasValue)
                {
                    if (muxedCandidates.Count == 0) muxedCandidates = ParseMuxedCandidates(android.Value);
                    if (adaptive.Count == 0) adaptive = ParseAdaptiveCandidates(android.Value);
                }
            }

            if (muxedCandidates.Count > 0)
            {
                var chosen = PickBestMuxedCandidate(muxedCandidates);
                var size = chosen.SizeBytes;
                if (size <= 0)
                {
                    size = await TryGetContentLengthAsync(chosen.Url, cancellationToken).ConfigureAwait(false);
                }
                var finalSize = Math.Max(0, size);

                var streamInfo = new MuxedStreamInfo(
                    chosen.Url,
                    new Container(chosen.Container),
                    new FileSize(finalSize),
                    new Bitrate(Math.Max(1, chosen.Bitrate)),
                    chosen.AudioCodec,
                    null,
                    null,
                    chosen.VideoCodec,
                    chosen.Quality,
                    new Resolution(
                        Math.Max(16, chosen.Width),
                        Math.Max(9, chosen.Height)),
                    false);

                return new ResolvedVideo
                {
                    Id = id.Value,
                    Title = title,
                    Author = author,
                    Duration = duration,
                    StreamUrl = chosen.Url,
                    AudioStreamUrl = null,
                    QualityLabel = string.IsNullOrEmpty(chosen.Quality.Label) ? "360p" : chosen.Quality.Label,
                    ContainerName = chosen.Container,
                    SizeBytes = finalSize > 0 ? (long?)finalSize : null,
                    StreamInfo = streamInfo,
                };
            }

            var videoCandidate = PickBestAdaptiveVideo(adaptive);
            if (videoCandidate == null) throw new NoPlayableStreamException();
            var audioCandidate = PickBestAdaptiveAudio(adaptive);
            long totalSize = videoCandidate.SizeBytes + (audioCandidate != null ? audioCandidate.SizeBytes : 0);

            return new ResolvedVideo
            {
                Id = id.Value,
                Title = title,
                Author = author,
                Duration = duration,
                StreamUrl = videoCandidate.Url,
                AudioStreamUrl = audioCandidate != null ? audioCandidate.Url : null,
                QualityLabel = string.IsNullOrEmpty(videoCandidate.Quality.Label) ? "360p" : videoCandidate.Quality.Label,
                ContainerName = videoCandidate.Container,
                SizeBytes = totalSize > 0 ? (long?)totalSize : null,
                StreamInfo = null,
            };
        }

        // ------------------------------------------------------------------
        // InnerTube player response
        // ------------------------------------------------------------------

        private async Task<string> ResolveVisitorDataAsync(CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(_visitorData)) return _visitorData;
            try
            {
                using (var request = new HttpRequestMessage(HttpMethod.Get, "https://www.youtube.com/sw.js_data"))
                {
                    request.Headers.TryAddWithoutValidation("User-Agent", VisitorUserAgent);
                    request.Headers.TryAddWithoutValidation("Accept", "application/json");
                    using (var response = await _http.SendAsync(request, cancellationToken).ConfigureAwait(false))
                    {
                        if (!response.IsSuccessStatusCode) return null;
                        var json = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                        if (json.StartsWith(")]}'", StringComparison.Ordinal)) json = json.Substring(4);
                        using (var document = JsonDocument.Parse(json))
                        {
                            var root = document.RootElement;
                            JsonElement value;
                            try
                            {
                                value = root[0][2][0][0][13];
                            }
                            catch
                            {
                                return null;
                            }
                            if (value.ValueKind == JsonValueKind.String)
                            {
                                var visitor = value.GetString();
                                if (!string.IsNullOrWhiteSpace(visitor))
                                {
                                    _visitorData = visitor;
                                    return visitor;
                                }
                            }
                        }
                    }
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                // Visitor data is best-effort; the player call is tried without it.
            }
            return null;
        }

        private async Task<JsonElement> GetPlayerResponseAsync(string videoId, Dictionary<string, object> client, string userAgent, CancellationToken cancellationToken)
        {
            var visitor = await ResolveVisitorDataAsync(cancellationToken).ConfigureAwait(false);
            var clientContext = new Dictionary<string, object>(client);
            if (!string.IsNullOrEmpty(visitor)) clientContext["visitorData"] = visitor;
            var body = new Dictionary<string, object>
            {
                ["videoId"] = videoId,
                ["contentCheckOk"] = true,
                ["racyCheckOk"] = true,
                ["context"] = new Dictionary<string, object> { ["client"] = clientContext },
            };
            var payload = JsonSerializer.Serialize(body);
            using (var request = new HttpRequestMessage(HttpMethod.Post, PlayerEndpoint))
            {
                request.Headers.TryAddWithoutValidation("User-Agent", userAgent);
                request.Headers.TryAddWithoutValidation("Accept", "application/json");
                request.Content = new StringContent(payload, Encoding.UTF8, "application/json");
                using (var response = await _http.SendAsync(request, cancellationToken).ConfigureAwait(false))
                {
                    if (!response.IsSuccessStatusCode)
                    {
                        throw new HttpRequestException("YouTube player request failed with HTTP " + (int)response.StatusCode + ".");
                    }
                    var json = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                    using (var document = JsonDocument.Parse(json))
                    {
                        var root = document.RootElement.Clone();
                        ValidatePlayability(root, videoId);
                        return root;
                    }
                }
            }
        }

        private async Task<JsonElement?> TryGetAndroidResponseAsync(string videoId, CancellationToken cancellationToken)
        {
            try
            {
                return await GetPlayerResponseAsync(videoId, AndroidClient, AndroidUserAgent, cancellationToken).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                // The Android call is only here to unlock a muxed file; the
                // adaptive pair from the VisionOS response still plays.
                return null;
            }
        }

        private static void ValidatePlayability(JsonElement root, string videoId)
        {
            JsonElement statusElement;
            var status = "";
            var reason = "";
            if (root.TryGetProperty("playabilityStatus", out statusElement) && statusElement.ValueKind == JsonValueKind.Object)
            {
                status = ReadString(statusElement, "status") ?? "";
                reason = ReadString(statusElement, "reason") ?? "";
            }

            if (string.Equals(status, "OK", StringComparison.OrdinalIgnoreCase)) return;

            var message = string.IsNullOrWhiteSpace(reason) ? "Video '" + videoId + "' is not available." : reason;
            if (IsBotCheck(message))
            {
                throw new VideoUnplayableException(message);
            }

            if (string.Equals(status, "ERROR", StringComparison.OrdinalIgnoreCase)
                || message.IndexOf("private", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("unavailable", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("removed", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("does not exist", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                throw new VideoUnavailableException(message);
            }

            throw new VideoUnplayableException(message);
        }

        private sealed class StreamCandidate
        {
            public string Url;
            public string Container;
            public string AudioCodec;
            public string VideoCodec;
            public VideoQuality Quality;
            public int Width;
            public int Height;
            public long Bitrate;
            public long SizeBytes;
            public bool IsAudio;
            public bool IsMuxed;
        }

        private static List<StreamCandidate> ParseMuxedCandidates(JsonElement root)
        {
            var list = new List<StreamCandidate>();
            JsonElement streamingData;
            if (!root.TryGetProperty("streamingData", out streamingData) || streamingData.ValueKind != JsonValueKind.Object)
            {
                return list;
            }
            JsonElement formats;
            if (!streamingData.TryGetProperty("formats", out formats) || formats.ValueKind != JsonValueKind.Array)
            {
                return list;
            }

            foreach (var format in formats.EnumerateArray())
            {
                var candidate = ParseFormat(format, true);
                if (candidate != null) list.Add(candidate);
            }
            return list;
        }

        private static List<StreamCandidate> ParseAdaptiveCandidates(JsonElement root)
        {
            var list = new List<StreamCandidate>();
            JsonElement streamingData;
            if (!root.TryGetProperty("streamingData", out streamingData) || streamingData.ValueKind != JsonValueKind.Object)
            {
                return list;
            }
            JsonElement formats;
            if (!streamingData.TryGetProperty("adaptiveFormats", out formats) || formats.ValueKind != JsonValueKind.Array)
            {
                return list;
            }

            foreach (var format in formats.EnumerateArray())
            {
                var candidate = ParseFormat(format, false);
                if (candidate != null) list.Add(candidate);
            }
            return list;
        }

        private static StreamCandidate ParseFormat(JsonElement format, bool muxed)
        {
            if (format.ValueKind != JsonValueKind.Object) return null;
            var url = ReadString(format, "url");
            if (string.IsNullOrWhiteSpace(url)) return null;

            var mimeType = ReadString(format, "mimeType") ?? "";
            var container = ExtractContainer(mimeType);
            if (string.IsNullOrEmpty(container)) return null;

            var size = ReadLong(format, "contentLength", 0);
            if (size <= 0) size = ReadQueryLong(url, "clen");
            var bitrate = ReadLong(format, "bitrate", 0);

            if (mimeType.StartsWith("audio/", StringComparison.OrdinalIgnoreCase))
            {
                var codecs = ExtractCodecs(mimeType);
                if (string.IsNullOrWhiteSpace(codecs)) return null;
                return new StreamCandidate
                {
                    Url = url,
                    Container = container,
                    AudioCodec = codecs,
                    VideoCodec = null,
                    Bitrate = bitrate,
                    SizeBytes = size,
                    IsAudio = true,
                    IsMuxed = false,
                };
            }

            if (!mimeType.StartsWith("video/", StringComparison.OrdinalIgnoreCase)) return null;
            string audioCodec;
            string videoCodec;
            if (!TryParseCodecs(mimeType, out audioCodec, out videoCodec))
            {
                if (muxed) return null;
                videoCodec = ExtractCodecs(mimeType);
                if (string.IsNullOrWhiteSpace(videoCodec)) return null;
                audioCodec = null;
            }
            if (muxed && string.IsNullOrWhiteSpace(audioCodec)) return null;

            var width = ReadInt(format, "width", 0);
            var height = ReadInt(format, "height", 0);
            var qualityLabel = ReadString(format, "qualityLabel") ?? "";
            if (height <= 0) height = ParseHeight(qualityLabel);
            if (height <= 0) return null;
            if (width <= 0) width = (height * 16) / 9;
            var fps = ReadInt(format, "fps", 30);
            if (fps <= 0 || fps > 240) fps = 30;

            return new StreamCandidate
            {
                Url = url,
                Container = container,
                AudioCodec = audioCodec,
                VideoCodec = videoCodec,
                Quality = new VideoQuality(height, fps),
                Width = width,
                Height = height,
                Bitrate = bitrate,
                SizeBytes = size,
                IsAudio = false,
                IsMuxed = muxed,
            };
        }

        private static StreamCandidate PickBestMuxedCandidate(IReadOnlyList<StreamCandidate> streams)
        {
            var mp4 = streams.Where(stream => string.Equals(stream.Container, "mp4", StringComparison.OrdinalIgnoreCase)).ToList();
            var pool = mp4.Count > 0 ? mp4 : streams.ToList();
            return pool
                .OrderBy(stream => QualityRank(stream.Quality.MaxHeight))
                .ThenBy(stream => Math.Abs(stream.Quality.MaxHeight - 720))
                .ThenBy(stream => stream.Quality.MaxHeight)
                .First();
        }

        private static StreamCandidate PickBestAdaptiveVideo(IReadOnlyList<StreamCandidate> streams)
        {
            var videos = streams.Where(stream => !stream.IsAudio && !string.IsNullOrEmpty(stream.Url)).ToList();
            if (videos.Count == 0) return null;
            var mp4Avc = videos.Where(stream =>
                string.Equals(stream.Container, "mp4", StringComparison.OrdinalIgnoreCase)
                && stream.VideoCodec != null
                && stream.VideoCodec.StartsWith("avc1", StringComparison.OrdinalIgnoreCase)).ToList();
            if (mp4Avc.Count > 0)
            {
                return mp4Avc
                    .OrderBy(stream => QualityRank(stream.Quality.MaxHeight))
                    .ThenBy(stream => Math.Abs(stream.Quality.MaxHeight - 360))
                    .ThenBy(stream => stream.Quality.MaxHeight)
                    .First();
            }
            var mp4 = videos.Where(stream => string.Equals(stream.Container, "mp4", StringComparison.OrdinalIgnoreCase)).ToList();
            var pool = mp4.Count > 0 ? mp4 : videos;
            return pool
                .OrderBy(stream => QualityRank(stream.Quality.MaxHeight))
                .ThenBy(stream => Math.Abs(stream.Quality.MaxHeight - 360))
                .ThenBy(stream => stream.Quality.MaxHeight)
                .First();
        }

        private static StreamCandidate PickBestAdaptiveAudio(IReadOnlyList<StreamCandidate> streams)
        {
            var audios = streams.Where(stream => stream.IsAudio && !string.IsNullOrEmpty(stream.Url)).ToList();
            if (audios.Count == 0) return null;
            var mp4Aac = audios.Where(stream =>
                string.Equals(stream.Container, "mp4", StringComparison.OrdinalIgnoreCase)
                && stream.AudioCodec != null
                && stream.AudioCodec.IndexOf("mp4a", StringComparison.OrdinalIgnoreCase) >= 0).ToList();
            var anyMp4 = audios.Where(stream => string.Equals(stream.Container, "mp4", StringComparison.OrdinalIgnoreCase)).ToList();
            var pool = mp4Aac.Count > 0 ? mp4Aac : (anyMp4.Count > 0 ? anyMp4 : audios);
            return pool.OrderByDescending(stream => stream.Bitrate).First();
        }

        private static string ExtractContainer(string mimeType)
        {
            var slash = mimeType.IndexOf('/');
            if (slash < 0) return null;
            var rest = mimeType.Substring(slash + 1);
            var semicolon = rest.IndexOf(';');
            if (semicolon >= 0) rest = rest.Substring(0, semicolon);
            return rest.Trim().ToLowerInvariant();
        }

        private static string ExtractCodecs(string mimeType)
        {
            var marker = mimeType.IndexOf("codecs=", StringComparison.OrdinalIgnoreCase);
            if (marker < 0) return null;
            var codecs = mimeType.Substring(marker + "codecs=".Length).Trim().Trim('"');
            return string.IsNullOrWhiteSpace(codecs) ? null : codecs;
        }

        private static bool TryParseCodecs(string mimeType, out string audioCodec, out string videoCodec)
        {
            audioCodec = null;
            videoCodec = null;
            var codecs = ExtractCodecs(mimeType);
            if (string.IsNullOrEmpty(codecs)) return false;
            var parts = codecs.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2) return false;
            videoCodec = parts[0].Trim();
            audioCodec = parts[1].Trim();
            return videoCodec.Length > 0 && audioCodec.Length > 0;
        }

        private static int ParseHeight(string qualityLabel)
        {
            if (string.IsNullOrEmpty(qualityLabel)) return 0;
            var end = 0;
            while (end < qualityLabel.Length && char.IsDigit(qualityLabel[end])) end++;
            if (end == 0) return 0;
            int value;
            return int.TryParse(qualityLabel.Substring(0, end), NumberStyles.Integer, CultureInfo.InvariantCulture, out value)
                ? value
                : 0;
        }

        private static long ReadQueryLong(string url, string name)
        {
            try
            {
                var uri = new Uri(url);
                var query = uri.Query;
                if (string.IsNullOrEmpty(query)) return 0;
                foreach (var pair in query.TrimStart('?').Split('&'))
                {
                    var index = pair.IndexOf('=');
                    if (index <= 0) continue;
                    if (string.Equals(pair.Substring(0, index), name, StringComparison.OrdinalIgnoreCase))
                    {
                        long value;
                        if (long.TryParse(pair.Substring(index + 1), NumberStyles.Integer, CultureInfo.InvariantCulture, out value))
                        {
                            return value;
                        }
                    }
                }
            }
            catch
            {
                // Malformed URL; caller falls back to a size probe.
            }
            return 0;
        }

        private async Task<long> TryGetContentLengthAsync(string url, CancellationToken cancellationToken)
        {
            try
            {
                using (var request = new HttpRequestMessage(HttpMethod.Head, url))
                {
                    request.Headers.TryAddWithoutValidation("User-Agent", MediaUserAgent);
                    using (var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false))
                    {
                        if (response.IsSuccessStatusCode && response.Content.Headers.ContentLength.HasValue)
                        {
                            return Math.Max(0, response.Content.Headers.ContentLength.Value);
                        }
                    }
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                // Try a one-byte range request next.
            }

            try
            {
                using (var request = new HttpRequestMessage(HttpMethod.Get, url))
                {
                    request.Headers.TryAddWithoutValidation("User-Agent", MediaUserAgent);
                    request.Headers.TryAddWithoutValidation("Range", "bytes=0-1");
                    using (var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false))
                    {
                        if (response.Content.Headers.ContentRange != null && response.Content.Headers.ContentRange.Length.HasValue)
                        {
                            return Math.Max(0, response.Content.Headers.ContentRange.Length.Value);
                        }
                        if (response.IsSuccessStatusCode && response.Content.Headers.ContentLength.HasValue)
                        {
                            return Math.Max(0, response.Content.Headers.ContentLength.Value);
                        }
                    }
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch
            {
                // Size unknown; playback still works and the UI simply hides the size.
            }
            return 0;
        }

        private static string ReadString(JsonElement element, string name)
        {
            JsonElement value;
            if (!element.TryGetProperty(name, out value)) return null;
            if (value.ValueKind == JsonValueKind.String) return value.GetString();
            if (value.ValueKind == JsonValueKind.Number) return value.GetRawText();
            return null;
        }

        private static int ReadInt(JsonElement element, string name, int fallback)
        {
            var value = ReadLong(element, name, fallback);
            if (value < int.MinValue) return int.MinValue;
            if (value > int.MaxValue) return int.MaxValue;
            return (int)value;
        }

        private static long ReadLong(JsonElement element, string name, long fallback)
        {
            JsonElement value;
            if (!element.TryGetProperty(name, out value)) return fallback;
            if (value.ValueKind == JsonValueKind.Number)
            {
                long number;
                if (value.TryGetInt64(out number)) return number;
                double dbl;
                if (value.TryGetDouble(out dbl)) return (long)dbl;
                return fallback;
            }
            if (value.ValueKind == JsonValueKind.String)
            {
                long number;
                if (long.TryParse(value.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out number)) return number;
            }
            return fallback;
        }

        /// <summary>
        /// Progressive MP4 first: 360p (itag 18) is the default because it is
        /// light on old machines and decodes in hardware. 720p (itag 22) is
        /// the next choice, then the muxed stream closest to 720p. WebM is
        /// only used when no MP4 muxed stream exists at all.
        /// </summary>
        public static MuxedStreamInfo PickBestMuxed(IReadOnlyList<MuxedStreamInfo> streams)
        {
            if (streams == null || streams.Count == 0) throw new NoPlayableStreamException();
            var mp4 = streams.Where(stream => stream.Container == Container.Mp4).ToList();
            var pool = mp4.Count > 0 ? mp4 : streams.ToList();
            return pool
                .OrderBy(stream => QualityRank(stream.VideoQuality.MaxHeight))
                .ThenBy(stream => Math.Abs(stream.VideoQuality.MaxHeight - 720))
                .ThenBy(stream => stream.VideoQuality.MaxHeight)
                .First();
        }

        private static int QualityRank(int height)
        {
            if (height == 360) return 0;
            if (height == 720) return 1;
            return 2;
        }

        public async Task DownloadAsync(ResolvedVideo video, string temporaryPath, IProgress<double> progress, CancellationToken cancellationToken)
        {
            if (video == null || video.StreamInfo == null)
            {
                throw new InvalidOperationException("This video has no single-file stream to download.");
            }
            await _client.Videos.Streams
                .DownloadAsync(video.StreamInfo, temporaryPath, progress, cancellationToken)
                .ConfigureAwait(false);
        }

        public static PlaybackErrorKind ClassifyError(Exception exception)
        {
            if (exception == null) return PlaybackErrorKind.Generic;
            var chain = Flatten(exception).ToList();
            var messages = string.Join(" ", chain.Select(item => item.Message ?? ""));

            if (chain.Any(item => item is VideoRequiresPurchaseException)) return PlaybackErrorKind.Purchase;
            if (chain.Any(item => item is NoPlayableStreamException)) return PlaybackErrorKind.NoStream;
            if (chain.Any(item => item is VideoUnavailableException)) return PlaybackErrorKind.Unavailable;
            if (IsBotCheck(messages)) return PlaybackErrorKind.Blocked;
            if (chain.Any(item => item is VideoUnplayableException)) return PlaybackErrorKind.Unplayable;
            if (chain.Any(item => item is RequestLimitExceededException)) return PlaybackErrorKind.Blocked;
            if (chain.Any(item => item is HttpRequestException || item is WebException || item is SocketException))
            {
                return PlaybackErrorKind.Network;
            }
            if (chain.Any(item => item is YoutubeExplodeException))
            {
                if (messages.IndexOf("sign in", StringComparison.OrdinalIgnoreCase) >= 0
                    || messages.IndexOf("confirm", StringComparison.OrdinalIgnoreCase) >= 0
                    || messages.IndexOf("not a bot", StringComparison.OrdinalIgnoreCase) >= 0
                    || messages.IndexOf("429", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return PlaybackErrorKind.Blocked;
                }
                return PlaybackErrorKind.Generic;
            }
            return PlaybackErrorKind.Generic;
        }

        private static bool IsBotCheck(string message)
        {
            return message.IndexOf("not a bot", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("sign in to confirm", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("confirm you", StringComparison.OrdinalIgnoreCase) >= 0
                || message.IndexOf("login required", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static IEnumerable<Exception> Flatten(Exception exception)
        {
            yield return exception;
            var aggregate = exception as AggregateException;
            if (aggregate != null)
            {
                foreach (var inner in aggregate.InnerExceptions.SelectMany(Flatten)) yield return inner;
                yield break;
            }
            var current = exception.InnerException;
            while (current != null)
            {
                yield return current;
                current = current.InnerException;
            }
        }

        private static SearchResultItem ToSearchItem(VideoSearchResult video)
        {
            return new SearchResultItem
            {
                Id = video.Id.Value,
                Title = video.Title,
                Channel = video.Author.ChannelTitle,
                Duration = video.Duration,
            };
        }

        public void Dispose()
        {
            _http.Dispose();
            _client.Dispose();
        }
    }
}
