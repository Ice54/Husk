// Dark theme, owner-drawn cover grid and small UI helpers.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace Husk
{
    static class Theme
    {
        public static float Scale = 1f;
        public static Color Bg = Color.FromArgb(20, 19, 18);
        public static Color Panel = Color.FromArgb(29, 28, 26);
        public static Color Panel2 = Color.FromArgb(40, 38, 35);
        public static Color Border = Color.FromArgb(58, 55, 50);
        public static Color Text = Color.FromArgb(236, 231, 223);
        public static Color Muted = Color.FromArgb(154, 148, 138);
        public static Color Accent = Color.FromArgb(224, 164, 88);
        public static Color AccentHover = Color.FromArgb(238, 186, 118);
        public static Color Good = Color.FromArgb(143, 191, 127);
        public static Color Bad = Color.FromArgb(229, 115, 106);
        public static Font Base, Bold, Small, Big, Title;

        public static int S(int v) { return (int)Math.Round(v * Scale); }

        public static void Init(float scale)
        {
            Scale = scale;
            Base = new Font("Segoe UI", 9.5f);
            Bold = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            Small = new Font("Segoe UI", 8.5f);
            Big = new Font("Segoe UI Semibold", 12f);
            Title = new Font("Segoe UI Semibold", 18f);
        }

        public static Color AccentFor(string s)
        {
            int h = 17;
            foreach (char c in (s ?? "")) h = h * 31 + c;
            double hue = (Math.Abs(h) % 360);
            return FromHsv(hue, 0.55, 0.62);
        }

        static Color FromHsv(double h, double s, double v)
        {
            double c = v * s, x = c * (1 - Math.Abs((h / 60.0) % 2 - 1)), m = v - c;
            double r = 0, g = 0, b = 0;
            if (h < 60) { r = c; g = x; }
            else if (h < 120) { r = x; g = c; }
            else if (h < 180) { g = c; b = x; }
            else if (h < 240) { g = x; b = c; }
            else if (h < 300) { r = x; b = c; }
            else { r = c; b = x; }
            return Color.FromArgb((int)((r + m) * 255), (int)((g + m) * 255), (int)((b + m) * 255));
        }

        public static GraphicsPath RoundRect(Rectangle r, int radius)
        {
            int d = radius * 2;
            GraphicsPath p = new GraphicsPath();
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
    }

    static class Ui
    {
        public static Button Btn(string text, EventHandler onClick, bool primary)
        {
            Button b = new Button();
            b.Text = text;
            b.AutoSize = true;
            b.AutoSizeMode = AutoSizeMode.GrowAndShrink;
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = 0;
            b.UseVisualStyleBackColor = false;
            b.Font = primary ? Theme.Bold : Theme.Base;
            b.ForeColor = primary ? Color.White : Theme.Text;
            b.BackColor = primary ? Theme.Accent : Theme.Panel2;
            b.FlatAppearance.MouseOverBackColor = primary ? Theme.AccentHover : Theme.Border;
            b.Padding = new Padding(Theme.S(primary ? 14 : 8), Theme.S(primary ? 6 : 3), Theme.S(primary ? 14 : 8), Theme.S(primary ? 6 : 3));
            b.Margin = new Padding(0, 0, Theme.S(8), Theme.S(6));
            b.Cursor = Cursors.Hand;
            if (onClick != null) b.Click += onClick;
            return b;
        }

        public static Label Lbl(string text, bool muted)
        {
            Label l = new Label();
            l.Text = text;
            l.AutoSize = true;
            l.ForeColor = muted ? Theme.Muted : Theme.Text;
            l.BackColor = Color.Transparent;
            l.Font = Theme.Base;
            l.Margin = new Padding(0, Theme.S(6), Theme.S(8), 0);
            return l;
        }

        public static CheckBox Chk(string text, bool on)
        {
            CheckBox c = new CheckBox();
            c.Text = text;
            c.Checked = on;
            c.AutoSize = true;
            c.FlatStyle = FlatStyle.Standard;
            c.ForeColor = Theme.Text;
            c.BackColor = Color.Transparent;
            c.Font = Theme.Base;
            c.Margin = new Padding(0, Theme.S(8), Theme.S(14), 0);
            return c;
        }

        public static TextBox Txt(int width)
        {
            TextBox t = new TextBox();
            t.BackColor = Theme.Panel2;
            t.ForeColor = Theme.Text;
            t.BorderStyle = BorderStyle.FixedSingle;
            t.Font = Theme.Base;
            t.Width = Theme.S(width);
            t.Margin = new Padding(0, Theme.S(3), Theme.S(8), Theme.S(6));
            return t;
        }

        public static ComboBox Combo(int width, ComboBoxStyle style)
        {
            ComboBox c = new ComboBox();
            c.DropDownStyle = style;
            c.FlatStyle = FlatStyle.Flat;
            c.BackColor = Theme.Panel2;
            c.ForeColor = Theme.Text;
            c.Font = Theme.Base;
            c.Width = Theme.S(width);
            c.Margin = new Padding(0, Theme.S(3), Theme.S(8), Theme.S(6));
            return c;
        }

        public static FlowLayoutPanel Flow()
        {
            FlowLayoutPanel f = new FlowLayoutPanel();
            f.AutoSize = true;
            f.AutoSizeMode = AutoSizeMode.GrowAndShrink;
            f.WrapContents = true;
            f.Dock = DockStyle.Fill;
            f.Margin = new Padding(0);
            f.BackColor = Color.Transparent;
            return f;
        }

        public static void StyleList(ListView lv)
        {
            lv.BackColor = Theme.Panel;
            lv.ForeColor = Theme.Text;
            lv.BorderStyle = BorderStyle.None;
            lv.Font = Theme.Base;
            lv.OwnerDraw = true;
            lv.DrawColumnHeader += delegate(object s, DrawListViewColumnHeaderEventArgs e)
            {
                using (SolidBrush b = new SolidBrush(Theme.Panel2)) e.Graphics.FillRectangle(b, e.Bounds);
                Rectangle r = e.Bounds;
                r.X += Theme.S(6);
                TextRenderer.DrawText(e.Graphics, e.Header.Text, Theme.Bold, r, Theme.Muted, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis);
            };
            lv.DrawItem += delegate(object s, DrawListViewItemEventArgs e) { e.DrawDefault = true; };
            lv.DrawSubItem += delegate(object s, DrawListViewSubItemEventArgs e) { e.DrawDefault = true; };
        }
    }

    class NavButton : Control
    {
        bool hover, selected;
        public NavButton(string text)
        {
            Text = text;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            Height = Theme.S(44);
            Cursor = Cursors.Hand;
            Font = Theme.Base;
        }
        public bool Selected { get { return selected; } set { selected = value; Invalidate(); } }
        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(selected ? Theme.Panel2 : (hover ? Color.FromArgb(26, 30, 40) : Theme.Panel));
            if (selected)
                using (SolidBrush b = new SolidBrush(Theme.Accent)) g.FillRectangle(b, 0, 0, Theme.S(4), Height);
            Rectangle r = new Rectangle(Theme.S(22), 0, Width - Theme.S(22), Height);
            TextRenderer.DrawText(g, Text, selected ? Theme.Bold : Theme.Base, r, selected ? Color.White : Theme.Muted, TextFormatFlags.VerticalCenter | TextFormatFlags.Left);
        }
    }

    class GridItem
    {
        public object Tag;
        public string Title = "", Sub = "", Badge = "", Group = "";
        public bool Checked;
        public ArtRequest Req;
        public Image Fixed;
        public Image Placeholder;
        public Color Accent = Color.SlateBlue;
        public Rectangle Bounds;
        public bool Visible;
    }

    // Scrolling grid of cover cards with section headers, tick boxes and hover effects.
    class CoverGrid : Control
    {
        readonly VScrollBar sb = new VScrollBar();
        List<GridItem> items = new List<GridItem>();
        readonly List<GridItem> view = new List<GridItem>();
        readonly List<Rectangle> headerRects = new List<Rectangle>();
        readonly List<string> headerTexts = new List<string>();
        readonly List<List<GridItem>> headerGroups = new List<List<GridItem>>();
        string filter = "";
        int totalHeight;
        GridItem hover;
        bool hoverCheck;
        readonly System.Windows.Forms.Timer artTimer = new System.Windows.Forms.Timer();
        bool artDirty;
        Action artHandler;

        public string EmptyText = "Nothing here yet.";
        public event Action<GridItem> ItemOpened;
        public event Action CheckChanged;

        int CardW { get { return Theme.S(168); } }
        int ImgH { get { return Theme.S(252); } }
        int InfoH { get { return Theme.S(58); } }
        int Gap { get { return Theme.S(16); } }
        int HeaderH { get { return Theme.S(38); } }

        public CoverGrid()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.Selectable, true);
            BackColor = Theme.Bg;
            sb.Dock = DockStyle.Right;
            sb.ValueChanged += delegate { Invalidate(); };
            Controls.Add(sb);

            artTimer.Interval = 250;
            artTimer.Tick += delegate { if (artDirty) { artDirty = false; Invalidate(); } };
            artTimer.Start();
            artHandler = delegate { artDirty = true; };
            Art.Changed += artHandler;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                Art.Changed -= artHandler;
                artTimer.Stop();
                artTimer.Dispose();
            }
            base.Dispose(disposing);
        }

        public List<GridItem> Items { get { return items; } }

        public string Filter
        {
            get { return filter; }
            set { filter = value ?? ""; Relayout(); }
        }

        public void SetItems(List<GridItem> list)
        {
            items = list;
            sb.Value = 0;
            Relayout();
        }

        public List<GridItem> VisibleItems { get { return new List<GridItem>(view); } }

        public void SetAllChecked(bool v)
        {
            foreach (GridItem it in view) it.Checked = v;
            Invalidate();
            Raise();
        }

        public void CheckGroup(string group)
        {
            foreach (GridItem it in items) if (it.Group == group) it.Checked = true;
            Invalidate();
            Raise();
        }

        void Raise() { Action a = CheckChanged; if (a != null) a(); }

        public void Relayout()
        {
            view.Clear();
            headerRects.Clear();
            headerTexts.Clear();
            headerGroups.Clear();
            string f = filter.Trim().ToLowerInvariant();
            foreach (GridItem it in items)
            {
                it.Visible = f.Length == 0 || it.Title.ToLowerInvariant().IndexOf(f, StringComparison.Ordinal) >= 0 || it.Sub.ToLowerInvariant().IndexOf(f, StringComparison.Ordinal) >= 0;
                if (it.Visible) view.Add(it);
            }
            int width = Math.Max(100, ClientSize.Width - sb.Width);
            int pad = Gap;
            int cols = Math.Max(1, (width - pad) / (CardW + Gap));
            int y = pad;
            string lastGroup = null;
            int col = 0;
            List<GridItem> cur = null;
            Dictionary<string, int> counts = new Dictionary<string, int>();
            foreach (GridItem it in view) { int c; counts.TryGetValue(it.Group, out c); counts[it.Group] = c + 1; }
            foreach (GridItem it in view)
            {
                if (lastGroup == null || it.Group != lastGroup)
                {
                    if (lastGroup != null && col > 0) y += ImgH + InfoH + Gap;
                    col = 0;
                    if (it.Group != "")
                    {
                        headerRects.Add(new Rectangle(pad, y, width - pad * 2, HeaderH));
                        headerTexts.Add(it.Group + "   " + counts[it.Group]);
                        cur = new List<GridItem>();
                        headerGroups.Add(cur);
                        y += HeaderH + Gap / 2;
                    }
                    lastGroup = it.Group;
                }
                if (cur != null && it.Group != "") cur.Add(it);
                it.Bounds = new Rectangle(pad + col * (CardW + Gap), y, CardW, ImgH + InfoH);
                col++;
                if (col >= cols) { col = 0; y += ImgH + InfoH + Gap; }
            }
            if (col > 0) y += ImgH + InfoH + Gap;
            totalHeight = y + pad;
            int h = Math.Max(1, ClientSize.Height);
            sb.Minimum = 0;
            sb.LargeChange = h;
            sb.SmallChange = Theme.S(60);
            sb.Maximum = Math.Max(totalHeight, h);
            sb.Enabled = totalHeight > h;
            if (sb.Value > sb.Maximum - sb.LargeChange + 1) sb.Value = Math.Max(0, sb.Maximum - sb.LargeChange + 1);
            Invalidate();
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            if (items != null) Relayout();
        }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            if (!sb.Enabled) return;
            int v = sb.Value - Math.Sign(e.Delta) * Theme.S(110);
            int max = sb.Maximum - sb.LargeChange + 1;
            sb.Value = Math.Max(0, Math.Min(max, v));
            base.OnMouseWheel(e);
        }

        Rectangle CheckRect(Rectangle b)
        {
            int s = Theme.S(24);
            return new Rectangle(b.X + Theme.S(8), b.Y + Theme.S(8), s, s);
        }

        GridItem HitItem(Point p, out bool onCheck)
        {
            onCheck = false;
            Point q = new Point(p.X, p.Y + sb.Value);
            foreach (GridItem it in view)
            {
                if (it.Bounds.Contains(q))
                {
                    Rectangle c = CheckRect(it.Bounds);
                    c.Inflate(Theme.S(4), Theme.S(4));
                    onCheck = c.Contains(q);
                    return it;
                }
            }
            return null;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            bool oc;
            GridItem h = HitItem(e.Location, out oc);
            bool overHeader = false;
            for (int i = 0; i < headerRects.Count; i++)
            {
                Rectangle r = headerRects[i];
                r.Y -= sb.Value;
                if (r.Contains(e.Location)) overHeader = true;
            }
            if (h != hover || oc != hoverCheck) { hover = h; hoverCheck = oc; Invalidate(); }
            Cursor = (h != null || overHeader) ? Cursors.Hand : Cursors.Default;
            base.OnMouseMove(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            if (hover != null) { hover = null; Invalidate(); }
            base.OnMouseLeave(e);
        }

        protected override void OnMouseClick(MouseEventArgs e)
        {
            Focus();
            if (e.Button != MouseButtons.Left) { base.OnMouseClick(e); return; }
            bool oc;
            GridItem it = HitItem(e.Location, out oc);
            if (it != null)
            {
                if (oc) { it.Checked = !it.Checked; Invalidate(); Raise(); }
                else
                {
                    Action<GridItem> a = ItemOpened;
                    if (a != null) a(it);
                }
            }
            else
            {
                for (int i = 0; i < headerRects.Count; i++)
                {
                    Rectangle r = headerRects[i];
                    r.Y -= sb.Value;
                    if (r.Contains(e.Location))
                    {
                        bool all = true;
                        foreach (GridItem g in headerGroups[i]) if (!g.Checked) { all = false; break; }
                        foreach (GridItem g in headerGroups[i]) g.Checked = !all;
                        Invalidate();
                        Raise();
                        break;
                    }
                }
            }
            base.OnMouseClick(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Theme.Bg);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            int off = sb.Value;
            Rectangle clip = e.ClipRectangle;

            if (view.Count == 0)
            {
                TextRenderer.DrawText(g, EmptyText, Theme.Big, new Rectangle(0, 0, Width, Height), Theme.Muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                return;
            }

            for (int i = 0; i < headerRects.Count; i++)
            {
                Rectangle r = headerRects[i];
                r.Y -= off;
                if (r.Bottom < 0 || r.Top > Height) continue;
                bool all = headerGroups[i].Count > 0;
                foreach (GridItem it in headerGroups[i]) if (!it.Checked) { all = false; break; }
                Rectangle cb = new Rectangle(r.X, r.Y + (r.Height - Theme.S(20)) / 2, Theme.S(20), Theme.S(20));
                DrawCheck(g, cb, all);
                Rectangle tr = new Rectangle(cb.Right + Theme.S(10), r.Y, r.Width - Theme.S(34), r.Height);
                TextRenderer.DrawText(g, headerTexts[i], Theme.Big, tr, Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.Left);
                using (Pen p = new Pen(Theme.Border)) g.DrawLine(p, r.X, r.Bottom - 1, r.Right, r.Bottom - 1);
            }

            foreach (GridItem it in view)
            {
                Rectangle b = it.Bounds;
                b.Y -= off;
                if (b.Bottom < 0 || b.Top > Height) continue;
                DrawCard(g, it, b);
            }
        }

        void DrawCheck(Graphics g, Rectangle r, bool on)
        {
            using (GraphicsPath gp = Theme.RoundRect(r, Theme.S(5)))
            {
                using (SolidBrush br = new SolidBrush(on ? Theme.Accent : Color.FromArgb(200, 15, 17, 23))) g.FillPath(br, gp);
                using (Pen pn = new Pen(on ? Theme.Accent : Color.FromArgb(180, 255, 255, 255), 1.5f)) g.DrawPath(pn, gp);
            }
            if (on)
            {
                using (Pen pn = new Pen(Color.White, Math.Max(2f, Theme.S(2))))
                {
                    pn.StartCap = LineCap.Round; pn.EndCap = LineCap.Round;
                    g.DrawLines(pn, new Point[] {
                        new Point(r.X + r.Width * 22 / 100, r.Y + r.Height * 52 / 100),
                        new Point(r.X + r.Width * 42 / 100, r.Y + r.Height * 72 / 100),
                        new Point(r.X + r.Width * 78 / 100, r.Y + r.Height * 30 / 100) });
                }
            }
        }

        void DrawCard(Graphics g, GridItem it, Rectangle b)
        {
            bool isHover = it == hover;
            int rad = Theme.S(10);
            using (GraphicsPath gp = Theme.RoundRect(b, rad))
            {
                using (SolidBrush br = new SolidBrush(Theme.Panel2)) g.FillPath(br, gp);
                Rectangle img = new Rectangle(b.X, b.Y, b.Width, ImgH);
                Image im = it.Req != null ? Art.Get(it.Req) : null;
                if (im == null) im = it.Fixed;
                if (im == null)
                {
                    if (it.Placeholder == null) it.Placeholder = Art.Placeholder(it.Title, it.Accent, 200, 300);
                    im = it.Placeholder;
                }
                GraphicsState st = g.Save();
                using (GraphicsPath top = Theme.RoundRect(new Rectangle(b.X, b.Y, b.Width, ImgH + rad), rad))
                {
                    g.SetClip(top, CombineMode.Intersect);
                    g.SetClip(img, CombineMode.Intersect);
                    double ia = (double)im.Width / im.Height, ta = (double)img.Width / img.Height;
                    Rectangle src;
                    if (ia > ta) { int sw = (int)(im.Height * ta); src = new Rectangle((im.Width - sw) / 2, 0, sw, im.Height); }
                    else { int sh = (int)(im.Width / ta); src = new Rectangle(0, Math.Max(0, (im.Height - sh) / 4), im.Width, Math.Min(sh, im.Height)); }
                    g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                    g.DrawImage(im, img, src, GraphicsUnit.Pixel);
                    using (LinearGradientBrush shade = new LinearGradientBrush(new Rectangle(img.X, img.Y, img.Width, Theme.S(60)), Color.FromArgb(150, 0, 0, 0), Color.FromArgb(0, 0, 0, 0), 90f))
                        g.FillRectangle(shade, img.X, img.Y, img.Width, Theme.S(60));
                }
                g.Restore(st);

                Rectangle tr = new Rectangle(b.X + Theme.S(10), img.Bottom + Theme.S(5), b.Width - Theme.S(20), Theme.S(22));
                TextRenderer.DrawText(g, it.Title, Theme.Bold, tr, Theme.Text, TextFormatFlags.Left | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                Rectangle sr = new Rectangle(b.X + Theme.S(10), img.Bottom + Theme.S(28), b.Width - Theme.S(20), Theme.S(22));
                TextRenderer.DrawText(g, it.Sub, Theme.Small, sr, Theme.Muted, TextFormatFlags.Left | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);

                using (Pen bp = new Pen(isHover ? Theme.AccentHover : (it.Checked ? Theme.Accent : Theme.Border), isHover || it.Checked ? 2f : 1f))
                    g.DrawPath(bp, gp);
            }

            if (!string.IsNullOrEmpty(it.Badge))
            {
                Size ts = TextRenderer.MeasureText(it.Badge, Theme.Small);
                Rectangle br2 = new Rectangle(b.Right - ts.Width - Theme.S(18), b.Y + Theme.S(8), ts.Width + Theme.S(10), Theme.S(20));
                using (GraphicsPath bp2 = Theme.RoundRect(br2, Theme.S(8)))
                using (SolidBrush bb = new SolidBrush(Color.FromArgb(210, 15, 17, 23))) g.FillPath(bb, bp2);
                TextRenderer.DrawText(g, it.Badge, Theme.Small, br2, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            }
            DrawCheck(g, CheckRect(b), it.Checked);
        }
    }
}
