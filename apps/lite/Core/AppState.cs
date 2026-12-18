using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

namespace Murakebe.Lite.Core
{
    /// <summary>
    /// Everything Murakebe Lite remembers lives in %APPDATA%\MurakebeLite as
    /// plain key=value settings and a tab-separated history file. No database,
    /// no registry keys, no account.
    /// </summary>
    public sealed class AppState
    {
        public const string AppVersion = "0.1.0";
        private const int MaxHistoryEntries = 200;

        private readonly object _gate = new object();
        private string _language;
        private bool _telemetryEnabled;
        private string _installId;
        private string _lastPingDay;
        private string _downloadFolder;
        private int _volume;
        private readonly List<HistoryEntry> _history = new List<HistoryEntry>();

        public string DataDirectory { get; private set; }
        public IReadOnlyList<HistoryEntry> History
        {
            get { lock (_gate) return _history.ToList(); }
        }

        public string Language
        {
            get { lock (_gate) return _language; }
            set { lock (_gate) { if (value == "tr" || value == "en") _language = value; } }
        }

        public bool TelemetryEnabled
        {
            get { lock (_gate) return _telemetryEnabled; }
            set { lock (_gate) _telemetryEnabled = value; }
        }

        public string InstallId
        {
            get { lock (_gate) return _installId; }
        }

        public string LastPingDayUtc
        {
            get { lock (_gate) return _lastPingDay; }
        }

        public string DownloadFolder
        {
            get { lock (_gate) return _downloadFolder; }
            set { lock (_gate) _downloadFolder = value ?? ""; }
        }

        public int Volume
        {
            get { lock (_gate) return _volume; }
            set { lock (_gate) _volume = Math.Max(0, Math.Min(100, value)); }
        }

        public static AppState Load()
        {
            var state = new AppState();
            state.DataDirectory = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "MurakebeLite");
            try
            {
                Directory.CreateDirectory(state.DataDirectory);
            }
            catch
            {
                // A read-only profile still gets a usable in-memory session.
            }

            var systemLanguage = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            state._language = systemLanguage == "tr" ? "tr" : "en";
            state._telemetryEnabled = true;
            state._installId = Guid.NewGuid().ToString("D");
            state._lastPingDay = "";
            state._downloadFolder = DefaultDownloadFolder();
            state._volume = 80;

            state.LoadSettings();
            if (string.IsNullOrEmpty(state._installId) || state._installId.Length < 16)
            {
                state._installId = Guid.NewGuid().ToString("D");
            }
            state.LoadHistory();
            return state;
        }

        public void Save()
        {
            lock (_gate)
            {
                SaveSettingsLocked();
            }
        }

        public void SaveSettings()
        {
            lock (_gate)
            {
                SaveSettingsLocked();
            }
        }

        public HistoryEntry FindHistory(string videoId)
        {
            lock (_gate)
            {
                return _history.FirstOrDefault(entry => string.Equals(entry.VideoId, videoId, StringComparison.Ordinal));
            }
        }

        public void RecordWatch(string videoId, string title, string channel, double durationSeconds, double positionSeconds, bool watched)
        {
            if (string.IsNullOrEmpty(videoId)) return;
            lock (_gate)
            {
                var entry = _history.FirstOrDefault(item => string.Equals(item.VideoId, videoId, StringComparison.Ordinal));
                if (entry == null)
                {
                    entry = new HistoryEntry { VideoId = videoId };
                    _history.Add(entry);
                }
                if (!string.IsNullOrEmpty(title)) entry.Title = title;
                if (!string.IsNullOrEmpty(channel)) entry.Channel = channel;
                if (durationSeconds > 0) entry.DurationSeconds = durationSeconds;
                if (positionSeconds >= 0) entry.PositionSeconds = positionSeconds;
                entry.WatchedUtc = watched ? DateTime.UtcNow : entry.WatchedUtc;
                if (entry.WatchedUtc == default(DateTime)) entry.WatchedUtc = DateTime.UtcNow;

                _history.Sort((left, right) => right.WatchedUtc.CompareTo(left.WatchedUtc));
                if (_history.Count > MaxHistoryEntries) _history.RemoveRange(MaxHistoryEntries, _history.Count - MaxHistoryEntries);
                SaveHistoryLocked();
            }
        }

        public void MarkWatched(string videoId)
        {
            lock (_gate)
            {
                var entry = _history.FirstOrDefault(item => string.Equals(item.VideoId, videoId, StringComparison.Ordinal));
                if (entry == null) return;
                entry.WatchedUtc = DateTime.UtcNow;
                _history.Sort((left, right) => right.WatchedUtc.CompareTo(left.WatchedUtc));
                SaveHistoryLocked();
            }
        }

        public void RemoveHistory(string videoId)
        {
            lock (_gate)
            {
                _history.RemoveAll(item => string.Equals(item.VideoId, videoId, StringComparison.Ordinal));
                SaveHistoryLocked();
            }
        }

        public void ClearHistory()
        {
            lock (_gate)
            {
                _history.Clear();
                SaveHistoryLocked();
            }
        }

        public void MarkTelemetryPinged(string utcDay)
        {
            lock (_gate)
            {
                _lastPingDay = utcDay ?? "";
                SaveSettingsLocked();
            }
        }

        private string SettingsPath { get { return Path.Combine(DataDirectory, "settings.txt"); } }
        private string HistoryPath { get { return Path.Combine(DataDirectory, "history.tsv"); } }

        private static string DefaultDownloadFolder()
        {
            try
            {
                var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                var downloads = Path.Combine(profile, "Downloads");
                if (Directory.Exists(downloads)) return downloads;
                var videos = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
                if (!string.IsNullOrEmpty(videos)) return videos;
                return profile;
            }
            catch
            {
                return Environment.CurrentDirectory;
            }
        }

        private void LoadSettings()
        {
            try
            {
                if (!File.Exists(SettingsPath)) return;
                foreach (var rawLine in File.ReadAllLines(SettingsPath, Encoding.UTF8))
                {
                    var line = rawLine.Trim();
                    if (line.Length == 0 || line.StartsWith("#", StringComparison.Ordinal)) continue;
                    var split = line.IndexOf('=');
                    if (split <= 0) continue;
                    var key = line.Substring(0, split).Trim();
                    var value = line.Substring(split + 1).Trim();
                    switch (key)
                    {
                        case "language":
                            if (value == "tr" || value == "en") _language = value;
                            break;
                        case "telemetryEnabled":
                            _telemetryEnabled = !string.Equals(value, "false", StringComparison.OrdinalIgnoreCase);
                            break;
                        case "installId":
                            _installId = value;
                            break;
                        case "lastPingDay":
                            _lastPingDay = value;
                            break;
                        case "downloadFolder":
                            if (value.Length > 0) _downloadFolder = value;
                            break;
                        case "volume":
                            int volume;
                            if (int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out volume))
                            {
                                _volume = Math.Max(0, Math.Min(100, volume));
                            }
                            break;
                    }
                }
            }
            catch
            {
                // Fall back to defaults; a broken settings file must not stop the app.
            }
        }

        private void SaveSettingsLocked()
        {
            try
            {
                Directory.CreateDirectory(DataDirectory);
                var lines = new[]
                {
                    "# Murakebe Lite settings. Delete this folder to reset everything.",
                    "language=" + _language,
                    "telemetryEnabled=" + (_telemetryEnabled ? "true" : "false"),
                    "installId=" + _installId,
                    "lastPingDay=" + _lastPingDay,
                    "downloadFolder=" + _downloadFolder,
                    "volume=" + _volume.ToString(CultureInfo.InvariantCulture),
                };
                WriteAtomic(SettingsPath, lines);
            }
            catch
            {
                // Keep running even when %APPDATA% is not writable.
            }
        }

        private void LoadHistory()
        {
            try
            {
                if (!File.Exists(HistoryPath)) return;
                var loaded = new List<HistoryEntry>();
                foreach (var rawLine in File.ReadAllLines(HistoryPath, Encoding.UTF8))
                {
                    if (string.IsNullOrWhiteSpace(rawLine)) continue;
                    var parts = rawLine.Split('\t');
                    if (parts.Length < 6) continue;
                    double duration;
                    double position;
                    long ticks;
                    if (!double.TryParse(parts[3], NumberStyles.Float, CultureInfo.InvariantCulture, out duration)) continue;
                    if (!double.TryParse(parts[4], NumberStyles.Float, CultureInfo.InvariantCulture, out position)) continue;
                    if (!long.TryParse(parts[5], NumberStyles.Integer, CultureInfo.InvariantCulture, out ticks)) continue;
                    if (parts[0].Length == 0) continue;
                    if (ticks < DateTime.MinValue.Ticks || ticks > DateTime.MaxValue.Ticks) continue;
                    loaded.Add(new HistoryEntry
                    {
                        VideoId = parts[0],
                        Title = DecodeField(parts[1]),
                        Channel = DecodeField(parts[2]),
                        DurationSeconds = Math.Max(0, duration),
                        PositionSeconds = Math.Max(0, position),
                        WatchedUtc = new DateTime(ticks, DateTimeKind.Utc),
                    });
                }
                loaded.Sort((left, right) => right.WatchedUtc.CompareTo(left.WatchedUtc));
                _history.Clear();
                _history.AddRange(loaded.Take(MaxHistoryEntries));
            }
            catch
            {
                _history.Clear();
            }
        }

        private void SaveHistoryLocked()
        {
            try
            {
                Directory.CreateDirectory(DataDirectory);
                var lines = new List<string>(_history.Count);
                foreach (var entry in _history)
                {
                    lines.Add(string.Join("\t", new[]
                    {
                        entry.VideoId,
                        EncodeField(entry.Title),
                        EncodeField(entry.Channel),
                        entry.DurationSeconds.ToString("0.###", CultureInfo.InvariantCulture),
                        entry.PositionSeconds.ToString("0.###", CultureInfo.InvariantCulture),
                        entry.WatchedUtc.Ticks.ToString(CultureInfo.InvariantCulture),
                    }));
                }
                WriteAtomic(HistoryPath, lines);
            }
            catch
            {
                // History is a convenience, not a requirement.
            }
        }

        private static string EncodeField(string value)
        {
            return Convert.ToBase64String(Encoding.UTF8.GetBytes(value ?? ""));
        }

        private static string DecodeField(string value)
        {
            try
            {
                return Encoding.UTF8.GetString(Convert.FromBase64String(value ?? ""));
            }
            catch
            {
                return "";
            }
        }

        private static void WriteAtomic(string path, IEnumerable<string> lines)
        {
            var temp = path + ".tmp";
            File.WriteAllLines(temp, lines, new UTF8Encoding(false));
            if (File.Exists(path)) File.Delete(path);
            File.Move(temp, path);
        }
    }
}
