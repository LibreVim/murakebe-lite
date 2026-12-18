using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace Murakebe.Lite.UI
{
    public static class Theme
    {
        public static readonly Color Bg = Color.FromArgb(11, 15, 20);
        public static readonly Color BgDeep = Color.FromArgb(8, 11, 15);
        public static readonly Color TopBar = Color.FromArgb(14, 20, 28);
        public static readonly Color Surface = Color.FromArgb(16, 21, 28);
        public static readonly Color Surface2 = Color.FromArgb(20, 26, 34);
        public static readonly Color Elevated = Color.FromArgb(25, 34, 45);
        public static readonly Color Selected = Color.FromArgb(27, 42, 58);
        public static readonly Color Fg = Color.FromArgb(242, 234, 217);
        public static readonly Color FgSoft = Color.FromArgb(216, 208, 193);
        public static readonly Color Muted = Color.FromArgb(152, 161, 171);
        public static readonly Color Faint = Color.FromArgb(107, 116, 128);
        public static readonly Color Gold = Color.FromArgb(201, 164, 92);
        public static readonly Color GoldBright = Color.FromArgb(224, 191, 122);
        public static readonly Color GoldDark = Color.FromArgb(160, 127, 66);
        public static readonly Color Turquoise = Color.FromArgb(58, 166, 160);
        public static readonly Color Line = Color.FromArgb(35, 45, 58);
        public static readonly Color LineStrong = Color.FromArgb(60, 74, 90);
        public static readonly Color Danger = Color.FromArgb(212, 113, 95);

        public static Font Ui(float points, FontStyle style = FontStyle.Regular)
        {
            return new Font("Segoe UI", points, style, GraphicsUnit.Point);
        }

        public static Font Brand(float points, FontStyle style = FontStyle.Regular)
        {
            return new Font("Palatino Linotype", points, style, GraphicsUnit.Point);
        }

        public static GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            var path = new GraphicsPath();
            if (bounds.Width <= 0 || bounds.Height <= 0)
            {
                path.AddRectangle(bounds);
                return path;
            }
            var diameter = Math.Min(radius * 2, Math.Min(bounds.Width, bounds.Height));
            if (diameter <= 1)
            {
                path.AddRectangle(bounds);
                return path;
            }
            var arc = new Rectangle(bounds.Location, new Size(diameter, diameter));
            path.AddArc(arc, 180, 90);
            arc.X = bounds.Right - diameter;
            path.AddArc(arc, 270, 90);
            arc.Y = bounds.Bottom - diameter;
            path.AddArc(arc, 0, 90);
            arc.X = bounds.Left;
            path.AddArc(arc, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static void TryDarkTitleBar(IntPtr handle)
        {
            try
            {
                if (Environment.OSVersion.Version.Major >= 10)
                {
                    var enabled = 1;
                    DwmSetWindowAttribute(handle, 20, ref enabled, sizeof(int));
                }
            }
            catch
            {
                // Older Windows versions simply keep their native title bar.
            }
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    }

    public enum ButtonKind
    {
        Primary,
        Secondary,
        Ghost,
        Danger,
    }

    /// <summary>Flat, theme-aware button drawn by hand so no visual-style quirks leak in.</summary>
    public sealed class FlatButton : Button
    {
        private bool _hover;
        private bool _down;

        public ButtonKind Kind { get; set; }

        public FlatButton()
        {
            SetStyle(
                ControlStyles.UserPaint
                | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer
                | ControlStyles.ResizeRedraw,
                true);
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            UseVisualStyleBackColor = false;
            Cursor = Cursors.Hand;
            TabStop = true;
            Font = Theme.Ui(9f, FontStyle.Bold);
            BackColor = Theme.Bg;
            ForeColor = Theme.Fg;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            _hover = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = false;
            _down = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs mevent)
        {
            if (mevent.Button == MouseButtons.Left) _down = true;
            Invalidate();
            base.OnMouseDown(mevent);
        }

        protected override void OnMouseUp(MouseEventArgs mevent)
        {
            _down = false;
            Invalidate();
            base.OnMouseUp(mevent);
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            Invalidate();
            base.OnEnabledChanged(e);
        }

        protected override void OnGotFocus(EventArgs e)
        {
            Invalidate();
            base.OnGotFocus(e);
        }

        protected override void OnLostFocus(EventArgs e)
        {
            Invalidate();
            base.OnLostFocus(e);
        }

        protected override void OnTextChanged(EventArgs e)
        {
            Invalidate();
            base.OnTextChanged(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(0, 0, Width - 1, Height - 1);

            Color fill;
            Color border;
            Color text;
            if (!Enabled)
            {
                fill = Kind == ButtonKind.Primary || Kind == ButtonKind.Secondary ? Theme.Surface : BackColor;
                border = Kind == ButtonKind.Primary ? Theme.Surface : Theme.Line;
                text = Theme.Faint;
            }
            else
            {
                switch (Kind)
                {
                    case ButtonKind.Primary:
                        fill = _down ? Theme.GoldDark : (_hover ? Theme.GoldBright : Theme.Gold);
                        border = fill;
                        text = Theme.Bg;
                        break;
                    case ButtonKind.Secondary:
                        fill = _down ? Theme.Surface : (_hover ? Theme.Elevated : Theme.Surface2);
                        border = _hover ? Theme.LineStrong : Theme.Line;
                        text = Theme.Fg;
                        break;
                    case ButtonKind.Danger:
                        fill = _hover ? Color.FromArgb(42, 27, 26) : BackColor;
                        border = _hover ? Color.FromArgb(90, 50, 44) : BackColor;
                        text = Theme.Danger;
                        break;
                    default:
                        fill = _down ? Theme.Surface2 : (_hover ? Theme.Surface2 : BackColor);
                        border = fill;
                        text = _hover ? Theme.Fg : Theme.FgSoft;
                        break;
                }
            }

            if (Kind != ButtonKind.Ghost && Kind != ButtonKind.Danger || fill != BackColor)
            {
                using (var path = Theme.RoundedRect(rect, 4))
                using (var brush = new SolidBrush(fill))
                {
                    g.FillPath(brush, path);
                }
            }
            if (Kind != ButtonKind.Ghost && Kind != ButtonKind.Danger && border != fill)
            {
                using (var path = Theme.RoundedRect(rect, 4))
                using (var pen = new Pen(border))
                {
                    g.DrawPath(pen, path);
                }
            }

            if (Focused && ShowFocusCues)
            {
                var focusRect = Rectangle.Inflate(rect, -2, -2);
                using (var path = Theme.RoundedRect(focusRect, 3))
                using (var pen = new Pen(Kind == ButtonKind.Primary ? Theme.Bg : Theme.Turquoise, 1f))
                {
                    pen.DashStyle = DashStyle.Dot;
                    g.DrawPath(pen, path);
                }
            }

            var flags = TextFormatFlags.HorizontalCenter
                | TextFormatFlags.VerticalCenter
                | TextFormatFlags.EndEllipsis
                | TextFormatFlags.SingleLine
                | TextFormatFlags.NoPrefix;
            var textRect = new Rectangle(4, 1, Math.Max(0, Width - 8), Math.Max(0, Height - 2));
            TextRenderer.DrawText(g, Text, Font, textRect, text, flags);
        }
    }

    public sealed class FlatProgressBar : Control
    {
        private int _value;

        public int Value
        {
            get { return _value; }
            set
            {
                var next = Math.Max(0, Math.Min(100, value));
                if (next == _value) return;
                _value = next;
                Invalidate();
            }
        }

        public Color BarColor { get; set; }

        public FlatProgressBar()
        {
            SetStyle(
                ControlStyles.UserPaint
                | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer
                | ControlStyles.ResizeRedraw,
                true);
            TabStop = false;
            Height = 6;
            BackColor = Theme.Bg;
            BarColor = Theme.Gold;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            var track = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var path = Theme.RoundedRect(track, Height / 2))
            using (var brush = new SolidBrush(Theme.Surface2))
            {
                g.FillPath(brush, path);
            }
            if (_value <= 0) return;
            var fillWidth = Math.Max(Height, (int)Math.Round(track.Width * (_value / 100.0)));
            if (fillWidth > Width) fillWidth = Width;
            var fill = new Rectangle(0, 0, fillWidth, Height);
            using (var path = Theme.RoundedRect(fill, Height / 2))
            using (var brush = new SolidBrush(BarColor))
            {
                g.FillPath(brush, path);
            }
        }
    }

    /// <summary>
    /// Round play/pause toggle, drawn like the YouTube player control: a
    /// circular button with a triangle while playing is stopped and two bars
    /// while it plays. No separate stop button exists.
    /// </summary>
    public sealed class RoundMediaButton : Control
    {
        private bool _hover;
        private bool _down;
        private bool _isPlaying;

        public RoundMediaButton()
        {
            SetStyle(
                ControlStyles.UserPaint
                | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer
                | ControlStyles.ResizeRedraw
                | ControlStyles.Selectable,
                true);
            Cursor = Cursors.Hand;
            TabStop = true;
            Size = new Size(40, 40);
        }

        public bool IsPlaying
        {
            get { return _isPlaying; }
            set
            {
                if (_isPlaying == value) return;
                _isPlaying = value;
                Invalidate();
            }
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            _hover = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = false;
            _down = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs mevent)
        {
            if (mevent.Button == MouseButtons.Left) _down = true;
            Invalidate();
            base.OnMouseDown(mevent);
        }

        protected override void OnMouseUp(MouseEventArgs mevent)
        {
            _down = false;
            Invalidate();
            base.OnMouseUp(mevent);
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            Invalidate();
            base.OnEnabledChanged(e);
        }

        protected override void OnGotFocus(EventArgs e)
        {
            Invalidate();
            base.OnGotFocus(e);
        }

        protected override void OnLostFocus(EventArgs e)
        {
            Invalidate();
            base.OnLostFocus(e);
        }

        protected override bool IsInputKey(Keys keyData)
        {
            return keyData == Keys.Space || base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Space || e.KeyCode == Keys.Enter)
            {
                e.Handled = true;
                e.SuppressKeyPress = true;
                OnClick(EventArgs.Empty);
                return;
            }
            base.OnKeyDown(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;

            var circle = new Rectangle(1, 1, Math.Max(2, Width - 2), Math.Max(2, Height - 2));
            Color fill;
            Color border;
            Color glyph;
            if (!Enabled)
            {
                fill = Theme.Surface;
                border = Theme.Line;
                glyph = Theme.Faint;
            }
            else if (_down)
            {
                fill = Theme.Selected;
                border = Theme.Gold;
                glyph = Theme.Fg;
            }
            else if (_hover)
            {
                fill = Theme.Elevated;
                border = Theme.Gold;
                glyph = Theme.Fg;
            }
            else
            {
                fill = Theme.Surface2;
                border = Theme.LineStrong;
                glyph = Theme.Fg;
            }

            using (var brush = new SolidBrush(fill))
            {
                g.FillEllipse(brush, circle);
            }
            using (var pen = new Pen(border))
            {
                g.DrawEllipse(pen, circle);
            }

            var centerX = Width / 2f;
            var centerY = Height / 2f;
            using (var brush = new SolidBrush(glyph))
            {
                if (_isPlaying)
                {
                    var barWidth = Math.Max(3f, Width * 0.09f);
                    var barHeight = Math.Max(10f, Height * 0.36f);
                    var gap = Math.Max(3f, Width * 0.11f);
                    g.FillRectangle(brush, centerX - gap / 2f - barWidth, centerY - barHeight / 2f, barWidth, barHeight);
                    g.FillRectangle(brush, centerX + gap / 2f, centerY - barHeight / 2f, barWidth, barHeight);
                }
                else
                {
                    var size = Math.Max(12f, Height * 0.42f);
                    var left = centerX - size * 0.32f;
                    var points = new[]
                    {
                        new PointF(left, centerY - size / 2f),
                        new PointF(left, centerY + size / 2f),
                        new PointF(centerX + size * 0.55f, centerY),
                    };
                    g.FillPolygon(brush, points);
                }
            }

            if (Focused && ShowFocusCues)
            {
                var ring = new Rectangle(3, 3, Math.Max(2, Width - 6), Math.Max(2, Height - 6));
                using (var pen = new Pen(Theme.Turquoise))
                {
                    g.DrawEllipse(pen, ring);
                }
            }
        }
    }

    /// <summary>Small slider without the default Windows chrome. Value changes fire only for user input.</summary>
    public sealed class FlatSlider : Control
    {
        private int _minimum;
        private int _maximum = 100;
        private int _value;
        private bool _dragging;

        public event EventHandler ValueChanged;
        public event EventHandler UserSeek;

        public int Minimum
        {
            get { return _minimum; }
            set
            {
                _minimum = value;
                if (_maximum < _minimum) _maximum = _minimum;
                _value = Math.Max(_minimum, Math.Min(_maximum, _value));
                Invalidate();
            }
        }

        public int Maximum
        {
            get { return _maximum; }
            set
            {
                _maximum = Math.Max(_minimum, value);
                _value = Math.Max(_minimum, Math.Min(_maximum, _value));
                Invalidate();
            }
        }

        public int Value
        {
            get { return _value; }
        }

        public bool IsDragging
        {
            get { return _dragging; }
        }

        public FlatSlider()
        {
            SetStyle(
                ControlStyles.UserPaint
                | ControlStyles.AllPaintingInWmPaint
                | ControlStyles.OptimizedDoubleBuffer
                | ControlStyles.ResizeRedraw,
                true);
            Height = 24;
            TabStop = true;
            Cursor = Cursors.Hand;
            BackColor = Theme.Bg;
            Font = Theme.Ui(9f);
        }

        public void SetValueSilent(int value)
        {
            var next = Math.Max(_minimum, Math.Min(_maximum, value));
            if (next == _value) return;
            _value = next;
            Invalidate();
        }

        private void SetValueFromUser(int value)
        {
            var next = Math.Max(_minimum, Math.Min(_maximum, value));
            if (next == _value) return;
            _value = next;
            Invalidate();
            var handler = ValueChanged;
            if (handler != null) handler(this, EventArgs.Empty);
        }

        private int ValueFromX(int x)
        {
            var left = 7.0;
            var right = Math.Max(left + 1, Width - 8.0);
            var ratio = (x - left) / (right - left);
            ratio = Math.Max(0.0, Math.Min(1.0, ratio));
            return _minimum + (int)Math.Round((_maximum - _minimum) * ratio);
        }

        private float XFromValue()
        {
            var left = 7.0f;
            var right = Math.Max(left + 1, Width - 8.0f);
            var range = Math.Max(1, _maximum - _minimum);
            var ratio = (_value - _minimum) / (float)range;
            return left + (right - left) * Math.Max(0f, Math.Min(1f, ratio));
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (!Enabled || e.Button != MouseButtons.Left) return;
            Focus();
            _dragging = true;
            Capture = true;
            SetValueFromUser(ValueFromX(e.X));
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (_dragging) SetValueFromUser(ValueFromX(e.X));
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!_dragging) return;
            _dragging = false;
            Capture = false;
            SetValueFromUser(ValueFromX(e.X));
            var handler = UserSeek;
            if (handler != null) handler(this, EventArgs.Empty);
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            base.OnMouseCaptureChanged(e);
            if (!Capture) _dragging = false;
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Left || keyData == Keys.Right || keyData == Keys.Up || keyData == Keys.Down
                || keyData == Keys.PageUp || keyData == Keys.PageDown || keyData == Keys.Home || keyData == Keys.End)
            {
                return true;
            }
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (!Enabled) return;
            var next = _value;
            var step = Math.Max(1, (_maximum - _minimum) / 100);
            if (e.KeyCode == Keys.Left || e.KeyCode == Keys.Down) next -= step;
            else if (e.KeyCode == Keys.Right || e.KeyCode == Keys.Up) next += step;
            else if (e.KeyCode == Keys.PageDown) next -= step * 10;
            else if (e.KeyCode == Keys.PageUp) next += step * 10;
            else if (e.KeyCode == Keys.Home) next = _minimum;
            else if (e.KeyCode == Keys.End) next = _maximum;
            else return;
            SetValueFromUser(next);
            var handler = UserSeek;
            if (handler != null) handler(this, EventArgs.Empty);
            e.Handled = true;
        }

        protected override void OnGotFocus(EventArgs e)
        {
            Invalidate();
            base.OnGotFocus(e);
        }

        protected override void OnLostFocus(EventArgs e)
        {
            Invalidate();
            base.OnLostFocus(e);
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            Invalidate();
            base.OnEnabledChanged(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            var centerY = Height / 2f;
            var left = 7f;
            var right = Math.Max(left + 1, Width - 8f);
            var track = new RectangleF(left, centerY - 2f, right - left, 4f);
            using (var brush = new SolidBrush(Theme.Surface2))
            {
                g.FillRectangle(brush, track);
            }
            var thumbX = XFromValue();
            if (Enabled && thumbX > left)
            {
                using (var brush = new SolidBrush(Theme.Gold))
                {
                    g.FillRectangle(brush, left, centerY - 2f, thumbX - left, 4f);
                }
            }
            var thumbColor = !Enabled ? Theme.Faint : (Focused || _dragging ? Theme.GoldBright : Theme.Fg);
            using (var brush = new SolidBrush(thumbColor))
            {
                g.FillEllipse(brush, thumbX - 5.5f, centerY - 5.5f, 11f, 11f);
            }
            if (Focused && ShowFocusCues)
            {
                using (var pen = new Pen(Theme.Turquoise))
                {
                    g.DrawEllipse(pen, thumbX - 7.5f, centerY - 7.5f, 15f, 15f);
                }
            }
        }
    }

    /// <summary>Owner-drawn dark list view with a quiet header and a gold marker on the selection.</summary>
    public sealed class DarkListView : ListView
    {
        private const int ThumbWidth = 160;
        private const int ThumbHeight = 90;
        private const int ThumbGap = 12;

        private readonly HashSet<int> _rightAligned = new HashSet<int>();
        private readonly Dictionary<string, Image> _thumbnails = new Dictionary<string, Image>();
        private bool _showThumbnails;

        public DarkListView()
        {
            OwnerDraw = true;
            View = View.Details;
            FullRowSelect = true;
            HideSelection = false;
            MultiSelect = false;
            BorderStyle = BorderStyle.None;
            HeaderStyle = ColumnHeaderStyle.Nonclickable;
            LabelEdit = false;
            UseCompatibleStateImageBehavior = false;
            BackColor = Theme.Surface;
            ForeColor = Theme.Fg;
            Font = Theme.Ui(9.5f);
            SmallImageList = new ImageList { ImageSize = new Size(1, 32) };
            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint, true);
        }

        /// <summary>When on, the first column leaves room for a 16:9 thumbnail.</summary>
        public bool ShowThumbnails
        {
            get { return _showThumbnails; }
            set
            {
                if (_showThumbnails == value) return;
                _showThumbnails = value;
                // ListView takes the row height from the image list; the
                // pictures themselves are painted by hand below. A 16:9 tile
                // like YouTube's search list, with a little breathing room.
                if (SmallImageList != null) SmallImageList.ImageSize = new Size(1, value ? ThumbHeight + 10 : 32);
                Invalidate();
            }
        }

        public void SetThumbnail(string key, Image image)
        {
            if (string.IsNullOrEmpty(key) || image == null)
            {
                if (image != null) image.Dispose();
                return;
            }
            Image previous;
            if (_thumbnails.TryGetValue(key, out previous) && previous != null && !ReferenceEquals(previous, image))
            {
                previous.Dispose();
            }
            _thumbnails[key] = image;
            Invalidate();
        }

        public void ClearThumbnails()
        {
            foreach (var image in _thumbnails.Values)
            {
                if (image != null) image.Dispose();
            }
            _thumbnails.Clear();
            Invalidate();
        }

        /// <summary>
        /// Width the header can actually show. The column widths must add up
        /// to exactly this, otherwise the leftover strip is painted white by
        /// the common controls and the last header is ellipsised.
        /// </summary>
        public int HeaderWidth
        {
            get
            {
                if (!IsHandleCreated) return ClientSize.Width;
                var header = NativeMethods.SendMessage(Handle, 0x101F /* LVM_GETHEADER */, IntPtr.Zero, IntPtr.Zero);
                if (header == IntPtr.Zero) return ClientSize.Width;
                NativeMethods.RECT rect;
                if (!NativeMethods.GetClientRect(header, out rect)) return ClientSize.Width;
                var width = rect.Right - rect.Left;
                return width > 0 ? width : ClientSize.Width;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) ClearThumbnails();
            base.Dispose(disposing);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // A white scrollbar on a black list is the loudest thing on the
            // screen. Windows 10 1809+ honours the dark theme; older systems
            // ignore the call and keep their own scrollbar.
            NativeMethods.ApplyDarkScrollbar(Handle);
        }

        public void SetRightAlignedColumns(params int[] indexes)
        {
            _rightAligned.Clear();
            if (indexes != null)
            {
                foreach (var index in indexes) _rightAligned.Add(index);
            }
        }

        protected override void OnDrawColumnHeader(DrawListViewColumnHeaderEventArgs e)
        {
            var g = e.Graphics;
            using (var brush = new SolidBrush(Theme.Surface2))
            {
                g.FillRectangle(brush, e.Bounds);
            }
            using (var pen = new Pen(Theme.Line))
            {
                g.DrawLine(pen, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
            }
            var right = _rightAligned.Contains(e.ColumnIndex);
            var textRect = new Rectangle(e.Bounds.Left + 10, e.Bounds.Top + 1, Math.Max(0, e.Bounds.Width - 18), e.Bounds.Height - 2);
            var flags = TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix;
            flags |= right ? TextFormatFlags.Right : TextFormatFlags.Left;
            using (var font = Theme.Ui(8.5f, FontStyle.Bold))
            {
                TextRenderer.DrawText(g, e.Header.Text, font, textRect, Theme.Muted, flags);
            }
            e.DrawDefault = false;
        }

        protected override void OnDrawItem(DrawListViewItemEventArgs e)
        {
            e.DrawDefault = false;
        }

        protected override void OnDrawSubItem(DrawListViewSubItemEventArgs e)
        {
            var g = e.Graphics;
            var selected = e.Item.Selected;
            var background = selected
                ? Theme.Selected
                : (e.ItemIndex % 2 == 0 ? Theme.Surface : Color.FromArgb(14, 19, 26));
            using (var brush = new SolidBrush(background))
            {
                g.FillRectangle(brush, e.Bounds);
            }
            if (e.ColumnIndex == 0 && selected)
            {
                using (var brush = new SolidBrush(Theme.Gold))
                {
                    g.FillRectangle(brush, e.Bounds.Left, e.Bounds.Top, 3, e.Bounds.Height);
                }
            }
            using (var pen = new Pen(Color.FromArgb(20, 28, 38)))
            {
                g.DrawLine(pen, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
            }

            var right = _rightAligned.Contains(e.ColumnIndex);
            var leftPad = e.ColumnIndex == 0 ? 14 : 10;
            var showThumbnail = _showThumbnails && e.ColumnIndex == 0;
            if (showThumbnail)
            {
                var thumbTop = e.Bounds.Top + Math.Max(2, (e.Bounds.Height - ThumbHeight) / 2);
                var thumbRect = new Rectangle(e.Bounds.Left + ThumbGap, thumbTop, ThumbWidth, ThumbHeight);
                Image thumbnail;
                if (!string.IsNullOrEmpty(e.Item.Name) && _thumbnails.TryGetValue(e.Item.Name, out thumbnail) && thumbnail != null)
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                    g.DrawImage(thumbnail, thumbRect);
                }
                else
                {
                    using (var brush = new SolidBrush(Theme.Surface2))
                    {
                        g.FillRectangle(brush, thumbRect);
                    }
                    using (var pen = new Pen(Theme.Line))
                    {
                        g.DrawRectangle(pen, thumbRect.Left, thumbRect.Top, thumbRect.Width - 1, thumbRect.Height - 1);
                    }
                }
                leftPad += ThumbWidth + ThumbGap;
            }
            var textRect = new Rectangle(
                e.Bounds.Left + leftPad,
                e.Bounds.Top,
                Math.Max(0, e.Bounds.Width - leftPad - 10),
                e.Bounds.Height - 1);
            var flags = TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix;
            flags |= right ? TextFormatFlags.Right : TextFormatFlags.Left;
            var color = selected ? Theme.Fg : (e.ColumnIndex == 0 ? Theme.FgSoft : Theme.Muted);
            var text = e.SubItem != null ? e.SubItem.Text : "";
            TextRenderer.DrawText(g, text, Font, textRect, color, flags);
            e.DrawDefault = false;
        }
    }

    public static class NativeMethods
    {
        private const int EmSetCueBanner = 0x1501;

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, string lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);

        [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)]
        private static extern int SetWindowTheme(IntPtr hWnd, string subAppName, string subIdList);

        /// <summary>Asks the system theme engine for a dark scrollbar, best effort.</summary>
        public static void ApplyDarkScrollbar(IntPtr handle)
        {
            try
            {
                if (handle == IntPtr.Zero) return;
                SetWindowTheme(handle, "DarkMode_Explorer", null);
            }
            catch
            {
                // Windows 7 has no dark scrollbar; the default one is fine.
            }
        }

        public static void SetCueBanner(TextBox textBox, string text)
        {
            try
            {
                if (textBox != null && textBox.IsHandleCreated)
                {
                    SendMessage(textBox.Handle, EmSetCueBanner, new IntPtr(1), text ?? "");
                }
            }
            catch
            {
                // The placeholder is a nicety; older themes may ignore it.
            }
        }
    }
}
