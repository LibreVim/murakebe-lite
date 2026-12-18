using System;
using System.IO;
using System.Text;
using YoutubeExplode.Videos.Streams;

namespace Murakebe.Lite.Core
{
    public sealed class SearchResultItem
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Channel { get; set; }
        public TimeSpan? Duration { get; set; }

        public string DurationText
        {
            get { return VideoFormat.Duration(Duration); }
        }

        public override string ToString()
        {
            return Title;
        }
    }

    public sealed class ResolvedVideo
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Author { get; set; }
        public TimeSpan Duration { get; set; }
        public string StreamUrl { get; set; }
        public string AudioStreamUrl { get; set; }
        public string QualityLabel { get; set; }
        public string ContainerName { get; set; }
        public long? SizeBytes { get; set; }
        public MuxedStreamInfo StreamInfo { get; set; }

        /// <summary>
        /// True when YouTube offered a single muxed file (audio + video in one
        /// URL). Adaptive-only videos play through LibVLC but cannot be saved
        /// as one file without a muxer, so the download button stays off.
        /// </summary>
        public bool CanDownload
        {
            get { return StreamInfo != null; }
        }

        public string DownloadLabel
        {
            get
            {
                var quality = string.IsNullOrEmpty(QualityLabel) ? "360p" : QualityLabel;
                return Loc.Format("download", "MP4 " + quality);
            }
        }
    }

    public enum PlaybackErrorKind
    {
        None,
        Unavailable,
        Purchase,
        Unplayable,
        Blocked,
        Network,
        NoStream,
        Generic,
    }

    public sealed class HistoryEntry
    {
        public string VideoId { get; set; }
        public string Title { get; set; }
        public string Channel { get; set; }
        public double DurationSeconds { get; set; }
        public double PositionSeconds { get; set; }
        public DateTime WatchedUtc { get; set; }

        public bool CanResume
        {
            get
            {
                return PositionSeconds >= 5
                    && DurationSeconds > 0
                    && PositionSeconds < DurationSeconds - 10;
            }
        }

        public string ProgressText
        {
            get
            {
                var position = TimeSpan.FromSeconds(Math.Max(0, PositionSeconds));
                var duration = TimeSpan.FromSeconds(Math.Max(0, DurationSeconds));
                if (duration.TotalSeconds <= 0) return VideoFormat.Duration(position);
                return VideoFormat.Duration(position) + " / " + VideoFormat.Duration(duration);
            }
        }
    }

    public static class VideoFormat
    {
        public static string Duration(TimeSpan? value)
        {
            if (!value.HasValue || value.Value < TimeSpan.Zero) return Loc.T("noDuration");
            var span = value.Value;
            if (span.TotalHours >= 1) return string.Format("{0}:{1:00}:{2:00}", (int)span.TotalHours, span.Minutes, span.Seconds);
            return string.Format("{0:00}:{1:00}", (int)span.TotalMinutes, span.Seconds);
        }

        public static string Duration(TimeSpan value)
        {
            return Duration((TimeSpan?)value);
        }

        public static string Duration(double seconds)
        {
            if (double.IsNaN(seconds) || double.IsInfinity(seconds) || seconds < 0) seconds = 0;
            return Duration(TimeSpan.FromSeconds(seconds));
        }

        public static string Size(long? bytes)
        {
            if (!bytes.HasValue || bytes.Value <= 0) return "";
            var value = bytes.Value;
            if (value >= 1024L * 1024L * 1024L) return string.Format("{0:0.0} GB", value / (1024.0 * 1024.0 * 1024.0));
            if (value >= 1024L * 1024L) return string.Format("{0:0.0} MB", value / (1024.0 * 1024.0));
            return string.Format("{0:0} KB", value / 1024.0);
        }

        public static string SafeFileName(string title, string videoId)
        {
            var source = string.IsNullOrWhiteSpace(title) ? "video" : title.Trim();
            var invalid = Path.GetInvalidFileNameChars();
            var builder = new StringBuilder(source.Length);
            foreach (var ch in source)
            {
                if (Array.IndexOf(invalid, ch) >= 0 || char.IsControl(ch)) builder.Append(' ');
                else builder.Append(ch);
            }
            var cleaned = builder.ToString();
            while (cleaned.Contains("  ")) cleaned = cleaned.Replace("  ", " ");
            cleaned = cleaned.Trim().TrimEnd('.');
            if (cleaned.Length > 110) cleaned = cleaned.Substring(0, 110).TrimEnd('.', ' ');
            if (cleaned.Length == 0) cleaned = "video";
            return cleaned + " [" + videoId + "].mp4";
        }

        public static string UniquePath(string folder, string fileName)
        {
            var path = Path.Combine(folder, fileName);
            if (!File.Exists(path)) return path;
            var stem = Path.GetFileNameWithoutExtension(fileName);
            var extension = Path.GetExtension(fileName);
            for (var index = 2; index < 1000; index++)
            {
                var candidate = Path.Combine(folder, stem + " (" + index + ")" + extension);
                if (!File.Exists(candidate)) return candidate;
            }
            return Path.Combine(folder, stem + " (" + Guid.NewGuid().ToString("N").Substring(0, 6) + ")" + extension);
        }
    }
}
