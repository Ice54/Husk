// Main window: sidebar navigation, pages (games, emulators, ROMs, clips, backup, restore, activity, settings).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace Husk
{
    class Selection
    {
        public List<GameEntry> Games = new List<GameEntry>();
        public List<EmuEntry> Emus = new List<EmuEntry>();
        public List<RomInfo> Roms = new List<RomInfo>();
        public List<ClipGroup> Clips = new List<ClipGroup>();
        public bool Any { get { return Games.Count + Emus.Count + Roms.Count + Clips.Count > 0; } }
    }

    partial class MainForm : Form
    {
        // layout
        Panel pnlSide, pnlContent;
        Label lblSelSide;
        readonly List<NavButton> navs = new List<NavButton>();
        readonly Dictionary<string, Control> pages = new Dictionary<string, Control>();

        // games
        CoverGrid gridGames;
        TextBox txtSearchGames;
        ComboBox cmbPickLauncher;
        Button btnScanGames;
        List<GameEntry> games = new List<GameEntry>();
        readonly Dictionary<GameEntry, GridItem> gameItems = new Dictionary<GameEntry, GridItem>();

        // emulators
        CoverGrid gridEmus;
        Button btnScanEmus;
        List<EmuEntry> emus = new List<EmuEntry>();

        // roms
        CoverGrid gridRoms;
        TextBox txtSearchRoms;
        ComboBox cmbRomGroup;
        Button btnScanRoms;
        List<RomInfo> roms = new List<RomInfo>();

        // clips
        CoverGrid gridClips;
        Button btnScanClips;
        List<ClipGroup> clips = new List<ClipGroup>();

        // backup page
        ListView lvDrives;
        TextBox txtDest;
        Label lblSummary;
        CheckBox chkGames, chkSaves;
        Button btnBackup, btnBackupAll;

        // restore page
        ListView lvBackups;
        CheckBox chkRGames, chkRSaves, chkSafety;
        RadioButton rbOrig, rbCustom;
        TextBox txtCustom;
        Button btnFind, btnRestore;
        List<BackupEntry> backups = new List<BackupEntry>();
        bool restoreScanned;

        // settings / activity
        TextBox txtLog, txtGridKey;

        // bottom bar
        ProgressBar bar;
        Label lblStatus;
        Button btnCancel, btnPause;

        // state
        readonly Runner runner = new Runner();
        System.Windows.Forms.Timer devTimer;
        HashSet<string> knownDrives;
        int genGames, genEmus, genRoms, genClips;
        bool busy;

        public MainForm()
        {
            Text = "Husk";
            BackColor = Theme.Bg;
            ForeColor = Theme.Text;
            Font = Theme.Base;
            ClientSize = new Size(Theme.S(1320), Theme.S(840));
            MinimumSize = new Size(Theme.S(1000), Theme.S(660));
            StartPosition = FormStartPosition.CenterScreen;

            Settings.Load();
            runner.OnLog = Log;
            runner.OnProgress = OnProgress;
            Http.Init();
            BuildUi();

            devTimer = new System.Windows.Forms.Timer();
            devTimer.Interval = 1200;
            devTimer.Tick += delegate
            {
                devTimer.Stop();
                RefreshDrives();
                if (!busy && pages.ContainsKey("restore") && pages["restore"].Visible) StartFindBackups();
            };

            Shown += delegate
            {
                RefreshDrives();
                StartScanGames();
                StartScanEmus();
                StartScanRoms();
                StartScanClips();
            };
            FormClosing += delegate(object s, FormClosingEventArgs ev)
            {
                if (busy)
                {
                    if (MessageBox.Show(this, "A backup/restore is still running. Cancel it and exit?", "Husk",
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) { ev.Cancel = true; return; }
                    runner.Cancel();
                }
                if (txtDest != null && txtDest.Text.Trim().Length > 0) Settings.Dest = txtDest.Text.Trim();
                Settings.Save();
            };
        }

        // Windows tells us when a drive is plugged in or removed.
        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            if (m.Msg == 0x0219 && devTimer != null) // WM_DEVICECHANGE
            {
                devTimer.Stop();
                devTimer.Start();
            }
        }

        // ------------------------------------------------------------------ plumbing
        void UI(Action a)
        {
            try
            {
                if (IsDisposed || !IsHandleCreated) return;
                if (InvokeRequired) BeginInvoke(a); else a();
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        void Log(string msg)
        {
            string line = DateTime.Now.ToString("HH:mm:ss") + "  " + msg;
            U.WriteLogFile(line);
            UI(delegate { if (txtLog != null) txtLog.AppendText(line + Environment.NewLine); });
        }

        void SetStatus(string s)
        {
            runner.StatusBase = s;
            runner.Report("");
        }

        void OnProgress(int pct, string text)
        {
            UI(delegate
            {
                if (pct >= 0) bar.Value = Math.Max(0, Math.Min(100, pct));
                lblStatus.Text = text;
            });
        }

        void TogglePause()
        {
            if (!runner.Paused) { runner.Pause(); btnPause.Text = "Resume"; Log("Paused. Click Resume to carry on (you can also leave it paused while the NAS catches up)."); lblStatus.Text = "Paused - " + lblStatus.Text; }
            else { runner.Resume(); btnPause.Text = "Pause"; Log("Resumed."); }
        }

        void SetBusy(bool b)
        {
            busy = b;
            pnlContent.Enabled = !b;
            pnlSide.Enabled = !b;
            btnCancel.Enabled = b;
            btnPause.Enabled = b;
            if (!b) { btnPause.Text = "Pause"; }
            if (!b) bar.Value = 0;
        }

        void StartJob(Action work)
        {
            runner.Reset();
            SetBusy(true);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                try { work(); }
                catch (Exception ex) { Log("ERROR: " + ex.Message); }
                finally
                {
                    UI(delegate
                    {
                        SetBusy(false);
                        lblStatus.Text = runner.Cancelled ? "Cancelled." : "Ready.";
                    });
                }
            }));
            t.IsBackground = true;
            t.Start();
        }

        // ------------------------------------------------------------------ UI construction
        void BuildUi()
        {
            // sidebar
            pnlSide = new Panel();
            pnlSide.Dock = DockStyle.Left;
            pnlSide.Width = Theme.S(220);
            pnlSide.BackColor = Theme.Panel;

            Label logo = new Label();
            logo.Text = "Husk";
            logo.Font = Theme.Title;
            logo.ForeColor = Color.White;
            logo.AutoSize = false;
            logo.Left = Theme.S(20);
            logo.Top = Theme.S(18);
            logo.Width = pnlSide.Width - Theme.S(20);
            logo.Height = Theme.S(40);
            pnlSide.Controls.Add(logo);

            string[][] nav = new string[][]
            {
                new[] { "games", "PC Games" },
                new[] { "emus", "Emulators" },
                new[] { "roms", "ROMs" },
                new[] { "clips", "Clips" },
                new[] { "backup", "Back up" },
                new[] { "restore", "Restore" },
                new[] { "log", "Activity" },
                new[] { "settings", "Settings" }
            };
            int y = Theme.S(76);
            foreach (string[] n in nav)
            {
                NavButton b = new NavButton(n[1]);
                b.Tag = n[0];
                b.Left = 0;
                b.Top = y;
                b.Width = pnlSide.Width;
                b.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
                b.Click += delegate(object s, EventArgs ev) { ShowPage((string)((Control)s).Tag); };
                pnlSide.Controls.Add(b);
                navs.Add(b);
                y += b.Height;
            }

            lblSelSide = new Label();
            lblSelSide.Dock = DockStyle.Bottom;
            lblSelSide.Height = Theme.S(90);
            lblSelSide.ForeColor = Theme.Muted;
            lblSelSide.Font = Theme.Small;
            lblSelSide.Padding = new Padding(Theme.S(20), Theme.S(6), Theme.S(10), 0);
            lblSelSide.Text = "Nothing selected";
            pnlSide.Controls.Add(lblSelSide);

            // bottom status bar
            Panel pnlBottom = new Panel();
            pnlBottom.Dock = DockStyle.Bottom;
            pnlBottom.Height = Theme.S(56);
            pnlBottom.BackColor = Theme.Panel;
            TableLayoutPanel bt = new TableLayoutPanel();
            bt.Dock = DockStyle.Fill;
            bt.ColumnCount = 4;
            bt.RowCount = 1;
            bt.Padding = new Padding(Theme.S(20), Theme.S(8), Theme.S(20), Theme.S(8));
            bt.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 55));
            bt.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 45));
            bt.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bt.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            lblStatus = new Label();
            lblStatus.Text = "Ready.";
            lblStatus.ForeColor = Theme.Muted;
            lblStatus.Dock = DockStyle.Fill;
            lblStatus.TextAlign = ContentAlignment.MiddleLeft;
            lblStatus.AutoEllipsis = true;
            bar = new ProgressBar();
            bar.Dock = DockStyle.Fill;
            bar.Minimum = 0;
            bar.Maximum = 100;
            bar.Margin = new Padding(Theme.S(10), Theme.S(8), Theme.S(10), Theme.S(8));
            btnCancel = Ui.Btn("Cancel", delegate { runner.Cancel(); Log("Cancelling..."); }, false);
            btnCancel.Enabled = false;
            btnCancel.Margin = new Padding(0);
            btnPause = Ui.Btn("Pause", delegate { TogglePause(); }, false);
            btnPause.Enabled = false;
            btnPause.Margin = new Padding(0, 0, Theme.S(8), 0);
            bt.Controls.Add(lblStatus, 0, 0);
            bt.Controls.Add(bar, 1, 0);
            bt.Controls.Add(btnPause, 2, 0);
            bt.Controls.Add(btnCancel, 3, 0);
            pnlBottom.Controls.Add(bt);

            pnlContent = new Panel();
            pnlContent.Dock = DockStyle.Fill;
            pnlContent.BackColor = Theme.Bg;

            AddPage("games", BuildGamesPage());
            AddPage("emus", BuildEmusPage());
            AddPage("roms", BuildRomsPage());
            AddPage("clips", BuildClipsPage());
            AddPage("backup", BuildBackupPage());
            AddPage("restore", BuildRestorePage());
            AddPage("log", BuildLogPage());
            AddPage("settings", BuildSettingsPage());

            Controls.Add(pnlContent);
            Controls.Add(pnlBottom);
            Controls.Add(pnlSide);
            ShowPage("games");
        }

        void AddPage(string key, Control c)
        {
            c.Dock = DockStyle.Fill;
            c.Visible = false;
            pages[key] = c;
            pnlContent.Controls.Add(c);
        }

        void ShowPage(string key)
        {
            foreach (KeyValuePair<string, Control> kv in pages) kv.Value.Visible = kv.Key == key;
            foreach (NavButton b in navs) b.Selected = (string)b.Tag == key;
            if (key == "restore" && !restoreScanned && !busy) StartFindBackups();
            if (key == "backup") { RefreshDrives(); UpdateSummary(); }
        }

        Control Shell(string title, string sub, Control toolbar, Control content)
        {
            Panel p = new Panel();
            p.BackColor = Theme.Bg;
            p.Padding = new Padding(Theme.S(26), Theme.S(20), Theme.S(18), Theme.S(8));
            TableLayoutPanel t = new TableLayoutPanel();
            t.Dock = DockStyle.Fill;
            t.ColumnCount = 1;
            t.RowCount = 3;
            t.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            t.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            t.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            Label a = new Label();
            a.Text = title;
            a.Font = Theme.Title;
            a.ForeColor = Theme.Text;
            a.AutoSize = true;
            Label b = new Label();
            b.Text = sub;
            b.ForeColor = Theme.Muted;
            b.AutoSize = true;
            b.MaximumSize = new Size(Theme.S(1000), 0);
            FlowLayoutPanel head = new FlowLayoutPanel();
            head.FlowDirection = FlowDirection.TopDown;
            head.WrapContents = false;
            head.AutoSize = true;
            head.Dock = DockStyle.Fill;
            head.Controls.Add(a);
            head.Controls.Add(b);
            t.Controls.Add(head, 0, 0);
            if (toolbar != null)
            {
                toolbar.Margin = new Padding(0, Theme.S(12), 0, Theme.S(4));
                t.Controls.Add(toolbar, 0, 1);
            }
            content.Dock = DockStyle.Fill;
            t.Controls.Add(content, 0, 2);
            p.Controls.Add(t);
            return p;
        }

        // ---------------------------------------------------------------- PC games page
        Control BuildGamesPage()
        {
            FlowLayoutPanel tb = Ui.Flow();
            txtSearchGames = Ui.Txt(220);
            txtSearchGames.TextChanged += delegate { gridGames.Filter = txtSearchGames.Text; };
            tb.Controls.Add(Ui.Lbl("Search", true));
            tb.Controls.Add(txtSearchGames);
            btnScanGames = Ui.Btn("Rescan", delegate { StartScanGames(); }, false);
            tb.Controls.Add(btnScanGames);
            tb.Controls.Add(Ui.Btn("Tick all shown", delegate { gridGames.SetAllChecked(true); }, false));
            tb.Controls.Add(Ui.Btn("Untick all", delegate { foreach (GridItem it in gridGames.Items) it.Checked = false; gridGames.Invalidate(); UpdateSummary(); }, false));
            cmbPickLauncher = Ui.Combo(190, ComboBoxStyle.DropDownList);
            cmbPickLauncher.SelectedIndexChanged += delegate
            {
                if (cmbPickLauncher.SelectedIndex <= 0) return;
                gridGames.CheckGroup(cmbPickLauncher.SelectedItem.ToString());
                cmbPickLauncher.SelectedIndex = 0;
            };
            tb.Controls.Add(cmbPickLauncher);
            tb.Controls.Add(Ui.Btn("Add game folder...", delegate { AddCustomGame(); }, false));

            gridGames = new CoverGrid();
            gridGames.EmptyText = "Scanning for games...";
            gridGames.ItemOpened += delegate(GridItem it) { ShowGameDetail((GameEntry)it.Tag); };
            gridGames.CheckChanged += delegate { UpdateSummary(); };
            return Shell("PC Games", "Steam, Epic, GOG, Ubisoft, EA, Prism / Minecraft, itch.io and your own folders (old or cracked games too). Click a cover for details, tick the box to include it in a backup.", tb, gridGames);
        }

        void StartScanGames()
        {
            btnScanGames.Enabled = false;
            gridGames.EmptyText = "Scanning for games...";
            gridGames.Invalidate();
            int gen = ++genGames;
            List<string> customs = new List<string>(Settings.Custom);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                ScanResult r = null;
                try { r = Scanner.Run(customs); }
                catch (Exception ex) { Log("Game scan failed: " + ex.Message); }
                UI(delegate { if (gen == genGames) OnGamesScanned(r, gen); });
            }));
            t.IsBackground = true;
            t.Start();
        }

        void OnGamesScanned(ScanResult r, int gen)
        {
            btnScanGames.Enabled = true;
            if (r == null) { gridGames.EmptyText = "Scan failed - see Activity."; gridGames.Invalidate(); return; }
            games = r.Games;
            foreach (string n in r.Notes) Log(n);
            gameItems.Clear();
            List<GridItem> items = new List<GridItem>();
            SortedDictionary<string, int> counts = new SortedDictionary<string, int>();
            foreach (GameEntry g in games)
            {
                GridItem it = new GridItem();
                it.Tag = g;
                it.Title = g.Name;
                it.Group = g.Provider;
                it.Badge = g.Provider;
                it.Req = ArtRequest.ForGame(g);
                it.Accent = Theme.AccentFor(g.Name);
                RefreshGameItem(g, it);
                items.Add(it);
                gameItems[g] = it;
                int c;
                counts.TryGetValue(g.Provider, out c);
                counts[g.Provider] = c + 1;
            }
            gridGames.EmptyText = "No games found. Use 'Add game folder...' to add one by hand.";
            gridGames.SetItems(items);
            cmbPickLauncher.Items.Clear();
            cmbPickLauncher.Items.Add("Tick everything from...");
            foreach (GameEntry g in games) if (!cmbPickLauncher.Items.Contains(g.Provider)) cmbPickLauncher.Items.Add(g.Provider);
            cmbPickLauncher.SelectedIndex = 0;
            Log("Found " + games.Count + " games.");
            UpdateSummary();

            List<GameEntry> list = new List<GameEntry>(games);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                foreach (GameEntry g in list)
                {
                    if (gen != genGames) return;
                    try
                    {
                        if (g.Size < 0) g.Size = U.DirSize(g.InstallPath);
                        foreach (SaveItem s in g.Saves) if (s.Size < 0) s.Size = U.DirSize(s.Folder);
                    }
                    catch { }
                    GameEntry gg = g;
                    UI(delegate { GridItem gi; if (gen == genGames && gameItems.TryGetValue(gg, out gi)) { RefreshGameItem(gg, gi); gridGames.Invalidate(); } });
                }
                UI(delegate { UpdateSummary(); });
            }));
            t.IsBackground = true;
            t.Start();
        }

        void RefreshGameItem(GameEntry g, GridItem it)
        {
            int on = 0;
            foreach (SaveItem s in g.Saves) if (s.Selected) on++;
            it.Sub = U.Size(g.Size) + (on > 0 ? "  |  " + on + (on == 1 ? " save" : " saves") : "");
        }

        void ShowGameDetail(GameEntry g)
        {
            List<CheckEntry> ents = new List<CheckEntry>();
            foreach (SaveItem s in g.Saves)
            {
                CheckEntry ce = new CheckEntry();
                ce.Text = s.Folder + "    [" + s.Source + "]" + (s.Size >= 0 ? "    " + U.Size(s.Size) : "");
                ce.Path = s.Folder;
                ce.Checked = s.Selected;
                ce.Tag = s;
                ents.Add(ce);
            }
            ArtRequest rq = ArtRequest.ForGame(g);
            Image art = Art.LoadLarge(rq);
            if (art == null) art = Art.Get(rq);
            string info = g.Provider + " game at\r\n" + g.InstallPath + "\r\n\r\nSize on disk: " + U.Size(g.Size) +
                (g.Saves.Count == 0 ? "\r\n\r\nNo save folders were found automatically - use 'Add folder...' if you know where this game keeps them." : "");
            using (DetailForm f = new DetailForm(g.Name, g.Provider, info, art, ents, "Save folders to include in backups", true))
            {
                if (f.ShowDialog(this) != DialogResult.OK) return;
                List<SaveItem> res = new List<SaveItem>();
                List<SaveItem> fresh = new List<SaveItem>();
                foreach (CheckEntry ce in f.Entries)
                {
                    SaveItem s = ce.Tag as SaveItem;
                    if (s == null)
                    {
                        s = new SaveItem();
                        s.Folder = ce.Path;
                        s.Source = "Added manually";
                        fresh.Add(s);
                    }
                    s.Selected = ce.Checked;
                    res.Add(s);
                }
                g.Saves = res;
                GridItem gi;
                if (gameItems.TryGetValue(g, out gi)) { RefreshGameItem(g, gi); gridGames.Invalidate(); }
                if (fresh.Count > 0)
                {
                    Thread t = new Thread(new ThreadStart(delegate()
                    {
                        foreach (SaveItem s2 in fresh) s2.Size = U.DirSize(s2.Folder);
                        UI(delegate { UpdateSummary(); });
                    }));
                    t.IsBackground = true;
                    t.Start();
                }
                UpdateSummary();
            }
        }

        void AddCustomGame()
        {
            using (FolderBrowserDialog fb = new FolderBrowserDialog())
            {
                fb.Description = "Select a game's install folder (any drive). Works for old games, cracked/offline games and anything the launchers don't know about.";
                if (fb.ShowDialog(this) != DialogResult.OK) return;
                Settings.AddUnique(Settings.Custom, fb.SelectedPath);
                Settings.Save();
                StartScanGames();
            }
        }

        // ---------------------------------------------------------------- emulators page
        Control BuildEmusPage()
        {
            FlowLayoutPanel tb = Ui.Flow();
            btnScanEmus = Ui.Btn("Rescan", delegate { StartScanEmus(); }, false);
            tb.Controls.Add(btnScanEmus);
            tb.Controls.Add(Ui.Btn("Tick all", delegate { gridEmus.SetAllChecked(true); }, false));
            tb.Controls.Add(Ui.Btn("Untick all", delegate { gridEmus.SetAllChecked(false); }, false));
            tb.Controls.Add(Ui.Btn("Add emulator folder...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    fb.Description = "Pick a folder that contains an emulator (it is searched a few levels deep)";
                    if (fb.ShowDialog(this) != DialogResult.OK) return;
                    Settings.AddUnique(Settings.EmuFolders, fb.SelectedPath);
                    Settings.Save();
                    StartScanEmus();
                }
            }, false));
            gridEmus = new CoverGrid();
            gridEmus.EmptyText = "Looking for emulators...";
            gridEmus.ItemOpened += delegate(GridItem it) { ShowEmuDetail((EmuEntry)it.Tag); };
            gridEmus.CheckChanged += delegate { UpdateSummary(); };
            return Shell("Emulators", "Backs up the emulator itself plus its settings, controller profiles, firmware/BIOS, keys, memory cards and save states - so a restore works without setting anything up again.", tb, gridEmus);
        }

        void StartScanEmus()
        {
            btnScanEmus.Enabled = false;
            gridEmus.EmptyText = "Looking for emulators...";
            gridEmus.Invalidate();
            int gen = ++genEmus;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<EmuEntry> r = null;
                try { r = EmuScanner.Scan(Scanner.GetScanDrives()); }
                catch (Exception ex) { Log("Emulator scan failed: " + ex.Message); }
                UI(delegate { if (gen == genEmus) OnEmusScanned(r, gen); });
            }));
            t.IsBackground = true;
            t.Start();
        }

        Bitmap EmuTile(EmuEntry e)
        {
            Bitmap bmp = Art.Placeholder(e.Def.Name, Theme.AccentFor(e.Def.Name), 300, 450);
            if (e.Icon != null)
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(e.Icon, new Rectangle(86, 130, 128, 128));
                }
            }
            return bmp;
        }

        void OnEmusScanned(List<EmuEntry> r, int gen)
        {
            btnScanEmus.Enabled = true;
            if (r == null) { gridEmus.EmptyText = "Scan failed - see Activity."; gridEmus.Invalidate(); return; }
            emus = r;
            List<GridItem> items = new List<GridItem>();
            foreach (EmuEntry e in emus)
            {
                GridItem it = new GridItem();
                it.Tag = e;
                it.Title = e.Def.Name;
                it.Sub = e.Def.Systems;
                it.Badge = e.Exe != "" ? "Installed" : "Settings only";
                it.Fixed = EmuTile(e);
                it.Accent = Theme.AccentFor(e.Def.Name);
                items.Add(it);
            }
            gridEmus.EmptyText = "No emulators found. Use 'Add emulator folder...' if yours lives somewhere unusual.";
            gridEmus.SetItems(items);
            Log("Found " + emus.Count + " emulator setups.");
            UpdateSummary();
            List<EmuEntry> list = new List<EmuEntry>(emus);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                foreach (EmuEntry e in list)
                {
                    if (gen != genEmus) return;
                    foreach (EmuComp c in e.Comps) if (c.Size < 0) c.Size = U.DirSize(c.Folder);
                    EmuEntry ee = e;
                    UI(delegate
                    {
                        if (gen != genEmus) return;
                        foreach (GridItem gi in gridEmus.Items)
                            if (gi.Tag == ee) gi.Sub = ee.Def.Systems + "  |  " + U.Size(ee.SelectedSize());
                        gridEmus.Invalidate();
                    });
                }
                UI(delegate { UpdateSummary(); });
            }));
            t.IsBackground = true;
            t.Start();
        }

        void ShowEmuDetail(EmuEntry e)
        {
            List<CheckEntry> ents = new List<CheckEntry>();
            foreach (EmuComp c in e.Comps)
            {
                CheckEntry ce = new CheckEntry();
                ce.Text = c.Label + ":  " + c.Folder + (c.Size >= 0 ? "    " + U.Size(c.Size) : "");
                ce.Path = c.Folder;
                ce.Checked = c.Selected;
                ce.Tag = c;
                ents.Add(ce);
            }
            string info = e.Def.Systems + (e.Exe != "" ? "\r\nProgram: " + e.Exe : "\r\nProgram folder not found - only its settings/saves were located.") +
                "\r\n\r\nUntick anything you don't need (for example a program folder that also holds huge game dumps).";
            using (DetailForm f = new DetailForm(e.Def.Name, "Emulator", info, EmuTile(e), ents, "What to back up", true))
            {
                if (f.ShowDialog(this) != DialogResult.OK) return;
                List<EmuComp> res = new List<EmuComp>();
                List<EmuComp> fresh = new List<EmuComp>();
                foreach (CheckEntry ce in f.Entries)
                {
                    EmuComp c = ce.Tag as EmuComp;
                    if (c == null)
                    {
                        c = new EmuComp();
                        c.Label = "Added manually";
                        c.Folder = ce.Path;
                        c.Exclude = e.Def.Exclude;
                        fresh.Add(c);
                    }
                    c.Selected = ce.Checked;
                    res.Add(c);
                }
                e.Comps = res;
                if (fresh.Count > 0)
                {
                    Thread t = new Thread(new ThreadStart(delegate()
                    {
                        foreach (EmuComp c2 in fresh) c2.Size = U.DirSize(c2.Folder);
                        UI(delegate { UpdateSummary(); });
                    }));
                    t.IsBackground = true;
                    t.Start();
                }
                UpdateSummary();
            }
        }

        // ---------------------------------------------------------------- ROMs page
        Control BuildRomsPage()
        {
            FlowLayoutPanel tb = Ui.Flow();
            txtSearchRoms = Ui.Txt(220);
            txtSearchRoms.TextChanged += delegate { gridRoms.Filter = txtSearchRoms.Text; };
            tb.Controls.Add(Ui.Lbl("Search", true));
            tb.Controls.Add(txtSearchRoms);
            btnScanRoms = Ui.Btn("Rescan", delegate { StartScanRoms(); }, false);
            tb.Controls.Add(btnScanRoms);
            tb.Controls.Add(Ui.Lbl("Group by", true));
            cmbRomGroup = Ui.Combo(130, ComboBoxStyle.DropDownList);
            cmbRomGroup.Items.AddRange(new object[] { "Console", "Franchise" });
            cmbRomGroup.SelectedIndex = 0;
            cmbRomGroup.SelectedIndexChanged += delegate { BuildRomItems(); };
            tb.Controls.Add(cmbRomGroup);
            tb.Controls.Add(Ui.Btn("Tick all shown", delegate { gridRoms.SetAllChecked(true); }, false));
            tb.Controls.Add(Ui.Btn("Untick all", delegate { foreach (RomInfo r in roms) r.Checked = false; foreach (GridItem it in gridRoms.Items) it.Checked = false; gridRoms.Invalidate(); UpdateSummary(); }, false));
            tb.Controls.Add(Ui.Btn("Add ROM folder...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    fb.Description = "Pick a folder that contains ROMs / game images (subfolders are included)";
                    if (fb.ShowDialog(this) != DialogResult.OK) return;
                    Settings.AddUnique(Settings.RomFolders, fb.SelectedPath);
                    Settings.Save();
                    StartScanRoms();
                }
            }, false));
            gridRoms = new CoverGrid();
            gridRoms.EmptyText = "Looking for ROMs...";
            gridRoms.ItemOpened += delegate(GridItem it) { ShowRomInfo((RomInfo)it.Tag); };
            gridRoms.CheckChanged += delegate
            {
                foreach (GridItem it in gridRoms.Items) ((RomInfo)it.Tag).Checked = it.Checked;
                UpdateSummary();
            };
            return Shell("ROMs", "Identified by file type and by the title stored inside the ROM, then grouped by console or franchise (Mario, Zelda, Pokemon...). Save files next to a ROM are backed up with it.", tb, gridRoms);
        }

        void StartScanRoms()
        {
            btnScanRoms.Enabled = false;
            gridRoms.EmptyText = "Looking for ROMs...";
            gridRoms.Invalidate();
            int gen = ++genRoms;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<RomInfo> r = null;
                try { r = Roms.Scan(Scanner.GetScanDrives()); }
                catch (Exception ex) { Log("ROM scan failed: " + ex.Message); }
                UI(delegate
                {
                    if (gen != genRoms) return;
                    btnScanRoms.Enabled = true;
                    if (r == null) { gridRoms.EmptyText = "Scan failed - see Activity."; gridRoms.Invalidate(); return; }
                    roms = r;
                    Log("Found " + roms.Count + " ROMs / game images.");
                    BuildRomItems();
                });
            }));
            t.IsBackground = true;
            t.Start();
        }

        void BuildRomItems()
        {
            bool byFr = cmbRomGroup.SelectedIndex == 1;
            List<RomInfo> sorted = new List<RomInfo>(roms);
            sorted.Sort(delegate(RomInfo a, RomInfo b)
            {
                string ga = byFr ? a.Franchise : a.Sys.Name, gb = byFr ? b.Franchise : b.Sys.Name;
                if (byFr) { if (ga == "Other") ga = "~"; if (gb == "Other") gb = "~"; }
                int c = string.Compare(ga, gb, StringComparison.CurrentCultureIgnoreCase);
                return c != 0 ? c : string.Compare(a.Title, b.Title, StringComparison.CurrentCultureIgnoreCase);
            });
            List<GridItem> items = new List<GridItem>();
            foreach (RomInfo r in sorted)
            {
                GridItem it = new GridItem();
                it.Tag = r;
                it.Title = r.Title;
                it.Group = byFr ? r.Franchise : r.Sys.Name;
                it.Sub = byFr ? r.Sys.Name : (r.Franchise == "Other" ? U.Size(r.TotalSize) : r.Franchise + "  |  " + U.Size(r.TotalSize));
                it.Badge = Path.GetExtension(r.FileName).TrimStart('.').ToUpperInvariant();
                if (r.Sys.Libretro != "") it.Req = ArtRequest.Libretro(r.Sys.Libretro, r.ArtTitle);
                it.Accent = Theme.AccentFor(r.Sys.Name);
                it.Checked = r.Checked;
                items.Add(it);
            }
            gridRoms.EmptyText = "No ROMs found. Use 'Add ROM folder...' to point Husk at your collection.";
            gridRoms.SetItems(items);
            UpdateSummary();
        }

        void ShowRomInfo(RomInfo r)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine(r.Title);
            sb.AppendLine();
            sb.AppendLine("Console:      " + r.Sys.Name);
            sb.AppendLine("Franchise:    " + r.Franchise);
            if (r.HeaderTitle != "") sb.AppendLine("Title inside ROM: " + r.HeaderTitle);
            sb.AppendLine("File:         " + r.Path);
            sb.AppendLine("Size:         " + U.Size(r.TotalSize) + (r.Saves.Count > 0 ? "  (includes " + r.Saves.Count + " save file(s))" : ""));
            if (r.Parts.Count > 0) sb.AppendLine("Extra files:  " + r.Parts.Count);
            MessageBox.Show(this, sb.ToString(), "ROM details", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        // ---------------------------------------------------------------- clips page
        Control BuildClipsPage()
        {
            FlowLayoutPanel tb = Ui.Flow();
            btnScanClips = Ui.Btn("Rescan", delegate { StartScanClips(); }, false);
            tb.Controls.Add(btnScanClips);
            tb.Controls.Add(Ui.Btn("Tick all", delegate { gridClips.SetAllChecked(true); }, false));
            tb.Controls.Add(Ui.Btn("Untick all", delegate { gridClips.SetAllChecked(false); }, false));
            tb.Controls.Add(Ui.Btn("Add clip folder...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    fb.Description = "Pick a folder with game recordings / screenshots (e.g. an OBS or Xbox Game Bar folder)";
                    if (fb.ShowDialog(this) != DialogResult.OK) return;
                    Settings.AddUnique(Settings.ClipFolders, fb.SelectedPath);
                    Settings.Save();
                    StartScanClips();
                }
            }, false));
            gridClips = new CoverGrid();
            gridClips.EmptyText = "Looking for NVIDIA clips...";
            gridClips.ItemOpened += delegate(GridItem it)
            {
                using (ClipBrowserForm f = new ClipBrowserForm((ClipGroup)it.Tag)) f.ShowDialog(this);
            };
            gridClips.CheckChanged += delegate { UpdateSummary(); };
            return Shell("Clips", "NVIDIA Instant Replay / ShadowPlay recordings and screenshots, one cover per game. Click a game to watch, trim and manage its clips; tick it to back the whole folder up.", tb, gridClips);
        }

        void StartScanClips()
        {
            btnScanClips.Enabled = false;
            gridClips.EmptyText = "Looking for clips...";
            gridClips.Invalidate();
            int gen = ++genClips;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<ClipGroup> r = null;
                try { r = ClipScanner.Scan(); }
                catch (Exception ex) { Log("Clip scan failed: " + ex.Message); }
                UI(delegate { if (gen == genClips) OnClipsScanned(r, gen); });
            }));
            t.IsBackground = true;
            t.Start();
        }

        void OnClipsScanned(List<ClipGroup> r, int gen)
        {
            btnScanClips.Enabled = true;
            if (r == null) { gridClips.EmptyText = "Scan failed - see Activity."; gridClips.Invalidate(); return; }
            clips = r;
            List<GridItem> items = new List<GridItem>();
            foreach (ClipGroup g in clips)
            {
                GridItem it = new GridItem();
                it.Tag = g;
                it.Title = g.Name;
                it.Sub = g.Summary + "  |  " + U.Size(g.Size);
                it.Accent = Theme.AccentFor(g.Name);
                if (!g.Name.StartsWith("Desktop", StringComparison.Ordinal)) it.Req = ArtRequest.Search(g.Name);
                items.Add(it);
            }
            gridClips.EmptyText = "No clips found. NVIDIA recordings are normally in Videos\\<game name>. Use 'Add clip folder...' if yours are elsewhere.";
            gridClips.SetItems(items);
            Log("Found clips for " + clips.Count + " games / folders.");
            UpdateSummary();

            List<GridItem> list = new List<GridItem>(items);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                foreach (GridItem it in list)
                {
                    if (gen != genClips) return;
                    ClipGroup g = (ClipGroup)it.Tag;
                    if (g.NewestFile == "") continue;
                    Bitmap b = ShellThumb.Get(g.NewestFile, 320, 180);
                    if (b == null) continue;
                    GridItem gi = it;
                    Bitmap bb = b;
                    UI(delegate { gi.Fixed = bb; gridClips.Invalidate(); });
                }
            }));
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
        }

        // ---------------------------------------------------------------- activity + settings
        Control BuildLogPage()
        {
            txtLog = new TextBox();
            txtLog.Multiline = true;
            txtLog.ReadOnly = true;
            txtLog.ScrollBars = ScrollBars.Vertical;
            txtLog.BackColor = Theme.Panel;
            txtLog.ForeColor = Theme.Text;
            txtLog.BorderStyle = BorderStyle.None;
            txtLog.Font = new Font("Consolas", 9.5f);
            return Shell("Activity", "Everything Husk does is logged here (also saved to %AppData%\\Husk\\husk.log).", null, txtLog);
        }

        Control FolderEditor(string title, List<string> list, Action changed)
        {
            Panel p = new Panel();
            p.Height = Theme.S(130);
            p.Dock = DockStyle.Top;
            p.Padding = new Padding(0, 0, 0, Theme.S(10));
            ListBox lb = new ListBox();
            lb.BackColor = Theme.Panel2;
            lb.ForeColor = Theme.Text;
            lb.BorderStyle = BorderStyle.None;
            lb.Font = Theme.Base;
            lb.Dock = DockStyle.Fill;
            foreach (string s in list) lb.Items.Add(s);
            FlowLayoutPanel side = new FlowLayoutPanel();
            side.Dock = DockStyle.Right;
            side.Width = Theme.S(140);
            side.FlowDirection = FlowDirection.TopDown;
            side.Controls.Add(Ui.Btn("Add folder...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    if (fb.ShowDialog(this) != DialogResult.OK) return;
                    Settings.AddUnique(list, fb.SelectedPath);
                    lb.Items.Clear();
                    foreach (string s in list) lb.Items.Add(s);
                    Settings.Save();
                    if (changed != null) changed();
                }
            }, false));
            side.Controls.Add(Ui.Btn("Remove", delegate
            {
                if (lb.SelectedIndex < 0) return;
                string sel = (string)lb.SelectedItem;
                list.RemoveAll(delegate(string x) { return x == sel; });
                lb.Items.RemoveAt(lb.SelectedIndex);
                Settings.Save();
                if (changed != null) changed();
            }, false));
            Label cap = new Label();
            cap.Text = title;
            cap.Font = Theme.Bold;
            cap.ForeColor = Theme.Text;
            cap.Dock = DockStyle.Top;
            cap.Height = Theme.S(24);
            p.Controls.Add(lb);
            p.Controls.Add(side);
            p.Controls.Add(cap);
            return p;
        }

        Control BuildSettingsPage()
        {
            Panel host = new Panel();
            host.AutoScroll = true;
            host.BackColor = Theme.Bg;

            Panel key = new Panel();
            key.Dock = DockStyle.Top;
            key.Height = Theme.S(120);
            Label kc = new Label();
            kc.Text = "Cover art: SteamGridDB API key (optional)";
            kc.Font = Theme.Bold;
            kc.Dock = DockStyle.Top;
            kc.Height = Theme.S(24);
            Label kh = new Label();
            kh.Text = "Steam games get high-res covers automatically. For non-Steam games, a free key from steamgriddb.com (Preferences > API) gives much better coverage.";
            kh.ForeColor = Theme.Muted;
            kh.Dock = DockStyle.Top;
            kh.Height = Theme.S(40);
            FlowLayoutPanel kr = Ui.Flow();
            kr.Dock = DockStyle.Top;
            kr.Height = Theme.S(40);
            txtGridKey = Ui.Txt(380);
            txtGridKey.Text = Settings.GridKey;
            kr.Controls.Add(txtGridKey);
            kr.Controls.Add(Ui.Btn("Save key", delegate
            {
                Settings.GridKey = txtGridKey.Text.Trim();
                Settings.Save();
                Log("Cover-art key saved. Rescan games to fetch better covers.");
            }, false));
            key.Controls.Add(kr);
            key.Controls.Add(kh);
            key.Controls.Add(kc);

            Panel tools = new Panel();
            tools.Dock = DockStyle.Top;
            tools.Height = Theme.S(54);
            FlowLayoutPanel tf = Ui.Flow();
            tf.Dock = DockStyle.Fill;
            tf.Controls.Add(Ui.Btn("Open Husk data folder", delegate { try { Process.Start("explorer.exe", "\"" + U.AppDataDir() + "\""); } catch { } }, false));
            tf.Controls.Add(Ui.Btn("Clear cover-art cache", delegate
            {
                try { Directory.Delete(Path.Combine(U.AppDataDir(), "art"), true); Log("Cover-art cache cleared (restart to refetch)."); } catch { }
            }, false));
            tools.Controls.Add(tf);

            host.Controls.Add(tools);
            host.Controls.Add(FolderEditor("Extra clip folders", Settings.ClipFolders, delegate { StartScanClips(); }));
            host.Controls.Add(FolderEditor("Extra emulator folders", Settings.EmuFolders, delegate { StartScanEmus(); }));
            host.Controls.Add(FolderEditor("Extra ROM folders", Settings.RomFolders, delegate { StartScanRoms(); }));
            host.Controls.Add(FolderEditor("Extra game folders (old / cracked / portable games)", Settings.Custom, delegate { StartScanGames(); }));
            host.Controls.Add(key);
            return Shell("Settings", "Everything is detected automatically - these are only for things Husk can't find by itself.", null, host);
        }

        // ---------------------------------------------------------------- selection summary
        Selection CollectSelection()
        {
            Selection s = new Selection();
            foreach (GridItem it in gridGames.Items) if (it.Checked) s.Games.Add((GameEntry)it.Tag);
            foreach (GridItem it in gridEmus.Items) if (it.Checked) s.Emus.Add((EmuEntry)it.Tag);
            foreach (GridItem it in gridRoms.Items) if (it.Checked) s.Roms.Add((RomInfo)it.Tag);
            foreach (GridItem it in gridClips.Items) if (it.Checked) s.Clips.Add((ClipGroup)it.Tag);
            return s;
        }

        long PlanSize(Selection s, bool doGames, bool doSaves, out bool unknown)
        {
            long need = 0;
            unknown = false;
            foreach (GameEntry g in s.Games)
            {
                if (doGames) { if (g.Size < 0) unknown = true; else need += g.Size; }
                if (doSaves) foreach (SaveItem sv in g.Saves) if (sv.Selected) { if (sv.Size < 0) unknown = true; else need += sv.Size; }
            }
            foreach (EmuEntry e in s.Emus)
                foreach (EmuComp c in e.Comps) if (c.Selected) { if (c.Size < 0) unknown = true; else need += c.Size; }
            foreach (RomInfo r in s.Roms) need += r.TotalSize;
            foreach (ClipGroup c in s.Clips) need += c.Size;
            return need;
        }

        void UpdateSummary()
        {
            if (gridGames == null || lblSelSide == null) return;
            Selection s = CollectSelection();
            bool unknown;
            bool dg = chkGames == null || chkGames.Checked, ds = chkSaves == null || chkSaves.Checked;
            long need = PlanSize(s, dg, ds, out unknown);
            string side = s.Any ? s.Games.Count + " games, " + s.Emus.Count + " emulators\r\n" + s.Roms.Count + " ROMs, " + s.Clips.Count + " clip folders\r\n" + U.Size(need) + (unknown ? "+" : "") + " selected" : "Nothing selected";
            lblSelSide.Text = side;
            if (lblSummary != null)
            {
                string dest = txtDest == null ? "" : txtDest.Text.Trim();
                long free = dest.Length == 0 ? -1 : U.FreeBytes(dest);
                string t = s.Games.Count + " games  |  " + s.Emus.Count + " emulators  |  " + s.Roms.Count + " ROMs  |  " + s.Clips.Count + " clip folders\r\n" +
                    "About " + U.Size(need) + (unknown ? "+ (still measuring)" : "") + " to copy";
                if (free >= 0) t += "   |   " + U.Size(free) + " free on the destination";
                lblSummary.Text = t;
                lblSummary.ForeColor = (free >= 0 && need > free) ? Theme.Bad : Theme.Text;
            }
        }

        // ---------------------------------------------------------------- drives
        void RefreshDrives()
        {
            if (lvDrives == null) return;
            List<DriveItem> items = new List<DriveItem>();
            try { foreach (DriveInfo d in DriveInfo.GetDrives()) items.Add(new DriveItem(d)); }
            catch { }
            HashSet<string> now = new HashSet<string>();
            foreach (DriveItem di in items) now.Add(di.Root.ToUpperInvariant());
            if (knownDrives != null)
            {
                foreach (DriveItem di in items) if (!knownDrives.Contains(di.Root.ToUpperInvariant())) Log("Drive connected: " + di);
                foreach (string k in knownDrives) if (!now.Contains(k)) Log("Drive disconnected: " + k);
            }
            knownDrives = now;

            string cur = txtDest.Text.Trim();
            lvDrives.BeginUpdate();
            lvDrives.Items.Clear();
            DriveItem firstExternal = null;
            foreach (DriveItem di in items)
            {
                if (!di.UsableAsTarget) continue;
                ListViewItem it = new ListViewItem(di.Root);
                it.SubItems.Add(di.Label);
                it.SubItems.Add(di.TypeName + (di.IsSystem ? " (Windows)" : ""));
                it.SubItems.Add(di.Format);
                it.SubItems.Add(U.Size(di.Free) + " free of " + U.Size(di.Total));
                it.Tag = di;
                lvDrives.Items.Add(it);
                if (firstExternal == null && !di.IsSystem) firstExternal = di;
            }
            lvDrives.EndUpdate();
            if (cur.Length == 0)
            {
                string want = Settings.Dest;
                if (want.Length > 0) txtDest.Text = want;
                else if (firstExternal != null) txtDest.Text = firstExternal.Root;
            }
            UpdateSummary();
        }

        // ---------------------------------------------------------------- backup page
        Control BuildBackupPage()
        {
            Panel body = new Panel();
            body.BackColor = Theme.Bg;

            TableLayoutPanel t = new TableLayoutPanel();
            t.Dock = DockStyle.Fill;
            t.ColumnCount = 2;
            t.RowCount = 1;
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 54));
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 46));

            // left: destination
            TableLayoutPanel left = new TableLayoutPanel();
            left.Dock = DockStyle.Fill;
            left.ColumnCount = 1;
            left.RowCount = 4;
            left.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            left.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            left.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            left.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Label l1 = new Label();
            l1.Text = "1. Pick where the backup goes";
            l1.Font = Theme.Big;
            l1.AutoSize = true;
            l1.Margin = new Padding(0, 0, 0, Theme.S(8));
            left.Controls.Add(l1, 0, 0);
            lvDrives = new ListView();
            lvDrives.View = View.Details;
            lvDrives.FullRowSelect = true;
            lvDrives.HideSelection = false;
            lvDrives.MultiSelect = false;
            lvDrives.Dock = DockStyle.Fill;
            lvDrives.Columns.Add("Drive", Theme.S(60));
            lvDrives.Columns.Add("Name", Theme.S(140));
            lvDrives.Columns.Add("Type", Theme.S(170));
            lvDrives.Columns.Add("Format", Theme.S(60));
            lvDrives.Columns.Add("Space", Theme.S(160));
            Ui.StyleList(lvDrives);
            lvDrives.SelectedIndexChanged += delegate
            {
                if (lvDrives.SelectedItems.Count > 0) txtDest.Text = ((DriveItem)lvDrives.SelectedItems[0].Tag).Root;
            };
            left.Controls.Add(lvDrives, 0, 1);
            FlowLayoutPanel dr = Ui.Flow();
            dr.Margin = new Padding(0, Theme.S(8), 0, 0);
            txtDest = Ui.Txt(360);
            txtDest.TextChanged += delegate { UpdateSummary(); };
            dr.Controls.Add(txtDest);
            dr.Controls.Add(Ui.Btn("Browse / network folder...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    fb.Description = "Choose the backup destination (USB disk, another drive, or a network share)";
                    fb.ShowNewFolderButton = true;
                    if (fb.ShowDialog(this) == DialogResult.OK) txtDest.Text = fb.SelectedPath;
                }
            }, false));
            dr.Controls.Add(Ui.Btn("Refresh drives", delegate { RefreshDrives(); }, false));
            left.Controls.Add(dr, 0, 2);
            Label hint = new Label();
            hint.Text = "Drives appear here automatically when you plug them in. Network shares can be typed as \\\\NAS\\Backups.";
            hint.ForeColor = Theme.Muted;
            hint.AutoSize = true;
            hint.MaximumSize = new Size(Theme.S(560), 0);
            left.Controls.Add(hint, 0, 3);
            t.Controls.Add(left, 0, 0);

            // right: what + go
            FlowLayoutPanel right = new FlowLayoutPanel();
            right.Dock = DockStyle.Fill;
            right.FlowDirection = FlowDirection.TopDown;
            right.WrapContents = false;
            right.Padding = new Padding(Theme.S(24), 0, 0, 0);
            Label l2 = new Label();
            l2.Text = "2. Choose what to include";
            l2.Font = Theme.Big;
            l2.AutoSize = true;
            right.Controls.Add(l2);
            Label how = new Label();
            how.Text = "Tick games, emulators, ROMs and clips on their pages - or use the one-click button below.";
            how.ForeColor = Theme.Muted;
            how.AutoSize = true;
            how.MaximumSize = new Size(Theme.S(480), 0);
            how.Margin = new Padding(0, Theme.S(4), 0, Theme.S(6));
            right.Controls.Add(how);
            chkGames = Ui.Chk("PC game files", true);
            chkGames.CheckedChanged += delegate { UpdateSummary(); };
            chkSaves = Ui.Chk("PC game save data", true);
            chkSaves.CheckedChanged += delegate { UpdateSummary(); };
            right.Controls.Add(chkGames);
            right.Controls.Add(chkSaves);
            lblSummary = new Label();
            lblSummary.AutoSize = true;
            lblSummary.MaximumSize = new Size(Theme.S(480), 0);
            lblSummary.Margin = new Padding(0, Theme.S(14), 0, Theme.S(10));
            lblSummary.Font = Theme.Bold;
            right.Controls.Add(lblSummary);
            btnBackup = Ui.Btn("Back up what I ticked", delegate { OnBackupClick(false); }, true);
            btnBackupAll = Ui.Btn("One click: back up EVERYTHING found", delegate { OnBackupClick(true); }, false);
            right.Controls.Add(btnBackup);
            right.Controls.Add(btnBackupAll);

            Label tree = new Label();
            tree.Font = new Font("Consolas", 9f);
            tree.ForeColor = Theme.Muted;
            tree.AutoSize = true;
            tree.Margin = new Padding(0, Theme.S(18), 0, 0);
            tree.Text = "What the backup folder looks like:\r\n\r\nHusk\\\r\n  _READ ME FIRST.txt\r\n  PC Games\\<launcher>\\<game>\\  game, saves, launcher, _about.txt\r\n  Emulators\\<emulator>\\       program, data, _about.txt\r\n  ROMs\\<console>\\<franchise>\\  roms + saves, _catalog.txt\r\n  Clips\\<game>\\files\\         recordings + screenshots";
            right.Controls.Add(tree);
            t.Controls.Add(right, 1, 0);

            body.Controls.Add(t);
            return Shell("Back up", "One destination, everything in a clearly named folder structure you can browse without Husk.", null, body);
        }

        void OnBackupClick(bool everything)
        {
            string dest = txtDest.Text.Trim();
            if (dest.Length == 0)
            {
                MessageBox.Show(this, "Choose where to back up to first.", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            string droot = null;
            try { droot = Path.GetPathRoot(Path.GetFullPath(dest)); }
            catch { droot = null; }
            if (string.IsNullOrEmpty(droot) || !Directory.Exists(droot))
            {
                MessageBox.Show(this, "That destination isn't available. Is the drive connected / is the path valid?", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (everything)
            {
                foreach (GridItem it in gridGames.Items) it.Checked = true;
                foreach (GridItem it in gridEmus.Items) it.Checked = true;
                foreach (GridItem it in gridRoms.Items) { it.Checked = true; ((RomInfo)it.Tag).Checked = true; }
                foreach (GridItem it in gridClips.Items) it.Checked = true;
                gridGames.Invalidate(); gridEmus.Invalidate(); gridRoms.Invalidate(); gridClips.Invalidate();
                UpdateSummary();
            }
            Selection sel = CollectSelection();
            if (!sel.Any)
            {
                MessageBox.Show(this, "Nothing is ticked. Tick items on the other pages, or use the one-click button.", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            bool doGames = chkGames.Checked, doSaves = chkSaves.Checked;
            bool unknown;
            long need = PlanSize(sel, doGames, doSaves, out unknown);
            long free = U.FreeBytes(dest);
            if (free >= 0 && need > free)
            {
                if (MessageBox.Show(this, "This needs about " + U.Size(need) + " but the destination has " + U.Size(free) + " free (files already backed up are skipped, so it may still fit). Continue?",
                    "Husk", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            }
            else if (everything)
            {
                if (MessageBox.Show(this, "Back up everything Husk found (about " + U.Size(need) + (unknown ? "+" : "") + ") to " + dest + "?", "One-click backup",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            }
            int same = 0;
            foreach (GameEntry g in sel.Games) if (doGames && g.InstallPath.StartsWith(droot, StringComparison.OrdinalIgnoreCase)) same++;
            if (same > 0)
            {
                if (MessageBox.Show(this, same + " selected game(s) are installed on the destination drive (" + droot + "). A copy on the same drive won't protect you if that drive fails. Continue?",
                    "Husk", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            }
            Settings.Dest = dest;
            Settings.Save();
            string vault = U.VaultRoot(dest);
            StartJob(delegate { RunBackup(sel, doGames, doSaves, vault); });
        }

        // ---------------------------------------------------------------- restore page
        Control BuildRestorePage()
        {
            FlowLayoutPanel tb = Ui.Flow();
            btnFind = Ui.Btn("Find backups on all drives", delegate { StartFindBackups(); }, false);
            tb.Controls.Add(btnFind);
            tb.Controls.Add(Ui.Btn("Open backup folder...", delegate { BrowseBackup(); }, false));
            tb.Controls.Add(Ui.Btn("Tick all", delegate { foreach (ListViewItem it in lvBackups.Items) it.Checked = true; }, false));
            tb.Controls.Add(Ui.Btn("Untick all", delegate { foreach (ListViewItem it in lvBackups.Items) it.Checked = false; }, false));

            Panel body = new Panel();
            TableLayoutPanel t = new TableLayoutPanel();
            t.Dock = DockStyle.Fill;
            t.ColumnCount = 1;
            t.RowCount = 2;
            t.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            t.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            lvBackups = new ListView();
            lvBackups.View = View.Details;
            lvBackups.FullRowSelect = true;
            lvBackups.CheckBoxes = true;
            lvBackups.HideSelection = false;
            lvBackups.Dock = DockStyle.Fill;
            lvBackups.Columns.Add("Name", Theme.S(280));
            lvBackups.Columns.Add("Type", Theme.S(100));
            lvBackups.Columns.Add("Backed up", Theme.S(130));
            lvBackups.Columns.Add("Size", Theme.S(90));
            lvBackups.Columns.Add("Contents", Theme.S(230));
            lvBackups.Columns.Add("Location", Theme.S(420));
            Ui.StyleList(lvBackups);
            t.Controls.Add(lvBackups, 0, 0);

            FlowLayoutPanel opt = new FlowLayoutPanel();
            opt.Dock = DockStyle.Fill;
            opt.AutoSize = true;
            opt.FlowDirection = FlowDirection.TopDown;
            opt.WrapContents = false;
            opt.Margin = new Padding(0, Theme.S(10), 0, 0);
            FlowLayoutPanel r1 = Ui.Flow();
            r1.WrapContents = false;
            chkRGames = Ui.Chk("PC game files", true);
            chkRSaves = Ui.Chk("Save data / emulator setups / clips / ROMs", true);
            chkSafety = Ui.Chk("Keep a safety copy of current PC game saves first", true);
            r1.Controls.Add(chkRGames);
            r1.Controls.Add(chkRSaves);
            r1.Controls.Add(chkSafety);
            opt.Controls.Add(r1);
            FlowLayoutPanel r2 = Ui.Flow();
            r2.WrapContents = false;
            rbOrig = new RadioButton();
            rbOrig.Text = "Put everything back where it was";
            rbOrig.Checked = true;
            rbOrig.AutoSize = true;
            rbOrig.ForeColor = Theme.Text;
            rbOrig.Margin = new Padding(0, Theme.S(8), Theme.S(14), 0);
            rbCustom = new RadioButton();
            rbCustom.Text = "Restore games / programs / ROMs / clips to:";
            rbCustom.AutoSize = true;
            rbCustom.ForeColor = Theme.Text;
            rbCustom.Margin = new Padding(0, Theme.S(8), Theme.S(4), 0);
            txtCustom = Ui.Txt(300);
            txtCustom.TextChanged += delegate { if (txtCustom.Text.Length > 0) rbCustom.Checked = true; };
            r2.Controls.Add(rbOrig);
            r2.Controls.Add(rbCustom);
            r2.Controls.Add(txtCustom);
            r2.Controls.Add(Ui.Btn("Browse...", delegate
            {
                using (FolderBrowserDialog fb = new FolderBrowserDialog())
                {
                    fb.Description = "Restore into this folder (for Steam: a Steam library folder). Emulator settings in AppData always go back to their original place.";
                    fb.ShowNewFolderButton = true;
                    if (fb.ShowDialog(this) == DialogResult.OK) { txtCustom.Text = fb.SelectedPath; rbCustom.Checked = true; }
                }
            }, false));
            opt.Controls.Add(r2);
            FlowLayoutPanel r3 = Ui.Flow();
            r3.WrapContents = false;
            btnRestore = Ui.Btn("Start restore", delegate { OnRestoreClick(); }, true);
            r3.Controls.Add(btnRestore);
            if (!U.IsAdmin()) r3.Controls.Add(Ui.Btn("Restart as administrator", delegate { RestartAsAdmin(); }, false));
            opt.Controls.Add(r3);
            t.Controls.Add(opt, 0, 1);
            body.Controls.Add(t);
            return Shell("Restore", "Husk finds its backups on any connected drive. Restoring puts emulators, settings, saves, ROMs and clips back exactly as they were - nothing to set up again.", tb, body);
        }

        void RestartAsAdmin()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(Application.ExecutablePath);
                psi.UseShellExecute = true;
                psi.Verb = "runas";
                Process.Start(psi);
                Application.Exit();
            }
            catch { }
        }

        void StartFindBackups()
        {
            if (busy) return;
            restoreScanned = true;
            btnFind.Enabled = false;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<BackupEntry> found = new List<BackupEntry>();
                HashSet<string> seenDirs = new HashSet<string>();
                try
                {
                    foreach (DriveInfo d in DriveInfo.GetDrives())
                    {
                        try
                        {
                            if (!d.IsReady || d.DriveType == DriveType.CDRom) continue;
                            string rootDir = d.RootDirectory.FullName;
                            FindBackups(Path.Combine(rootDir, "Husk"), 5, found, seenDirs);
                            FindBackups(Path.Combine(rootDir, "GameVault"), 5, found, seenDirs);
                            foreach (string top in Directory.GetDirectories(rootDir))
                            {
                                string leaf = Path.GetFileName(top);
                                if (leaf.StartsWith("$", StringComparison.Ordinal) || leaf == "Windows" || leaf == "Program Files" ||
                                    leaf == "Program Files (x86)" || leaf == "ProgramData" || leaf == "Users" || leaf == "System Volume Information") continue;
                                FindBackups(Path.Combine(top, "Husk"), 5, found, seenDirs);
                                FindBackups(Path.Combine(top, "GameVault"), 5, found, seenDirs);
                            }
                        }
                        catch { }
                    }
                }
                catch { }
                UI(delegate { ShowBackups(found, true); btnFind.Enabled = true; });
            }));
            t.IsBackground = true;
            t.Start();
        }

        static void FindBackups(string root, int depth, List<BackupEntry> found, HashSet<string> seenDirs)
        {
            try
            {
                if (!Directory.Exists(root)) return;
                if (File.Exists(Path.Combine(root, "manifest.json")))
                {
                    if (seenDirs.Add(U.NormPath(root)))
                    {
                        BackupEntry e = BackupEntry.Load(root);
                        if (e != null) found.Add(e);
                    }
                    return;
                }
                if (depth <= 0) return;
                foreach (string sub in Directory.GetDirectories(root)) FindBackups(sub, depth - 1, found, seenDirs);
            }
            catch { }
        }

        void BrowseBackup()
        {
            using (FolderBrowserDialog fb = new FolderBrowserDialog())
            {
                fb.Description = "Pick a Husk backup folder (or the drive/folder that contains it)";
                if (fb.ShowDialog(this) != DialogResult.OK) return;
                List<BackupEntry> found = new List<BackupEntry>();
                FindBackups(fb.SelectedPath, 6, found, new HashSet<string>());
                if (found.Count == 0)
                {
                    MessageBox.Show(this, "No Husk backups found in that folder.", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                ShowBackups(found, false);
            }
        }

        static string KindName(string kind)
        {
            switch (kind)
            {
                case "emulator": return "Emulators";
                case "roms": return "ROMs";
                case "clips": return "Clips";
                default: return "PC games";
            }
        }

        void ShowBackups(List<BackupEntry> list, bool replace)
        {
            if (replace) backups = new List<BackupEntry>();
            foreach (BackupEntry b in list)
            {
                bool dup = false;
                foreach (BackupEntry x in backups) if (U.NormPath(x.Dir) == U.NormPath(b.Dir)) { dup = true; break; }
                if (!dup) backups.Add(b);
            }
            backups = backups.OrderBy(x => KindName(x.Kind)).ThenBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
            lvBackups.BeginUpdate();
            lvBackups.Items.Clear();
            lvBackups.Groups.Clear();
            Dictionary<string, ListViewGroup> groups = new Dictionary<string, ListViewGroup>();
            foreach (BackupEntry b in backups)
            {
                string gk = KindName(b.Kind);
                ListViewGroup grp;
                if (!groups.TryGetValue(gk, out grp)) { grp = new ListViewGroup(gk); groups[gk] = grp; lvBackups.Groups.Add(grp); }
                string contents = b.HasGame ? "Game files" : "";
                if (b.Kind == "roms") contents = b.Roms.Count + " files";
                else if (b.Saves.Count > 0) contents += (contents.Length > 0 ? " + " : "") + b.Saves.Count + (b.Kind == "pcgame" ? " save folder(s)" : " folder(s)");
                if (contents.Length == 0) contents = "(empty)";
                if (!b.Complete) contents += "  (incomplete!)";
                ListViewItem it = new ListViewItem(b.Name);
                it.SubItems.Add(b.Provider);
                it.SubItems.Add(b.Date);
                it.SubItems.Add(U.Size(b.TotalSize()));
                it.SubItems.Add(contents);
                it.SubItems.Add(b.Dir);
                it.Tag = b;
                it.Group = grp;
                lvBackups.Items.Add(it);
            }
            lvBackups.EndUpdate();
            Log(backups.Count == 0 ? "No Husk backups found on connected drives." : backups.Count + " backups available to restore.");
        }

        void OnRestoreClick()
        {
            List<BackupEntry> sel = new List<BackupEntry>();
            foreach (ListViewItem it in lvBackups.CheckedItems) sel.Add((BackupEntry)it.Tag);
            if (sel.Count == 0)
            {
                MessageBox.Show(this, "Tick at least one backup to restore.", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            bool custom = rbCustom.Checked;
            string customDir = txtCustom.Text.Trim();
            if (custom && customDir.Length == 0)
            {
                MessageBox.Show(this, "Pick the folder to restore into, or choose 'Put everything back where it was'.", "Husk", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (MessageBox.Show(this, "Restore " + sel.Count + " item(s) " + (custom ? "to " + customDir : "to their original locations") + "?\r\n\r\nFiles that already exist are overwritten only when they differ from the backup.",
                "Confirm restore", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            bool doGames = chkRGames.Checked, doOther = chkRSaves.Checked, safety = chkSafety.Checked;
            StartJob(delegate { RunRestore(sel, doGames, doOther, custom, customDir, safety); });
        }
    }
}
