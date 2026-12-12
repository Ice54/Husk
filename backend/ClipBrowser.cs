// In-app clip browser: thumbnails list + video player (WPF MediaElement hosted in WinForms) with basic controls and trimming.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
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
        System.Windows.Controls.MediaElement me, audioMe;
        PictureBox pic;
        Label lblTitle, lblTime, lblMarks, lblStatus;
        TrackBar trkPos, trkVol;
        Button btnPlay, btnEdit, btnBack, btnExport;
        ComboBox cmbSpeed;
        CheckBox chkPrecise, chkMute;
        Panel viewerPage, editorPage;
        System.Windows.Forms.Timer tick;
        bool playing, dragging, editing, ffmpegDownloading, ffmpegDeclined, videoReady, audioReady;
        string mixAudioPath = "";
        readonly List<Action<string>> ffmpegWaiters = new List<Action<string>>();
        double duration, markIn = -1, markOut = -1;

        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        static void StyleTitleBar(Form form)
        {
            try
            {
                int on = 1;
                if (DwmSetWindowAttribute(form.Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(form.Handle, 19, ref on, 4);
                int cap = 0x121314, txt = 0xDFE7EC;
                DwmSetWindowAttribute(form.Handle, 35, ref cap, 4);
                DwmSetWindowAttribute(form.Handle, 36, ref txt, 4);
            }
            catch { }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            StyleTitleBar(this);
        }

        public ClipBrowserForm(ClipGroup g)
        {
            group = g;
            Text = g.Name + " - clips";
            BackColor = Theme.Bg;
            ForeColor = Theme.Text;
            Font = Theme.Base;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(Theme.S(1160), Theme.S(730));
            MinimumSize = new Size(Theme.S(880), Theme.S(580));
            KeyPreview = true;
            BuildUi();
            clips = new List<ClipFile>();
            FillList();
            tick = new System.Windows.Forms.Timer();
            tick.Interval = 120;
            tick.Tick += delegate { OnTick(); };
            tick.Start();
            Shown += delegate { LoadClipFilesAsync(); };
            FormClosing += delegate
            {
                tick.Stop();
                try { me.Stop(); me.Source = null; } catch { }
                try { audioMe.Stop(); audioMe.Source = null; } catch { }
            };
        }

        void BuildUi()
        {
            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 2;
            root.RowCount = 1;
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, Theme.S(300)));
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            thumbs = new ImageList();
            thumbs.ImageSize = new Size(Theme.S(160), Theme.S(90));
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
            TableLayoutPanel library = new TableLayoutPanel();
            library.Dock = DockStyle.Fill;
            library.BackColor = Theme.Panel;
            library.ColumnCount = 1;
            library.RowCount = 2;
            library.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            library.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            Panel libraryHeader = new Panel();
            libraryHeader.Dock = DockStyle.Fill;
            libraryHeader.Height = Theme.S(68);
            Label libraryTitle = new Label();
            libraryTitle.Text = "RECENT CAPTURES";
            libraryTitle.Font = Theme.Bold;
            libraryTitle.ForeColor = Theme.Accent;
            libraryTitle.AutoSize = true;
            libraryTitle.Location = new Point(Theme.S(12), Theme.S(10));
            Label librarySub = new Label();
            librarySub.Text = group.Name;
            librarySub.Font = Theme.Base;
            librarySub.ForeColor = Theme.Text;
            librarySub.AutoSize = true;
            librarySub.Location = new Point(Theme.S(12), Theme.S(34));
            libraryHeader.Controls.Add(libraryTitle);
            libraryHeader.Controls.Add(librarySub);
            library.Controls.Add(libraryHeader, 0, 0);
            library.Controls.Add(list, 0, 1);
            root.Controls.Add(library, 0, 0);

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
            me.MediaOpened += new System.Windows.RoutedEventHandler(OnVideoOpened);
            me.MediaEnded += new System.Windows.RoutedEventHandler(OnEnded);
            me.MediaFailed += new EventHandler<System.Windows.ExceptionRoutedEventArgs>(OnFailed);
            audioMe = new System.Windows.Controls.MediaElement();
            audioMe.LoadedBehavior = System.Windows.Controls.MediaState.Manual;
            audioMe.UnloadedBehavior = System.Windows.Controls.MediaState.Manual;
            audioMe.Width = 1;
            audioMe.Height = 1;
            audioMe.Opacity = 0;
            audioMe.IsHitTestVisible = false;
            audioMe.HorizontalAlignment = System.Windows.HorizontalAlignment.Left;
            audioMe.VerticalAlignment = System.Windows.VerticalAlignment.Top;
            audioMe.MediaOpened += new System.Windows.RoutedEventHandler(OnAudioOpened);
            audioMe.MediaFailed += new EventHandler<System.Windows.ExceptionRoutedEventArgs>(OnAudioFailed);
            System.Windows.Controls.Grid mediaGrid = new System.Windows.Controls.Grid();
            mediaGrid.Children.Add(me);
            mediaGrid.Children.Add(audioMe);
            host = new ElementHost();
            host.Dock = DockStyle.Fill;
            host.Child = mediaGrid;
            host.BackColor = Color.Black;
            pic = new PictureBox();
            pic.Dock = DockStyle.Fill;
            pic.SizeMode = PictureBoxSizeMode.Zoom;
            pic.BackColor = Color.Black;
            pic.Visible = false;
            stage.Controls.Add(host);
            stage.Controls.Add(pic);
            right.Controls.Add(stage, 0, 1);

            // Shared viewer transport; tools below it switch between a quiet viewer and a
            // separate, deliberately small trim editor.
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
            trkPos.Enabled = false;
            trkPos.MouseDown += delegate { dragging = true; };
            trkPos.MouseUp += delegate { dragging = false; SeekToTrack(); };
            trkPos.Scroll += delegate { if (dragging) SeekToTrack(); };
            trkVol = new TrackBar();
            trkVol.Width = Theme.S(100);
            trkVol.Minimum = 0;
            trkVol.Maximum = 100;
            trkVol.Value = 80;
            trkVol.TickStyle = TickStyle.None;
            trkVol.Scroll += delegate { SetVolume(); };
            tr.Controls.Add(lblTime, 0, 0);
            tr.Controls.Add(trkPos, 1, 0);
            tr.Controls.Add(trkVol, 2, 0);
            right.Controls.Add(tr, 0, 2);

            viewerPage = new Panel();
            viewerPage.Dock = DockStyle.Fill;
            FlowLayoutPanel viewerTools = Ui.Flow();
            viewerTools.Dock = DockStyle.Top;
            btnPlay = Ui.Btn("Play", delegate { TogglePlay(); }, true);
            btnPlay.Enabled = false;
            viewerTools.Controls.Add(btnPlay);
            viewerTools.Controls.Add(Ui.Btn("-5 s", delegate { Skip(-5); }, false));
            viewerTools.Controls.Add(Ui.Btn("+5 s", delegate { Skip(5); }, false));
            chkMute = Ui.Chk("Mute", false);
            chkMute.CheckedChanged += delegate { SetMute(); };
            viewerTools.Controls.Add(chkMute);
            btnEdit = Ui.Btn("Edit clip", delegate { ShowEditor(true); }, true);
            btnEdit.Enabled = false;
            viewerTools.Controls.Add(btnEdit);
            viewerTools.Controls.Add(Ui.Btn("Show in folder", delegate { Reveal(); }, false));
            viewerTools.Controls.Add(Ui.Btn("Delete", delegate { DeleteCurrent(); }, false));
            Label viewerHint = new Label();
            viewerHint.Dock = DockStyle.Top;
            viewerHint.Height = Theme.S(28);
            viewerHint.ForeColor = Theme.Muted;
            viewerHint.Text = "VIEWER  ·  Play, seek and adjust volume here. Clip edits are in the separate editor.";
            viewerHint.TextAlign = ContentAlignment.MiddleLeft;
            viewerPage.Controls.Add(viewerHint);
            viewerPage.Controls.Add(viewerTools);

            editorPage = new Panel();
            editorPage.Dock = DockStyle.Fill;
            editorPage.Visible = false;
            TableLayoutPanel editorLayout = new TableLayoutPanel();
            editorLayout.Dock = DockStyle.Fill;
            editorLayout.ColumnCount = 1;
            editorLayout.RowCount = 3;
            editorLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            editorLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            editorLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Label editorHint = new Label();
            editorHint.AutoSize = true;
            editorHint.ForeColor = Theme.Muted;
            editorHint.Text = "Trim editor  ·  Mark the start and end, then export a new copy. The original clip is left untouched.";
            editorHint.Padding = new Padding(0, Theme.S(4), 0, Theme.S(8));
            FlowLayoutPanel editTools = Ui.Flow();
            editTools.Dock = DockStyle.Fill;
            editTools.WrapContents = true;
            editTools.Controls.Add(Ui.Btn("Set IN", delegate { markIn = Pos(); ShowMarks(); }, false));
            editTools.Controls.Add(Ui.Btn("Set OUT", delegate { markOut = Pos(); ShowMarks(); }, false));
            editTools.Controls.Add(Ui.Btn("Clear", delegate { markIn = -1; markOut = -1; ShowMarks(); }, false));
            chkPrecise = Ui.Chk("Frame-accurate (slower)", false);
            editTools.Controls.Add(chkPrecise);
            cmbSpeed = Ui.Combo(80, ComboBoxStyle.DropDownList);
            cmbSpeed.Items.AddRange(new object[] { "0.25x", "0.5x", "1x", "1.5x", "2x" });
            cmbSpeed.SelectedIndex = 2;
            cmbSpeed.SelectedIndexChanged += delegate { SetSpeed(); };
            editTools.Controls.Add(cmbSpeed);
            btnExport = Ui.Btn("Export trimmed copy", delegate { ExportTrim(); }, true);
            btnExport.Enabled = false;
            editTools.Controls.Add(btnExport);
            editTools.Controls.Add(Ui.Btn("Save current frame", delegate { SaveFrame(); }, false));
            btnBack = Ui.Btn("Back to viewer", delegate { ShowEditor(false); }, false);
            editTools.Controls.Add(btnBack);
            lblMarks = new Label();
            lblMarks.AutoSize = true;
            lblMarks.ForeColor = Theme.Accent;
            lblMarks.Padding = new Padding(Theme.S(2), Theme.S(6), 0, 0);
            lblMarks.Text = "IN  --:--.-     OUT  --:--.-";
            editorLayout.Controls.Add(editorHint, 0, 0);
            editorLayout.Controls.Add(editTools, 0, 1);
            editorLayout.Controls.Add(lblMarks, 0, 2);
            editorPage.Controls.Add(editorLayout);

            TableLayoutPanel bottom = new TableLayoutPanel();
            bottom.Dock = DockStyle.Fill;
            bottom.AutoSize = true;
            bottom.ColumnCount = 1;
            bottom.RowCount = 2;
            bottom.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            bottom.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Panel modeHost = new Panel();
            modeHost.Dock = DockStyle.Fill;
            modeHost.Height = Theme.S(132);
            modeHost.Controls.Add(editorPage);
            modeHost.Controls.Add(viewerPage);
            lblStatus = new Label();
            lblStatus.AutoSize = true;
            lblStatus.ForeColor = Theme.Accent;
            lblStatus.Padding = new Padding(Theme.S(2), Theme.S(4), 0, 0);
            bottom.Controls.Add(modeHost, 0, 0);
            bottom.Controls.Add(lblStatus, 0, 1);
            right.Controls.Add(bottom, 0, 3);

            root.Controls.Add(right, 1, 0);
            Controls.Add(root);
        }

        // ------------------------------------------------------------ list + thumbnails
        void LoadClipFilesAsync()
        {
            lblStatus.Text = "Loading clip list in the background...";
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<ClipFile> found = ClipScanner.LoadFiles(group);
                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        if (IsDisposed) return;
                        clips = found;
                        FillList();
                        lblStatus.Text = clips.Count == 0 ? "No playable clips or images in this folder." : "Choose a clip to view it.";
                        StartThumbs();
                        if (list.Items.Count > 0) list.Items[0].Selected = true;
                    }));
                }
                catch { }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        void FillList()
        {
            list.BeginUpdate();
            list.Items.Clear();
            foreach (ClipFile c in clips)
            {
                string tracks = c.IsVideo && c.AudioTracks.Count > 0 ? "  ·  separate audio tracks" : "";
                string label = c.Name + Environment.NewLine + c.Date.ToString("yyyy-MM-dd HH:mm") + tracks + (c.IsVideo ? "" : "  ·  image");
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
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        // ------------------------------------------------------------ viewer / editor modes
        void ShowEditor(bool show)
        {
            editing = show && current != null && current.IsVideo;
            if (viewerPage != null) viewerPage.Visible = !editing;
            if (editorPage != null) editorPage.Visible = editing;
            if (btnEdit != null) btnEdit.Enabled = current != null && current.IsVideo && videoReady && audioReady;
            if (btnPlay != null) { btnPlay.Enabled = current != null && current.IsVideo && videoReady && audioReady; btnPlay.Text = playing ? "Pause" : "Play"; }
            ShowMarks();
        }

        // ------------------------------------------------------------ playback
        void OpenClip(ClipFile c)
        {
            current = c;
            playing = false;
            videoReady = false;
            audioReady = false;
            mixAudioPath = "";
            try { me.Stop(); me.Source = null; } catch { }
            try { audioMe.Stop(); audioMe.Source = null; } catch { }
            ShowEditor(false);
            duration = 0;
            markIn = -1; markOut = -1;
            ShowMarks();
            trkPos.Enabled = false;
            lblTitle.Text = c.Name + "   ·   " + c.Date.ToString("g") + "   ·   " + U.Size(c.Size);
            lblStatus.Text = "";
            if (!c.IsVideo)
            {
                playing = false;
                host.Visible = false;
                pic.Visible = true;
                lblStatus.Text = "Loading image...";
                Thread imageThread = new Thread(new ThreadStart(delegate()
                {
                    Bitmap loaded = null;
                    try
                    {
                        using (FileStream fs = new FileStream(c.Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                        using (Image im = Image.FromStream(fs)) loaded = new Bitmap(im);
                    }
                    catch { }
                    try
                    {
                        BeginInvoke(new MethodInvoker(delegate
                        {
                            if (IsDisposed || current != c) { if (loaded != null) loaded.Dispose(); return; }
                            Image old = pic.Image;
                            pic.Image = loaded;
                            if (old != null) old.Dispose();
                            lblStatus.Text = loaded == null ? "Could not open this image." : "";
                        }));
                    }
                    catch { if (loaded != null) loaded.Dispose(); }
                }));
                imageThread.IsBackground = true;
                imageThread.Priority = ThreadPriority.BelowNormal;
                imageThread.Start();
                return;
            }

            pic.Visible = false;
            host.Visible = true;
            if (btnPlay != null) btnPlay.Enabled = false;
            lblStatus.Text = "Preparing playback and checking audio tracks...";
            string ff = Ffmpeg.Find();
            if (ff == null)
            {
                NeedFfmpeg(delegate(string found) { if (current == c) { if (found == null) StartPreparedVideo(c, ""); else PrepareAudioMix(c, found); } });
                return;
            }
            PrepareAudioMix(c, ff);
        }

        void PrepareAudioMix(ClipFile c, string ff)
        {
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string mix = "", error = "";
                int tracks = 0;
                bool ok = Ffmpeg.PrepareAudioMix(ff, c.Path, c.AudioTracks, out mix, out tracks, out error);
                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        if (IsDisposed || current != c) return;
                        if (!ok)
                        {
                            lblStatus.Text = "Could not mix every audio track; using the file's default audio. " + error;
                            StartPreparedVideo(c, "");
                            return;
                        }
                        if (tracks > 1 && mix != "") lblStatus.Text = "All " + tracks + " audio tracks are mixed for playback.";
                        else if (tracks > 1) lblStatus.Text = "All audio tracks are available; using the file's default playback.";
                        else lblStatus.Text = "";
                        StartPreparedVideo(c, mix);
                    }));
                }
                catch { }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        void StartPreparedVideo(ClipFile c, string audioMix)
        {
            if (current != c) return;
            mixAudioPath = audioMix ?? "";
            videoReady = false;
            audioReady = mixAudioPath.Length == 0;
            playing = false;
            try
            {
                audioMe.IsMuted = chkMute.Checked;
                audioMe.Volume = trkVol.Value / 100.0;
                me.Volume = trkVol.Value / 100.0;
                me.IsMuted = mixAudioPath.Length > 0 || chkMute.Checked;
                me.Source = new Uri(c.Path);
                if (mixAudioPath.Length > 0) audioMe.Source = new Uri(mixAudioPath);
                else audioMe.Source = null;
            }
            catch (Exception ex)
            {
                lblStatus.Text = "Could not open this clip: " + ex.Message;
                if (btnPlay != null) btnPlay.Enabled = false;
            }
        }

        void StartPlaybackWhenReady()
        {
            if (!videoReady || !audioReady || current == null || !current.IsVideo) return;
            try
            {
                me.Play();
                if (mixAudioPath.Length > 0) audioMe.Play();
                playing = true;
                trkPos.Enabled = true;
                if (btnPlay != null) { btnPlay.Enabled = true; btnPlay.Text = "Pause"; }
                if (btnEdit != null) btnEdit.Enabled = true;
            }
            catch { playing = false; }
        }

        void SetVolume()
        {
            try { me.Volume = trkVol.Value / 100.0; } catch { }
            try { audioMe.Volume = trkVol.Value / 100.0; } catch { }
        }

        void SetMute()
        {
            try { me.IsMuted = mixAudioPath.Length > 0 || chkMute.Checked; } catch { }
            try { audioMe.IsMuted = chkMute.Checked; } catch { }
        }
        void OnVideoOpened(object sender, System.Windows.RoutedEventArgs e)
        {
            try { if (me.NaturalDuration.HasTimeSpan) duration = me.NaturalDuration.TimeSpan.TotalSeconds; } catch { }
            videoReady = true;
            StartPlaybackWhenReady();
        }

        void OnAudioOpened(object sender, System.Windows.RoutedEventArgs e)
        {
            if (mixAudioPath.Length == 0) return;
            audioReady = true;
            StartPlaybackWhenReady();
        }

        void OnAudioFailed(object sender, System.Windows.ExceptionRoutedEventArgs e)
        {
            if (mixAudioPath.Length == 0) return;
            mixAudioPath = "";
            audioReady = true;
            try { audioMe.Stop(); audioMe.Source = null; me.IsMuted = chkMute.Checked; } catch { }
            lblStatus.Text = "The mixed track could not be played; using the video's default audio.";
            StartPlaybackWhenReady();
        }

        void OnEnded(object sender, System.Windows.RoutedEventArgs e)
        {
            playing = false;
            if (btnPlay != null) btnPlay.Text = "Play";
            try { me.Pause(); } catch { }
            try { audioMe.Pause(); } catch { }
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
                if (playing) { me.Pause(); if (mixAudioPath.Length > 0) audioMe.Pause(); playing = false; }
                else
                {
                    if (duration > 0 && Pos() >= duration - 0.1)
                    {
                        me.Position = TimeSpan.Zero;
                        if (mixAudioPath.Length > 0) audioMe.Position = TimeSpan.Zero;
                    }
                    me.Play();
                    if (mixAudioPath.Length > 0) audioMe.Play();
                    playing = true;
                }
            }
            catch { }
            if (btnPlay != null) btnPlay.Text = playing ? "Pause" : "Play";
        }

        void Skip(double secs)
        {
            if (current == null || !current.IsVideo) return;
            try
            {
                double t = Math.Max(0, Math.Min(duration > 0 ? duration : 1e9, Pos() + secs));
                me.Position = TimeSpan.FromSeconds(t);
                if (mixAudioPath.Length > 0) audioMe.Position = TimeSpan.FromSeconds(t);
            }
            catch { }
        }

        void Step(int frames)
        {
            if (current == null || !current.IsVideo) return;
            try
            {
                me.Pause();
                if (mixAudioPath.Length > 0) audioMe.Pause();
                playing = false;
                double t = Math.Max(0, Pos() + frames / 30.0);
                me.Position = TimeSpan.FromSeconds(t);
                if (mixAudioPath.Length > 0) audioMe.Position = TimeSpan.FromSeconds(t);
                if (btnPlay != null) btnPlay.Text = "Play";
            }
            catch { }
        }

        void SetSpeed()
        {
            double[] v = { 0.25, 0.5, 1, 1.5, 2 };
            try { me.SpeedRatio = v[Math.Max(0, cmbSpeed.SelectedIndex)]; } catch { }
            try { audioMe.SpeedRatio = v[Math.Max(0, cmbSpeed.SelectedIndex)]; } catch { }
        }

        void SeekToTrack()
        {
            if (duration <= 0 || current == null) return;
            try
            {
                TimeSpan pos = TimeSpan.FromSeconds(duration * trkPos.Value / 1000.0);
                me.Position = pos;
                if (mixAudioPath.Length > 0) audioMe.Position = pos;
            }
            catch { }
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
            if (mixAudioPath.Length > 0 && playing && !dragging)
            {
                try { if (Math.Abs(audioMe.Position.TotalSeconds - p) > 0.25) audioMe.Position = me.Position; } catch { }
            }
            if (!dragging && duration > 0) trkPos.Value = Math.Max(0, Math.Min(1000, (int)(p / duration * 1000)));
        }

        void ShowMarks()
        {
            string s = "IN: " + (markIn >= 0 ? Fmt(markIn) : "--") + "    OUT: " + (markOut >= 0 ? Fmt(markOut) : "--");
            if (markIn >= 0 && markOut > markIn) s += "    (" + (markOut - markIn).ToString("0.0") + " s selected)";
            if (lblMarks != null) lblMarks.Text = s;
            if (btnExport != null) btnExport.Enabled = current != null && current.IsVideo && markIn >= 0 && markOut > markIn;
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
        DialogResult ThemedConfirm(string title, string text, string yesText, string noText)
        {
            using (Form dlg = new Form())
            {
                dlg.Text = title;
                dlg.BackColor = Theme.Bg;
                dlg.ForeColor = Theme.Text;
                dlg.Font = Theme.Base;
                dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.ShowInTaskbar = false;
                dlg.MinimizeBox = false;
                dlg.MaximizeBox = false;
                dlg.ClientSize = new Size(Theme.S(480), Theme.S(190));

                Label msg = new Label();
                msg.Dock = DockStyle.Fill;
                msg.Text = text;
                msg.ForeColor = Theme.Text;
                msg.Font = Theme.Base;
                msg.TextAlign = ContentAlignment.MiddleLeft;
                msg.Padding = new Padding(Theme.S(20), Theme.S(12), Theme.S(20), Theme.S(8));

                FlowLayoutPanel buttons = new FlowLayoutPanel();
                buttons.Dock = DockStyle.Bottom;
                buttons.Height = Theme.S(54);
                buttons.FlowDirection = FlowDirection.RightToLeft;
                buttons.Padding = new Padding(Theme.S(14), Theme.S(4), Theme.S(14), Theme.S(8));
                buttons.BackColor = Theme.Bg;

                Button yes = Ui.Btn(yesText, null, true);
                Button no = Ui.Btn(noText, null, false);
                yes.DialogResult = DialogResult.Yes;
                no.DialogResult = DialogResult.No;
                buttons.Controls.Add(yes);
                buttons.Controls.Add(no);
                dlg.Controls.Add(msg);
                dlg.Controls.Add(buttons);
                dlg.AcceptButton = yes;
                dlg.CancelButton = no;
                StyleTitleBar(dlg);
                return dlg.ShowDialog(this);
            }
        }

        void NeedFfmpeg(Action<string> ready)
        {
            string ff = Ffmpeg.Find();
            if (ff != null) { ready(ff); return; }
            if (ffmpegDeclined) { ready(null); return; }
            if (ffmpegDownloading) { ffmpegWaiters.Add(ready); lblStatus.Text = "ffmpeg is already downloading..."; return; }
            if (ThemedConfirm("Enable full clip playback", "Husk can mix separate microphone, game and chat audio tracks for playback, and use the same tool for trimming and frame capture. Download ffmpeg (about 80 MB) from gyan.dev? The original recordings are not changed.", "Download", "Use default audio") != DialogResult.Yes)
            {
                ffmpegDeclined = true;
                ready(null);
                return;
            }
            ffmpegDownloading = true;
            ffmpegWaiters.Clear();
            ffmpegWaiters.Add(ready);
            lblStatus.Text = "Downloading ffmpeg in the background...";
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string result = null;
                try { result = Ffmpeg.Download(); } catch { }
                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        ffmpegDownloading = false;
                        Cursor = Cursors.Default;
                        lblStatus.Text = result == null ? "Download failed. Put ffmpeg.exe next to Husk.exe and try again." : "ffmpeg ready.";
                        List<Action<string>> waiting = new List<Action<string>>(ffmpegWaiters);
                        ffmpegWaiters.Clear();
                        if (result == null) ffmpegDeclined = true;
                        foreach (Action<string> callback in waiting) { try { callback(result); } catch { } }
                    }));
                }
                catch { }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        void ExportTrim()
        {
            if (current == null || !current.IsVideo) { lblStatus.Text = "Select a video clip first."; return; }
            if (markIn < 0 || markOut <= markIn) { lblStatus.Text = "Set IN and OUT first. OUT must be after IN."; return; }
            NeedFfmpeg(delegate(string ff) { if (ff != null) ExportTrimWith(ff); });
        }

        void ExportTrimWith(string ff)
        {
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
            string args;
            if (mixAudioPath.Length > 0)
                args = "-y -ss " + a.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + src + "\" -ss " + a.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + mixAudioPath + "\" -t " + len.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -map 0:v:0 -map 1:a:0" +
                    (precise ? " -c:v libx264 -preset veryfast -crf 18 -c:a aac" : " -c:v copy -c:a copy") + " \"" + dest + "\"";
            else
                args = "-y -ss " + a.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + src + "\" -t " + len.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) +
                    (precise ? " -c:v libx264 -preset veryfast -crf 18 -c:a aac" : " -c copy") + " \"" + dest + "\"";
            lblStatus.Text = "Exporting a new copy...";
            btnExport.Enabled = false;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string outp = "";
                bool ok = false;
                try { ok = Ffmpeg.Run(ff, args, out outp); } catch (Exception ex) { outp = ex.Message; }
                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        lblStatus.Text = ok ? "Saved: " + dest : "Export failed. " + (outp.Length > 200 ? outp.Substring(outp.Length - 200) : outp);
                        ShowMarks();
                    }));
                }
                catch { }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        void SaveFrame()
        {
            if (current == null || !current.IsVideo) return;
            NeedFfmpeg(delegate(string ff) { if (ff != null) SaveFrameWith(ff); });
        }

        void SaveFrameWith(string ff)
        {
            double p = Pos();
            string dest = Path.Combine(Path.GetDirectoryName(current.Path), Path.GetFileNameWithoutExtension(current.Path) + " frame " + p.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "s.png");
            string args = "-y -ss " + p.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -i \"" + current.Path + "\" -frames:v 1 \"" + dest + "\"";
            lblStatus.Text = "Saving frame...";
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string outp = "";
                bool ok = false;
                try { ok = Ffmpeg.Run(ff, args, out outp); } catch { }
                try { BeginInvoke(new MethodInvoker(delegate { lblStatus.Text = ok ? "Saved: " + dest : "Could not save the frame."; })); } catch { }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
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
            string audioNote = current.AudioTracks.Count == 0 ? "" : " and " + current.AudioTracks.Count + " matching audio track file(s)";
            if (ThemedConfirm("Delete clip", "Move this clip" + audioNote + " to the Recycle Bin?\r\n\r\n" + current.Name, "Move to Recycle Bin", "Cancel") != DialogResult.Yes) return;
            try
            {
                ClipFile removed = current;
                try { me.Stop(); me.Source = null; } catch { }
                try { audioMe.Stop(); audioMe.Source = null; } catch { }
                Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(removed.Path, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
                foreach (string track in removed.AudioTracks)
                    try { if (File.Exists(track)) Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(track, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin); } catch { }
                foreach (ListViewItem it in list.Items)
                    if (it.Tag == removed) { list.Items.Remove(it); break; }
                clips.Remove(removed);
                current = null;
                lblTitle.Text = "Deleted.";
                if (list.Items.Count > 0) list.Items[0].Selected = true;
            }
            catch (Exception ex) { lblStatus.Text = "Could not delete: " + ex.Message; }
        }
    }
}
