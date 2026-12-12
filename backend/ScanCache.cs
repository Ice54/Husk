// Compact on-disk snapshot of scanner results. This cache is only a startup shortcut;
// manifests and real files remain the source of truth when a rescan is requested.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Web.Script.Serialization;

namespace Husk
{
    class ScanCacheData
    {
        public long SavedUtcTicks;
        public string DriveSignature = "";
        public List<string> WatchPaths = new List<string>();
        public List<GameEntry> Games = new List<GameEntry>();
        public List<EmuEntry> Emus = new List<EmuEntry>();
        public List<RomInfo> Roms = new List<RomInfo>();
        public List<ClipGroup> Clips = new List<ClipGroup>();
    }

    static class ScanCache
    {
        const int Version = 2;
        static readonly object FileLock = new object();
        static string CachePath { get { return Path.Combine(U.AppDataDir(), "scan-cache.json.gz"); } }

        static Dictionary<string, object> Obj(params object[] kv)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }

        static List<object> Strings(IEnumerable<string> values)
        {
            List<object> a = new List<object>();
            foreach (string s in values) a.Add(s ?? "");
            return a;
        }

        static List<string> ReadStrings(Dictionary<string, object> d, string key)
        {
            List<string> r = new List<string>();
            object value;
            if (d != null && d.TryGetValue(key, out value) && value is IEnumerable && !(value is string))
                foreach (object x in (IEnumerable)value) if (x != null) r.Add(Convert.ToString(x));
            return r;
        }

        static List<Dictionary<string, object>> ReadObjects(Dictionary<string, object> d, string key)
        {
            List<Dictionary<string, object>> r = new List<Dictionary<string, object>>();
            object value;
            if (d != null && d.TryGetValue(key, out value) && value is IEnumerable && !(value is string))
                foreach (object x in (IEnumerable)value)
                {
                    Dictionary<string, object> item = x as Dictionary<string, object>;
                    if (item != null) r.Add(item);
                }
            return r;
        }

        static string Str(Dictionary<string, object> d, string key) { return U.Str(d, key); }
        static long Num(Dictionary<string, object> d, string key) { return U.Long(d, key); }
        static bool Yes(Dictionary<string, object> d, string key) { return U.Bool(d, key); }

        static List<object> GameRows(List<GameEntry> games)
        {
            List<object> rows = new List<object>();
            foreach (GameEntry g in games)
            {
                List<object> saves = new List<object>();
                foreach (SaveItem s in g.Saves) saves.Add(Obj("folder", s.Folder, "source", s.Source, "selected", s.Selected, "size", s.Size));
                rows.Add(Obj("provider", g.Provider, "name", g.Name, "id", g.Id, "installPath", g.InstallPath,
                    "installFolder", g.InstallFolder, "launcherFile", g.LauncherFile, "steamAppsDir", g.SteamAppsDir,
                    "artName", g.ArtName, "artId", g.ArtId, "size", g.Size, "checked", g.Checked, "saves", saves));
            }
            return rows;
        }

        static List<object> EmuRows(List<EmuEntry> emus)
        {
            List<object> rows = new List<object>();
            foreach (EmuEntry e in emus)
            {
                List<object> comps = new List<object>();
                foreach (EmuComp c in e.Comps) comps.Add(Obj("label", c.Label, "folder", c.Folder, "selected", c.Selected, "size", c.Size, "exclude", Strings(c.Exclude ?? new string[0])));
                rows.Add(Obj("name", e.Def.Name, "exe", e.Exe, "programDir", e.ProgramDir, "checked", e.Checked, "comps", comps));
            }
            return rows;
        }

        static List<object> RomRows(List<RomInfo> roms)
        {
            List<object> rows = new List<object>();
            foreach (RomInfo r in roms)
                rows.Add(Obj("path", r.Path, "fileName", r.FileName, "title", r.Title, "headerTitle", r.HeaderTitle,
                    "artTitle", r.ArtTitle, "franchise", r.Franchise, "sysId", r.Sys == null ? "" : r.Sys.Id,
                    "sysName", r.Sys == null ? "" : r.Sys.Name, "libretro", r.Sys == null ? "" : r.Sys.Libretro,
                    "size", r.Size, "checked", r.Checked, "parts", Strings(r.Parts), "saves", Strings(r.Saves), "totalSize", r.TotalSize));
            return rows;
        }

        static List<object> ClipRows(List<ClipGroup> clips)
        {
            List<object> rows = new List<object>();
            foreach (ClipGroup c in clips)
                rows.Add(Obj("name", c.Name, "folder", c.Folder, "videos", c.Videos, "images", c.Images,
                    "size", c.Size, "checked", c.Checked, "newestFile", c.NewestFile, "newestTicks", c.Newest.Ticks));
            return rows;
        }

        public static void Save(string fingerprint, string driveSignature, List<string> watchPaths,
            List<GameEntry> games, List<EmuEntry> emus, List<RomInfo> roms, List<ClipGroup> clips)
        {
            lock (FileLock)
            {
                string tmp = CachePath + ".tmp";
                try
                {
                    Dictionary<string, object> root = Obj("version", Version, "savedUtcTicks", DateTime.UtcNow.Ticks,
                        "fingerprint", fingerprint ?? "", "driveSignature", driveSignature ?? "", "watchPaths", Strings(watchPaths ?? new List<string>()),
                        "games", GameRows(games ?? new List<GameEntry>()), "emus", EmuRows(emus ?? new List<EmuEntry>()),
                        "roms", RomRows(roms ?? new List<RomInfo>()), "clips", ClipRows(clips ?? new List<ClipGroup>()));
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    ser.MaxJsonLength = int.MaxValue;
                    ser.RecursionLimit = 64;
                    Directory.CreateDirectory(Path.GetDirectoryName(CachePath));
                    using (FileStream fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
                    using (GZipStream gz = new GZipStream(fs, CompressionMode.Compress))
                    using (StreamWriter writer = new StreamWriter(gz, System.Text.Encoding.UTF8)) writer.Write(ser.Serialize(root));
                    if (File.Exists(CachePath))
                    {
                        try { File.Replace(tmp, CachePath, null); }
                        catch { File.Delete(CachePath); File.Move(tmp, CachePath); }
                    }
                    else File.Move(tmp, CachePath);
                }
                catch { try { if (File.Exists(tmp)) File.Delete(tmp); } catch { } }
            }
        }

        public static ScanCacheData Load(string fingerprint)
        {
            try
            {
                if (!File.Exists(CachePath)) return null;
                Dictionary<string, object> root;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                ser.RecursionLimit = 64;
                using (FileStream fs = new FileStream(CachePath, FileMode.Open, FileAccess.Read, FileShare.Read))
                using (GZipStream gz = new GZipStream(fs, CompressionMode.Decompress))
                using (StreamReader reader = new StreamReader(gz, System.Text.Encoding.UTF8))
                    root = ser.DeserializeObject(reader.ReadToEnd()) as Dictionary<string, object>;
                if (root == null || Num(root, "version") != Version || Str(root, "fingerprint") != (fingerprint ?? "")) return null;
                ScanCacheData data = new ScanCacheData();
                data.SavedUtcTicks = Num(root, "savedUtcTicks");
                data.DriveSignature = Str(root, "driveSignature");
                data.WatchPaths = ReadStrings(root, "watchPaths");

                foreach (Dictionary<string, object> row in ReadObjects(root, "games"))
                {
                    GameEntry g = new GameEntry();
                    g.Provider = Str(row, "provider"); g.Name = Str(row, "name"); g.Id = Str(row, "id");
                    g.InstallPath = Str(row, "installPath"); g.InstallFolder = Str(row, "installFolder");
                    g.LauncherFile = Str(row, "launcherFile"); g.SteamAppsDir = Str(row, "steamAppsDir");
                    g.ArtName = Str(row, "artName"); g.ArtId = Str(row, "artId"); g.Size = Num(row, "size"); g.Checked = Yes(row, "checked");
                    foreach (Dictionary<string, object> item in ReadObjects(row, "saves"))
                    {
                        SaveItem s = new SaveItem(); s.Folder = Str(item, "folder"); s.Source = Str(item, "source");
                        s.Selected = Yes(item, "selected"); s.Size = Num(item, "size"); g.Saves.Add(s);
                    }
                    data.Games.Add(g);
                }

                foreach (Dictionary<string, object> row in ReadObjects(root, "emus"))
                {
                    EmuDef def = EmuScanner.FindDef(Str(row, "name"));
                    if (def == null) continue;
                    EmuEntry e = new EmuEntry(); e.Def = def; e.Exe = Str(row, "exe");
                    e.ProgramDir = Str(row, "programDir"); e.Checked = Yes(row, "checked");
                    foreach (Dictionary<string, object> item in ReadObjects(row, "comps"))
                    {
                        EmuComp c = new EmuComp(); c.Label = Str(item, "label"); c.Folder = Str(item, "folder");
                        c.Selected = Yes(item, "selected"); c.Size = Num(item, "size"); c.Exclude = ReadStrings(item, "exclude").ToArray(); e.Comps.Add(c);
                    }
                    data.Emus.Add(e);
                }

                foreach (Dictionary<string, object> row in ReadObjects(root, "roms"))
                {
                    RomInfo r = new RomInfo(); r.Path = Str(row, "path"); r.FileName = Str(row, "fileName");
                    r.Title = Str(row, "title"); r.HeaderTitle = Str(row, "headerTitle"); r.ArtTitle = Str(row, "artTitle");
                    r.Franchise = Str(row, "franchise"); r.Size = Num(row, "size"); r.Checked = Yes(row, "checked");
                    string sid = Str(row, "sysId");
                    if (!string.IsNullOrEmpty(sid) && Roms.Systems.TryGetValue(sid, out r.Sys) == false)
                        r.Sys = new SysInfo(sid, Str(row, "sysName"), Str(row, "libretro"));
                    r.Parts = ReadStrings(row, "parts"); r.Saves = ReadStrings(row, "saves"); r.TotalSize = Num(row, "totalSize");
                    data.Roms.Add(r);
                }

                foreach (Dictionary<string, object> row in ReadObjects(root, "clips"))
                {
                    ClipGroup c = new ClipGroup(); c.Name = Str(row, "name"); c.Folder = Str(row, "folder");
                    c.Videos = (int)Num(row, "videos"); c.Images = (int)Num(row, "images"); c.Size = Num(row, "size");
                    c.Checked = Yes(row, "checked"); c.NewestFile = Str(row, "newestFile");
                    long ticks = Num(row, "newestTicks");
                    try { c.Newest = new DateTime(ticks); } catch { c.Newest = DateTime.MinValue; }
                    data.Clips.Add(c);
                }
                return data;
            }
            catch { return null; }
        }
    }
}
