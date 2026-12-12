// Main window. The frontend in frontend/ is served in a WebView2 control and talks to this backend over JSON.
// This class owns the data (scan results, ticks), runs backup/restore jobs and talks to the page
// through small JSON messages:  page -> here: { cmd: "...", ... }   here -> page: { evt: "...", ... }
//
// Rule: nothing that can block (drives, network shares, disk scans, image encoding) runs on the UI thread.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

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
        const string UiHost = "https://husk.app";

        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        WebView2 web;
        CoreWebView2Environment env;
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        bool cacheLoadStarted, scansStarted, cacheApplied, drivesLoaded;
        string cachedDriveSignature = "", currentDriveSignature = "";
        List<string> cachedWatchPaths = new List<string>();

        // data (the page refers to items by their index in these lists)
        List<GameEntry> games = new List<GameEntry>();
        List<EmuEntry> emus = new List<EmuEntry>();
        List<RomInfo> roms = new List<RomInfo>();
        List<ClipGroup> clips = new List<ClipGroup>();
        List<BackupEntry> backups = new List<BackupEntry>();
        readonly Dictionary<ClipGroup, Image> clipThumbs = new Dictionary<ClipGroup, Image>();
        int genGames, genEmus, genRoms, genClips;
        bool scanGames, scanEmus, scanRoms, scanClips, scanBackups;

        // state
        string dest = "";
        bool optGames = true, optSaves = true;
        readonly Runner runner = new Runner();
        System.Windows.Forms.Timer devTimer, flushTimer, selTimer, gameChangeTimer, cacheSaveTimer;
        HashSet<string> knownDrives;
        readonly List<FileSystemWatcher> gameWatchers = new List<FileSystemWatcher>();
        readonly object scanQueueLock = new object();
        readonly Queue<Action> scanQueue = new Queue<Action>();
        bool scanWorkerRunning, allowClose, gameChangePending, refreshAllOnDriveChange;
        int scanQueuePending;
        bool busy;
        int lastProgressTick;
        volatile bool artDirty;
        volatile string lastAction = "";
        int driveSeq, destSeq, confirmSeq;
        static readonly object gdiLock = new object();
        readonly object dirtyLock = new object();
        readonly HashSet<int> dirtyGames = new HashSet<int>();
        readonly HashSet<int> dirtyEmus = new HashSet<int>();
        readonly Queue<string> logLines = new Queue<string>();
        readonly Dictionary<int, Action<bool>> confirms = new Dictionary<int, Action<bool>>();

        public MainForm()
        {
            Text = "Husk";
            BackColor = Color.FromArgb(20, 19, 18);
            ClientSize = new Size(Theme.S(1360), Theme.S(860));
            MinimumSize = new Size(Theme.S(980), Theme.S(640));
            StartPosition = FormStartPosition.CenterScreen;
            json.MaxJsonLength = int.MaxValue;
            json.RecursionLimit = 64;

            Settings.Load();
            dest = Settings.Dest;
            runner.OnLog = Log;
            runner.OnProgress = OnProgress;
            Http.Init();

            web = new WebView2();
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(20, 19, 18);
            Controls.Add(web);

            devTimer = new System.Windows.Forms.Timer();
            devTimer.Interval = 1200;
            devTimer.Tick += delegate { devTimer.Stop(); RefreshDrives(); };

            // batches size/art updates so the page isn't flooded while scanning
            flushTimer = new System.Windows.Forms.Timer();
            flushTimer.Interval = 300;
            flushTimer.Tick += delegate { FlushUpdates(); };
            flushTimer.Start();

            selTimer = new System.Windows.Forms.Timer();
            selTimer.Interval = 150;
            selTimer.Tick += delegate { selTimer.Stop(); SendSelectionNow(); };

            gameChangeTimer = new System.Windows.Forms.Timer();
            gameChangeTimer.Interval = 2500;
            gameChangeTimer.Tick += delegate
            {
                gameChangeTimer.Stop();
                if (!gameChangePending) return;
                if (busy || scanGames) { gameChangeTimer.Start(); return; }
                gameChangePending = false;
                if (refreshAllOnDriveChange)
                {
                    refreshAllOnDriveChange = false;
                    Log("Drive list changed; refreshing the detected library.");
                    RefreshAllScans();
                }
                else
                {
                    Log("Game library changed; refreshing detected games.");
                    StartScanGames();
                }
            };

            cacheSaveTimer = new System.Windows.Forms.Timer();
            cacheSaveTimer.Interval = 1800;
            cacheSaveTimer.Tick += delegate
            {
                cacheSaveTimer.Stop();
                if (scanGames || scanEmus || scanRoms || scanClips || ScanQueueIsBusy()) { cacheSaveTimer.Start(); return; }
                SaveScanCacheLater();
            };

            Art.Changed += delegate { artDirty = true; };

            Shown += delegate { InitWeb(); StartWatchdog(); };
            FormClosing += delegate(object s, FormClosingEventArgs ev)
            {
                if (busy && !allowClose)
                {
                    ev.Cancel = true;
                    Ask("Work in progress", "A backup or restore is still running. Cancel it and exit?", "Cancel work and exit", "Stay", delegate(bool ok)
                    {
                        if (!ok) return;
                        allowClose = true;
                        runner.Cancel();
                        Close();
                    });
                    return;
                }
                if (gameChangeTimer != null) gameChangeTimer.Stop();
                if (cacheSaveTimer != null) cacheSaveTimer.Stop();
                Settings.Dest = dest;
                Settings.Save();
                DisposeGameWatchers();
            };
        }

        // dark title bar so the window frame matches the page (Windows 10 1809+ / Windows 11)
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int on = 1;
                if (DwmSetWindowAttribute(Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref on, 4);
                int cap = 0x121314;   // BGR of #141312 (Windows 11)
                DwmSetWindowAttribute(Handle, 35, ref cap, 4);
                int txt = 0xDFE7EC;   // BGR of #ECE7DF
                DwmSetWindowAttribute(Handle, 36, ref txt, 4);
            }
            catch { }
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

        // Pings the UI thread once a second and writes to the log when it answers late,
        // so a freeze can be traced to the action that caused it.
        void StartWatchdog()
        {
            Thread t = new Thread(new ThreadStart(delegate()
            {
                while (true)
                {
                    Thread.Sleep(1000);
                    try
                    {
                        if (IsDisposed) return;
                        if (!IsHandleCreated) continue;
                        ManualResetEvent ev = new ManualResetEvent(false);
                        int t0 = Environment.TickCount;
                        BeginInvoke(new Action(delegate { ev.Set(); }));
                        ev.WaitOne(120000);
                        int ms = Environment.TickCount - t0;
                        if (ms > 1500) Log("UI thread was blocked for " + ms + " ms (last action: " + lastAction + ")");
                    }
                    catch (ObjectDisposedException) { return; }
                    catch (InvalidOperationException) { return; }
                    catch { }
                }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        static void Go(Thread t)
        {
            t.IsBackground = true;
            t.Priority = ThreadPriority.BelowNormal;
            t.Start();
        }

        // Disk-intensive discovery is serialized so multiple full-drive walks do not hammer a
        // spinning disk or NAS at startup. The worker stays below normal priority.
        void QueueScan(Action work)
        {
            bool start = false;
            lock (scanQueueLock)
            {
                scanQueue.Enqueue(work);
                scanQueuePending++;
                if (!scanWorkerRunning) { scanWorkerRunning = true; start = true; }
            }
            if (!start) return;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                while (true)
                {
                    Action next;
                    lock (scanQueueLock)
                    {
                        if (scanQueue.Count == 0) { scanWorkerRunning = false; return; }
                        next = scanQueue.Dequeue();
                    }
                    try { next(); } catch (Exception ex) { Log("Background scan failed: " + ex.Message); }
                    lock (scanQueueLock) scanQueuePending--;
                    Thread.Sleep(12);
                }
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.Lowest;
            t.Start();
        }

        // ------------------------------------------------------------------ web view plumbing
        async void InitWeb()
        {
            try
            {
                string ud = Path.Combine(U.AppDataDir(), "webview");
                env = await CoreWebView2Environment.CreateAsync(null, ud, null);
                await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                U.WriteLogFile("WebView2 failed to start: " + ex);
                if (MessageBox.Show(this, "Husk needs the Microsoft Edge WebView2 Runtime to draw its window, and it could not be started.\r\n\r\n" + ex.Message +
                    "\r\n\r\nOpen the download page now?", "Husk", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                {
                    try { Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703"); } catch { }
                }
                Close();
                return;
            }
            CoreWebView2 core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.AddWebResourceRequestedFilter(UiHost + "/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += OnWebResource;
            core.WebMessageReceived += OnWebMessage;
            core.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e)
            {
                Log("The page process stopped (" + e.ProcessFailedKind + "); reloading it.");
                UI(delegate { try { web.CoreWebView2.Reload(); } catch { } });
            };
            core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; OpenUrl(e.Uri); };
            core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
            {
                if (!e.Uri.StartsWith(UiHost, StringComparison.OrdinalIgnoreCase)) { e.Cancel = true; OpenUrl(e.Uri); }
            };
            core.Navigate(UiHost + "/index.html");
        }

        static void OpenUrl(string url)
        {
            try
            {
                if (url != null && url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) Process.Start(url);
            }
            catch { }
        }

        static string LoadUiHtml()
        {
            try
            {
                // a ui\index.html next to the exe wins, so the interface can be edited without rebuilding
                string dev = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Path.Combine("ui", "index.html"));
                if (File.Exists(dev)) return File.ReadAllText(dev, Encoding.UTF8);
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("Husk.index.html"))
                {
                    if (s != null)
                        using (StreamReader r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd();
                }
            }
            catch { }
            return "<html><body style='background:#141312;color:#eee;font-family:Segoe UI'>Husk UI file is missing.</body></html>";
        }

        static byte[] LoadUiAsset(string fileName, string resourceName)
        {
            try
            {
                string dev = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Path.Combine("ui", fileName));
                if (File.Exists(dev)) return File.ReadAllBytes(dev);
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName))
                {
                    if (s == null) return new byte[0];
                    using (MemoryStream ms = new MemoryStream()) { s.CopyTo(ms); return ms.ToArray(); }
                }
            }
            catch { return new byte[0]; }
        }

        CoreWebView2WebResourceResponse Respond(byte[] data, string ctype, int status)
        {
            string cache = status == 200 && ctype.StartsWith("image/", StringComparison.Ordinal) ? "max-age=3600" : "no-store";
            return env.CreateWebResourceResponse(new MemoryStream(data), status, status == 200 ? "OK" : "Not Found",
                "Content-Type: " + ctype + "\r\nCache-Control: " + cache);
        }

        void OnWebResource(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            try
            {
                Uri u = new Uri(e.Request.Uri);
                string p = u.AbsolutePath;
                if (p == "/" || p == "/index.html")
                {
                    e.Response = Respond(Encoding.UTF8.GetBytes(LoadUiHtml()), "text/html; charset=utf-8", 200);
                    return;
                }
                if (p == "/ui.css")
                {
                    e.Response = Respond(LoadUiAsset("ui.css", "Husk.ui.css"), "text/css; charset=utf-8", 200);
                    return;
                }
                if (p == "/ui.js")
                {
                    e.Response = Respond(LoadUiAsset("ui.js", "Husk.ui.js"), "application/javascript; charset=utf-8", 200);
                    return;
                }
                if (p.StartsWith("/art/", StringComparison.Ordinal))
                {
                    // cover art is decoded and encoded on a worker thread; the page keeps working meanwhile
                    CoreWebView2Deferral def = e.GetDeferral();
                    string artPath = p;
                    ThreadPool.QueueUserWorkItem(delegate(object state)
                    {
                        byte[] b = null;
                        try { b = ArtBytes(artPath); } catch { }
                        UI(delegate
                        {
                            try { e.Response = b == null ? Respond(new byte[0], "image/png", 404) : Respond(b, "image/png", 200); }
                            catch { }
                            finally { def.Complete(); }
                        });
                    });
                    return;
                }
                e.Response = Respond(new byte[0], "text/plain", 404);
            }
            catch { }
        }

        // runs on a worker thread
        byte[] ArtBytes(string path)
        {
            string[] parts = path.Split('/');   // "", "art", kind, id
            int id;
            if (parts.Length < 4 || !int.TryParse(parts[3], out id) || id < 0) return null;
            List<GameEntry> gl = games;
            List<EmuEntry> el = emus;
            List<RomInfo> rl = roms;
            List<ClipGroup> cl = clips;
            Image im = null;
            bool own = false;
            try
            {
                switch (parts[2])
                {
                    case "g":
                        if (id < gl.Count) im = Art.Get(ArtRequest.ForGame(gl[id]));
                        break;
                    case "e":
                        if (id < el.Count) { lock (gdiLock) { im = EmuTile(el[id]); } own = true; }
                        break;
                    case "r":
                        if (id < rl.Count && rl[id].Sys != null && rl[id].Sys.Libretro != "")
                            im = Art.Get(ArtRequest.Libretro(rl[id].Sys.Libretro, rl[id].ArtTitle));
                        break;
                    case "c":
                        if (id < cl.Count)
                        {
                            ClipGroup cg = cl[id];
                            if (!cg.Name.StartsWith("Desktop", StringComparison.Ordinal)) im = Art.Get(ArtRequest.Search(cg.Name));
                            if (im == null) lock (clipThumbs) clipThumbs.TryGetValue(cg, out im);
                        }
                        break;
                }
                if (im == null) return null;
                lock (gdiLock)
                {
                    using (Bitmap bm = new Bitmap(im))
                    using (MemoryStream ms = new MemoryStream())
                    {
                        bm.Save(ms, ImageFormat.Png);
                        return ms.ToArray();
                    }
                }
            }
            catch { return null; }
            finally { if (own && im != null) im.Dispose(); }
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

        // ------------------------------------------------------------------ messages
        static Dictionary<string, object> D(params object[] kv)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }

        static string Str(Dictionary<string, object> m, string k)
        {
            object v;
            return m.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : "";
        }

        static bool Bool(Dictionary<string, object> m, string k, bool def)
        {
            object v;
            if (!m.TryGetValue(k, out v) || v == null) return def;
            return v is bool ? (bool)v : def;
        }

        static int Int(Dictionary<string, object> m, string k)
        {
            object v;
            if (!m.TryGetValue(k, out v) || v == null) return -1;
            try { return Convert.ToInt32(v); } catch { return -1; }
        }

        static List<int> Ids(Dictionary<string, object> m)
        {
            List<int> r = new List<int>();
            object v;
            if (m.TryGetValue("ids", out v) && v is IEnumerable && !(v is string))
                foreach (object o in (IEnumerable)v) { try { r.Add(Convert.ToInt32(o)); } catch { } }
            return r;
        }

        void Send(string evt, Dictionary<string, object> data)
        {
            data["evt"] = evt;
            string s;
            try { s = json.Serialize(data); }
            catch (Exception ex) { U.WriteLogFile("serialize " + evt + ": " + ex.Message); return; }
            UI(delegate
            {
                try { if (web != null && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(s); }
                catch { }
            });
        }

        void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            Dictionary<string, object> m = null;
            try { m = json.DeserializeObject(e.WebMessageAsJson) as Dictionary<string, object>; }
            catch { }
            if (m == null) return;
            string cmd = Str(m, "cmd");
            lastAction = cmd;
            try { HandleCmd(cmd, m); }
            catch (Exception ex) { Log("UI error (" + cmd + "): " + ex.Message); }
        }

        void HandleCmd(string cmd, Dictionary<string, object> m)
        {
            switch (cmd)
            {
                case "ready": SendInit(); break;
                case "setDest": SetDest(Str(m, "path")); break;
                case "browseDest": BrowseDest(); break;
                case "opts": optGames = Bool(m, "games", true); optSaves = Bool(m, "saves", true); RequestSelection(); break;
                case "backup": OnBackup(Str(m, "mode") == "all"); break;
                case "rescan": Rescan(Str(m, "what")); break;
                case "check": SetChecked(Str(m, "kind"), Ids(m), Bool(m, "on", true)); break;
                case "toggleSave": ToggleSave(Str(m, "kind"), Int(m, "id"), Int(m, "index"), Bool(m, "on", true)); break;
                case "addSaveFolder": AddSaveFolder(Str(m, "kind"), Int(m, "id")); break;
                case "openClip": OpenClip(Int(m, "id")); break;
                case "addFolder": AddFolder(Str(m, "kind")); break;
                case "removeFolder": RemoveFolder(Str(m, "kind"), Str(m, "path")); break;
                case "findBackups": StartFindBackups(); break;
                case "browseBackup": BrowseBackup(); break;
                case "browseCustom": BrowseCustom(); break;
                case "restore": OnRestore(m); break;
                case "verify": OnVerify(Ids(m)); break;
                case "pause": TogglePause(); break;
                case "cancel": runner.Cancel(); Log("Cancelling..."); break;
                case "saveKey": Settings.GridKey = Str(m, "key").Trim(); Settings.Save(); Log("Cover-art key saved. Rescan games to fetch better covers."); SendSettings(); break;
                case "openDataFolder": OpenFolder(U.AppDataDir()); break;
                case "clearArt": ClearArt(); break;
                case "restartAdmin": RestartAsAdmin(); break;
                case "openFolder": OpenFolder(Str(m, "path")); break;
                case "openUrl": OpenUrl(Str(m, "url")); break;
                case "confirmResult": ConfirmResult(Int(m, "id"), Bool(m, "ok", false)); break;
            }
        }

        // ------------------------------------------------------------------ in-page dialogs
        // Asks a question in the page (so it matches the theme); "no" == "" makes it a plain notice.
        void Ask(string title, string text, string yes, string no, Action<bool> done)
        {
            int id = ++confirmSeq;
            if (done != null) confirms[id] = done;
            Send("confirm", D("id", id, "title", title, "text", text, "yes", yes, "no", no));
        }

        void Tell(string title, string text)
        {
            Ask(title, text, "OK", "", null);
        }

        void ConfirmResult(int id, bool ok)
        {
            Action<bool> a;
            if (confirms.TryGetValue(id, out a))
            {
                confirms.Remove(id);
                if (a != null) a(ok);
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
            lock (logLines)
            {
                logLines.Enqueue(line);
                while (logLines.Count > 600) logLines.Dequeue();
            }
            Send("log", D("line", line));
        }

        void SetStatus(string s)
        {
            runner.StatusBase = s;
            runner.Report("");
        }

        void OnProgress(int pct, string text)
        {
            int now = Environment.TickCount;
            if (pct >= 0 && pct < 100 && now - lastProgressTick < 120 && now >= lastProgressTick) return;
            lastProgressTick = now;
            Send("progress", D("pct", pct, "text", text));
        }

        void TogglePause()
        {
            if (!runner.Paused)
            {
                runner.Pause();
                Log("Paused. Click Resume to carry on (you can also leave it paused while the NAS catches up).");
                Send("paused", D("on", true));
            }
            else
            {
                runner.Resume();
                Log("Resumed.");
                Send("paused", D("on", false));
            }
        }

        void SetBusy(bool b)
        {
            busy = b;
            Send("busy", D("on", b));
            if (!b) Send("progress", D("pct", 0, "text", runner.Cancelled ? "Cancelled." : "Ready."));
        }

        void StartJob(Action work)
        {
            StartJob(work, ThreadPriority.Normal);
        }

        void StartJob(Action work, ThreadPriority priority)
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
                        SendDest();
                        Send("lastBackup", D("value", Settings.LastBackup));
                    });
                }
            }));
            t.IsBackground = true;
            t.Priority = priority;
            t.Start();
        }

        // ------------------------------------------------------------------ initial state
        void SendInit()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            Send("init", D("version", asm.GetName().Version.ToString(2), "admin", U.IsAdmin(), "dest", dest, "lastBackup", Settings.LastBackup,
                "busy", busy, "paths", D("sep", Path.DirectorySeparatorChar.ToString())));
            RefreshDrives();
            SendSettings();
            SendBackups();
            lock (logLines) Send("logAll", D("lines", logLines.ToList()));
            if (!cacheLoadStarted)
            {
                cacheLoadStarted = true;
                LoadScanCacheAsync();
            }
        }

        string SettingsFingerprint()
        {
            StringBuilder b = new StringBuilder();
            b.Append("scan-cache-v1\n");
            Action<string, List<string>> append = delegate(string key, List<string> values)
            {
                b.Append(key).Append('\n');
                foreach (string value in values) b.Append((value ?? "").Length).Append(':').Append(value ?? "").Append('\n');
            };
            append("games", Settings.Custom);
            append("emus", Settings.EmuFolders);
            append("roms", Settings.RomFolders);
            append("clips", Settings.ClipFolders);
            using (SHA256 sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(b.ToString()))).Replace("-", "");
        }

        static string DriveSignature(IEnumerable<string> roots)
        {
            return string.Join("|", roots.Where(delegate(string x) { return !string.IsNullOrEmpty(x); })
                .Select(delegate(string x) { return x.Trim().TrimEnd('\\', '/').ToUpperInvariant(); })
                .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(delegate(string x) { return x; }, StringComparer.OrdinalIgnoreCase).ToArray());
        }

        void LoadScanCacheAsync()
        {
            string fingerprint = SettingsFingerprint();
            Thread t = new Thread(new ThreadStart(delegate()
            {
                ScanCacheData data = ScanCache.Load(fingerprint);
                UI(delegate { if (!IsDisposed) ApplyScanCache(data, fingerprint); });
            }));
            t.IsBackground = true;
            t.Priority = ThreadPriority.Lowest;
            t.Start();
        }

        void ApplyScanCache(ScanCacheData data, string fingerprint)
        {
            if (data == null)
            {
                StartAllScans();
                return;
            }
            games = data.Games;
            emus = data.Emus;
            roms = data.Roms;
            clips = data.Clips;
            cachedWatchPaths = new List<string>(data.WatchPaths);
            cachedDriveSignature = data.DriveSignature;
            cacheApplied = true;
            DateTime savedAt;
            try { savedAt = new DateTime(data.SavedUtcTicks, DateTimeKind.Utc); } catch { savedAt = DateTime.MinValue; }
            Log("Loaded cached scan results from " + savedAt.ToLocalTime().ToString("g") + ".");
            SendList("games"); SendList("emus"); SendList("roms"); SendList("clips");
            RequestSelection();
            UpdateGameWatchers(cachedWatchPaths, genGames);
            bool stale = data.SavedUtcTicks <= 0 || DateTime.UtcNow.Ticks - data.SavedUtcTicks > TimeSpan.FromHours(24).Ticks;
            bool drivesDiffer = drivesLoaded && !string.Equals(cachedDriveSignature, currentDriveSignature, StringComparison.OrdinalIgnoreCase);
            if (stale || drivesDiffer) StartAllScans();
        }

        void StartAllScans()
        {
            if (scansStarted) return;
            scansStarted = true;
            RefreshAllScans();
        }

        void RefreshAllScans()
        {
            gameChangeTimer.Stop();
            gameChangePending = false;
            refreshAllOnDriveChange = false;
            StartScanGames();
            StartScanEmus();
            StartScanRoms();
            StartScanClips();
        }

        bool ScanQueueIsBusy()
        {
            lock (scanQueueLock) return scanQueuePending > 0;
        }

        void ScheduleCacheSave()
        {
            if (cacheSaveTimer == null || IsDisposed) return;
            cacheSaveTimer.Stop();
            cacheSaveTimer.Start();
        }

        void SaveScanCacheLater()
        {
            string fingerprint = SettingsFingerprint();
            string driveSignature = currentDriveSignature;
            List<string> watchPaths = new List<string>(cachedWatchPaths);
            List<GameEntry> gameCopy = new List<GameEntry>(games);
            List<EmuEntry> emuCopy = new List<EmuEntry>(emus);
            List<RomInfo> romCopy = new List<RomInfo>(roms);
            List<ClipGroup> clipCopy = new List<ClipGroup>(clips);
            QueueScan(delegate()
            {
                string sig = driveSignature;
                if (string.IsNullOrEmpty(sig)) sig = DriveSignature(Scanner.GetScanDrives());
                ScanCache.Save(fingerprint, sig, watchPaths, gameCopy, emuCopy, romCopy, clipCopy);
            });
        }

        void SendSettings()
        {
            Send("settings", D("admin", U.IsAdmin(), "gridKey", Settings.GridKey, "dataDir", U.AppDataDir(),
                "folders", D("games", Settings.Custom, "emus", Settings.EmuFolders, "roms", Settings.RomFolders, "clips", Settings.ClipFolders)));
        }

        // ------------------------------------------------------------------ item -> json
        object ItemJson(string kind, int i)
        {
            return ItemJson(kind, i, null);
        }

        object ItemJson(string kind, int i, object snapshot)
        {
            switch (kind)
            {
                case "games":
                    {
                        List<GameEntry> source = snapshot as List<GameEntry>;
                        if (source == null) source = games;
                        GameEntry g = source[i];
                        List<object> saves = new List<object>();
                        foreach (SaveItem s in g.Saves) saves.Add(D("folder", s.Folder, "source", s.Source, "size", s.Size, "selected", s.Selected));
                        return D("id", i, "name", g.Name, "provider", g.Provider, "size", g.Size, "path", g.InstallPath, "checked", g.Checked, "saves", saves);
                    }
                case "emus":
                    {
                        List<EmuEntry> source = snapshot as List<EmuEntry>;
                        if (source == null) source = emus;
                        EmuEntry e = source[i];
                        List<object> comps = new List<object>();
                        foreach (EmuComp c in e.Comps) comps.Add(D("label", c.Label, "folder", c.Folder, "size", c.Size, "selected", c.Selected));
                        return D("id", i, "name", e.Def.Name, "systems", e.Def.Systems, "installed", e.Exe != "", "exe", e.Exe, "size", e.SelectedSize(), "checked", e.Checked, "comps", comps);
                    }
                case "roms":
                    {
                        List<RomInfo> source = snapshot as List<RomInfo>;
                        if (source == null) source = roms;
                        RomInfo r = source[i];
                        return D("id", i, "title", r.Title, "system", r.Sys != null ? r.Sys.Name : "", "franchise", r.Franchise, "ext", Path.GetExtension(r.FileName).TrimStart('.').ToUpperInvariant(),
                            "size", r.TotalSize, "path", r.Path, "header", r.HeaderTitle, "saves", r.Saves.Count, "parts", r.Parts.Count, "checked", r.Checked,
                            "art", r.Sys != null && r.Sys.Libretro != "");
                    }
                default:
                    {
                        List<ClipGroup> source = snapshot as List<ClipGroup>;
                        if (source == null) source = clips;
                        ClipGroup c = source[i];
                        return D("id", i, "name", c.Name, "summary", c.Summary, "size", c.Size, "folder", c.Folder, "checked", c.Checked);
                    }
            }
        }

        int Count(string kind)
        {
            switch (kind) { case "games": return games.Count; case "emus": return emus.Count; case "roms": return roms.Count; default: return clips.Count; }
        }

        int Gen(string kind)
        {
            switch (kind) { case "games": return genGames; case "emus": return genEmus; case "roms": return genRoms; default: return genClips; }
        }

        bool Scanning(string kind)
        {
            switch (kind) { case "games": return scanGames; case "emus": return scanEmus; case "roms": return scanRoms; default: return scanClips; }
        }

        void SendList(string kind)
        {
            object source;
            int n, gen;
            bool scanning;
            switch (kind)
            {
                case "games": source = games; n = games.Count; gen = genGames; scanning = scanGames; break;
                case "emus": source = emus; n = emus.Count; gen = genEmus; scanning = scanEmus; break;
                case "roms": source = roms; n = roms.Count; gen = genRoms; scanning = scanRoms; break;
                default: source = clips; n = clips.Count; gen = genClips; scanning = scanClips; break;
            }
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<object> items = new List<object>();
                try
                {
                    for (int i = 0; i < n; i++)
                    {
                        if (gen != Gen(kind)) return;
                        items.Add(ItemJson(kind, i, source));
                    }
                    if (gen != Gen(kind)) return;
                    Send("list", D("kind", kind, "gen", gen, "scanning", scanning, "items", items));
                }
                catch (Exception ex) { Log("Could not prepare " + kind + " list: " + ex.Message); }
            }));
            Go(t);
        }

        void SendItems(string kind, List<int> idx)
        {
            List<object> items = new List<object>();
            int n = Count(kind);
            foreach (int i in idx) if (i >= 0 && i < n) items.Add(ItemJson(kind, i));
            if (items.Count > 0) Send("items", D("kind", kind, "gen", Gen(kind), "items", items));
        }

        void SendScanning(string kind)
        {
            Send("scanning", D("kind", kind, "on", Scanning(kind)));
        }

        void FlushUpdates()
        {
            List<int> g = null, e = null;
            lock (dirtyLock)
            {
                if (dirtyGames.Count > 0) { g = new List<int>(dirtyGames); dirtyGames.Clear(); }
                if (dirtyEmus.Count > 0) { e = new List<int>(dirtyEmus); dirtyEmus.Clear(); }
            }
            if (g != null) SendItems("games", g);
            if (e != null) SendItems("emus", e);
            if (g != null || e != null) RequestSelection();
            if (artDirty) { artDirty = false; Send("art", D("t", Environment.TickCount)); }
        }

        // ------------------------------------------------------------------ selection summary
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

        Selection CollectSelection()
        {
            Selection s = new Selection();
            foreach (GameEntry g in games) if (g.Checked) s.Games.Add(g);
            foreach (EmuEntry e in emus) if (e.Checked) s.Emus.Add(e);
            foreach (RomInfo r in roms) if (r.Checked) s.Roms.Add(r);
            foreach (ClipGroup c in clips) if (c.Checked) s.Clips.Add(c);
            return s;
        }

        Selection AllSelection()
        {
            Selection s = new Selection();
            s.Games.AddRange(games);
            s.Emus.AddRange(emus);
            s.Roms.AddRange(roms);
            s.Clips.AddRange(clips);
            return s;
        }

        void RequestSelection() { selTimer.Stop(); selTimer.Start(); }

        void SendSelectionNow()
        {
            Selection s = CollectSelection();
            Selection all = AllSelection();
            bool unk, unkAll;
            long need = PlanSize(s, optGames, optSaves, out unk);
            long needAll = PlanSize(all, optGames, optSaves, out unkAll);
            Send("selection", D("games", s.Games.Count, "emus", s.Emus.Count, "roms", s.Roms.Count, "clips", s.Clips.Count, "bytes", need, "unknown", unk,
                "allCount", all.Games.Count + all.Emus.Count + all.Roms.Count + all.Clips.Count, "allBytes", needAll, "allUnknown", unkAll));
        }

        void SetChecked(string kind, List<int> ids, bool on)
        {
            foreach (int i in ids)
            {
                if (i < 0) continue;
                switch (kind)
                {
                    case "games": if (i < games.Count) games[i].Checked = on; break;
                    case "emus": if (i < emus.Count) emus[i].Checked = on; break;
                    case "roms": if (i < roms.Count) roms[i].Checked = on; break;
                    case "clips": if (i < clips.Count) clips[i].Checked = on; break;
                }
            }
            RequestSelection();
        }

        void ToggleSave(string kind, int id, int index, bool on)
        {
            if (kind == "games" && id >= 0 && id < games.Count && index >= 0 && index < games[id].Saves.Count) games[id].Saves[index].Selected = on;
            else if (kind == "emus" && id >= 0 && id < emus.Count && index >= 0 && index < emus[id].Comps.Count) emus[id].Comps[index].Selected = on;
            else return;
            SendItems(kind, new List<int> { id });
            RequestSelection();
        }

        void AddSaveFolder(string kind, int id)
        {
            string path = PickFolder(kind == "games" ? "Pick a folder where this game keeps its saves" : "Pick a folder to include with this emulator", false);
            if (path == null) return;
            if (kind == "games" && id >= 0 && id < games.Count)
            {
                SaveItem s = new SaveItem();
                s.Folder = path;
                s.Source = "Added manually";
                s.Selected = true;
                games[id].Saves.Add(s);
                MeasureAsync(delegate { s.Size = U.DirSize(s.Folder); lock (dirtyLock) dirtyGames.Add(id); });
            }
            else if (kind == "emus" && id >= 0 && id < emus.Count)
            {
                EmuComp c = new EmuComp();
                c.Label = "Added manually";
                c.Folder = path;
                c.Exclude = emus[id].Def.Exclude;
                emus[id].Comps.Add(c);
                MeasureAsync(delegate { c.Size = U.DirSize(c.Folder); lock (dirtyLock) dirtyEmus.Add(id); });
            }
            else return;
            SendItems(kind, new List<int> { id });
            RequestSelection();
        }

        static void MeasureAsync(Action a)
        {
            Thread t = new Thread(new ThreadStart(delegate() { try { a(); } catch { } }));
            Go(t);
        }

        void OpenClip(int id)
        {
            if (id < 0 || id >= clips.Count) return;
            ClipGroup g = clips[id];
            BeginInvoke(new Action(delegate()
            {
                using (ClipBrowserForm f = new ClipBrowserForm(g)) f.ShowDialog(this);
            }));
        }

        // ------------------------------------------------------------------ folders / dialogs
        string PickFolder(string description, bool newFolder)
        {
            using (FolderBrowserDialog fb = new FolderBrowserDialog())
            {
                fb.Description = description;
                fb.ShowNewFolderButton = newFolder;
                return fb.ShowDialog(this) == DialogResult.OK ? fb.SelectedPath : null;
            }
        }

        void AddFolder(string kind)
        {
            string desc;
            List<string> list;
            switch (kind)
            {
                case "games": list = Settings.Custom; desc = "Select a game's install folder (any drive). Works for old games, cracked/offline games and anything the launchers don't know about."; break;
                case "emus": list = Settings.EmuFolders; desc = "Pick a folder that contains an emulator (it is searched a few levels deep)"; break;
                case "roms": list = Settings.RomFolders; desc = "Pick a folder that contains ROMs / game images (subfolders are included)"; break;
                case "clips": list = Settings.ClipFolders; desc = "Pick a folder with game recordings / screenshots (e.g. an OBS or Xbox Game Bar folder)"; break;
                default: return;
            }
            string p = PickFolder(desc, false);
            if (p == null) return;
            Settings.AddUnique(list, p);
            Settings.Save();
            SendSettings();
            Rescan(kind);
        }

        void RemoveFolder(string kind, string path)
        {
            List<string> list = kind == "games" ? Settings.Custom : kind == "emus" ? Settings.EmuFolders : kind == "roms" ? Settings.RomFolders : kind == "clips" ? Settings.ClipFolders : null;
            if (list == null) return;
            list.RemoveAll(delegate(string x) { return x == path; });
            Settings.Save();
            SendSettings();
            Rescan(kind);
        }

        void OpenFolder(string path)
        {
            try
            {
                if (path.Length == 0) return;
                if (File.Exists(path)) Process.Start("explorer.exe", "/select,\"" + path + "\"");
                else Process.Start("explorer.exe", "\"" + path + "\"");
            }
            catch { }
        }

        void ClearArt()
        {
            try { Directory.Delete(Path.Combine(U.AppDataDir(), "art"), true); Log("Cover-art cache cleared (restart to refetch)."); }
            catch { }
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

        // ------------------------------------------------------------------ drives + destination
        void SetDest(string path)
        {
            dest = (path ?? "").Trim();
            Settings.Dest = dest;
            Settings.Save();
            SendDest();
            RequestSelection();
        }

        void BrowseDest()
        {
            string p = PickFolder("Choose where backups go (USB disk, another drive, or a network share)", true);
            if (p != null) SetDest(p);
        }

        // Tells the page the destination right away, then fills in free space / folder name from a worker
        // thread (a network share that is asleep can take many seconds to answer).
        void SendDest()
        {
            int seq = ++destSeq;
            string d = dest;
            Send("dest", D("dest", d, "vault", "", "free", -1));
            if (d.Length == 0) return;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                long free = -1;
                string vault = "";
                try { vault = U.VaultRoot(d); free = U.FreeBytes(d); }
                catch { }
                if (seq == destSeq) Send("dest", D("dest", d, "vault", vault, "free", free));
            }));
            Go(t);
        }

        // Drive info (labels, sizes) can block on disconnected network drives, so it is read off the UI thread.
        void RefreshDrives()
        {
            int seq = ++driveSeq;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<DriveItem> items = new List<DriveItem>();
                try { foreach (DriveInfo d in DriveInfo.GetDrives()) items.Add(new DriveItem(d)); }
                catch { }
                UI(delegate { if (seq == driveSeq) ApplyDrives(items); });
            }));
            Go(t);
        }

        void ApplyDrives(List<DriveItem> items)
        {
            HashSet<string> now = new HashSet<string>();
            foreach (DriveItem di in items) now.Add(di.Root.ToUpperInvariant());
            bool driveChanged = false;
            if (knownDrives != null)
            {
                foreach (DriveItem di in items) if (!knownDrives.Contains(di.Root.ToUpperInvariant())) { Log("Drive connected: " + di); driveChanged = true; }
                foreach (string k in knownDrives) if (!now.Contains(k)) { Log("Drive disconnected: " + k); driveChanged = true; }
            }
            knownDrives = now;
            drivesLoaded = true;
            currentDriveSignature = DriveSignature(items.Where(delegate(DriveItem di)
            {
                return di.Ready && (di.Type == DriveType.Fixed || di.Type == DriveType.Removable);
            }).Select(delegate(DriveItem di) { return di.Root; }));

            DriveItem firstExternal = null;
            List<object> list = new List<object>();
            foreach (DriveItem di in items)
            {
                if (!di.UsableAsTarget) continue;
                list.Add(D("root", di.Root, "label", di.Label, "type", di.Type.ToString(), "format", di.Format, "total", di.Total, "free", di.Free, "system", di.IsSystem));
                if (firstExternal == null && !di.IsSystem) firstExternal = di;
            }
            if (dest.Length == 0 && firstExternal != null) dest = firstExternal.Root;
            Send("drives", D("drives", list));
            SendDest();
            RequestSelection();
            if (driveChanged) ScheduleGameChangeScan(true);
            if (cacheApplied && !scansStarted && !string.Equals(cachedDriveSignature, currentDriveSignature, StringComparison.OrdinalIgnoreCase)) StartAllScans();
        }

        // Watch only launcher metadata and the top level of known game-library folders. A
        // change starts one debounced background rescan instead of continuously polling disks.
        void UpdateGameWatchers(List<string> paths, int gen)
        {
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<FileSystemWatcher> fresh = new List<FileSystemWatcher>();
                HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (string path in paths)
                {
                    try
                    {
                        if (string.IsNullOrEmpty(path) || !seen.Add(U.NormPath(path))) continue;
                        FileSystemWatcher w = new FileSystemWatcher(path);
                        w.IncludeSubdirectories = false;
                        w.NotifyFilter = NotifyFilters.DirectoryName | NotifyFilters.FileName | NotifyFilters.LastWrite;
                        w.Changed += delegate { ScheduleGameChangeScan(); };
                        w.Created += delegate { ScheduleGameChangeScan(); };
                        w.Deleted += delegate { ScheduleGameChangeScan(); };
                        w.Renamed += delegate { ScheduleGameChangeScan(); };
                        w.Error += delegate { Log("A game-library watcher stopped; use Rescan in Library if changes are missed."); };
                        w.EnableRaisingEvents = true;
                        fresh.Add(w);
                    }
                    catch (Exception ex) { Log("Could not watch game-library folder " + path + ": " + ex.Message); }
                }
                UI(delegate
                {
                    if (IsDisposed || gen != genGames)
                    {
                        foreach (FileSystemWatcher w in fresh) { try { w.Dispose(); } catch { } }
                        return;
                    }
                    DisposeGameWatchers();
                    gameWatchers.AddRange(fresh);
                });
            }));
            Go(t);
        }

        void ScheduleGameChangeScan()
        {
            ScheduleGameChangeScan(false);
        }

        void ScheduleGameChangeScan(bool allKinds)
        {
            UI(delegate
            {
                if (gameChangeTimer == null || IsDisposed) return;
                gameChangePending = true;
                if (allKinds) refreshAllOnDriveChange = true;
                gameChangeTimer.Stop();
                gameChangeTimer.Start();
            });
        }

        void DisposeGameWatchers()
        {
            foreach (FileSystemWatcher w in gameWatchers) { try { w.EnableRaisingEvents = false; w.Dispose(); } catch { } }
            gameWatchers.Clear();
        }

        // ------------------------------------------------------------------ scanning
        void Rescan(string what)
        {
            switch (what)
            {
                case "games": StartScanGames(); break;
                case "emus": StartScanEmus(); break;
                case "roms": StartScanRoms(); break;
                case "clips": StartScanClips(); break;
            }
        }

        void StartScanGames()
        {
            scanGames = true;
            SendScanning("games");
            int gen = ++genGames;
            List<string> customs = new List<string>(Settings.Custom);
            QueueScan(delegate()
            {
                if (gen != genGames) return;
                ScanResult r = null;
                try { r = Scanner.Run(customs); }
                catch (Exception ex) { Log("Game scan failed: " + ex.Message); }
                UI(delegate { if (gen == genGames) OnGamesScanned(r, gen); });
            });
        }

        void OnGamesScanned(ScanResult r, int gen)
        {
            scanGames = false;
            if (r == null) { SendList("games"); return; }
            games = r.Games;
            cachedWatchPaths = new List<string>(r.WatchPaths);
            cacheApplied = true;
            UpdateGameWatchers(r.WatchPaths, gen);
            foreach (string n in r.Notes) Log(n);
            Log("Found " + games.Count + " games.");
            SendList("games");
            RequestSelection();

            List<GameEntry> list = new List<GameEntry>(games);
            QueueScan(delegate()
            {
                for (int i = 0; i < list.Count; i++)
                {
                    if (gen != genGames) return;
                    GameEntry g = list[i];
                    try
                    {
                        if (g.Size < 0) g.Size = U.DirSize(g.InstallPath);
                        foreach (SaveItem s in g.Saves) if (s.Size < 0) s.Size = U.DirSize(s.Folder);
                    }
                    catch { }
                    lock (dirtyLock) dirtyGames.Add(i);
                }
            });
            ScheduleCacheSave();
        }

        void StartScanEmus()
        {
            scanEmus = true;
            SendScanning("emus");
            int gen = ++genEmus;
            QueueScan(delegate()
            {
                if (gen != genEmus) return;
                List<EmuEntry> r = null;
                try { r = EmuScanner.Scan(Scanner.GetScanDrives()); }
                catch (Exception ex) { Log("Emulator scan failed: " + ex.Message); }
                UI(delegate { if (gen == genEmus) OnEmusScanned(r, gen); });
            });
        }

        void OnEmusScanned(List<EmuEntry> r, int gen)
        {
            scanEmus = false;
            if (r == null) { SendList("emus"); return; }
            emus = r;
            Log("Found " + emus.Count + " emulator setups.");
            SendList("emus");
            RequestSelection();
            List<EmuEntry> list = new List<EmuEntry>(emus);
            QueueScan(delegate()
            {
                for (int i = 0; i < list.Count; i++)
                {
                    if (gen != genEmus) return;
                    foreach (EmuComp c in list[i].Comps) if (c.Size < 0) c.Size = U.DirSize(c.Folder);
                    lock (dirtyLock) dirtyEmus.Add(i);
                }
            });
            ScheduleCacheSave();
        }

        void StartScanRoms()
        {
            scanRoms = true;
            SendScanning("roms");
            int gen = ++genRoms;
            QueueScan(delegate()
            {
                if (gen != genRoms) return;
                List<RomInfo> r = null;
                try { r = Roms.Scan(Scanner.GetScanDrives()); }
                catch (Exception ex) { Log("ROM scan failed: " + ex.Message); }
                UI(delegate
                {
                    if (gen != genRoms) return;
                    scanRoms = false;
                    if (r != null) { roms = r; Log("Found " + roms.Count + " ROMs / game images."); }
                    SendList("roms");
                    RequestSelection();
                    if (r != null) ScheduleCacheSave();
                });
            });
        }

        void StartScanClips()
        {
            scanClips = true;
            SendScanning("clips");
            int gen = ++genClips;
            QueueScan(delegate()
            {
                if (gen != genClips) return;
                List<ClipGroup> r = null;
                try { r = ClipScanner.Scan(); }
                catch (Exception ex) { Log("Clip scan failed: " + ex.Message); }
                UI(delegate { if (gen == genClips) OnClipsScanned(r, gen); });
            });
        }

        void OnClipsScanned(List<ClipGroup> r, int gen)
        {
            scanClips = false;
            if (r == null) { SendList("clips"); return; }
            clips = r;
            lock (clipThumbs) clipThumbs.Clear();
            Log("Found clips for " + clips.Count + " games / folders.");
            SendList("clips");
            RequestSelection();

            List<ClipGroup> list = new List<ClipGroup>(clips);
            Thread t = new Thread(new ThreadStart(delegate()
            {
                foreach (ClipGroup g in list)
                {
                    if (gen != genClips) return;
                    if (g.NewestFile == "") continue;
                    Bitmap b = ShellThumb.Get(g.NewestFile, 320, 180);
                    if (b == null) continue;
                    lock (clipThumbs) clipThumbs[g] = b;
                    artDirty = true;
                }
            }));
            t.SetApartmentState(ApartmentState.STA);
            Go(t);
            ScheduleCacheSave();
        }

        // ------------------------------------------------------------------ backup
        void OnBackup(bool everything)
        {
            if (busy) return;
            if (dest.Length == 0) { Tell("Husk", "Choose where to back up to first."); return; }
            Selection sel = everything ? AllSelection() : CollectSelection();
            if (!sel.Any)
            {
                Tell("Husk", everything ? "Nothing was found to back up yet." : "Nothing is ticked. Tick items in the Library, or use the big button on Home.");
                return;
            }
            string d = dest;
            bool doGames = optGames, doSaves = optSaves;
            // checking the destination can block (sleeping NAS), so do it off the UI thread
            Thread t = new Thread(new ThreadStart(delegate()
            {
                string droot = null, vault = "";
                long free = -1;
                try
                {
                    droot = Path.GetPathRoot(Path.GetFullPath(d));
                    if (string.IsNullOrEmpty(droot) || !Directory.Exists(droot)) droot = null;
                    else { free = U.FreeBytes(d); vault = U.VaultRoot(d); }
                }
                catch { droot = null; }
                UI(delegate { ContinueBackup(sel, everything, d, droot, vault, free, doGames, doSaves); });
            }));
            Go(t);
        }

        void ContinueBackup(Selection sel, bool everything, string d, string droot, string vault, long free, bool doGames, bool doSaves)
        {
            if (busy) return;
            if (droot == null)
            {
                Tell("Husk", "That destination isn't available. Is the drive connected / is the path valid?");
                return;
            }
            bool unknown;
            long need = PlanSize(sel, doGames, doSaves, out unknown);
            int same = 0;
            foreach (GameEntry g in sel.Games) if (doGames && g.InstallPath.StartsWith(droot, StringComparison.OrdinalIgnoreCase)) same++;

            Action start = delegate
            {
                if (busy) return;
                Settings.Dest = d;
                Settings.Save();
                StartJob(delegate { RunBackup(sel, doGames, doSaves, vault); });
            };
            Action checkSame = delegate
            {
                if (same > 0)
                    Ask("Same drive", same + " selected game(s) are installed on the destination drive (" + droot + "). A copy on the same drive won't protect you if that drive fails. Continue?",
                        "Continue", "Cancel", delegate(bool ok) { if (ok) start(); });
                else start();
            };
            if (free >= 0 && need > free)
                Ask("Not much space", "This needs about " + U.Size(need) + " but the destination has " + U.Size(free) + " free (files already backed up are skipped, so it may still fit). Continue?",
                    "Continue", "Cancel", delegate(bool ok) { if (ok) checkSame(); });
            else if (everything)
                Ask("Back up everything", "Back up everything Husk found (about " + U.Size(need) + (unknown ? "+" : "") + ") to " + d + "?",
                    "Back up", "Cancel", delegate(bool ok) { if (ok) checkSame(); });
            else checkSame();
        }

        // ------------------------------------------------------------------ restore
        void StartFindBackups()
        {
            if (busy || scanBackups) return;
            scanBackups = true;
            Send("backupsScanning", D("on", true));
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
                UI(delegate { scanBackups = false; AddBackups(found, true); });
            }));
            Go(t);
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
            string p = PickFolder("Pick a Husk backup folder (or the drive/folder that contains it)", false);
            if (p == null) return;
            Thread t = new Thread(new ThreadStart(delegate()
            {
                List<BackupEntry> found = new List<BackupEntry>();
                FindBackups(p, 6, found, new HashSet<string>());
                UI(delegate
                {
                    if (found.Count == 0) Tell("Husk", "No Husk backups found in that folder.");
                    else AddBackups(found, false);
                });
            }));
            Go(t);
        }

        void BrowseCustom()
        {
            string p = PickFolder("Restore into this folder (for Steam: a Steam library folder). Emulator settings in AppData always go back to their original place.", true);
            if (p != null) Send("customDir", D("path", p));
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

        void AddBackups(List<BackupEntry> list, bool replace)
        {
            if (replace) backups = new List<BackupEntry>();
            foreach (BackupEntry b in list)
            {
                bool dup = false;
                foreach (BackupEntry x in backups) if (U.NormPath(x.Dir) == U.NormPath(b.Dir)) { dup = true; break; }
                if (!dup) backups.Add(b);
            }
            backups = backups.OrderBy(x => KindName(x.Kind)).ThenBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
            Log(backups.Count == 0 ? "No Husk backups found on connected drives." : backups.Count + " backups available to restore.");
            SendBackups();
        }

        void SendBackups()
        {
            List<object> items = new List<object>();
            for (int i = 0; i < backups.Count; i++)
            {
                BackupEntry b = backups[i];
                string contents = b.HasGame ? "Game files" : "";
                if (b.Kind == "roms") contents = b.Roms.Count + " files";
                else if (b.Saves.Count > 0) contents += (contents.Length > 0 ? " + " : "") + b.Saves.Count + (b.Kind == "pcgame" ? " save folder(s)" : " folder(s)");
                if (contents.Length == 0) contents = "(empty)";
                items.Add(D("id", i, "name", b.Name, "kind", KindName(b.Kind), "provider", b.Provider, "date", b.Date, "size", b.TotalSize(), "contents", contents, "dir", b.Dir, "complete", b.Complete));
            }
            Send("backups", D("items", items, "scanning", scanBackups));
        }

        void OnRestore(Dictionary<string, object> m)
        {
            if (busy) return;
            List<BackupEntry> sel = new List<BackupEntry>();
            foreach (int i in Ids(m)) if (i >= 0 && i < backups.Count) sel.Add(backups[i]);
            if (sel.Count == 0) { Tell("Husk", "Tick at least one backup to restore."); return; }
            bool custom = Bool(m, "custom", false);
            string customDir = Str(m, "customDir").Trim();
            if (custom && customDir.Length == 0)
            {
                Tell("Husk", "Pick the folder to restore into, or choose 'Put everything back where it was'.");
                return;
            }
            bool doGames = Bool(m, "games", true), doOther = Bool(m, "other", true), safety = Bool(m, "safety", true);
            Ask("Confirm restore", "Restore " + sel.Count + " item(s) " + (custom ? "to " + customDir : "to their original locations") +
                "?\r\n\r\nFiles that already exist are overwritten only when they differ from the backup.", "Restore", "Cancel", delegate(bool ok)
            {
                if (!ok || busy) return;
                StartJob(delegate { RunRestore(sel, doGames, doOther, custom, customDir, safety); });
            });
        }

        void OnVerify(List<int> ids)
        {
            if (busy || scanBackups) return;
            List<BackupEntry> sel = new List<BackupEntry>();
            foreach (int i in ids) if (i >= 0 && i < backups.Count) sel.Add(backups[i]);
            if (sel.Count == 0) { Tell("Verify backups", "Select one or more backups first."); return; }
            Ask("Verify backups", "Check " + sel.Count + " selected backup(s) for missing files, changed file sizes and incomplete manifests? This is read-only and can take a while for large backups.", "Verify", "Cancel", delegate(bool ok)
            {
                if (ok && !busy) StartJob(delegate { VerifySelectedBackups(sel); }, ThreadPriority.BelowNormal);
            });
        }

        void VerifySelectedBackups(List<BackupEntry> sel)
        {
            long total = 0;
            foreach (BackupEntry b in sel) total += Math.Max(0, b.TotalSize());
            runner.Total = total;
            runner.Done = 0;
            int errors = 0, legacy = 0;
            Log("=== Verification started for " + sel.Count + " backup(s) ===");
            foreach (BackupEntry b in sel)
            {
                if (runner.Cancelled) break;
                SetStatus("Verifying " + b.Name);
                BackupVerifyResult result = BackupIntegrity.Verify(b.Dir, delegate(long bytes, string path)
                {
                    while (runner.Paused && !runner.Cancelled) Thread.Sleep(150);
                    if (runner.Cancelled) throw new OperationCanceledException("Verification cancelled.");
                    runner.Done += bytes;
                    runner.Report(Path.GetFileName(path));
                });
                if (runner.Cancelled) break;
                if (result.HasErrors) errors++;
                if (!result.HasIndex) legacy++;
                Log(result.Summary);
                foreach (string issue in result.Issues) Log("  " + issue);
            }
            bool cancelled = runner.Cancelled;
            string summary = cancelled ? "Verification cancelled." : "Verified " + sel.Count + " backup(s); " + errors + " with problems; " + legacy + " legacy backup(s) had only basic checks.";
            Log("=== " + summary + " ===");
            Send("verified", D("summary", summary, "errors", errors, "cancelled", cancelled));
        }
    }
}
