using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Murakebe.Lite.Core;

namespace Murakebe.Lite.UI
{
    public enum ViewKind
    {
        Search,
        Watch,
        History,
        Settings,
    }

    public sealed partial class MainForm : Form
    {
        private readonly AppState _state;
        private readonly YouTubeService _youtube = new YouTubeService();
        private readonly ToolTip _tips = new ToolTip();

        private Panel _topBar;
        private Label _brandLabel;
        private Label _liteLabel;
        private Panel _searchBox;
        private TextBox _searchInput;
        private FlatButton _searchButton;
        private FlatButton _historyButton;
        private FlatButton _settingsButton;
        private FlatButton _languageButton;
        private Panel _footer;
        private Label _footerLeft;
        private Label _footerRight;
        private Panel _contentHost;
        private ViewKind _currentView = ViewKind.Search;

        // Search view
        private Panel _searchView;
        private Panel _searchEmptyPanel;
        private Label _searchMessageLabel;
        private Panel _searchResultsPanel;
        private Label _searchCountLabel;
        private DarkListView _resultsList;
        private Panel _searchActions;
        private FlatButton _watchSelectedButton;
        private Label _searchHintLabel;
        private List<SearchResultItem> _results = new List<SearchResultItem>();
        private bool _hasSearchResults;
        private string _searchMessageKey = "searchEmpty";
        private CancellationTokenSource _searchCts;
        private CancellationTokenSource _thumbnailSearchCts;
        private int _searchVersion;
        private bool _searchBusy;

        // History view
        private Panel _historyView;
        private Panel _historyTopPanel;
        private FlatButton _historyBackButton;
        private Label _historyTitleLabel;
        private FlatButton _historyClearButton;
        private Panel _historyEmptyPanel;
        private Label _historyMessageLabel;
        private Panel _historyResultsPanel;
        private DarkListView _historyList;
        private Panel _historyActions;
        private FlatButton _historyResumeButton;
        private FlatButton _historyRemoveButton;
        private Label _historyHintLabel;

        // Settings view
        private Panel _settingsView;
        private Panel _settingsTopPanel;
        private FlatButton _settingsBackButton;
        private Label _settingsTitleLabel;
        private Panel _settingsCard;
        private Label _settingsLanguageLabel;
        private RadioButton _languageEnRadio;
        private RadioButton _languageTrRadio;
        private CheckBox _telemetryCheck;
        private Label _telemetryNoteLabel;
        private FlatButton _settingsPrivacyButton;
        private FlatButton _settingsClearButton;
        private Label _settingsVersionLabel;
        private Label _settingsHintLabel;
        private bool _updatingSettingsUi;

        public MainForm(AppState state)
        {
            _state = state ?? throw new ArgumentNullException(nameof(state));
            InitializeForm();
            BuildTopBar();
            BuildFooter();
            BuildSearchView();
            BuildHistoryView();
            BuildSettingsView();
            BuildWatchView();

            // Dock order matters: the last control added is docked first.
            _contentHost.Controls.Add(_searchView);
            _contentHost.Controls.Add(_watchView);
            _contentHost.Controls.Add(_historyView);
            _contentHost.Controls.Add(_settingsView);
            Controls.Add(_contentHost);
            Controls.Add(_footer);
            Controls.Add(_topBar);

            ApplyLanguage();
            ShowView(ViewKind.Search);
        }

        private void InitializeForm()
        {
            Text = Loc.T("appTitle");
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Theme.Bg;
            ForeColor = Theme.Fg;
            Font = Theme.Ui(9f);
            ClientSize = new Size(1000, 600);
            MinimumSize = new Size(840, 540);
            StartPosition = FormStartPosition.CenterScreen;
            KeyPreview = true;
            DoubleBuffered = true;
            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                // The default application icon is fine when extraction fails.
            }

            _contentHost = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg };
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Theme.TryDarkTitleBar(Handle);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Telemetry.PingIfDue(_state);
            _searchInput.Focus();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (e.Cancel) return;
            try
            {
                if (_searchCts != null) _searchCts.Cancel();
            }
            catch
            {
                // Already disposed.
            }
            CloseWatchSession();
            _state.Volume = _volumeSlider.Value;
            _state.SaveSettings();
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            DisposePlayer();
            _youtube.Dispose();
            _tips.Dispose();
            base.OnFormClosed(e);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape)
            {
                if (_currentView != ViewKind.Search)
                {
                    if (_currentView == ViewKind.Watch) CloseWatchSession();
                    ShowView(ViewKind.Search);
                    e.Handled = true;
                    return;
                }
                if (_searchInput.Focused && _searchInput.Text.Length > 0)
                {
                    _searchInput.Text = "";
                    e.Handled = true;
                    return;
                }
            }
            else if (e.Control && e.KeyCode == Keys.F)
            {
                FocusSearch();
                e.Handled = true;
                return;
            }
            else if (e.Control && e.KeyCode == Keys.H)
            {
                ShowHistoryFromTop();
                e.Handled = true;
                return;
            }
            base.OnKeyDown(e);
        }

        // ------------------------------------------------------------------
        // Top bar and footer
        // ------------------------------------------------------------------

        private void BuildTopBar()
        {
            _topBar = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = Theme.TopBar };
            _topBar.Paint += (sender, e) =>
            {
                using (var pen = new Pen(Theme.Line))
                {
                    e.Graphics.DrawLine(pen, 0, _topBar.Height - 1, _topBar.Width, _topBar.Height - 1);
                }
            };
            _topBar.Resize += (sender, e) => LayoutTopBar();

            _brandLabel = new Label
            {
                AutoSize = true,
                BackColor = Theme.TopBar,
                ForeColor = Theme.Fg,
                Font = Theme.Brand(20f, FontStyle.Bold),
                Text = "murakebe",
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
            };
            _liteLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.TopBar,
                ForeColor = Theme.Gold,
                Font = Theme.Ui(7.5f, FontStyle.Bold),
                Text = "LITE",
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
            };

            _searchBox = new Panel { BackColor = Theme.Surface2 };
            _searchBox.Paint += SearchBox_Paint;
            _searchInput = new TextBox
            {
                BorderStyle = BorderStyle.None,
                BackColor = Theme.Surface2,
                ForeColor = Theme.Fg,
                Font = Theme.Ui(10.5f),
                MaxLength = 512,
            };
            _searchInput.HandleCreated += (sender, e) => NativeMethods.SetCueBanner(_searchInput, Loc.T("searchPlaceholder"));
            _searchInput.Enter += (sender, e) => _searchBox.Invalidate();
            _searchInput.Leave += (sender, e) => _searchBox.Invalidate();
            _searchInput.KeyDown += SearchInput_KeyDown;
            _searchButton = new FlatButton
            {
                Kind = ButtonKind.Primary,
                BackColor = Theme.Surface2,
                Font = Theme.Ui(9f, FontStyle.Bold),
            };
            _searchButton.Click += (sender, e) => StartSearch();
            _searchBox.Controls.Add(_searchInput);
            _searchBox.Controls.Add(_searchButton);
            _searchBox.Resize += (sender, e) => LayoutSearchBox();

            _historyButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.TopBar };
            _historyButton.Click += (sender, e) => ShowHistoryFromTop();
            _settingsButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.TopBar };
            _settingsButton.Click += (sender, e) => ShowSettingsFromTop();
            _languageButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.TopBar };
            _languageButton.Click += (sender, e) => ToggleLanguage();

            _topBar.Controls.Add(_brandLabel);
            _topBar.Controls.Add(_liteLabel);
            _topBar.Controls.Add(_searchBox);
            _topBar.Controls.Add(_historyButton);
            _topBar.Controls.Add(_settingsButton);
            _topBar.Controls.Add(_languageButton);
        }

        private void SearchBox_Paint(object sender, PaintEventArgs e)
        {
            var color = _searchInput.Focused ? Theme.Gold : Theme.Line;
            using (var pen = new Pen(color))
            {
                e.Graphics.DrawRectangle(pen, 0, 0, _searchBox.Width - 1, _searchBox.Height - 1);
            }
        }

        private void LayoutTopBar()
        {
            if (_topBar == null) return;
            var topHeight = _topBar.ClientSize.Height > 0 ? _topBar.ClientSize.Height : _topBar.Height;
            // Auto-sized: a fallback font on a machine without Palatino
            // Linotype must not clip the wordmark.
            var brandY = Math.Max(0, (topHeight - _brandLabel.Height) / 2);
            _brandLabel.Location = new Point(20, brandY);
            _liteLabel.Bounds = new Rectangle(
                _brandLabel.Right + 8,
                Math.Max(0, (topHeight - 20) / 2),
                48,
                20);

            var right = _topBar.ClientSize.Width - 18;
            const int languageWidth = 46;
            const int settingsWidth = 88;
            const int historyWidth = 92;
            const int gap = 6;

            _languageButton.Bounds = new Rectangle(right - languageWidth, 16, languageWidth, 32);
            right -= languageWidth + gap;
            _settingsButton.Bounds = new Rectangle(right - settingsWidth, 16, settingsWidth, 32);
            right -= settingsWidth + gap;
            _historyButton.Bounds = new Rectangle(right - historyWidth, 16, historyWidth, 32);
            right -= historyWidth + 12;

            const int searchLeftBase = 204;
            var searchLeft = Math.Max(searchLeftBase, _liteLabel.Right + 14);
            var searchWidth = Math.Max(220, right - searchLeft);
            _searchBox.Bounds = new Rectangle(searchLeft, 14, searchWidth, 36);
        }

        private void LayoutSearchBox()
        {
            if (_searchBox == null) return;
            const int buttonWidth = 92;
            _searchButton.Bounds = new Rectangle(_searchBox.Width - buttonWidth - 3, 3, buttonWidth, _searchBox.Height - 6);
            var inputWidth = Math.Max(60, _searchBox.Width - buttonWidth - 12 - 12);
            var inputHeight = _searchInput.PreferredHeight;
            _searchInput.Bounds = new Rectangle(12, Math.Max(1, (_searchBox.Height - inputHeight) / 2), inputWidth, inputHeight);
        }

        private void BuildFooter()
        {
            _footer = new Panel { Dock = DockStyle.Bottom, Height = 26, BackColor = Theme.BgDeep };
            _footer.Paint += (sender, e) =>
            {
                using (var pen = new Pen(Theme.Line))
                {
                    e.Graphics.DrawLine(pen, 0, 0, _footer.Width, 0);
                }
            };
            _footerLeft = new Label
            {
                AutoSize = false,
                BackColor = Theme.BgDeep,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(8.25f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };
            _footerRight = new Label
            {
                AutoSize = false,
                BackColor = Theme.BgDeep,
                ForeColor = Theme.Faint,
                Font = Theme.Ui(8.25f),
                TextAlign = ContentAlignment.MiddleRight,
                AutoEllipsis = true,
                UseMnemonic = false,
            };
            _footer.Controls.Add(_footerLeft);
            _footer.Controls.Add(_footerRight);
            _footer.Resize += (sender, e) => LayoutFooter();
        }

        private void LayoutFooter()
        {
            if (_footer == null) return;
            _footerLeft.Bounds = new Rectangle(18, 3, Math.Max(80, _footer.Width - 200), 20);
            _footerRight.Bounds = new Rectangle(_footer.Width - 182, 3, 164, 20);
        }

        // ------------------------------------------------------------------
        // Language and navigation
        // ------------------------------------------------------------------

        private void ToggleLanguage()
        {
            var next = Loc.IsTurkish ? Loc.English : Loc.Turkish;
            Loc.SetLanguage(next);
            _state.Language = next;
            _state.SaveSettings();
            ApplyLanguage();
        }

        private void ApplyLanguage()
        {
            Text = Loc.T("appTitle");

            _searchButton.Text = Loc.T("search");
            _historyButton.Text = Loc.T("history");
            _settingsButton.Text = Loc.T("settings");
            _languageButton.Text = Loc.IsTurkish ? "TR" : "EN";
            _tips.SetToolTip(_languageButton, Loc.T("languageButtonTip"));
            _tips.SetToolTip(_searchInput, Loc.T("searchPlaceholder"));
            _searchInput.AccessibleName = Loc.T("searchPlaceholder");
            NativeMethods.SetCueBanner(_searchInput, Loc.T("searchPlaceholder"));
            _searchBox.Invalidate();

            _footerLeft.Text = Loc.T("footerTagline");
            _footerRight.Text = Loc.Format("footerVersion", AppState.AppVersion);
            LayoutFooter();

            // Search view
            _watchSelectedButton.Text = Loc.T("playSelected");
            _searchHintLabel.Text = Loc.T("resultsHint");
            _resultsList.Columns[0].Text = Loc.T("columnTitle");
            _resultsList.Columns[1].Text = Loc.T("columnChannel");
            _resultsList.Columns[2].Text = Loc.T("columnDuration");
            if (_hasSearchResults) _searchCountLabel.Text = Loc.Format("resultsCount", _results.Count);
            if (_searchBusy) _searchMessageLabel.Text = Loc.T("searching");
            else if (!_hasSearchResults) _searchMessageLabel.Text = Loc.T(_searchMessageKey ?? "searchEmpty");
            LayoutSearchActions();
            LayoutSearchColumns();

            // History view
            _historyBackButton.Text = Loc.T("back");
            _historyTitleLabel.Text = Loc.T("historyTitle");
            _historyClearButton.Text = Loc.T("historyClear");
            _historyResumeButton.Text = Loc.T("historyResume");
            _historyRemoveButton.Text = Loc.T("historyRemove");
            _historyHintLabel.Text = Loc.T("historyHint");
            _historyMessageLabel.Text = Loc.T("historyEmpty");
            _historyList.Columns[0].Text = Loc.T("historyColumnVideo");
            _historyList.Columns[1].Text = Loc.T("historyColumnChannel");
            _historyList.Columns[2].Text = Loc.T("historyColumnWatched");
            _historyList.Columns[3].Text = Loc.T("historyColumnProgress");
            if (_currentView == ViewKind.History && _historyView != null) RefreshHistoryList();
            LayoutHistoryActions();
            LayoutHistoryColumns();

            // Settings view
            _settingsBackButton.Text = Loc.T("back");
            _settingsTitleLabel.Text = Loc.T("settingsTitle");
            _settingsLanguageLabel.Text = Loc.T("settingsLanguage");
            _languageEnRadio.Text = Loc.T("languageEnglish");
            _languageTrRadio.Text = Loc.T("languageTurkish");
            _telemetryCheck.Text = Loc.T("settingsTelemetry");
            _telemetryNoteLabel.Text = Loc.T("settingsTelemetryNote");
            _settingsPrivacyButton.Text = Loc.T("settingsPrivacy");
            _settingsClearButton.Text = Loc.T("settingsClearHistory");
            _settingsVersionLabel.Text = Loc.T("settingsVersion");
            _settingsHintLabel.Text = Loc.T("settingsHint");
            RefreshSettingsUi();
            LayoutSettingsCard();

            // Watch view
            ApplyWatchLanguage();

            LayoutTopBar();
            Invalidate(true);
        }

        private void ShowView(ViewKind view)
        {
            _currentView = view;
            _searchView.Visible = view == ViewKind.Search;
            _watchView.Visible = view == ViewKind.Watch;
            _historyView.Visible = view == ViewKind.History;
            _settingsView.Visible = view == ViewKind.Settings;
            switch (view)
            {
                case ViewKind.Watch:
                    LayoutWatchView();
                    break;
                case ViewKind.History:
                    RefreshHistoryList();
                    LayoutHistoryTop();
                    break;
                case ViewKind.Settings:
                    LayoutSettingsTop();
                    LayoutSettingsCard();
                    break;
                case ViewKind.Search:
                    LayoutSearchColumns();
                    LayoutSearchActions();
                    break;
            }
        }

        private void ShowHistoryFromTop()
        {
            if (_currentView == ViewKind.Watch) CloseWatchSession();
            ShowView(ViewKind.History);
        }

        private void ShowSettingsFromTop()
        {
            if (_currentView == ViewKind.Watch) CloseWatchSession();
            _settingsHintLabel.Text = Loc.T("settingsHint");
            ShowView(ViewKind.Settings);
            RefreshSettingsUi();
        }

        private void FocusSearch()
        {
            _searchInput.Focus();
            _searchInput.SelectAll();
        }

        // ------------------------------------------------------------------
        // Search view
        // ------------------------------------------------------------------

        private void BuildSearchView()
        {
            _searchView = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.Bg,
                Padding = new Padding(24, 14, 24, 14),
                Visible = false,
            };

            _searchEmptyPanel = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg };
            _searchMessageLabel = new Label
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.Bg,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(12.5f),
                TextAlign = ContentAlignment.MiddleCenter,
                AutoSize = false,
                UseMnemonic = false,
                Padding = new Padding(30),
            };
            _searchEmptyPanel.Controls.Add(_searchMessageLabel);

            _searchResultsPanel = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg, Visible = false };
            _searchCountLabel = new Label
            {
                Dock = DockStyle.Top,
                Height = 32,
                BackColor = Theme.Bg,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(9f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
                Padding = new Padding(2, 0, 0, 4),
            };
            _resultsList = new DarkListView { Dock = DockStyle.Fill, ShowThumbnails = true };
            _resultsList.Columns.Add("Title");
            _resultsList.Columns.Add("Channel");
            _resultsList.Columns.Add("Duration");
            _resultsList.SetRightAlignedColumns(2);
            _resultsList.SelectedIndexChanged += (sender, e) => UpdateSearchButtons();
            _resultsList.ItemActivate += (sender, e) => PlaySelectedResult();
            _resultsList.Resize += (sender, e) => LayoutSearchColumns();

            _searchActions = new Panel { Dock = DockStyle.Bottom, Height = 44, BackColor = Theme.Bg };
            _watchSelectedButton = new FlatButton
            {
                Kind = ButtonKind.Secondary,
                BackColor = Theme.Bg,
                Enabled = false,
            };
            _watchSelectedButton.Click += (sender, e) => PlaySelectedResult();
            _searchHintLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Faint,
                Font = Theme.Ui(8.5f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };
            _searchActions.Controls.Add(_watchSelectedButton);
            _searchActions.Controls.Add(_searchHintLabel);
            _searchActions.Resize += (sender, e) => LayoutSearchActions();

            // Docked fill panel: Fill first, then Bottom and Top so the list fills between them.
            _searchResultsPanel.Controls.Add(_resultsList);
            _searchResultsPanel.Controls.Add(_searchActions);
            _searchResultsPanel.Controls.Add(_searchCountLabel);

            _searchView.Controls.Add(_searchEmptyPanel);
            _searchView.Controls.Add(_searchResultsPanel);
        }

        private void LayoutSearchActions()
        {
            if (_searchActions == null) return;
            _watchSelectedButton.Bounds = new Rectangle(0, 6, 162, 32);
            _searchHintLabel.Bounds = new Rectangle(174, 2, Math.Max(40, _searchActions.Width - 174), 36);
        }

        private void LayoutSearchColumns()
        {
            if (_resultsList == null || _resultsList.Columns.Count < 3) return;
            var width = _resultsList.HeaderWidth;
            if (width <= 0) return;
            const int channelWidth = 200;
            const int durationWidth = 90;
            // The three columns must add up to the header width exactly; any
            // leftover strip is painted white by the common controls and the
            // last header gets ellipsised.
            var titleWidth = Math.Max(160, width - channelWidth - durationWidth);
            _resultsList.Columns[0].Width = titleWidth;
            _resultsList.Columns[1].Width = channelWidth;
            _resultsList.Columns[2].Width = durationWidth;
        }

        private void UpdateSearchButtons()
        {
            _watchSelectedButton.Enabled = _resultsList.SelectedItems.Count > 0;
        }

        private void SearchInput_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Enter)
            {
                e.SuppressKeyPress = true;
                e.Handled = true;
                StartSearch();
            }
        }

        private async void StartSearch()
        {
            var text = _searchInput.Text.Trim();
            if (text.Length == 0)
            {
                FocusSearch();
                return;
            }

            string videoId;
            if (YouTubeService.TryParseVideoUrl(text, out videoId))
            {
                _searchInput.Text = "";
                var back = _currentView == ViewKind.History ? ViewKind.History : ViewKind.Search;
                OpenWatch(videoId, null, null, null, back);
                return;
            }

            if (_currentView == ViewKind.Watch) CloseWatchSession();
            if (_searchCts != null)
            {
                _searchCts.Cancel();
                _searchCts.Dispose();
            }
            // InnerTube occasionally stalls on a bad network. Without a cap
            // the view would stay on "Searching..." forever.
            _searchCts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            var token = _searchCts.Token;
            var version = ++_searchVersion;

            _searchBusy = true;
            _searchButton.Enabled = false;
            _hasSearchResults = false;
            CancelThumbnailLoads();
            _results.Clear();
            _resultsList.Items.Clear();
            _searchMessageKey = "searchEmpty";
            _searchMessageLabel.Text = Loc.T("searching");
            _searchResultsPanel.Visible = false;
            _searchEmptyPanel.Visible = true;
            _watchSelectedButton.Enabled = false;
            ShowView(ViewKind.Search);

            try
            {
                var items = await _youtube.SearchAsync(text, 25, token);
                if (version != _searchVersion) return;
                _results = items ?? new List<SearchResultItem>();
                PopulateResults();
            }
            catch (OperationCanceledException)
            {
                if (version == _searchVersion)
                {
                    _hasSearchResults = false;
                    _searchMessageKey = "searchFailed";
                    _searchMessageLabel.Text = Loc.T("searchFailed");
                    _searchResultsPanel.Visible = false;
                    _searchEmptyPanel.Visible = true;
                }
            }
            catch (Exception)
            {
                if (version != _searchVersion) return;
                _hasSearchResults = false;
                _searchMessageKey = "searchFailed";
                _searchMessageLabel.Text = Loc.T("searchFailed");
                _searchResultsPanel.Visible = false;
                _searchEmptyPanel.Visible = true;
            }
            finally
            {
                if (version == _searchVersion)
                {
                    _searchBusy = false;
                    _searchButton.Enabled = true;
                }
            }
        }

        private void PopulateResults()
        {
            CancelThumbnailLoads();
            _resultsList.BeginUpdate();
            _resultsList.Items.Clear();
            foreach (var result in _results)
            {
                var item = new ListViewItem(result.Title ?? result.Id) { Tag = result, Name = result.Id };
                item.SubItems.Add(result.Channel ?? "");
                item.SubItems.Add(result.DurationText);
                _resultsList.Items.Add(item);
            }
            _resultsList.EndUpdate();

            _hasSearchResults = _results.Count > 0;
            if (_hasSearchResults)
            {
                _searchCountLabel.Text = Loc.Format("resultsCount", _results.Count);
                _searchEmptyPanel.Visible = false;
                _searchResultsPanel.Visible = true;
                _watchSelectedButton.Enabled = false;
                LayoutSearchColumns();
                LayoutSearchActions();
                _resultsList.Focus();
                StartResultThumbnails(_results);
            }
            else
            {
                _searchMessageKey = "noResults";
                _searchMessageLabel.Text = Loc.T("noResults");
                _searchResultsPanel.Visible = false;
                _searchEmptyPanel.Visible = true;
            }
        }

        private void StartResultThumbnails(IReadOnlyList<SearchResultItem> results)
        {
            if (results == null || results.Count == 0) return;
            _thumbnailSearchCts = new CancellationTokenSource();
            var token = _thumbnailSearchCts.Token;
            var version = _searchVersion;
            ObserveTask(LoadResultThumbnailsAsync(version, results, token));
        }

        private async Task LoadResultThumbnailsAsync(int version, IReadOnlyList<SearchResultItem> results, CancellationToken token)
        {
            // A handful at a time: 25 images should not flood the network on
            // a slow machine while the user is already picking a result.
            using (var gate = new SemaphoreSlim(3))
            {
                var tasks = new List<Task>();
                foreach (var result in results)
                {
                    var item = result;
                    tasks.Add(Task.Run(async () =>
                    {
                        await gate.WaitAsync(token).ConfigureAwait(false);
                        try
                        {
                            if (token.IsCancellationRequested) return;
                            var bytes = await _youtube.GetThumbnailAsync(item.Id, token, true).ConfigureAwait(false);
                            if (bytes == null || bytes.Length == 0) return;

                            Bitmap bitmap;
                            using (var stream = new MemoryStream(bytes))
                            using (var image = Image.FromStream(stream))
                            {
                                // Decode at twice the painted size so a 160x90
                                // tile stays sharp, cropping to 16:9 when the
                                // source came back as a 4:3 letterboxed frame.
                                bitmap = new Bitmap(320, 180);
                                using (var g = Graphics.FromImage(bitmap))
                                {
                                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                    const double target = 16.0 / 9.0;
                                    var sourceAspect = (double)image.Width / image.Height;
                                    RectangleF source;
                                    if (sourceAspect > target)
                                    {
                                        var cropWidth = (float)(image.Height * target);
                                        source = new RectangleF((image.Width - cropWidth) / 2f, 0, cropWidth, image.Height);
                                    }
                                    else
                                    {
                                        var cropHeight = (float)(image.Width / target);
                                        source = new RectangleF(0, (image.Height - cropHeight) / 2f, image.Width, cropHeight);
                                    }
                                    g.DrawImage(image, new Rectangle(0, 0, 320, 180), source, GraphicsUnit.Pixel);
                                }
                            }

                            if (version != _searchVersion || token.IsCancellationRequested)
                            {
                                bitmap.Dispose();
                                return;
                            }
                            try
                            {
                                BeginInvoke((Action)(() =>
                                {
                                    if (version != _searchVersion || token.IsCancellationRequested || IsDisposed)
                                    {
                                        bitmap.Dispose();
                                        return;
                                    }
                                    _resultsList.SetThumbnail(item.Id, bitmap);
                                }));
                            }
                            catch
                            {
                                bitmap.Dispose();
                            }
                        }
                        catch (OperationCanceledException)
                        {
                            // A new search replaced this one.
                        }
                        catch
                        {
                            // A missing thumbnail keeps the placeholder tile.
                        }
                        finally
                        {
                            gate.Release();
                        }
                    }, token));
                }
                await Task.WhenAll(tasks).ConfigureAwait(false);
            }
        }

        private void CancelThumbnailLoads()
        {
            if (_thumbnailSearchCts != null)
            {
                try { _thumbnailSearchCts.Cancel(); } catch { }
                try { _thumbnailSearchCts.Dispose(); } catch { }
                _thumbnailSearchCts = null;
            }
            if (_resultsList != null) _resultsList.ClearThumbnails();
        }

        private void PlaySelectedResult()
        {
            if (_resultsList.SelectedItems.Count == 0) return;
            var result = _resultsList.SelectedItems[0].Tag as SearchResultItem;
            if (result == null) return;
            OpenWatch(result.Id, result.Title, result.Channel, result.Duration, ViewKind.Search);
        }

        // ------------------------------------------------------------------
        // History view
        // ------------------------------------------------------------------

        private void BuildHistoryView()
        {
            _historyView = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.Bg,
                Padding = new Padding(24, 14, 24, 14),
                Visible = false,
            };

            _historyTopPanel = new Panel { Dock = DockStyle.Top, Height = 44, BackColor = Theme.Bg };
            _historyBackButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.Bg };
            _historyBackButton.Click += (sender, e) => ShowView(ViewKind.Search);
            _historyTitleLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Fg,
                Font = Theme.Brand(17f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
                AutoEllipsis = true,
            };
            _historyClearButton = new FlatButton { Kind = ButtonKind.Danger, BackColor = Theme.Bg };
            _historyClearButton.Click += (sender, e) => ClearHistoryWithConfirm();
            _historyTopPanel.Controls.Add(_historyBackButton);
            _historyTopPanel.Controls.Add(_historyTitleLabel);
            _historyTopPanel.Controls.Add(_historyClearButton);
            _historyTopPanel.Resize += (sender, e) => LayoutHistoryTop();

            _historyEmptyPanel = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg, Visible = false };
            _historyMessageLabel = new Label
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.Bg,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(11.5f),
                TextAlign = ContentAlignment.MiddleCenter,
                AutoSize = false,
                UseMnemonic = false,
            };
            _historyEmptyPanel.Controls.Add(_historyMessageLabel);

            _historyResultsPanel = new Panel { Dock = DockStyle.Fill, BackColor = Theme.Bg, Visible = false };
            _historyList = new DarkListView { Dock = DockStyle.Fill };
            _historyList.Columns.Add("Video");
            _historyList.Columns.Add("Channel");
            _historyList.Columns.Add("Watched");
            _historyList.Columns.Add("Progress");
            _historyList.SetRightAlignedColumns(3);
            _historyList.ItemActivate += (sender, e) => ResumeSelectedHistory();
            _historyList.SelectedIndexChanged += (sender, e) => UpdateHistoryButtons();
            _historyList.Resize += (sender, e) => LayoutHistoryColumns();

            _historyActions = new Panel { Dock = DockStyle.Bottom, Height = 44, BackColor = Theme.Bg };
            _historyResumeButton = new FlatButton { Kind = ButtonKind.Secondary, BackColor = Theme.Bg, Enabled = false };
            _historyResumeButton.Click += (sender, e) => ResumeSelectedHistory();
            _historyRemoveButton = new FlatButton { Kind = ButtonKind.Secondary, BackColor = Theme.Bg, Enabled = false };
            _historyRemoveButton.Click += (sender, e) => RemoveSelectedHistory();
            _historyHintLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Faint,
                Font = Theme.Ui(8.5f),
                TextAlign = ContentAlignment.MiddleLeft,
                AutoEllipsis = true,
                UseMnemonic = false,
            };
            _historyActions.Controls.Add(_historyResumeButton);
            _historyActions.Controls.Add(_historyRemoveButton);
            _historyActions.Controls.Add(_historyHintLabel);
            _historyActions.Resize += (sender, e) => LayoutHistoryActions();

            _historyResultsPanel.Controls.Add(_historyList);
            _historyResultsPanel.Controls.Add(_historyActions);

            _historyView.Controls.Add(_historyEmptyPanel);
            _historyView.Controls.Add(_historyResultsPanel);
            _historyView.Controls.Add(_historyTopPanel);
        }

        private void LayoutHistoryTop()
        {
            if (_historyTopPanel == null) return;
            var width = _historyTopPanel.ClientSize.Width;
            _historyBackButton.Bounds = new Rectangle(0, 4, 76, 32);
            _historyClearButton.Bounds = new Rectangle(Math.Max(0, width - 124), 4, 124, 32);
            var titleWidth = Math.Max(80, width - 88 - 136);
            _historyTitleLabel.Bounds = new Rectangle(88, 2, titleWidth, 34);
        }

        private void LayoutHistoryActions()
        {
            if (_historyActions == null) return;
            _historyResumeButton.Bounds = new Rectangle(0, 6, 112, 32);
            _historyRemoveButton.Bounds = new Rectangle(118, 6, 100, 32);
            _historyHintLabel.Bounds = new Rectangle(230, 2, Math.Max(40, _historyActions.Width - 230), 36);
        }

        private void LayoutHistoryColumns()
        {
            if (_historyList == null || _historyList.Columns.Count < 4) return;
            var width = _historyList.HeaderWidth;
            if (width <= 0) return;
            const int channelWidth = 170;
            const int watchedWidth = 140;
            const int progressWidth = 122;
            var titleWidth = Math.Max(160, width - channelWidth - watchedWidth - progressWidth);
            _historyList.Columns[0].Width = titleWidth;
            _historyList.Columns[1].Width = channelWidth;
            _historyList.Columns[2].Width = watchedWidth;
            _historyList.Columns[3].Width = progressWidth;
        }

        private void UpdateHistoryButtons()
        {
            var hasSelection = _historyList != null && _historyList.SelectedItems.Count > 0;
            if (_historyResumeButton != null) _historyResumeButton.Enabled = hasSelection;
            if (_historyRemoveButton != null) _historyRemoveButton.Enabled = hasSelection;
        }

        private void RefreshHistoryList()
        {
            if (_historyList == null) return;
            var entries = _state.History;
            var culture = Loc.IsTurkish ? new CultureInfo("tr-TR") : new CultureInfo("en-US");
            _historyList.BeginUpdate();
            _historyList.Items.Clear();
            foreach (var entry in entries)
            {
                var item = new ListViewItem(string.IsNullOrEmpty(entry.Title) ? entry.VideoId : entry.Title) { Tag = entry };
                item.SubItems.Add(entry.Channel ?? "");
                item.SubItems.Add(entry.WatchedUtc.ToLocalTime().ToString("g", culture));
                item.SubItems.Add(entry.ProgressText);
                _historyList.Items.Add(item);
            }
            _historyList.EndUpdate();

            var any = entries.Count > 0;
            _historyEmptyPanel.Visible = !any;
            _historyResultsPanel.Visible = any;
            _historyList.SelectedItems.Clear();
            UpdateHistoryButtons();
            LayoutHistoryColumns();
            LayoutHistoryActions();
        }

        private void ResumeSelectedHistory()
        {
            if (_historyList.SelectedItems.Count == 0) return;
            var entry = _historyList.SelectedItems[0].Tag as HistoryEntry;
            if (entry == null) return;
            TimeSpan? duration = entry.DurationSeconds > 0 ? TimeSpan.FromSeconds(entry.DurationSeconds) : (TimeSpan?)null;
            OpenWatch(entry.VideoId, entry.Title, entry.Channel, duration, ViewKind.History);
        }

        private void RemoveSelectedHistory()
        {
            if (_historyList.SelectedItems.Count == 0) return;
            var entry = _historyList.SelectedItems[0].Tag as HistoryEntry;
            if (entry == null) return;
            _state.RemoveHistory(entry.VideoId);
            RefreshHistoryList();
        }

        private void ClearHistoryWithConfirm()
        {
            var answer = MessageBox.Show(
                this,
                Loc.T("historyClearConfirm"),
                Loc.T("historyTitle"),
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2);
            if (answer != DialogResult.Yes) return;
            _state.ClearHistory();
            RefreshHistoryList();
        }

        // ------------------------------------------------------------------
        // Settings view
        // ------------------------------------------------------------------

        private void BuildSettingsView()
        {
            _settingsView = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Theme.Bg,
                Padding = new Padding(24, 14, 24, 14),
                Visible = false,
            };

            _settingsTopPanel = new Panel { Dock = DockStyle.Top, Height = 44, BackColor = Theme.Bg };
            _settingsBackButton = new FlatButton { Kind = ButtonKind.Ghost, BackColor = Theme.Bg };
            _settingsBackButton.Click += (sender, e) => ShowView(ViewKind.Search);
            _settingsTitleLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Bg,
                ForeColor = Theme.Fg,
                Font = Theme.Brand(17f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
                AutoEllipsis = true,
            };
            _settingsTopPanel.Controls.Add(_settingsBackButton);
            _settingsTopPanel.Controls.Add(_settingsTitleLabel);
            _settingsTopPanel.Resize += (sender, e) => LayoutSettingsTop();

            _settingsCard = new Panel { Dock = DockStyle.Top, Height = 352, BackColor = Theme.Surface };
            _settingsCard.Paint += SettingsCard_Paint;
            _settingsCard.Resize += (sender, e) => LayoutSettingsCard();

            _settingsLanguageLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Surface,
                ForeColor = Theme.Fg,
                Font = Theme.Ui(10.5f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
            };
            _languageEnRadio = new RadioButton
            {
                FlatStyle = FlatStyle.Flat,
                BackColor = Theme.Surface,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(10f),
                AutoSize = false,
                UseMnemonic = false,
            };
            _languageTrRadio = new RadioButton
            {
                FlatStyle = FlatStyle.Flat,
                BackColor = Theme.Surface,
                ForeColor = Theme.FgSoft,
                Font = Theme.Ui(10f),
                AutoSize = false,
                UseMnemonic = false,
            };
            _languageEnRadio.CheckedChanged += LanguageRadio_CheckedChanged;
            _languageTrRadio.CheckedChanged += LanguageRadio_CheckedChanged;

            _telemetryCheck = new CheckBox
            {
                FlatStyle = FlatStyle.Flat,
                BackColor = Theme.Surface,
                ForeColor = Theme.Fg,
                Font = Theme.Ui(10.5f, FontStyle.Bold),
                AutoSize = false,
                UseMnemonic = false,
            };
            _telemetryCheck.CheckedChanged += TelemetryCheck_CheckedChanged;
            _telemetryNoteLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Surface,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(9f),
                TextAlign = ContentAlignment.TopLeft,
                UseMnemonic = false,
            };

            _settingsPrivacyButton = new FlatButton { Kind = ButtonKind.Secondary, BackColor = Theme.Surface };
            _settingsPrivacyButton.Click += (sender, e) => OpenPrivacyPolicy();
            _settingsClearButton = new FlatButton { Kind = ButtonKind.Danger, BackColor = Theme.Surface };
            _settingsClearButton.Click += (sender, e) => ClearHistoryWithConfirm();

            _settingsVersionLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Surface,
                ForeColor = Theme.Muted,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
                AutoEllipsis = true,
            };
            _settingsHintLabel = new Label
            {
                AutoSize = false,
                BackColor = Theme.Surface,
                ForeColor = Theme.Faint,
                Font = Theme.Ui(8.75f),
                TextAlign = ContentAlignment.MiddleLeft,
                UseMnemonic = false,
                AutoEllipsis = true,
            };

            _settingsCard.Controls.Add(_settingsLanguageLabel);
            _settingsCard.Controls.Add(_languageEnRadio);
            _settingsCard.Controls.Add(_languageTrRadio);
            _settingsCard.Controls.Add(_telemetryCheck);
            _settingsCard.Controls.Add(_telemetryNoteLabel);
            _settingsCard.Controls.Add(_settingsPrivacyButton);
            _settingsCard.Controls.Add(_settingsClearButton);
            _settingsCard.Controls.Add(_settingsVersionLabel);
            _settingsCard.Controls.Add(_settingsHintLabel);

            _settingsView.Controls.Add(_settingsCard);
            _settingsView.Controls.Add(_settingsTopPanel);
        }

        private void LayoutSettingsTop()
        {
            if (_settingsTopPanel == null) return;
            _settingsBackButton.Bounds = new Rectangle(0, 4, 76, 32);
            _settingsTitleLabel.Bounds = new Rectangle(88, 2, Math.Max(80, _settingsTopPanel.ClientSize.Width - 88), 34);
        }

        private void LayoutSettingsCard()
        {
            if (_settingsCard == null) return;
            var width = _settingsCard.ClientSize.Width;
            _settingsLanguageLabel.Bounds = new Rectangle(22, 16, Math.Max(80, width - 44), 24);
            _languageEnRadio.Bounds = new Rectangle(22, 48, 128, 24);
            _languageTrRadio.Bounds = new Rectangle(156, 48, 128, 24);
            _telemetryCheck.Bounds = new Rectangle(22, 124, Math.Max(80, width - 44), 24);
            _telemetryNoteLabel.Bounds = new Rectangle(44, 154, Math.Max(80, width - 68), 62);
            _settingsPrivacyButton.Bounds = new Rectangle(22, 240, 168, 34);
            _settingsClearButton.Bounds = new Rectangle(200, 240, 208, 34);
            _settingsVersionLabel.Bounds = new Rectangle(22, 294, Math.Max(80, width - 44), 20);
            _settingsHintLabel.Bounds = new Rectangle(22, 318, Math.Max(80, width - 44), 20);
        }

        private void SettingsCard_Paint(object sender, PaintEventArgs e)
        {
            var g = e.Graphics;
            using (var pen = new Pen(Theme.Line))
            {
                g.DrawRectangle(pen, 0, 0, _settingsCard.Width - 1, _settingsCard.Height - 1);
                g.DrawLine(pen, 22, 108, _settingsCard.Width - 22, 108);
                g.DrawLine(pen, 22, 224, _settingsCard.Width - 22, 224);
            }
        }

        private void RefreshSettingsUi()
        {
            if (_languageEnRadio == null) return;
            _updatingSettingsUi = true;
            try
            {
                _languageEnRadio.Checked = !Loc.IsTurkish;
                _languageTrRadio.Checked = Loc.IsTurkish;
                _telemetryCheck.Checked = _state.TelemetryEnabled;
            }
            finally
            {
                _updatingSettingsUi = false;
            }
        }

        private void LanguageRadio_CheckedChanged(object sender, EventArgs e)
        {
            if (_updatingSettingsUi) return;
            var radio = sender as RadioButton;
            if (radio == null || !radio.Checked) return;
            var next = radio == _languageTrRadio ? Loc.Turkish : Loc.English;
            if (next == Loc.Language) return;
            Loc.SetLanguage(next);
            _state.Language = next;
            _state.SaveSettings();
            ApplyLanguage();
        }

        private void TelemetryCheck_CheckedChanged(object sender, EventArgs e)
        {
            if (_updatingSettingsUi) return;
            _state.TelemetryEnabled = _telemetryCheck.Checked;
            _state.SaveSettings();
            if (_telemetryCheck.Checked) Telemetry.PingIfDue(_state);
        }

        private void OpenPrivacyPolicy()
        {
            if (OpenUrl("https://subhan-mammadli.github.io/murakebe/privacy.html"))
            {
                _settingsHintLabel.Text = Loc.T("settingsHint");
            }
            else
            {
                _settingsHintLabel.Text = Loc.T("openFailed");
            }
        }

        private static bool OpenUrl(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                return true;
            }
            catch
            {
                return false;
            }
        }
    }
}
