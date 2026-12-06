// In-app clip browser: thumbnails list + video player (WPF MediaElement hosted in WinForms) with basic controls and trimming.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Windows.Forms.Integration;

namespace Husk
{
    class ClipBrowserForm : Form
    {
        readonly ClipGroup group;
        List<ClipFile> clips;
        ClipFile current;
        ListView list;
        ImageList thumbs;
        ElementHost host;
        System.Windows.Controls.MediaElement me;
        PictureBox pic;
        Label lblTitle, lblTime, lblMarks, lblStatus;
        TrackBar trkPos, trkVol;
        Button btnPlay;
        ComboBox cmbSpeed;
        CheckBox chkPrecise, chkMute;
        System.Windows.Forms.Timer tick;
        bool playing, dragging, opened;
        double duration, markIn = -1, markOut = -1;

        public ClipBrowserForm(ClipGroup g)
        {
            group = g;
            Text = g.Name + " - clips";
            BackColor = Theme.Bg;
            ForeColor = Theme.Text;
            Font = Theme.Base;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(Theme.S(1220), Theme.S(780));
            MinimumSize = new Size(Theme.S(900), Theme.S(600));
            KeyPreview = true;
            BuildUi();
            clips = ClipScanner.LoadFiles(g);
            FillList();
            tick = new System.Windows.Forms.Timer();
            tick.Interval = 120;
            tick.Tick += delegate { OnTick(); };
            tick.Start();
            Shown += delegate
            {
                StartThumbs();
                if (list.Items.Count > 0) list.Items[0].Selected = true;
            };
            FormClosing += delegate
            {
                tick.Stop();
                try { me.Stop(); me.Source = null; } catch { }
            };
        }

        void BuildUi()
        {
            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 2;
            root.RowCount = 1;
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, Theme.S(330)));
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            thumbs = new ImageList();
            thumbs.ImageSize = new Size(Theme.S(176), Theme.S(99));
            thumbs.ColorDepth = ColorDepth.Depth32Bit;
            Bitmap blank = new Bitmap(thumbs.ImageSize.Width, thumbs.ImageSize.Height);
            using (Graphics gg = Graphics.FromImage(blank)) gg.Clear(Theme.Panel2);
            thumbs.Images.Add(blank);

            list = new ListView();
            list.Dock = DockStyle.Fill;
            list.View = View.LargeIcon;
            list.LargeImageList = thumbs;
            list.BackColor = Theme.Panel;
            list.ForeColor = Theme.Text;
            list.BorderStyle = BorderStyle.None;
            list.HideSelection = false;
            list.MultiSelect = false;
            list.Font = Theme.Small;
            list.SelectedIndexChanged += delegate
            {
                if (list.SelectedItems.Count > 0) OpenClip((ClipFile)list.SelectedItems[0].Tag);
            };
            root.Controls.Add(list, 0, 0);

            TableLayoutPanel right = new TableLayoutPanel();
            right.Dock = DockStyle.Fill;
            right.ColumnCount = 1;
            right.RowCount = 4;
            right.Padding = new Padding(Theme.S(12), Theme.S(8), Theme.S(12), Theme.S(8));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            right.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            lblTitle = new Label();
            lblTitle.Font = Theme.Big;
            lblTitle.AutoSize = true;
            lblTitle.ForeColor = Theme.Text;
            lblTitle.Text = "Pick a clip on the left";
            lblTitle.Margin = new Padding(0, 0, 0, Theme.S(6));
            right.Controls.Add(lblTitle, 0, 0);

            Panel stage = new Panel();
            stage.Dock = DockStyle.Fill;
            stage.BackColor = Color.Black;
            me = new System.Windows.Controls.MediaElement();
            me.LoadedBehavior = System.Windows.Controls.MediaState.Manual;
            me.UnloadedBehavior = System.Windows.Controls.MediaState.Manual;
            me.Stretch = System.Windows.Media.Stretch.Uniform;
            me.MediaOpened += new System.Windows.RoutedEventHandler(OnOpened);
            me.MediaEnded += new System.Windows.RoutedEventHandler(OnEnded);
            me.MediaFailed += new EventHandler<System.Windows.ExceptionRoutedEventArgs>(OnFailed);
            host = new ElementHost();
            host.Dock = DockStyle.Fill;
            host.Child = me;
            host.BackColor = Color.Black;
            pic = new PictureBox();
            pic.Dock = DockStyle.Fill;
            pic.SizeMode = PictureBoxSizeMode.Zoom;
            pic.BackColor = Color.Black;
            pic.Visible = false;
            stage.Controls.Add(host);
            stage.Controls.Add(pic);
            right.Controls.Add(stage, 0, 1);

            // transport
            TableLayoutPanel tr = new TableLayoutPanel();
            tr.Dock = DockStyle.Fill;
            tr.AutoSize = true;
            tr.ColumnCount = 3;
            tr.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            tr.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            tr.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            tr.Margin = new Padding(0, Theme.S(8), 0, 0);
            lblTime = new Label();
            lblTime.AutoSize = true;
            lblTime.ForeColor = Theme.Muted;
            lblTime.Text = "00:00.0 / 00:00.0";
            lblTime.Margin = new Padding(0, Theme.S(8), Theme.S(10), 0);
            trkPos = new TrackBar();
            trkPos.Dock = DockStyle.Fill;
            trkPos.Minimum = 0;
            trkPos.Maximum = 1000;
            trkPos.TickStyle = TickStyle.None;
            trkPos.MouseDown += delegate { dragging = true; };
            trkPos.MouseUp += delegate { dragging = false; SeekToTrack(); };
            trkPos.Scroll += delegate { if (dragging) SeekToTrack(); };
            trkVol = new TrackBar();
            trkVol.Width = Theme.S(110);
            trkVol.Minimum = 0;
            trkVol.Maximum = 100;
            trkVol.Value = 80;
            trkVol.TickStyle = TickStyle.None;
            trkVol.Scroll += delegate { try { me.Volume = trkVol.Value / 100.0; } catch { } };
            tr.Controls.Add(lblTime, 0, 0);
            tr.Controls.Add(trkPos, 1, 0);
            tr.Controls.Add(trkVol, 2, 0);
            right.Controls.Add(tr, 0, 2);

            FlowLayoutPanel buttons = Ui.Flow();
            buttons.Dock = DockStyle.Fill;
            btnPlay = Ui.Btn("Play / Pause", delegate { TogglePlay(); }, true);
            buttons.Controls.Add(btnPlay);
            buttons.Controls.Add(Ui.Btn("-5 s", delegate { Skip(-5); }, false));
            buttons.Controls.Add(Ui.Btn("+5 s", delegate { Skip(5); }, false));
            buttons.Controls.Add(Ui.Btn("< Frame", delegate { Step(-1); }, false));
            buttons.Controls.Add(Ui.Btn("Frame >", delegate { Step(1); }, false));
            cmbSpeed = Ui.Combo(80, ComboBoxStyle.DropDownList);
            cmbSpeed.Items.AddRange(new object[] { "0.25x", "0.5x", "1x", "1.5x", "2x" });
            cmbSpeed.SelectedIndex = 2;
            cmbSpeed.SelectedIndexChanged += delegate { SetSpeed(); };
            buttons.Controls.Add(cmbSpeed);
            chkMute = Ui.Chk("Mute", false);
            chkMute.CheckedChanged += delegate { try { me.IsMuted = chkMute.Checked; } catch { } };
            buttons.Controls.Add(chkMute);
            buttons.Controls.Add(Ui.Btn("Mark IN", delegate { markIn = Pos(); ShowMarks(); }, false));
            buttons.Controls.Add(Ui.Btn("Mark OUT", delegate { markOut = Pos(); ShowMarks(); }, false));
            buttons.Controls.Add(Ui.Btn("Clear marks", delegate { markIn = -1; markOut = -1; ShowMarks(); }, false));
            chkPrecise = Ui.Chk("Frame-accurate (slower)", false);
            buttons.Controls.Add(chkPrecise);
            buttons.Controls.Add(Ui.Btn("Export trimmed clip", delegate { ExportTrim(); }, true));
            buttons.Controls.Add(Ui.Btn("Save frame (PNG)", delegate { SaveFrame(); }, false));
            buttons.Controls.Add(Ui.Btn("Show in folder", delegate { Reveal(); }, false));
            buttons.Controls.Add(Ui.Btn("Delete", delegate { DeleteCurrent(); }, false));

            TableLayoutPanel bottom = new TableLayoutPanel();
            bottom.Dock = DockStyle.Fill;
            bottom.AutoSize = true;
            bottom.ColumnCount = 1;
            bottom.RowCount = 3;
            lblMarks = new Label();
            lblMarks.AutoSize = true;
            lblMarks.ForeColor = Theme.Muted;
            lblMarks.Text = "Tip: press Mark IN / Mark OUT while the clip plays, then Export. Space = play/pause, Left/Right = 5 s.";
            lblStatus = new Label();
            lblStatus.AutoSize = true;
            lblStatus.ForeColor = Theme.Accent;
            bottom.Controls.Add(buttons, 0, 0);
            bottom.Controls.Add(lblMarks, 0, 1);
            bottom.Controls.Add(lblStatus, 0, 2);
            right.Controls.Add(bottom, 0, 3);

            root.Controls.Add(right, 1, 0);
            Controls.Add(root);
        }

        // ------------------------------------------------------------ list + thumbnails
        void FillList()
        {
            list.BeginUpdate();
            foreach (ClipFile c in clips)
            {
                string label = c.Date.ToString("yyyy-MM-dd HH:mm") + (c.IsVideo ? "" : "  (image)");
                ListViewItem it = new ListViewItem(label);
                it.ImageIndex = 0;
                it.Tag = c;
                list.Items.Add(it);
            }
            list.EndUpdate();
        }

        void StartThumbs()
        {
            List<ListViewItem> items = new List<ListViewItem>();
            foreach (ListViewItem it in list.Items) items.Add(it);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                foreach (ListViewItem it in items)
                {
                    ClipFile c = (ClipFile)it.Tag;
                    Bitmap bmp = ShellThumb.Get(c.Path, thumbs.ImageSize.Width, thumbs.ImageSize.Height);
                    if (bmp == null) continue;
                    ListViewItem target = it;
                    Bitmap b2 = bmp;
                    try
                    {
                        BeginInvoke(new MethodInvoker(delegate
                        {
                            Bitmap fit = new Bitmap(thumbs.ImageSize.Width, thumbs.ImageSize.Height);
                            using (Graphics gg = Graphics.FromImage(fit))
                            {
                                gg.Clear(Color.Black);
                                float sc = Math.Min((float)fit.Width / b2.Width, (float)fit.Height / b2.Height);
                                int w = (int)(b2.Width * sc), h = (int)(b2.Height * sc);
                                gg.DrawImage(b2, (fit.Width - w) / 2, (fit.Height - h) / 2, w, h);
                            }
                            b2.Dispose();
                            thumbs.Images.Add(fit);
                            target.ImageIndex = thumbs.Images.Count - 1;
                        }));
                    }
                    catch { return; }
                }
            }));
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
        }

        // ------------------------------------------------------------ playback
        void OpenClip(ClipFile c)
        {
            current = c;
            opened = false;
            duration = 0;
            markIn = -1; markOut = -1;
            ShowMarks();
            lblTitle.Text = c.Name + "   -   " + c.Date.ToString("g") + "   -   " + U.Size(c.Size);
            lblStatus.Text = "";
            if (!c.IsVideo)
            {
                try { me.Stop(); me.Source = null; } catch { }
                playing = false;
                host.Visible = false;
                pic.Visible = true;
                try
                {
                    using (FileStream fs = new FileStream(c.Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (Image im = Image.FromStream(fs))
                    {
                        Image old = pic.Image;
                        pic.Image = new Bitmap(im);
                        if (old != null) old.Dispose();
                    }
                }
                catch { }
                return;
            }
            pic.Visible = false;
            host.Visible = true;
            try
            {
                me.Source = new Uri(c.Path);
                me.Volume = trkVol.Value / 100.0;
                me.IsMuted = chkMute.Checked;
                SetSpeed();
                me.Play();
                playing = true;
            }
            catch (Exception ex) { lblStatus.Text = "Could not open this clip: " + ex.Message; }
        }

        void OnOpened(object sender, System.Windows.RoutedEventArgs e)
        {
            opened = true;
            try { if (me.NaturalDuration.HasTimeSpan) duration = me.NaturalDuration.TimeSpan.TotalSeconds; } catch { }
        }

        void OnEnded(object sender, System.Windows.RoutedEventArgs e)
        {
            playing = false;
            try { me.Pause(); } catch { }
        }

        void OnFailed(object sender, System.Windows.ExceptionRoutedEventArgs e)
        {
            lblStatus.Text = "Windows could not play this file (codec missing?). Try 'Show in folder' to open it in another player. " + e.ErrorException.Message;
        }

        double Pos()
        {
            try { return me.Position.TotalSeconds; } catch { return 0; }
        }

        void TogglePlay()
        {
            if (current == null || !current.IsVideo) return;
            try
            {
                if (playing) { me.Pause(); playing = false; }
                else
                {
                    if (duration > 0 && Pos() >= duration - 0.1) me.Position = TimeSpan.Zero;
                    me.Play();
                    playing = true;
                }
            }
            catch { }
        }

        void Skip(double secs)
        {
            if (current == null || !current.IsVideo) return;
            try
            {
                double t = Math.Max(0, Math.Min(duration > 0 ? duration : 1e9, Pos() + secs));
                me.Position = TimeSpan.FromSeconds(t);
            }
            catch { }
        }

        void Step(int frames)
        {
            if (current == null || !current.IsVideo) return;
            try
            {
                me.Pause();
                playing = false;
                double t = Math.Max(0, Pos() + frames / 30.0);
                me.Position = TimeSpan.FromSeconds(t);
            }
            catch { }
        }

        void SetSpeed()
        {
            double[] v = { 0.25, 0.5, 1, 1.5, 2 };
            try { me.SpeedRatio = v[Math.Max(0, cmbSpeed.SelectedIndex)]; } catch { }
        }

        void SeekToTrack()
        {
            if (duration <= 0 || current == null) return;
            try { me.Position = TimeSpan.FromSeconds(duration * trkPos.Value / 1000.0); } catch { }
        }

        static string Fmt(double s)
        {
            if (s < 0) s = 0;
            int m = (int)(s / 60);
            return m.ToString("00") + ":" + (s - m * 60).ToString("00.0");
        }

        void OnTick()
        {
            if (current == null || !current.IsVideo) { lblTime.Text = ""; return; }
            double p = Pos();
            lblTime.Text = Fmt(p) + " / " + Fmt(duration);
            if (!dragging && duration > 0) trkPos.Value = Math.Max(0, Math.Min(1000, (int)(p / duration * 1000)));
        }

        void ShowMarks()
        {
            string s = "IN: " + (markIn >= 0 ? Fmt(markIn) : "--") + "    OUT: " + (markOut >= 0 ? Fmt(markOut) : "--");
            if (markIn >= 0 && markOut > markIn) s += "    (" + (markOut - markIn).ToString("0.0") + " s selected)";
            lblMarks.Text = s;
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (!(ActiveControl is ComboBox) && !(ActiveControl is TrackBar))
            {
                if (keyData == Keys.Space) { TogglePlay(); return true; }
                if (keyData == Keys.Left) { Skip(-5); return true; }
                if (keyData == Keys.Right) { Skip(5); return true; }
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        // ------------------------------------------------------------ editing
        string NeedFfmpeg()
        {
            string ff = Ffmpeg.Find();
            if (ff != null) return ff;
            if (MessageBox.Show(this, "Trimming and frame grabs use ffmpeg (a free video tool), which isn't installed.\r\n\r\nDownload it now (about 80 MB, from gyan.dev) into Husk's data folder?",
                "ffmpeg needed", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return null;
            lblStatus.Text = "Downloading ffmpeg...";
            Cursor = Cursors.WaitCursor;
            Application.DoEvents();
            ff = Ffmpeg.Download();
            Cursor = Cursors.Default;
            lblStatus.Text = ff == null ? "Download failed. Put ffmpeg.exe next to Husk.exe and try again." : "ffmpeg ready.";
            return ff;
        }

        void ExportTrim()
        {
            if (current == null || !current.IsVideo) { lblStatus.Text = "Select a video clip first."; return; }
            if (markIn < 0 || markOut <= markIn) { lblStatus.Text = "Set Mark IN and Mark OUT first (OUT must be after IN)."; return; }
            string ff = NeedFfmpeg();
            if (ff == null) return;
            string dest;
            using (SaveFileDialog sf = new SaveFileDialog())
            {
                sf.InitialDirectory = Path.GetDirectoryName(current.Path);
                sf.FileName = Path.GetFileNameWithoutExtension(current.Path) + " (trim).mp4";
                sf.Filter = "MP4 video|*.mp4|All files|*.*";
                if (sf.ShowDialog(this) != DialogResult.OK) return;
                dest = sf.FileName;
            }
            string src = current.Path;
            double a = markIn, len = markOut - markIn;
            bool precise = chkPrecise.Checked;
            string args = "-y -ss " + a.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + src + "\" -t " + len.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) +
                (precise ? " -c:v libx264 -preset veryfast -crf 18 -c:a aac" : " -c copy") + " \"" + dest + "\"";
            lblStatus.Text = "Exporting...";
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string outp;
                bool ok = Ffmpeg.Run(ff, args, out outp);
                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        lblStatus.Text = ok ? "Saved: " + dest : "Export failed. " + (outp.Length > 200 ? outp.Substring(outp.Length - 200) : outp);
                    }));
                }
                catch { }
            }));
            t.IsBackground = true;
            t.Start();
        }

        void SaveFrame()
        {
            if (current == null || !current.IsVideo) return;
            string ff = NeedFfmpeg();
            if (ff == null) return;
            double p = Pos();
            string dest = Path.Combine(Path.GetDirectoryName(current.Path), Path.GetFileNameWithoutExtension(current.Path) + " frame " + p.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "s.png");
            string args = "-y -ss " + p.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + current.Path + "\" -frames:v 1 \"" + dest + "\"";
            lblStatus.Text = "Saving frame...";
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string outp;
                bool ok = Ffmpeg.Run(ff, args, out outp);
                try { BeginInvoke(new MethodInvoker(delegate { lblStatus.Text = ok ? "Saved: " + dest : "Could not save the frame."; })); } catch { }
            }));
            t.IsBackground = true;
            t.Start();
        }

        void Reveal()
        {
            if (current == null) return;
            try { Process.Start("explorer.exe", "/select,\"" + current.Path + "\""); } catch { }
        }

        void DeleteCurrent()
        {
            if (current == null) return;
            if (MessageBox.Show(this, "Move this file to the Recycle Bin?\r\n\r\n" + current.Name, "Delete clip", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            try
            {
                try { me.Stop(); me.Source = null; } catch { }
                Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(current.Path, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
                foreach (ListViewItem it in list.Items)
                    if (it.Tag == current) { list.Items.Remove(it); break; }
                clips.Remove(current);
                current = null;
                lblTitle.Text = "Deleted.";
                if (list.Items.Count > 0) list.Items[0].Selected = true;
            }
            catch (Exception ex) { lblStatus.Text = "Could not delete: " + ex.Message; }
        }
    }
}
