using System;
using System.ComponentModel;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using LibVLCSharp.Shared;
using LibVLCSharp.WinForms;
using Murakebe.Lite.Core;

namespace Murakebe.Lite.UI
{
    public sealed partial class MainForm
    {
        private const string BrowserUserAgent = YouTubeService.MediaUserAgent;

        // Watch view controls
        private Panel _watchView;
        private FlatButton _watchBackButton;
        private Label _watchTitleLabel;
        private Label _watchMetaLabel;
        private Panel _videoHost;
        private VideoView _videoView;
        private Panel _overlayPanel;
        private Label _overlayLabel;
        private FlatButton _overlayActionButton;
        private RoundMediaButton _playPauseButton;
        private Label _currentTimeLabel;
        private Label _durationLabel;
        private FlatSlider _seekSlider;
        private FlatSlider _volumeSlider;
        private FlatButton _downloadButton;
        private FlatButton _watchOpenButton;
        private FlatProgressBar _downloadProgressBar;
        private Label _downloadProgressLabel;
        private FlatButton _downloadCancelButton;
        private Label _watchNoteLabel;

        // Watch state
        private ViewKind _watchReturnView = ViewKind.Search;
        private string _watchVideoId;
        private ResolvedVideo _resolved;
        private CancellationTokenSource _watchCts;
        private int _watchVersion;
        private PlaybackErrorKind _errorKind = PlaybackErrorKind.None;
        private string _overlayMessageKey;
        private string _watchNoteKey = "safeLinkNote";
        private string _watchNoteArg;
        private bool _firstFrameShown;
        private bool _ended;
        private bool _resumeApplied;
        private double _pendingResumeSeconds;
        private double _durationSeconds;
        private double _lastSavedPositionSeconds = -1;
        private long _lastSaveTick;

        // LibVLC
        private bool _libVlcTried;
        private LibVLC _libVlc;
        private MediaPlayer _mediaPlayer;
        private Media _currentMedia;
        private System.Windows.Forms.Timer _uiTimer;
        private volatile bool _playerErrorFlag;
        private int _thumbnailVersion;
        private CancellationTokenSource _thumbnailCts;

        // Download
        private bool _downloadInProgress;
        private int _downloadPercent;
        private int _downloadJobId;
        private CancellationTokenSource _downloadCts;

        // ------------------------------------------------------------------
        // Layout construction
        // ------------------------------------------------------------------

        private void BuildWatchView()
        {
            _watchView = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg, Visible = false };
            _watchView.Resize += (sender, e) => LayoutWatchView();

            _watchBackButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.Bg };
            _watchBackButton.Click += (sender, e) =>
            {
                var returnView = _watchReturnView;
                CloseWatchSession();
                ShowView(returnView);
            };

            _watchTitleLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Fg,
                Font = Theme.Ui(11.5f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };
            _watchMetaLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };

            _videoHost = new Panel { BackColor = Theme.BgDeep };
            _videoHost.Paint += (sender, e) =>
            {
                using (var pen = new Pen(Theme.Line))
                {
                    e.Graphics.DrawRectangle(pen, 0, 0, _videoHost.Width - 1, _videoHost.Height - 1);
                }
            };

            _videoView = new VideoView { Dock = DockStyle.Fill, BackColor = Color.Black };
            ((ISupportInitialize)_videoView).BeginInit();
            _videoView.Dock = DockStyle.Fill;
            _videoView.BackColor = Color.Black;
            ((ISupportInitialize)_videoView).EndInit();

            _overlayPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.BgDeep,
                BackgroundImageLayout = ImageLayout.Zoom,
            };
            _overlayPanel.Resize += (sender, e) => LayoutOverlay();
            // The poster sits behind a translucent scrim so the status text
            // stays readable while the thumbnail is still showing.
            _overlayPanel.Paint += (sender, e) =>
            {
                if (_overlayPanel.BackgroundImage == null) return;
                using (var brush = new SolidBrush(Color.FromArgb(130, 0, 0, 0)))
                {
                    e.Graphics.FillRectangle(brush, _overlayPanel.ClientRectangle);
                }
            };
            _overlayLabel = new Label
            {
                AutoSize = false,
                BackColor = Color.Transparent,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(11.5f),
                TextAlign = ContentAlignment.MiddleCenter,
                UseMnemonic = false,
            };
            _overlayActionButton = new FlatButton
            {
                Kind = ButtonKind.Primary,
                BackColor = Theme.BgDeep,
                Visible = false,
            };
            _overlayActionButton.Click += (sender, e) => OverlayAction_Click();
            _overlayPanel.Controls.Add(_overlayLabel);
            _overlayPanel.Controls.Add(_overlayActionButton);

            _videoHost.Controls.Add(_videoView);
            _videoHost.Controls.Add(_overlayPanel);
            _overlayPanel.BringToFront();

            _playPauseButton = new RoundMediaButton { BackColor = Theme.Bg, Enabled = false };
            _playPauseButton.Click += (sender, e) => PlayPause_Click();

            _currentTimeLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleCenter,
                Text = "00:00",
                UseMnemonic = false,
            };
            _durationLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleCenter,
                Text = "--:--",
                UseMnemonic = false,
            };
            _seekSlider = new FlatSlider { BackColor = Theme.Bg, Enabled = false };
            _seekSlider.Minimum = 0;
            _seekSlider.Maximum = 0;
            _seekSlider.ValueChanged += (sender, e) =>
            {
                if (_seekSlider.IsDragging) _currentTimeLabel.Text = VideoFormat.Duration(_seekSlider.Value);
            };
            _seekSlider.UserSeek += (sender, e) => SeekSlider_UserSeek();
            _volumeSlider = new FlatSlider { BackColor = Theme.Bg };
            _volumeSlider.Minimum = 0;
            _volumeSlider.Maximum = 100;
            _volumeSlider.SetValueSilent(_state.Volume);
            _volumeSlider.ValueChanged += (sender, e) => VolumeSlider_ValueChanged();

            _downloadButton = new FlatButton { Kind = ButtonKind.Primary, BackColor = Theme.Bg, Enabled = false };
            _downloadButton.Click += (sender, e) => DownloadButton_Click();
            _watchOpenButton = new FlatButton { Kind = ButtonKind.Secondary, BackColor = Theme.Bg };
            _watchOpenButton.Click += (sender, e) => OpenOnYouTube_Click();
            _downloadProgressBar = new FlatProgressBar { BackColor = Theme.Bg, Visible = false, BarColor = Theme.Turquoise };
            _downloadProgressLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
                Visible = false,
            };
            _downloadCancelButton = new FlatButton { Kind = ButtonKind.Secondary, BackColor = Theme.Bg, Visible = false };
            _downloadCancelButton.Click += (sender, e) => CancelDownloadRequested();
            _watchNoteLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Faint,
                Font = Theme.Ui(8.5f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };

            _watchView.Controls.Add(_watchBackButton);
            _watchView.Controls.Add(_watchTitleLabel);
            _watchView.Controls.Add(_watchMetaLabel);
            _watchView.Controls.Add(_videoHost);
            _watchView.Controls.Add(_playPauseButton);
            _watchView.Controls.Add(_currentTimeLabel);
            _watchView.Controls.Add(_seekSlider);
            _watchView.Controls.Add(_durationLabel);
            _watchView.Controls.Add(_volumeSlider);
            _watchView.Controls.Add(_downloadButton);
            _watchView.Controls.Add(_watchOpenButton);
            _watchView.Controls.Add(_downloadProgressBar);
            _watchView.Controls.Add(_downloadProgressLabel);
            _watchView.Controls.Add(_downloadCancelButton);
            _watchView.Controls.Add(_watchNoteLabel);
        }

        private void LayoutWatchView()
        {
            if (_watchView == null) return;
            var width = _watchView.ClientSize.Width;
            var height = _watchView.ClientSize.Height;
            if (width <= 0 || height <= 0) return;

            const int pad = 18;
            _watchBackButton.Bounds = new Rectangle(pad, 16, 78, 30);
            _watchTitleLabel.Bounds = new Rectangle(pad + 90, 9, Math.Max(100, width - pad * 2 - 90), 28);
            _watchMetaLabel.Bounds = new Rectangle(pad + 91, 35, Math.Max(100, width - pad * 2 - 91), 20);

            var actionTop = height - 88;
            var controlsTop = actionTop - 46;
            var regionTop = 64;
            var regionBottom = controlsTop - 6;
            var availableWidth = width - pad * 2;
            var availableHeight = Math.Max(100, regionBottom - regionTop);

            var videoHeight = (double)availableHeight;
            var videoWidth = videoHeight * 16.0 / 9.0;
            if (videoWidth > availableWidth)
            {
                videoWidth = availableWidth;
                videoHeight = videoWidth * 9.0 / 16.0;
            }
            var stageWidth = Math.Max(160, (int)Math.Round(videoWidth));
            var stageHeight = Math.Max(90, (int)Math.Round(videoHeight));
            var stageX = pad + Math.Max(0, (availableWidth - stageWidth) / 2);
            var stageY = regionTop + Math.Max(0, (availableHeight - stageHeight) / 2);
            _videoHost.Bounds = new Rectangle(stageX, stageY, stageWidth, stageHeight);

            var left = pad;
            _playPauseButton.Bounds = new Rectangle(left, controlsTop + 1, 40, 40);
            _currentTimeLabel.Bounds = new Rectangle(left + 52, controlsTop + 8, 46, 26);

            const int volumeWidth = 86;
            var volumeX = width - pad - volumeWidth;
            _volumeSlider.Bounds = new Rectangle(volumeX, controlsTop + 9, volumeWidth, 24);
            var durationX = volumeX - 10 - 46;
            _durationLabel.Bounds = new Rectangle(durationX, controlsTop + 8, 46, 26);
            var seekX = left + 52 + 46 + 6;
            var seekWidth = Math.Max(80, durationX - 8 - seekX);
            _seekSlider.Bounds = new Rectangle(seekX, controlsTop + 8, seekWidth, 26);

            _downloadButton.Bounds = new Rectangle(pad, actionTop + 6, 196, 36);
            _watchOpenButton.Bounds = new Rectangle(pad + 204, actionTop + 6, 156, 36);

            var progressX = pad + 204 + 156 + 14;
            var progressWidth = Math.Max(100, Math.Min(200, width - progressX - pad - 76 - 104 - 20));
            _downloadProgressBar.Bounds = new Rectangle(progressX, actionTop + 21, progressWidth, 6);
            _downloadProgressLabel.Bounds = new Rectangle(progressX + progressWidth + 8, actionTop + 12, 104, 24);
            _downloadCancelButton.Bounds = new Rectangle(progressX + progressWidth + 8 + 104 + 4, actionTop + 7, 72, 34);
            _watchNoteLabel.Bounds = new Rectangle(pad, actionTop + 52, Math.Max(100, width - pad * 2), 24);

            LayoutOverlay();
        }

        private void LayoutOverlay()
        {
            if (_overlayPanel == null || _overlayLabel == null || _overlayActionButton == null) return;
            var width = _overlayPanel.ClientSize.Width;
            var height = _overlayPanel.ClientSize.Height;
            if (width <= 0 || height <= 0) return;
            const int buttonWidth = 136;
            const int buttonHeight = 34;
            if (_overlayActionButton.Visible)
            {
                var centerY = height / 2;
                _overlayLabel.Bounds = new Rectangle(24, Math.Max(8, centerY - 62), Math.Max(40, width - 48), 54);
                _overlayActionButton.Bounds = new Rectangle((width - buttonWidth) / 2, centerY - 2, buttonWidth, buttonHeight);
            }
            else
            {
                _overlayLabel.Bounds = new Rectangle(24, 16, Math.Max(40, width - 48), Math.Max(40, height - 32));
            }
        }

        // ------------------------------------------------------------------
        // Opening a video
        // ------------------------------------------------------------------

        private void OpenWatch(string videoId, string title, string channel, TimeSpan? duration, ViewKind returnView)
        {
            if (string.IsNullOrEmpty(videoId)) return;
            CloseWatchSession();

            _watchReturnView = returnView;
            _watchVideoId = videoId;
            _resolved = null;
            _errorKind = PlaybackErrorKind.None;
            _firstFrameShown = false;
            _ended = false;
            _resumeApplied = false;
            _durationSeconds = 0;
            _lastSaveTick = 0;
            _pendingResumeSeconds = 0;

            var history = _state.FindHistory(videoId);
            if (history != null && history.CanResume) _pendingResumeSeconds = Math.Max(0, history.PositionSeconds);
            _lastSavedPositionSeconds = _pendingResumeSeconds;

            _watchTitleLabel.Text = string.IsNullOrEmpty(title) ? Loc.T("loadingVideo") : title;
            _watchMetaLabel.Text = BuildMeta(channel, duration, null);
            _watchNoteKey = "safeLinkNote";
            _watchNoteArg = null;
            UpdateWatchNote();

            _downloadInProgress = false;
            _downloadPercent = 0;
            _downloadProgressBar.Value = 0;
            _downloadProgressBar.Visible = false;
            _downloadProgressLabel.Visible = false;
            _downloadCancelButton.Visible = false;
            _downloadButton.Enabled = false;
            _downloadButton.Text = Loc.Format("download", "MP4");
            _watchOpenButton.Enabled = true;
            _playPauseButton.Enabled = false;
            _playPauseButton.IsPlaying = false;
            _seekSlider.Maximum = 0;
            _seekSlider.SetValueSilent(0);
            _seekSlider.Enabled = false;
            _currentTimeLabel.Text = "00:00";
            _durationLabel.Text = Loc.T("noDuration");

            ShowOverlayKey("loadingVideo", null, false);
            ShowView(ViewKind.Watch);
            StartThumbnailLoad(videoId);

            _watchCts = new CancellationTokenSource();
            var version = ++_watchVersion;
            var token = _watchCts.Token;
            var loadTask = LoadAndPlayAsync(version, videoId, token);
            ObserveTask(loadTask);
        }

        // ------------------------------------------------------------------
        // Thumbnail poster
        // ------------------------------------------------------------------

        private void StartThumbnailLoad(string videoId)
        {
            if (_overlayPanel == null) return;
            _thumbnailVersion++;
            if (_thumbnailCts != null)
            {
                try { _thumbnailCts.Cancel(); } catch { }
                try { _thumbnailCts.Dispose(); } catch { }
            }
            _thumbnailCts = new CancellationTokenSource();
            var version = _thumbnailVersion;
            var token = _thumbnailCts.Token;
            SetPoster(null);
            ObserveTask(LoadThumbnailAsync(videoId, version, token));
        }

        private async Task LoadThumbnailAsync(string videoId, int version, CancellationToken token)
        {
            byte[] bytes;
            try
            {
                bytes = await _youtube.GetThumbnailAsync(videoId, token).ConfigureAwait(false);
            }
            catch
            {
                return;
            }
            if (bytes == null || bytes.Length == 0) return;
            if (version != _thumbnailVersion || token.IsCancellationRequested) return;

            Bitmap bitmap;
            try
            {
                using (var stream = new MemoryStream(bytes))
                using (var image = Image.FromStream(stream))
                {
                    bitmap = new Bitmap(image);
                }
            }
            catch
            {
                return;
            }

            try
            {
                BeginInvoke((Action)(() =>
                {
                    if (version != _thumbnailVersion || IsDisposed)
                    {
                        bitmap.Dispose();
                        return;
                    }
                    SetPoster(bitmap);
                }));
            }
            catch
            {
                bitmap.Dispose();
            }
        }

        private void SetPoster(Bitmap image)
        {
            if (_overlayPanel == null)
            {
                if (image != null) image.Dispose();
                return;
            }
            var previous = _overlayPanel.BackgroundImage;
            _overlayPanel.BackgroundImage = image;
            if (previous != null && !ReferenceEquals(previous, image)) previous.Dispose();
            _overlayPanel.Invalidate();
        }

        private static void ObserveTask(Task task)        {
            if (task == null) return;
            task.ContinueWith(
                completed =>
                {
                    var ignored = completed.Exception;
                },
                CancellationToken.None,
                TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
                TaskScheduler.Default);
        }

        private async Task LoadAndPlayAsync(int version, string videoId, CancellationToken token)
        {
            try
            {
                ResolvedVideo resolved;
                using (var resolveCts = CancellationTokenSource.CreateLinkedTokenSource(token))
                {
                    resolveCts.CancelAfter(TimeSpan.FromSeconds(30));
                    resolved = await _youtube.ResolveAsync(videoId, resolveCts.Token);
                }
                if (version != _watchVersion || token.IsCancellationRequested) return;
                if (!_watchView.Visible && _currentView != ViewKind.Watch) return;

                _resolved = resolved;
                _durationSeconds = resolved.Duration.TotalSeconds;
                _watchTitleLabel.Text = resolved.Title;
                _watchMetaLabel.Text = BuildMeta(resolved.Author, resolved.Duration, resolved);
                _downloadButton.Text = resolved.DownloadLabel;
                _downloadButton.Enabled = resolved.CanDownload;
                _watchNoteKey = resolved.CanDownload ? "safeLinkNote" : "downloadUnavailable";
                _watchNoteArg = null;
                UpdateWatchNote();

                // Opening a video is the moment it enters local watch history.
                _state.RecordWatch(
                    resolved.Id,
                    resolved.Title,
                    resolved.Author,
                    _durationSeconds,
                    _pendingResumeSeconds,
                    true);
                _lastSavedPositionSeconds = _pendingResumeSeconds;

                if (!EnsurePlayer())
                {
                    ShowOverlayKey("playerInitFailed", null, false);
                    return;
                }

                PlayResolved(resolved, _pendingResumeSeconds);
            }
            catch (OperationCanceledException)
            {
                if (version != _watchVersion) return;
                if (token.IsCancellationRequested) return;
                // The 30 second resolve cap, not navigation.
                _firstFrameShown = false;
                ShowOverlayError(PlaybackErrorKind.Network);
                UpdateTransportForStoppedState();
            }
            catch (Exception exception)
            {
                if (version != _watchVersion) return;
                var kind = YouTubeService.ClassifyError(exception);
                _firstFrameShown = false;
                ShowOverlayError(kind);
                UpdateTransportForStoppedState();
            }
        }

        private static string BuildMeta(string channel, TimeSpan? duration, ResolvedVideo resolved)
        {
            var parts = new System.Collections.Generic.List<string>();
            if (!string.IsNullOrWhiteSpace(channel)) parts.Add(channel.Trim());
            if (resolved != null)
            {
                if (resolved.Duration.TotalSeconds > 0) parts.Add(VideoFormat.Duration(resolved.Duration));
                var quality = resolved.QualityLabel ?? "";
                var size = VideoFormat.Size(resolved.SizeBytes);
                var stream = string.IsNullOrEmpty(size) ? "MP4 " + quality : "MP4 " + quality + " · " + size;
                parts.Add(stream.Trim());
            }
            else if (duration.HasValue && duration.Value.TotalSeconds > 0)
            {
                parts.Add(VideoFormat.Duration(duration.Value));
            }
            return string.Join("  ·  ", parts);
        }

        // ------------------------------------------------------------------
        // LibVLC playback
        // ------------------------------------------------------------------

        private bool EnsurePlayer()
        {
            if (_mediaPlayer != null) return true;
            if (_libVlcTried) return false;
            _libVlcTried = true;
            try
            {
                var arch = Environment.Is64BitProcess ? "win-x64" : "win-x86";
                var libDirectory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "libvlc", arch);
                if (Directory.Exists(libDirectory) && File.Exists(Path.Combine(libDirectory, "libvlc.dll")))
                {
                    LibVLCSharp.Shared.Core.Initialize(libDirectory);
                }
                else
                {
                    LibVLCSharp.Shared.Core.Initialize();
                }

                _libVlc = new LibVLC("--no-video-title-show");
                try
                {
                    _libVlc.SetUserAgent("MurakebeLite/" + AppState.AppVersion, BrowserUserAgent);
                }
                catch
                {
                    // Not fatal; the stream option carries the user agent as well.
                }

                _mediaPlayer = new MediaPlayer(_libVlc);
                _mediaPlayer.Volume = Math.Max(0, Math.Min(100, _volumeSlider.Value));
                try
                {
                    _mediaPlayer.EnableHardwareDecoding = true;
                    _mediaPlayer.NetworkCaching = 1500;
                }
                catch
                {
                    // Optional tuning; defaults still play.
                }
                _mediaPlayer.EncounteredError += (sender, e) => { _playerErrorFlag = true; };

                _uiTimer = new System.Windows.Forms.Timer { Interval = 300 };
                _uiTimer.Tick += UiTimer_Tick;

                var unusedHandle = _videoView.Handle;
                _videoView.MediaPlayer = _mediaPlayer;
                return true;
            }
            catch
            {
                try
                {
                    if (_mediaPlayer != null) _mediaPlayer.Dispose();
                }
                catch
                {
                    // Ignore cleanup failure.
                }
                _mediaPlayer = null;
                try
                {
                    if (_libVlc != null) _libVlc.Dispose();
                }
                catch
                {
                    // Ignore cleanup failure.
                }
                _libVlc = null;
                return false;
            }
        }

        private void PlayResolved(ResolvedVideo resolved, double startSeconds)
        {
            if (resolved == null) return;
            if (!EnsurePlayer())
            {
                ShowOverlayKey("playerInitFailed", null, false);
                UpdateTransportForStoppedState();
                return;
            }

            _errorKind = PlaybackErrorKind.None;
            _firstFrameShown = false;
            _ended = false;
            _resumeApplied = false;
            _pendingResumeSeconds = Math.Max(0, startSeconds);
            _playerErrorFlag = false;

            ShowOverlayKey("buffering", null, false);
            _playPauseButton.Enabled = false;
            _playPauseButton.IsPlaying = false;
            _seekSlider.Enabled = false;
            _seekSlider.Maximum = Math.Max(1, (int)Math.Round(resolved.Duration.TotalSeconds));
            _seekSlider.SetValueSilent(0);

            try
            {
                if (_currentMedia != null)
                {
                    _currentMedia.Dispose();
                    _currentMedia = null;
                }
                var mediaOptions = new System.Collections.Generic.List<string>
                {
                    ":http-referrer=https://www.youtube.com/",
                    ":network-caching=1500",
                    ":http-user-agent=" + BrowserUserAgent,
                };
                if (!string.IsNullOrEmpty(resolved.AudioStreamUrl))
                {
                    // Adaptive video has no audio; LibVLC takes the AAC track
                    // as a slave input and plays both from the same clock.
                    mediaOptions.Add(":input-slave=" + resolved.AudioStreamUrl);
                }
                _currentMedia = new Media(_libVlc, new Uri(resolved.StreamUrl), mediaOptions.ToArray());
                if (!_mediaPlayer.Play(_currentMedia))
                {
                    HandlePlaybackFailure();
                    return;
                }
                if (_uiTimer != null)
                {
                    _uiTimer.Stop();
                    _uiTimer.Start();
                }
            }
            catch
            {
                HandlePlaybackFailure();
            }
        }

        private void UiTimer_Tick(object sender, EventArgs e)
        {
            if (_mediaPlayer == null || string.IsNullOrEmpty(_watchVideoId)) return;
            VLCState state;
            long time;
            long length;
            try
            {
                state = _mediaPlayer.State;
                time = _mediaPlayer.Time;
                length = _mediaPlayer.Length;
            }
            catch
            {
                return;
            }

            if (_playerErrorFlag || state == VLCState.Error)
            {
                HandlePlaybackFailure();
                return;
            }
            if (state == VLCState.Ended)
            {
                HandlePlaybackEnded();
                return;
            }
            if (length > 0) _durationSeconds = length / 1000.0;

            if (!_firstFrameShown && (state == VLCState.Playing || state == VLCState.Paused || time > 0))
            {
                _firstFrameShown = true;
                HideOverlay();
                _playPauseButton.Enabled = true;
                _seekSlider.Enabled = true;
                _playPauseButton.IsPlaying = state == VLCState.Playing;
            }

            if (_firstFrameShown && !_resumeApplied && _pendingResumeSeconds >= 5 && length > 2000)
            {
                _resumeApplied = true;
                var target = Math.Min(_pendingResumeSeconds, Math.Max(0, length / 1000.0 - 2));
                var current = time / 1000.0;
                if (target >= 5 && Math.Abs(current - target) > 1.5)
                {
                    try
                    {
                        _mediaPlayer.SeekTo(TimeSpan.FromSeconds(target));
                        time = (long)(target * 1000.0);
                    }
                    catch
                    {
                        // Seeking is best-effort; playback simply continues from the start.
                    }
                }
            }

            if (_firstFrameShown)
            {
                var positionSeconds = Math.Max(0, time / 1000.0);
                var duration = length > 0 ? length / 1000.0 : _durationSeconds;
                if (duration <= 0 && _resolved != null) duration = _resolved.Duration.TotalSeconds;
                _durationSeconds = duration;

                if (!_seekSlider.IsDragging)
                {
                    var maxSeconds = Math.Max(1, (int)Math.Round(duration));
                    if (_seekSlider.Maximum != maxSeconds) _seekSlider.Maximum = maxSeconds;
                    _seekSlider.SetValueSilent((int)Math.Round(positionSeconds));
                    _currentTimeLabel.Text = VideoFormat.Duration(positionSeconds);
                }
                _durationLabel.Text = duration > 0 ? VideoFormat.Duration(duration) : Loc.T("noDuration");

                if (_resolved != null
                    && Math.Abs(positionSeconds - _lastSavedPositionSeconds) >= 5
                    && (DateTime.UtcNow.Ticks - _lastSaveTick) > TimeSpan.TicksPerSecond * 2)
                {
                    _lastSaveTick = DateTime.UtcNow.Ticks;
                    SaveProgressFromPlayer(time, length);
                }
            }

            var desired = state == VLCState.Playing;
            if (_playPauseButton.Enabled && _playPauseButton.IsPlaying != desired) _playPauseButton.IsPlaying = desired;
        }

        private void PlayPause_Click()
        {
            if (_resolved == null || _mediaPlayer == null) return;
            if (_ended)
            {
                PlayResolved(_resolved, 0);
                return;
            }
            try
            {
                var state = _mediaPlayer.State;
                if (state == VLCState.Playing)
                {
                    _mediaPlayer.SetPause(true);
                    _playPauseButton.IsPlaying = false;
                }
                else if (state == VLCState.Paused)
                {
                    _mediaPlayer.SetPause(false);
                    _playPauseButton.IsPlaying = true;
                }
            }
            catch
            {
                HandlePlaybackFailure();
            }
        }

        private void HandlePlaybackEnded()
        {
            if (_uiTimer != null) _uiTimer.Stop();
            var duration = _durationSeconds;
            try
            {
                if (_mediaPlayer != null)
                {
                    if (duration <= 0) duration = _mediaPlayer.Length / 1000.0;
                    _mediaPlayer.Stop();
                }
            }
            catch
            {
                // Ignore.
            }
            if (duration <= 0 && _resolved != null) duration = _resolved.Duration.TotalSeconds;
            if (_resolved != null)
            {
                _state.RecordWatch(_watchVideoId, _resolved.Title, _resolved.Author, duration, duration, false);
                _lastSavedPositionSeconds = duration;
            }
            _ended = true;
            _firstFrameShown = false;
            _resumeApplied = false;
            if (duration > 0)
            {
                _seekSlider.Maximum = Math.Max(1, (int)Math.Round(duration));
                _seekSlider.SetValueSilent((int)Math.Round(duration));
                _currentTimeLabel.Text = VideoFormat.Duration(duration);
                _durationLabel.Text = VideoFormat.Duration(duration);
            }
            ShowOverlayKey("finished", "playAgain", true);
            UpdateTransportForStoppedState();
        }

        private void HandlePlaybackFailure()
        {
            if (_uiTimer != null) _uiTimer.Stop();
            try
            {
                if (_mediaPlayer != null) _mediaPlayer.Stop();
            }
            catch
            {
                // Ignore.
            }
            _firstFrameShown = false;
            ShowOverlayError(PlaybackErrorKind.Blocked);
            UpdateTransportForStoppedState();
            _downloadButton.Enabled = _resolved != null && _resolved.CanDownload && !_downloadInProgress;
        }

        private void UpdateTransportForStoppedState()
        {
            _playPauseButton.Enabled = false;
            _playPauseButton.IsPlaying = false;
            _seekSlider.Enabled = false;
        }

        private void SaveProgressFromPlayer(long timeMs, long lengthMs)
        {
            if (_resolved == null || string.IsNullOrEmpty(_watchVideoId)) return;
            var duration = lengthMs > 0 ? lengthMs / 1000.0 : _durationSeconds;
            if (duration <= 0) duration = _resolved.Duration.TotalSeconds;
            var position = Math.Max(0, timeMs / 1000.0);
            _state.RecordWatch(_watchVideoId, _resolved.Title, _resolved.Author, duration, position, false);
            _lastSavedPositionSeconds = position;
        }

        private void SeekSlider_UserSeek()
        {
            if (_mediaPlayer == null || _resolved == null || !_firstFrameShown || _ended) return;
            var target = (double)_seekSlider.Value;
            try
            {
                _mediaPlayer.SeekTo(TimeSpan.FromSeconds(target));
                _currentTimeLabel.Text = VideoFormat.Duration(target);
            }
            catch
            {
                // A failed seek leaves playback where it was.
            }
        }

        private void VolumeSlider_ValueChanged()
        {
            var volume = Math.Max(0, Math.Min(100, _volumeSlider.Value));
            if (_mediaPlayer != null)
            {
                try
                {
                    _mediaPlayer.Volume = volume;
                }
                catch
                {
                    // Ignore volume changes while the engine is winding down.
                }
            }
            _state.Volume = volume;
        }

        // ------------------------------------------------------------------
        // Overlay state
        // ------------------------------------------------------------------

        private void ShowOverlayKey(string key, string actionText, bool showAction)
        {
            _errorKind = PlaybackErrorKind.None;
            _overlayMessageKey = key;
            _overlayLabel.ForeColor = Theme.FgSoft;
            _overlayLabel.Text = key != null ? Loc.T(key) : "";
            _overlayActionButton.Visible = showAction;
            _overlayActionButton.Text = actionText ?? "";
            _overlayPanel.Visible = true;
            _overlayPanel.BringToFront();
            LayoutOverlay();
        }

        private void ShowOverlayError(PlaybackErrorKind kind)
        {
            _errorKind = kind;
            _overlayMessageKey = null;
            _overlayLabel.ForeColor = Theme.Fg;
            _overlayLabel.Text = ErrorText(kind);
            _overlayActionButton.Visible = true;
            _overlayActionButton.Text = Loc.T("retry");
            _overlayPanel.Visible = true;
            _overlayPanel.BringToFront();
            LayoutOverlay();
        }

        private void HideOverlay()
        {
            _overlayPanel.Visible = false;
            _overlayMessageKey = null;
            _errorKind = PlaybackErrorKind.None;
        }

        private void OverlayAction_Click()
        {
            if (_errorKind != PlaybackErrorKind.None)
            {
                if (string.IsNullOrEmpty(_watchVideoId)) return;
                TimeSpan? duration = _durationSeconds > 0 ? TimeSpan.FromSeconds(_durationSeconds) : (TimeSpan?)null;
                var title = _resolved != null ? _resolved.Title : null;
                var channel = _resolved != null ? _resolved.Author : null;
                OpenWatch(_watchVideoId, title, channel, duration, _watchReturnView);
                return;
            }
            if (_resolved == null) return;
            if (_overlayMessageKey == "finished")
            {
                PlayResolved(_resolved, 0);
            }
        }

        private static string ErrorText(PlaybackErrorKind kind)
        {
            switch (kind)
            {
                case PlaybackErrorKind.Unavailable: return Loc.T("errorUnavailable");
                case PlaybackErrorKind.Purchase: return Loc.T("errorPurchase");
                case PlaybackErrorKind.Unplayable: return Loc.T("errorUnplayable");
                case PlaybackErrorKind.Blocked: return Loc.T("errorBlocked");
                case PlaybackErrorKind.Network: return Loc.T("errorNetwork");
                case PlaybackErrorKind.NoStream: return Loc.T("errorNoStream");
                default: return Loc.T("errorGeneric");
            }
        }

        private void UpdateWatchNote()
        {
            if (_watchNoteLabel == null) return;
            if (_watchNoteKey == null)
            {
                _watchNoteLabel.Text = "";
            }
            else if (_watchNoteArg != null)
            {
                _watchNoteLabel.Text = Loc.Format(_watchNoteKey, _watchNoteArg);
            }
            else
            {
                _watchNoteLabel.Text = Loc.T(_watchNoteKey);
            }
        }

        private void ApplyWatchLanguage()
        {
            if (_watchView == null) return;
            _watchBackButton.Text = Loc.T("back");
            _watchOpenButton.Text = Loc.T("openOnYouTube");
            _downloadCancelButton.Text = Loc.T("downloadCancel");
            _downloadButton.Text = _resolved != null ? _resolved.DownloadLabel : Loc.Format("download", "MP4");
            if (!_downloadInProgress) _downloadButton.Enabled = _resolved != null && _resolved.CanDownload;
            if (_downloadInProgress) _downloadProgressLabel.Text = Loc.Format("downloading", _downloadPercent);

            if (_playPauseButton.Enabled && _mediaPlayer != null)
            {
                try
                {
                    _playPauseButton.IsPlaying = _mediaPlayer.State == VLCState.Playing;
                }
                catch
                {
                    _playPauseButton.IsPlaying = false;
                }
            }
            else
            {
                _playPauseButton.IsPlaying = false;
            }

            if (_errorKind != PlaybackErrorKind.None)
            {
                _overlayLabel.Text = ErrorText(_errorKind);
                _overlayActionButton.Text = Loc.T("retry");
            }
            else if (_overlayMessageKey != null)
            {
                _overlayLabel.Text = Loc.T(_overlayMessageKey);
                if (_overlayMessageKey == "finished") _overlayActionButton.Text = Loc.T("playAgain");
            }
            UpdateWatchNote();
            LayoutWatchView();
        }

        private void CloseWatchSession()
        {
            _watchVersion++;
            if (_watchCts != null)
            {
                try
                {
                    _watchCts.Cancel();
                }
                catch
                {
                    // Already disposed.
                }
                _watchCts.Dispose();
                _watchCts = null;
            }
            StopPlaybackInternal(true);
            CancelDownloadInternal();
            _thumbnailVersion++;
            if (_thumbnailCts != null)
            {
                try { _thumbnailCts.Cancel(); } catch { }
                try { _thumbnailCts.Dispose(); } catch { }
                _thumbnailCts = null;
            }
            if (_overlayPanel != null && !_overlayPanel.IsDisposed) SetPoster(null);

            _watchVideoId = null;
            _resolved = null;
            _firstFrameShown = false;
            _ended = false;
            _errorKind = PlaybackErrorKind.None;
            _overlayMessageKey = null;
            _resumeApplied = false;
            _pendingResumeSeconds = 0;
            _lastSavedPositionSeconds = -1;
            if (_uiTimer != null) _uiTimer.Stop();
        }

        private void StopPlaybackInternal(bool saveProgress)
        {
            if (_uiTimer != null) _uiTimer.Stop();
            if (_mediaPlayer != null)
            {
                long time = 0;
                long length = 0;
                try
                {
                    time = _mediaPlayer.Time;
                    length = _mediaPlayer.Length;
                }
                catch
                {
                    // The player may not have media yet.
                }
                if (saveProgress && !string.IsNullOrEmpty(_watchVideoId) && _resolved != null)
                {
                    var duration = length > 0 ? length / 1000.0 : _durationSeconds;
                    if (duration <= 0) duration = _resolved.Duration.TotalSeconds;
                    var position = _ended ? duration : Math.Max(0, time / 1000.0);
                    _state.RecordWatch(_watchVideoId, _resolved.Title, _resolved.Author, duration, position, false);
                }
                try
                {
                    _mediaPlayer.Stop();
                }
                catch
                {
                    // Ignore.
                }
            }
            _firstFrameShown = false;
            _resumeApplied = false;
            _playerErrorFlag = false;
        }

        private void DisposePlayer()
        {
            if (_uiTimer != null)
            {
                try
                {
                    _uiTimer.Stop();
                    _uiTimer.Dispose();
                }
                catch
                {
                    // Ignore.
                }
                _uiTimer = null;
            }
            try
            {
                if (_mediaPlayer != null) _mediaPlayer.Stop();
            }
            catch
            {
                // Ignore.
            }
            try
            {
                if (_videoView != null) _videoView.MediaPlayer = null;
            }
            catch
            {
                // Ignore.
            }
            try
            {
                if (_currentMedia != null) _currentMedia.Dispose();
            }
            catch
            {
                // Ignore.
            }
            _currentMedia = null;
            try
            {
                if (_mediaPlayer != null) _mediaPlayer.Dispose();
            }
            catch
            {
                // Ignore.
            }
            _mediaPlayer = null;
            try
            {
                if (_libVlc != null) _libVlc.Dispose();
            }
            catch
            {
                // Ignore.
            }
            _libVlc = null;
            if (_downloadCts != null)
            {
                try
                {
                    _downloadCts.Dispose();
                }
                catch
                {
                    // Ignore.
                }
                _downloadCts = null;
            }
        }

        // ------------------------------------------------------------------
        // Download and fallback link
        // ------------------------------------------------------------------

        private void OpenOnYouTube_Click()
        {
            if (string.IsNullOrEmpty(_watchVideoId)) return;
            var url = "https://www.youtube.com/watch?v=" + Uri.EscapeDataString(_watchVideoId);
            if (!OpenUrl(url))
            {
                _watchNoteKey = "openFailed";
                _watchNoteArg = null;
                UpdateWatchNote();
            }
        }

        private void DownloadButton_Click()
        {
            if (_resolved == null || _downloadInProgress) return;
            if (!_resolved.CanDownload)
            {
                _watchNoteKey = "downloadUnavailable";
                _watchNoteArg = null;
                UpdateWatchNote();
                return;
            }
            var folder = _state.DownloadFolder;
            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder))
            {
                folder = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
            }
            using (var dialog = new FolderBrowserDialog())
            {
                dialog.Description = Loc.T("chooseFolder");
                dialog.ShowNewFolderButton = true;
                if (!string.IsNullOrEmpty(folder) && Directory.Exists(folder)) dialog.SelectedPath = folder;
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                if (string.IsNullOrEmpty(dialog.SelectedPath)) return;
                try
                {
                    _state.DownloadFolder = dialog.SelectedPath;
                    _state.SaveSettings();
                    Directory.CreateDirectory(dialog.SelectedPath);
                }
                catch
                {
                    _watchNoteKey = "downloadFailed";
                    _watchNoteArg = null;
                    UpdateWatchNote();
                    return;
                }
                var video = _resolved;
                var fileName = VideoFormat.SafeFileName(video.Title, video.Id);
                var targetPath = VideoFormat.UniquePath(dialog.SelectedPath, fileName);
                StartDownload(video, targetPath);
            }
        }

        private void StartDownload(ResolvedVideo video, string targetPath)
        {
            if (_downloadCts != null)
            {
                try
                {
                    _downloadCts.Dispose();
                }
                catch
                {
                    // Ignore.
                }
            }
            _downloadCts = new CancellationTokenSource();
            var token = _downloadCts.Token;
            var job = ++_downloadJobId;
            _downloadInProgress = true;
            _downloadPercent = 0;
            _downloadButton.Enabled = false;
            _downloadProgressBar.Value = 0;
            _downloadProgressBar.Visible = true;
            _downloadProgressLabel.Text = Loc.Format("downloading", 0);
            _downloadProgressLabel.Visible = true;
            _downloadCancelButton.Visible = true;
            _watchNoteKey = null;
            _watchNoteArg = null;
            UpdateWatchNote();

            var progress = new Progress<double>(value =>
            {
                if (job != _downloadJobId) return;
                var percent = value <= 1.0 ? (int)Math.Round(value * 100.0) : (int)Math.Round(value);
                percent = Math.Max(0, Math.Min(100, percent));
                _downloadPercent = percent;
                _downloadProgressBar.Value = percent;
                _downloadProgressLabel.Text = Loc.Format("downloading", percent);
            });

            var task = RunDownloadAsync(job, video, targetPath, targetPath + ".part", progress, token);
            ObserveTask(task);
        }

        private async Task RunDownloadAsync(
            int job,
            ResolvedVideo video,
            string targetPath,
            string temporaryPath,
            IProgress<double> progress,
            CancellationToken token)
        {
            try
            {
                await _youtube.DownloadAsync(video, temporaryPath, progress, token);
                if (token.IsCancellationRequested || job != _downloadJobId)
                {
                    TryDelete(temporaryPath);
                    return;
                }
                if (File.Exists(targetPath)) File.Delete(targetPath);
                File.Move(temporaryPath, targetPath);
                if (job != _downloadJobId) return;
                _downloadInProgress = false;
                HideDownloadProgress();
                _downloadButton.Enabled = _resolved != null && _resolved.CanDownload;
                _downloadButton.Text = _resolved != null ? _resolved.DownloadLabel : Loc.Format("download", "MP4");
                _watchNoteKey = "downloadDone";
                _watchNoteArg = targetPath;
                UpdateWatchNote();
            }
            catch (OperationCanceledException)
            {
                TryDelete(temporaryPath);
                if (job != _downloadJobId) return;
                _downloadInProgress = false;
                HideDownloadProgress();
                _downloadButton.Enabled = _resolved != null && _resolved.CanDownload;
                _watchNoteKey = "downloadCancelled";
                _watchNoteArg = null;
                UpdateWatchNote();
            }
            catch (Exception)
            {
                TryDelete(temporaryPath);
                if (job != _downloadJobId) return;
                _downloadInProgress = false;
                HideDownloadProgress();
                _downloadButton.Enabled = _resolved != null && _resolved.CanDownload;
                _watchNoteKey = "downloadFailed";
                _watchNoteArg = null;
                UpdateWatchNote();
            }
        }

        private void HideDownloadProgress()
        {
            _downloadProgressBar.Visible = false;
            _downloadProgressLabel.Visible = false;
            _downloadCancelButton.Visible = false;
            _downloadProgressBar.Value = 0;
            _downloadPercent = 0;
        }

        private void CancelDownloadRequested()
        {
            CancelDownloadInternal();
            _watchNoteKey = "downloadCancelled";
            _watchNoteArg = null;
            UpdateWatchNote();
        }

        private void CancelDownloadInternal()
        {
            if (!_downloadInProgress && _downloadCts == null) return;
            _downloadJobId++;
            _downloadInProgress = false;
            if (_downloadCts != null)
            {
                try
                {
                    _downloadCts.Cancel();
                }
                catch
                {
                    // Ignore.
                }
            }
            if (_downloadProgressBar != null)
            {
                HideDownloadProgress();
                _downloadButton.Enabled = _resolved != null && _resolved.CanDownload;
            }
        }

        private static void TryDelete(string path)
        {
            try
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path);
            }
            catch
            {
                // A leftover .part file is harmless.
            }
        }
    }
}
