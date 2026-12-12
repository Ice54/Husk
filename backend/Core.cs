// Husk - all-in-one game + save backup for Steam, Epic, GOG, Ubisoft, EA and more.
// Single-file WinForms app. Compiles with the C# compiler built into Windows (.NET Framework 4.x, C# 5).
// Build: run build.bat  ->  Husk.exe

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Husk")]
[assembly: System.Reflection.AssemblyProduct("Husk")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

namespace Husk
{
    // =====================================================================
    //  Models
    // =====================================================================
    class SaveItem
    {
        public string Folder = "";
        public string Source = "";
        public bool Selected;
        public long Size = -1;
        public override string ToString() { return Folder + "    [" + Source + "]"; }
    }

    class GameEntry
    {
        public string Provider = "", Name = "", Id = "", InstallPath = "", InstallFolder = "", LauncherFile = "", SteamAppsDir = "";
        public string ArtName = "";  // name used for cover-art lookup when different from Name
        public string ArtId = "";   // Steam app id used to fetch cover art (also read from steam_appid.txt of non-Steam games)
        public long Size = -1;
        public bool Checked;
        public List<SaveItem> Saves = new List<SaveItem>();
    }

    class BackupSave
    {
        public string Stored = "", Dir = "", Label = "";
        public long Size;
    }

    class RomFileRec
    {
        public string File = "", Original = "", Title = "", Franchise = "", System = "";
        public long Size;
        public bool IsSave;
    }

    class BackupEntry
    {
        public string Dir = "", Provider = "", Name = "", Id = "", InstallPath = "", InstallFolder = "";
        public string SteamAppsDir = "", SteamRoot = "", LauncherFile = "", Date = "", Machine = "";
        public bool HasGame, Complete;
        public long GameSize;
        public string Kind = "pcgame";   // pcgame | emulator | roms | clips
        public List<BackupSave> Saves = new List<BackupSave>();
        public List<RomFileRec> Roms = new List<RomFileRec>();

        public long TotalSize()
        {
            long t = HasGame ? GameSize : 0;
            foreach (BackupSave s in Saves) t += s.Size;
            foreach (RomFileRec r in Roms) t += r.Size;
            return t;
        }

        public static BackupEntry Load(string dir)
        {
            try
            {
                string mf = Path.Combine(dir, "manifest.json");
                if (!File.Exists(mf)) return null;
                Dictionary<string, object> d = U.ReadJson(mf);
                if (d == null || U.Str(d, "tool") != "Husk" && U.Str(d, "tool") != "GameVault") return null;   // "GameVault" = backups made before the rename
                BackupEntry e = new BackupEntry();
                e.Dir = dir;
                e.Provider = U.Str(d, "provider");
                e.Name = U.Str(d, "name");
                e.Id = U.Str(d, "id");
                e.InstallPath = U.Str(d, "installPath");
                e.InstallFolder = U.Str(d, "installFolder");
                e.SteamAppsDir = U.Str(d, "steamAppsDir");
                e.SteamRoot = U.Str(d, "steamRoot");
                e.LauncherFile = U.Str(d, "launcherFile");
                e.Date = U.Str(d, "date");
                e.Machine = U.Str(d, "machine");
                e.HasGame = U.Bool(d, "hasGame");
                e.Complete = U.Bool(d, "complete");
                e.GameSize = U.Long(d, "gameSize");
                string kind = U.Str(d, "kind");
                if (kind != "") e.Kind = kind;
                object ro;
                if (d.TryGetValue("files", out ro) && ro is IEnumerable && !(ro is string))
                {
                    foreach (object o2 in (IEnumerable)ro)
                    {
                        Dictionary<string, object> rd = o2 as Dictionary<string, object>;
                        if (rd == null) continue;
                        RomFileRec rr = new RomFileRec();
                        rr.File = U.Str(rd, "file");
                        rr.Original = U.Str(rd, "original");
                        rr.Title = U.Str(rd, "title");
                        rr.Franchise = U.Str(rd, "franchise");
                        rr.System = U.Str(rd, "system");
                        rr.Size = U.Long(rd, "size");
                        rr.IsSave = U.Bool(rd, "isSave");
                        e.Roms.Add(rr);
                    }
                }
                object so;
                if (d.TryGetValue("saves", out so) && so is IEnumerable && !(so is string))
                {
                    foreach (object o in (IEnumerable)so)
                    {
                        Dictionary<string, object> sd = o as Dictionary<string, object>;
                        if (sd == null) continue;
                        BackupSave bs = new BackupSave();
                        bs.Stored = U.Str(sd, "stored");
                        bs.Dir = U.Str(sd, "dir");
                        bs.Size = U.Long(sd, "size");
                        bs.Label = U.Str(sd, "label");
                        e.Saves.Add(bs);
                    }
                }
                return e;
            }
            catch { return null; }
        }
    }

    class DriveItem
    {
        public string Root = "", Label = "", Format = "", TypeName = "";
        public long Total = -1, Free = -1;
        public bool Ready, IsSystem;
        public DriveType Type;

        public DriveItem(DriveInfo d)
        {
            Root = d.RootDirectory.FullName;
            Type = d.DriveType;
            try
            {
                Ready = d.IsReady;
                if (Ready)
                {
                    Label = d.VolumeLabel;
                    Format = d.DriveFormat;
                    Total = d.TotalSize;
                    Free = d.AvailableFreeSpace;
                }
            }
            catch { Ready = false; }
            switch (Type)
            {
                case DriveType.Fixed: TypeName = "Internal / external HDD-SSD"; break;
                case DriveType.Removable: TypeName = "USB / removable"; break;
                case DriveType.Network: TypeName = "Network drive"; break;
                case DriveType.CDRom: TypeName = "Disc drive"; break;
                case DriveType.Ram: TypeName = "RAM disk"; break;
                default: TypeName = "Unknown"; break;
            }
            try
            {
                string sys = Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.System));
                IsSystem = string.Equals(Root, sys, StringComparison.OrdinalIgnoreCase);
            }
            catch { }
        }

        public bool UsableAsTarget { get { return Ready && Type != DriveType.CDRom && Type != DriveType.NoRootDirectory; } }

        public override string ToString()
        {
            string s = Root + "  " + TypeName;
            if (IsSystem) s += " (Windows)";
            if (!string.IsNullOrEmpty(Label)) s += " - " + Label;
            if (Ready) s += "  [" + U.Size(Free) + " free of " + U.Size(Total) + "]";
            else s += "  [not ready]";
            return s;
        }
    }

    // =====================================================================
    //  Helpers
    // =====================================================================
    static class U
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool GetDiskFreeSpaceEx(string dir, out ulong freeAvail, out ulong total, out ulong totalFree);

        public static string Size(long b)
        {
            if (b < 0) return "...";
            string[] u = { "B", "KB", "MB", "GB", "TB" };
            double d = b;
            int i = 0;
            while (d >= 1024 && i < u.Length - 1) { d /= 1024; i++; }
            return (i == 0 ? d.ToString("0") : d.ToString("0.#")) + " " + u[i];
        }

        public static string SafeName(string s)
        {
            if (string.IsNullOrEmpty(s)) return "Unknown";
            char[] bad = Path.GetInvalidFileNameChars();
            StringBuilder sb = new StringBuilder();
            foreach (char c in s) sb.Append(Array.IndexOf(bad, c) >= 0 ? '_' : c);
            string r = sb.ToString().Trim().TrimEnd('.');
            if (r.Length > 80) r = r.Substring(0, 80).Trim();
            return r.Length == 0 ? "Unknown" : r;
        }

        public static string Norm(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder();
            foreach (char c in s.ToLowerInvariant()) if (char.IsLetterOrDigit(c)) sb.Append(c);
            string r = sb.ToString();
            if (r.StartsWith("the", StringComparison.Ordinal) && r.Length > 6) r = r.Substring(3);
            return r;
        }

        public static string NormPath(string p)
        {
            if (p == null) return "";
            return p.Trim().Replace('/', '\\').TrimEnd('\\').ToLowerInvariant();
        }

        public static bool IsUnder(string child, string parent)
        {
            string c = NormPath(child), p = NormPath(parent);
            return c.StartsWith(p + "\\", StringComparison.Ordinal);
        }

        public static long DirSize(string path)
        {
            long total = 0;
            try
            {
                DirectoryInfo di = new DirectoryInfo(path);
                foreach (FileInfo f in di.GetFiles())
                {
                    try { total += f.Length; } catch { }
                }
                foreach (DirectoryInfo d in di.GetDirectories())
                {
                    if ((d.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    total += DirSize(d.FullName);
                }
            }
            catch { }
            return total;
        }

        public static long FreeBytes(string path)
        {
            try
            {
                string root = Path.GetPathRoot(Path.GetFullPath(path));
                if (string.IsNullOrEmpty(root)) return -1;
                if (!root.EndsWith("\\")) root += "\\";
                ulong a, t, f;
                if (GetDiskFreeSpaceEx(root, out a, out t, out f)) return (long)a;
            }
            catch { }
            return -1;
        }

        public static string Tokenize(string p)
        {
            string up = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (!string.IsNullOrEmpty(up) && (string.Equals(p, up, StringComparison.OrdinalIgnoreCase) || IsUnder(p, up)))
                return "%USERPROFILE%" + p.Substring(up.TrimEnd('\\').Length);
            string pd = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            if (!string.IsNullOrEmpty(pd) && (string.Equals(p, pd, StringComparison.OrdinalIgnoreCase) || IsUnder(p, pd)))
                return "%PROGRAMDATA%" + p.Substring(pd.TrimEnd('\\').Length);
            return p;
        }

        public static string VaultRoot(string dest)
        {
            string d = dest.Trim().TrimEnd('\\', '/');
            if (d.Length == 2 && d[1] == ':') d += "\\";
            if (string.Equals(Path.GetFileName(d), "Husk", StringComparison.OrdinalIgnoreCase)) return d;
            if (string.Equals(Path.GetFileName(d), "GameVault", StringComparison.OrdinalIgnoreCase)) return d;   // pre-rename backups
            string legacy = Path.Combine(d, "GameVault");
            if (!Directory.Exists(Path.Combine(d, "Husk")) && Directory.Exists(legacy)) return legacy;
            return Path.Combine(d, "Husk");
        }

        public static string AppDataDir()
        {
            string root = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string d = Path.Combine(root, "Husk");
            try
            {
                string old = Path.Combine(root, "GameVault");   // settings folder from before the rename
                if (!Directory.Exists(d) && Directory.Exists(old)) Directory.Move(old, d);
            }
            catch { }
            try { Directory.CreateDirectory(d); } catch { }
            return d;
        }

        public static void WriteLogFile(string line)
        {
            try { File.AppendAllText(Path.Combine(AppDataDir(), "husk.log"), line + Environment.NewLine); }
            catch { }
        }

        public static Dictionary<string, object> ReadJson(string path)
        {
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;
            return ser.DeserializeObject(File.ReadAllText(path)) as Dictionary<string, object>;
        }

        public static string ToJson(object o)
        {
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;
            return ser.Serialize(o);
        }

        public static string Str(Dictionary<string, object> d, string key)
        {
            object o;
            if (d != null && d.TryGetValue(key, out o) && o != null) return o.ToString();
            return "";
        }

        public static bool Bool(Dictionary<string, object> d, string key)
        {
            object o;
            if (d != null && d.TryGetValue(key, out o) && o is bool) return (bool)o;
            return false;
        }

        public static long Long(Dictionary<string, object> d, string key)
        {
            object o;
            try { if (d != null && d.TryGetValue(key, out o) && o != null) return Convert.ToInt64(o); }
            catch { }
            return 0;
        }

        public static bool IsAdmin()
        {
            try { return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); }
            catch { return false; }
        }

        public static bool HasAny(string dir)
        {
            try { return Directory.EnumerateFileSystemEntries(dir).Any(); }
            catch { return false; }
        }
    }

    static class Settings
    {
        public static string Dest = "";
        public static string LastBackup = "";   // "yyyy-MM-dd HH:mm" of the last finished backup
        public static string LastInfo = "";
        public static string GridKey = "";   // optional SteamGridDB API key (better cover art for non-Steam games)
        public static List<string> Custom = new List<string>();
        public static List<string> RomFolders = new List<string>();
        public static List<string> EmuFolders = new List<string>();
        public static List<string> ClipFolders = new List<string>();

        static string FilePath { get { return Path.Combine(U.AppDataDir(), "settings.txt"); } }

        public static void AddUnique(List<string> list, string v)
        {
            if (string.IsNullOrEmpty(v)) return;
            foreach (string x in list) if (U.NormPath(x) == U.NormPath(v)) return;
            list.Add(v);
        }

        public static void Load()
        {
            try
            {
                if (!File.Exists(FilePath)) return;
                foreach (string line in File.ReadAllLines(FilePath))
                {
                    if (line.StartsWith("dest=", StringComparison.Ordinal)) Dest = line.Substring(5);
                    else if (line.StartsWith("gridkey=", StringComparison.Ordinal)) GridKey = line.Substring(8);
                    else if (line.StartsWith("lastbackup=", StringComparison.Ordinal)) LastBackup = line.Substring(11);
                    else if (line.StartsWith("lastinfo=", StringComparison.Ordinal)) LastInfo = line.Substring(9);
                    else if (line.StartsWith("rom=", StringComparison.Ordinal)) AddUnique(RomFolders, line.Substring(4));
                    else if (line.StartsWith("emu=", StringComparison.Ordinal)) AddUnique(EmuFolders, line.Substring(4));
                    else if (line.StartsWith("clip=", StringComparison.Ordinal)) AddUnique(ClipFolders, line.Substring(5));
                    else if (line.StartsWith("custom=", StringComparison.Ordinal))
                    {
                        string c = line.Substring(7);
                        if (c.Length > 0 && !Custom.Contains(c)) Custom.Add(c);
                    }
                }
            }
            catch { }
        }

        public static void Save()
        {
            try
            {
                List<string> lines = new List<string>();
                lines.Add("dest=" + Dest);
                lines.Add("gridkey=" + GridKey);
                lines.Add("lastbackup=" + LastBackup);
                lines.Add("lastinfo=" + LastInfo);
                foreach (string r in RomFolders) lines.Add("rom=" + r);
                foreach (string r in EmuFolders) lines.Add("emu=" + r);
                foreach (string r in ClipFolders) lines.Add("clip=" + r);
                foreach (string c in Custom) lines.Add("custom=" + c);
                File.WriteAllLines(FilePath, lines.ToArray());
            }
            catch { }
        }
    }

    // =====================================================================
    //  Game discovery
    // =====================================================================
    class ScanResult
    {
        public List<GameEntry> Games = new List<GameEntry>();
        public List<string> Notes = new List<string>();
        public List<string> WatchPaths = new List<string>();
        public string SteamRoot;
    }

    static class Scanner
    {
        static readonly string[] ProviderOrder = { "Steam", "Epic", "GOG", "Ubisoft", "EA", "Xbox", "Rockstar", "Amazon", "Prism", "Minecraft", "CurseForge", "itch.io", "Other", "Custom" };

        // folder under a drive root -> launcher label
        static readonly string[][] GameRoots = new string[][]
        {
            new[] { "Epic Games", "Epic" },
            new[] { @"Program Files\Epic Games", "Epic" },
            new[] { "GOG Games", "GOG" },
            new[] { "GOG Galaxy\\Games", "GOG" },
            new[] { @"Program Files (x86)\GOG Galaxy\Games", "GOG" },
            new[] { @"Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games", "Ubisoft" },
            new[] { @"Ubisoft Game Launcher\games", "Ubisoft" },
            new[] { @"Program Files\Ubisoft\Ubisoft Game Launcher\games", "Ubisoft" },
            new[] { @"Program Files\EA Games", "EA" },
            new[] { "EA Games", "EA" },
            new[] { "Origin Games", "EA" },
            new[] { @"Program Files (x86)\Origin Games", "EA" },
            new[] { "XboxGames", "Xbox" },
            new[] { "Rockstar Games", "Rockstar" },
            new[] { @"Program Files\Rockstar Games", "Rockstar" },
            new[] { @"Amazon Games\Library", "Amazon" },
            new[] { "Games", "Other" }
        };

        static readonly HashSet<string> IgnoredFolders = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "launcher", "social club", "redistributables", "_commonredist", "installer", "downloads", "steam",
            "steamlibrary", "epic games", "common", "directx", "support", "temp", "$recycle.bin",
            "system volume information", "epic online services"
        };

        public static int ProviderRank(string p)
        {
            int i = Array.IndexOf(ProviderOrder, p);
            return i < 0 ? 99 : i;
        }

        public static string GetSteamRoot()
        {
            try
            {
                using (RegistryKey b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
                using (RegistryKey k = b.OpenSubKey(@"SOFTWARE\Valve\Steam"))
                {
                    if (k != null)
                    {
                        string v = k.GetValue("InstallPath") as string;
                        if (!string.IsNullOrEmpty(v) && Directory.Exists(v)) return v;
                    }
                }
            }
            catch { }
            try
            {
                string v2 = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string;
                if (!string.IsNullOrEmpty(v2))
                {
                    v2 = v2.Replace('/', '\\');
                    if (Directory.Exists(v2)) return v2;
                }
            }
            catch { }
            return null;
        }

        public static List<string> GetScanDrives()
        {
            List<string> list = new List<string>();
            try
            {
                foreach (DriveInfo d in DriveInfo.GetDrives())
                {
                    try
                    {
                        if ((d.DriveType == DriveType.Fixed || d.DriveType == DriveType.Removable) && d.IsReady)
                            list.Add(d.RootDirectory.FullName);
                    }
                    catch { }
                }
            }
            catch { }
            return list;
        }

        static void AddLib(List<string> libs, HashSet<string> libSeen, string p)
        {
            if (string.IsNullOrEmpty(p)) return;
            if (libSeen.Add(U.NormPath(p))) libs.Add(p);
        }

        public static void AddGame(ScanResult res, HashSet<string> seen, GameEntry g)
        {
            if (string.IsNullOrEmpty(g.InstallPath) || !Directory.Exists(g.InstallPath)) return;
            if (!seen.Add(U.NormPath(g.InstallPath))) return;
            if (string.IsNullOrEmpty(g.InstallFolder))
                g.InstallFolder = Path.GetFileName(g.InstallPath.TrimEnd('\\', '/'));
            if (string.IsNullOrEmpty(g.InstallFolder)) g.InstallFolder = "Game";
            if (string.IsNullOrEmpty(g.Name)) g.Name = g.InstallFolder;
            res.Games.Add(g);
        }

        static string Rx(string text, string pattern)
        {
            Match m = Regex.Match(text, pattern);
            return m.Success ? m.Groups[1].Value : "";
        }

        public static ScanResult Run(List<string> customFolders)
        {
            ScanResult res = new ScanResult();
            HashSet<string> seen = new HashSet<string>();
            HashSet<string> watched = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Action<string> addWatch = delegate(string path)
            {
                try
                {
                    if (!string.IsNullOrEmpty(path) && Directory.Exists(path) && watched.Add(U.NormPath(path))) res.WatchPaths.Add(path);
                }
                catch { }
            };
            res.SteamRoot = GetSteamRoot();
            List<string> drives = GetScanDrives();

            // ---------- Steam: registry + libraryfolders.vdf + any drive ----------
            List<string> libs = new List<string>();
            HashSet<string> libSeen = new HashSet<string>();
            if (res.SteamRoot != null)
            {
                AddLib(libs, libSeen, Path.Combine(res.SteamRoot, "steamapps"));
                string vdf = Path.Combine(res.SteamRoot, @"steamapps\libraryfolders.vdf");
                if (File.Exists(vdf))
                {
                    try
                    {
                        string txt = File.ReadAllText(vdf);
                        foreach (Match m in Regex.Matches(txt, "\"path\"\\s+\"([^\"]+)\""))
                        {
                            string lp = m.Groups[1].Value.Replace(@"\\", @"\");
                            string sa = Path.Combine(lp, "steamapps");
                            if (!Directory.Exists(sa)) res.Notes.Add("Steam library not available (drive disconnected?): " + lp);
                            AddLib(libs, libSeen, sa);
                        }
                    }
                    catch { }
                }
            }
            string[] steamGuess = { "SteamLibrary", "Steam", @"Games\Steam", @"Games\SteamLibrary", @"Program Files (x86)\Steam", @"Program Files\Steam" };
            foreach (string dr in drives)
            {
                foreach (string sg in steamGuess)
                {
                    string cand = Path.Combine(dr, sg, "steamapps");
                    if (Directory.Exists(cand)) AddLib(libs, libSeen, cand);
                }
            }
            foreach (string lib in libs)
            {
                addWatch(lib);
                if (Directory.Exists(lib)) ParseSteamLib(res, seen, lib);
            }
            if (res.SteamRoot != null) AttachSteamUserdata(res);

            // ---------- Epic ----------
            try { ScanEpic(res, seen); } catch (Exception ex) { res.Notes.Add("Epic scan problem: " + ex.Message); }

            // ---------- GOG / Ubisoft / EA (registry) ----------
            try { ScanGog(res, seen); } catch { }
            try { ScanUbisoft(res, seen); } catch { }
            try { ScanEa(res, seen); } catch { }

            // ---------- Well-known game folders on every drive ----------
            foreach (string dr2 in drives)
            {
                foreach (string[] gr in GameRoots)
                {
                    string rootDir = Path.Combine(dr2, gr[0]);
                    if (!Directory.Exists(rootDir)) continue;
                    addWatch(rootDir);
                    string[] subs;
                    try { subs = Directory.GetDirectories(rootDir); }
                    catch { continue; }
                    foreach (string sub in subs)
                    {
                        string leaf = Path.GetFileName(sub);
                        if (IgnoredFolders.Contains(leaf)) continue;
                        GameEntry g2 = new GameEntry();
                        g2.Provider = gr[1];
                        g2.Name = leaf;
                        g2.InstallPath = sub;
                        AddGame(res, seen, g2);
                    }
                }
            }

            // Launcher manifests are small metadata folders and change when games are installed or removed.
            addWatch(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"Epic\EpicGamesLauncher\Data\Manifests"));

            // ---------- Minecraft-style launchers (Prism, MultiMC, PolyMC, CurseForge, official, Bedrock), itch.io ----------
            try { LauncherScanner.Scan(res, seen, drives); } catch (Exception ex2) { res.Notes.Add("Launcher scan problem: " + ex2.Message); }

            // ---------- Custom folders added by the user ----------
            foreach (string cf in customFolders)
            {
                if (!Directory.Exists(cf)) { res.Notes.Add("Custom folder not available: " + cf); continue; }
                addWatch(cf);
                try { DirectoryInfo parent = Directory.GetParent(cf); if (parent != null) addWatch(parent.FullName); } catch { }
                GameEntry g3 = new GameEntry();
                g3.Provider = "Custom";
                g3.Name = Path.GetFileName(cf.TrimEnd('\\', '/'));
                g3.InstallPath = cf;
                AddGame(res, seen, g3);
            }

            res.Games = res.Games
                .OrderBy(x => ProviderRank(x.Provider))
                .ThenBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase)
                .ToList();

            SaveFinder.Attach(res.Games);
            try { SceneSaves.Attach(res.Games); } catch { }
            foreach (GameEntry ga in res.Games) if (ga.ArtId == "" && ga.Provider == "Steam") ga.ArtId = ga.Id;
            return res;
        }

        static void ParseSteamLib(ScanResult res, HashSet<string> seen, string steamapps)
        {
            string[] files;
            try { files = Directory.GetFiles(steamapps, "appmanifest_*.acf"); }
            catch { return; }
            foreach (string f in files)
            {
                string txt;
                try { txt = File.ReadAllText(f); }
                catch { continue; }
                string name = Rx(txt, "\"name\"\\s+\"([^\"]*)\"");
                string dir = Rx(txt, "\"installdir\"\\s+\"([^\"]*)\"");
                string id = Rx(txt, "\"appid\"\\s+\"(\\d+)\"");
                string sz = Rx(txt, "\"SizeOnDisk\"\\s+\"(\\d+)\"");
                if (dir == "") continue;
                if (id == "228980" || name.StartsWith("Proton", StringComparison.Ordinal) ||
                    name.StartsWith("Steam Linux Runtime", StringComparison.Ordinal) ||
                    name.StartsWith("Steamworks Common", StringComparison.Ordinal)) continue;
                GameEntry g = new GameEntry();
                g.Provider = "Steam";
                g.Name = name == "" ? dir : name;
                g.Id = id;
                g.InstallFolder = dir;
                g.InstallPath = Path.Combine(steamapps, "common", dir);
                g.LauncherFile = f;
                g.SteamAppsDir = steamapps;
                long s;
                if (long.TryParse(sz, out s) && s > 0) g.Size = s;
                AddGame(res, seen, g);
            }
        }

        static void AttachSteamUserdata(ScanResult res)
        {
            string ud = Path.Combine(res.SteamRoot, "userdata");
            if (!Directory.Exists(ud)) return;
            string[] users;
            try { users = Directory.GetDirectories(ud); }
            catch { return; }
            foreach (GameEntry g in res.Games)
            {
                if (g.Provider != "Steam" || g.Id == "") continue;
                foreach (string usr in users)
                {
                    string p = Path.Combine(usr, g.Id);
                    if (Directory.Exists(p))
                    {
                        SaveItem si = new SaveItem();
                        si.Folder = p;
                        si.Source = "Steam userdata / cloud saves";
                        si.Selected = true;
                        g.Saves.Add(si);
                    }
                }
            }
        }

        static void ScanEpic(ScanResult res, HashSet<string> seen)
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                @"Epic\EpicGamesLauncher\Data\Manifests");
            if (!Directory.Exists(dir)) return;
            foreach (string f in Directory.GetFiles(dir, "*.item"))
            {
                try
                {
                    Dictionary<string, object> d = U.ReadJson(f);
                    if (d == null) continue;
                    string name = U.Str(d, "DisplayName");
                    string loc = U.Str(d, "InstallLocation").Replace('/', '\\');
                    string app = U.Str(d, "AppName");
                    string main = U.Str(d, "MainGameAppName");
                    if (main != "" && main != app) continue; // DLC / add-on
                    if (loc == "") continue;
                    GameEntry g = new GameEntry();
                    g.Provider = "Epic";
                    g.Name = name;
                    g.Id = app;
                    g.InstallPath = loc;
                    g.LauncherFile = f;
                    long sz = U.Long(d, "InstallSize");
                    if (sz > 0) g.Size = sz;
                    AddGame(res, seen, g);
                }
                catch { }
            }
        }

        static void ScanGog(ScanResult res, HashSet<string> seen)
        {
            using (RegistryKey b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            using (RegistryKey k = b.OpenSubKey(@"SOFTWARE\GOG.com\Games"))
            {
                if (k == null) return;
                foreach (string sub in k.GetSubKeyNames())
                {
                    using (RegistryKey s = k.OpenSubKey(sub))
                    {
                        if (s == null) continue;
                        string dep = s.GetValue("dependsOn") as string;
                        if (!string.IsNullOrEmpty(dep)) continue; // add-on
                        string name = s.GetValue("gameName") as string;
                        string path = s.GetValue("path") as string;
                        if (string.IsNullOrEmpty(path)) continue;
                        GameEntry g = new GameEntry();
                        g.Provider = "GOG";
                        g.Name = name ?? "";
                        g.Id = sub;
                        g.InstallPath = path;
                        AddGame(res, seen, g);
                    }
                }
            }
        }

        static void ScanUbisoft(ScanResult res, HashSet<string> seen)
        {
            using (RegistryKey b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            using (RegistryKey k = b.OpenSubKey(@"SOFTWARE\Ubisoft\Launcher\Installs"))
            {
                if (k == null) return;
                foreach (string sub in k.GetSubKeyNames())
                {
                    using (RegistryKey s = k.OpenSubKey(sub))
                    {
                        if (s == null) continue;
                        string path = s.GetValue("InstallDir") as string;
                        if (string.IsNullOrEmpty(path)) continue;
                        path = path.Replace('/', '\\');
                        GameEntry g = new GameEntry();
                        g.Provider = "Ubisoft";
                        g.Id = sub;
                        g.InstallPath = path;
                        AddGame(res, seen, g);
                    }
                }
            }
        }

        static void ScanEa(ScanResult res, HashSet<string> seen)
        {
            string[] roots = { @"SOFTWARE\EA Games", @"SOFTWARE\Electronic Arts" };
            using (RegistryKey b = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
            {
                foreach (string root in roots)
                {
                    using (RegistryKey k = b.OpenSubKey(root))
                    {
                        if (k == null) continue;
                        foreach (string sub in k.GetSubKeyNames())
                        {
                            using (RegistryKey s = k.OpenSubKey(sub))
                            {
                                if (s == null) continue;
                                string path = (s.GetValue("Install Dir") as string) ?? (s.GetValue("InstallDir") as string);
                                if (string.IsNullOrEmpty(path)) continue;
                                GameEntry g = new GameEntry();
                                g.Provider = "EA";
                                g.Name = (s.GetValue("DisplayName") as string) ?? sub;
                                g.Id = sub;
                                g.InstallPath = path;
                                AddGame(res, seen, g);
                            }
                        }
                    }
                }
            }
        }
    }

    // Looks for save folders by name in the usual Windows save locations.
    static class SaveFinder
    {
        class Entry
        {
            public string Norm = "";
            public string Full = "";
        }

        static readonly HashSet<string> Skip = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Microsoft", "Google", "Packages", "Temp", "Programs", "Steam", "EpicGamesLauncher", "NVIDIA", "NVIDIA Corporation",
            "AMD", "Intel", "Discord", "Mozilla", "Apple", "Apple Computer", "Adobe", "Comms", "ConnectedDevicesPlatform",
            "D3DSCache", "CrashDumps", "PlaceholderTileLogoFolder", "Package Cache", "SquirrelTemp", "pip", "npm",
            "Packages", "Epic", "UnrealEngine", "UnrealEngineLauncher", "Husk", "GameVault", "Docker", "JetBrains", "Slack", "Zoom"
        };

        static string[] Dirs(string p)
        {
            try { return Directory.GetDirectories(p); }
            catch { return new string[0]; }
        }

        static List<Entry> BuildIndex()
        {
            List<Entry> list = new List<Entry>();
            string profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            List<string> roots = new List<string>();
            roots.Add(docs);
            roots.Add(Path.Combine(docs, "My Games"));
            roots.Add(Path.Combine(profile, "Saved Games"));
            roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
            roots.Add(Path.Combine(profile, @"AppData\LocalLow"));
            roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData));
            roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.CommonDocuments));
            roots.Add(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData));
            HashSet<string> doneRoots = new HashSet<string>();
            foreach (string root in roots)
            {
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) continue;
                if (!doneRoots.Add(U.NormPath(root))) continue;
                foreach (string d1 in Dirs(root))
                {
                    string n1 = Path.GetFileName(d1);
                    if (Skip.Contains(n1)) continue;
                    Entry e1 = new Entry();
                    e1.Norm = U.Norm(n1);
                    e1.Full = d1;
                    list.Add(e1);
                    foreach (string d2 in Dirs(d1))
                    {
                        Entry e2 = new Entry();
                        e2.Norm = U.Norm(Path.GetFileName(d2));
                        e2.Full = d2;
                        list.Add(e2);
                    }
                }
            }
            return list;
        }

        public static void Attach(List<GameEntry> games)
        {
            List<Entry> index = BuildIndex();
            foreach (GameEntry g in games)
            {
                List<string> keys = new List<string>();
                string k1 = U.Norm(g.Name), k2 = U.Norm(g.InstallFolder);
                if (k1.Length >= 3) keys.Add(k1);
                if (k2.Length >= 3 && k2 != k1) keys.Add(k2);
                if (keys.Count == 0) continue;

                List<SaveItem> found = new List<SaveItem>();
                foreach (Entry e in index)
                {
                    if (e.Norm.Length < 3) continue;
                    int kind = 0; // 1 = exact, 2 = similar
                    foreach (string k in keys)
                    {
                        if (e.Norm == k) { kind = 1; break; }
                        if (k.Length >= 6 && e.Norm.Length >= 6 &&
                            (e.Norm.StartsWith(k, StringComparison.Ordinal) || k.StartsWith(e.Norm, StringComparison.Ordinal)))
                            kind = 2;
                    }
                    if (kind == 0) continue;
                    SaveItem si = new SaveItem();
                    si.Folder = e.Full;
                    si.Selected = kind == 1;
                    si.Source = kind == 1 ? "Save folder" : "Possible match (similar name)";
                    found.Add(si);
                }

                found.Sort(delegate(SaveItem a, SaveItem b)
                {
                    int c = b.Selected.CompareTo(a.Selected);
                    if (c != 0) return c;
                    return a.Folder.Length.CompareTo(b.Folder.Length);
                });
                foreach (SaveItem s in found)
                {
                    bool nested = false;
                    foreach (SaveItem kept in g.Saves)
                    {
                        if (U.IsUnder(s.Folder, kept.Folder) || U.NormPath(s.Folder) == U.NormPath(kept.Folder)) { nested = true; break; }
                    }
                    if (!nested) g.Saves.Add(s);
                }
            }
        }
    }

    // =====================================================================
    //  Copy engine (robocopy: fast, multi-threaded, incremental, long paths)
    // =====================================================================
    class Runner
    {
        public volatile bool Cancelled;
        public long Total, Done;
        public string StatusBase = "";
        public Action<string> OnLog;
        public Action<int, string> OnProgress;

        Process cur;
        readonly object gate = new object();
        static readonly Regex LineRx = new Regex(@"^\s*([^\d\t]+?)\s+(\d+)\s+(.+)$", RegexOptions.Compiled);

        [DllImport("ntdll.dll")] static extern int NtSuspendProcess(IntPtr h);
        [DllImport("ntdll.dll")] static extern int NtResumeProcess(IntPtr h);
        public volatile bool Paused;

        public void Reset() { Cancelled = false; Paused = false; Total = 0; Done = 0; StatusBase = ""; }

        public void Pause()
        {
            Paused = true;
            lock (gate) { try { if (cur != null && !cur.HasExited) NtSuspendProcess(cur.Handle); } catch { } }
        }

        public void Resume()
        {
            Paused = false;
            lock (gate) { try { if (cur != null && !cur.HasExited) NtResumeProcess(cur.Handle); } catch { } }
        }

        void WaitIfPaused()
        {
            while (Paused && !Cancelled) Thread.Sleep(200);
        }

        public void Cancel()
        {
            Cancelled = true;
            lock (gate)
            {
                try { if (cur != null && !cur.HasExited) { if (Paused) NtResumeProcess(cur.Handle); cur.Kill(); } } catch { }
            }
        }

        void Log(string s) { if (OnLog != null) OnLog(s); }

        public void Report(string current)
        {
            if (OnProgress == null) return;
            int pct = Total > 0 ? (int)Math.Min(100, Done * 100 / Total) : -1;
            string txt = StatusBase;
            if (Total > 0) txt += "  -  " + U.Size(Done) + " / " + U.Size(Total);
            if (!string.IsNullOrEmpty(current)) txt += "   " + current;
            OnProgress(pct, txt);
        }

        static string Q(string p)
        {
            p = p.TrimEnd('\\', '/');
            if (p.Length == 2 && p[1] == ':') p += "\\.";
            return "\"" + p + "\"";
        }

        // Copies one file with progress; skips it when an identical copy (same size + time) is already there.
        public bool CopyFile(string src, string dst)
        {
            try
            {
                if (Cancelled) return false;
                FileInfo fi = new FileInfo(src);
                Directory.CreateDirectory(Path.GetDirectoryName(dst));
                if (File.Exists(dst))
                {
                    FileInfo fo = new FileInfo(dst);
                    if (fo.Length == fi.Length && Math.Abs((fo.LastWriteTimeUtc - fi.LastWriteTimeUtc).TotalSeconds) < 3)
                    {
                        Done += fi.Length;
                        return true;
                    }
                }
                Stopwatch sw = Stopwatch.StartNew();
                long last = 0;
                byte[] buf = new byte[1024 * 1024];
                string part = dst + ".gvpart";
                long have = 0;
                try { if (File.Exists(part)) { have = new FileInfo(part).Length; if (have >= fi.Length) { File.Delete(part); have = 0; } } } catch { have = 0; }
                using (FileStream a = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (FileStream b = new FileStream(part, have > 0 ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    if (have > 0) { a.Seek(have, SeekOrigin.Begin); Done += have; Log("    Resuming " + Path.GetFileName(src) + " at " + U.Size(have)); }
                    int n;
                    while ((n = a.Read(buf, 0, buf.Length)) > 0)
                    {
                        WaitIfPaused();
                        if (Cancelled) return false;   // the .gvpart file is kept so the next run continues from here
                        b.Write(buf, 0, n);
                        Done += n;
                        if (sw.ElapsedMilliseconds - last > 200)
                        {
                            last = sw.ElapsedMilliseconds;
                            Report(Path.GetFileName(src));
                        }
                    }
                }
                if (File.Exists(dst)) File.Delete(dst);
                File.Move(part, dst);
                try { File.SetLastWriteTimeUtc(dst, fi.LastWriteTimeUtc); } catch { }
                return true;
            }
            catch (Exception ex)
            {
                Log("    Could not copy " + Path.GetFileName(src) + ": " + ex.Message);
                return false;
            }
        }

        // Returns robocopy exit code (>= 8 means failure), or -1 if cancelled.
        public int Robocopy(string src, string dst, bool countProgress = true, string extra = "")
        {
            WaitIfPaused();
            if (Cancelled) return -1;
            bool slow = false;
            try { DriveInfo di = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(dst))); slow = di.DriveType == DriveType.Network || di.DriveType == DriveType.Removable; }
            catch { slow = dst.StartsWith("\\\\", StringComparison.Ordinal); }
            if (dst.StartsWith("\\\\", StringComparison.Ordinal)) slow = true;
            string args = Q(src) + " " + Q(dst) + (slow ? " /Z /R:10 /W:15" : " /R:2 /W:3") + " /E /MT:" + (slow ? "4" : "16") + " /XJ /BYTES /NP /NJH /NJS /NDL /COPY:DAT /DCOPY:DAT" + (string.IsNullOrEmpty(extra) ? "" : " " + extra);
            ProcessStartInfo psi = new ProcessStartInfo("robocopy.exe", args);
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            try { psi.StandardOutputEncoding = Encoding.GetEncoding(CultureInfo.CurrentCulture.TextInfo.OEMCodePage); }
            catch { }

            int errors = 0;
            Stopwatch sw = Stopwatch.StartNew();
            long lastReport = 0;
            using (Process p = new Process())
            {
                p.StartInfo = psi;
                p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs ev)
                {
                    string line = ev.Data;
                    if (string.IsNullOrWhiteSpace(line)) return;
                    if (line.IndexOf("ERROR", StringComparison.Ordinal) >= 0)
                    {
                        if (errors++ < 8) Log("    " + line.Trim());
                        return;
                    }
                    Match m = LineRx.Match(line);
                    if (!m.Success) return;
                    if (m.Groups[1].Value.IndexOf("EXTRA", StringComparison.OrdinalIgnoreCase) >= 0) return;
                    long size;
                    if (countProgress && long.TryParse(m.Groups[2].Value, out size)) Done += size;
                    if (countProgress && sw.ElapsedMilliseconds - lastReport > 200)
                    {
                        lastReport = sw.ElapsedMilliseconds;
                        string file = m.Groups[3].Value;
                        if (file.Length > 70) file = "..." + file.Substring(file.Length - 67);
                        Report(file);
                    }
                };
                p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs ev) { };
                try
                {
                    lock (gate) { cur = p; p.Start(); if (Paused) { try { NtSuspendProcess(p.Handle); } catch { } } }
                    p.BeginOutputReadLine();
                    p.BeginErrorReadLine();
                    p.WaitForExit();
                }
                catch (Exception ex)
                {
                    Log("    Could not run robocopy: " + ex.Message);
                    return 16;
                }
                finally { lock (gate) { cur = null; } }
                if (Cancelled) return -1;
                int rc = p.ExitCode;
                if (rc >= 8) Log("    Copy problems (robocopy exit code " + rc + ").");
                return rc;
            }
        }
    }

}
