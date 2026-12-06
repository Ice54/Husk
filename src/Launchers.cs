// Minecraft-style launchers (Prism/MultiMC/PolyMC/CurseForge/official/Bedrock), itch.io,
// and save locations used by Steam-emulator builds of older/offline games.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;

namespace Husk
{
    static class LauncherScanner
    {
        static string[] Dirs(string p)
        {
            try { return Directory.GetDirectories(p); }
            catch { return new string[0]; }
        }

        static void AddSave(GameEntry g, string folder, string source)
        {
            if (Directory.Exists(folder))
            {
                SaveItem si = new SaveItem();
                si.Folder = folder;
                si.Source = source;
                si.Selected = true;
                g.Saves.Add(si);
            }
        }

        public static void Scan(ScanResult res, HashSet<string> seen, List<string> drives)
        {
            string roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);

            // ---- Prism / PolyMC / MultiMC (installed or portable on any drive) ----
            List<string> bases = new List<string>();
            bases.Add(Path.Combine(roaming, "PrismLauncher"));
            bases.Add(Path.Combine(roaming, "PolyMC"));
            bases.Add(Path.Combine(roaming, "MultiMC"));
            string[] names = { "PrismLauncher", "Prism Launcher", "MultiMC", "PolyMC", @"Games\PrismLauncher", @"Games\MultiMC", @"Games\Minecraft" };
            foreach (string dr in drives)
                foreach (string nm in names) bases.Add(Path.Combine(dr, nm));
            HashSet<string> doneBases = new HashSet<string>();
            foreach (string b in bases)
            {
                if (!Directory.Exists(b) || !doneBases.Add(U.NormPath(b))) continue;
                ScanPrismBase(res, seen, b);
            }

            // ---- CurseForge ----
            string cf = Path.Combine(docs, @"curseforge\minecraft\Instances");
            foreach (string d in Dirs(cf))
            {
                GameEntry g = new GameEntry();
                g.Provider = "CurseForge";
                g.Name = "Minecraft - " + Path.GetFileName(d);
                g.ArtName = "Minecraft";
                g.InstallPath = d;
                Scanner.AddGame(res, seen, g);
                if (res.Games.Contains(g)) AddSave(g, Path.Combine(d, "saves"), "Minecraft worlds");
            }

            // ---- Official Java launcher ----
            string mc = Path.Combine(roaming, ".minecraft");
            if (Directory.Exists(Path.Combine(mc, "saves")) || Directory.Exists(Path.Combine(mc, "versions")))
            {
                GameEntry g2 = new GameEntry();
                g2.Provider = "Minecraft";
                g2.Name = "Minecraft Java Edition";
                g2.ArtName = "Minecraft";
                g2.InstallPath = mc;
                Scanner.AddGame(res, seen, g2);
                if (res.Games.Contains(g2))
                {
                    AddSave(g2, Path.Combine(mc, "saves"), "Worlds");
                    AddSave(g2, Path.Combine(mc, "resourcepacks"), "Resource packs");
                    AddSave(g2, Path.Combine(mc, "shaderpacks"), "Shader packs");
                    AddSave(g2, Path.Combine(mc, "screenshots"), "Screenshots");
                }
            }

            // ---- Bedrock / Windows 10 edition ----
            string bed = Path.Combine(local, @"Packages\Microsoft.MinecraftUWP_8wekyb3d8bbwe\LocalState\games\com.mojang");
            if (Directory.Exists(bed))
            {
                GameEntry g3 = new GameEntry();
                g3.Provider = "Minecraft";
                g3.Name = "Minecraft Bedrock Edition";
                g3.ArtName = "Minecraft";
                g3.InstallPath = bed;
                Scanner.AddGame(res, seen, g3);
                if (res.Games.Contains(g3))
                {
                    AddSave(g3, Path.Combine(bed, "minecraftWorlds"), "Worlds");
                    AddSave(g3, Path.Combine(bed, "behavior_packs"), "Behavior packs");
                    AddSave(g3, Path.Combine(bed, "resource_packs"), "Resource packs");
                }
            }

            // ---- itch.io app ----
            string[] itchRoots = { Path.Combine(roaming, @"itch\apps"), Path.Combine(local, @"itch\apps") };
            foreach (string ir in itchRoots)
            {
                foreach (string d in Dirs(ir))
                {
                    GameEntry g4 = new GameEntry();
                    g4.Provider = "itch.io";
                    g4.Name = Path.GetFileName(d);
                    g4.InstallPath = d;
                    Scanner.AddGame(res, seen, g4);
                }
            }
        }

        static void ScanPrismBase(ScanResult res, HashSet<string> seen, string baseDir)
        {
            string inst = Path.Combine(baseDir, "instances");
            string[] cfgs = { "prismlauncher.cfg", "polymc.cfg", "multimc.cfg" };
            foreach (string c in cfgs)
            {
                string cp = Path.Combine(baseDir, c);
                if (!File.Exists(cp)) continue;
                try
                {
                    foreach (string line in File.ReadAllLines(cp))
                    {
                        if (line.StartsWith("InstanceDir=", StringComparison.Ordinal))
                        {
                            string v = line.Substring(12).Trim().Replace('/', '\\');
                            if (v.Length > 0) inst = Path.IsPathRooted(v) ? v : Path.Combine(baseDir, v);
                        }
                    }
                }
                catch { }
            }
            foreach (string d in Dirs(inst))
            {
                string leaf = Path.GetFileName(d);
                if (leaf.StartsWith("_", StringComparison.Ordinal) || leaf.StartsWith(".", StringComparison.Ordinal)) continue;
                string cfg = Path.Combine(d, "instance.cfg");
                if (!File.Exists(cfg) && !File.Exists(Path.Combine(d, "mmc-pack.json"))) continue;
                string name = leaf;
                try
                {
                    foreach (string line in File.ReadAllLines(cfg))
                        if (line.StartsWith("name=", StringComparison.Ordinal)) { name = line.Substring(5).Trim(); break; }
                }
                catch { }
                GameEntry g = new GameEntry();
                g.Provider = "Prism";
                g.Name = "Minecraft - " + name;
                g.ArtName = "Minecraft";
                g.InstallPath = d;
                g.InstallFolder = leaf;
                Scanner.AddGame(res, seen, g);
                if (res.Games.Contains(g))
                {
                    AddSave(g, Path.Combine(d, @"minecraft\saves"), "Minecraft worlds");
                    AddSave(g, Path.Combine(d, @".minecraft\saves"), "Minecraft worlds");
                }
            }
        }
    }

    // Games run through a Steam-API emulator keep saves in shared public folders keyed by Steam app id.
    // We only read the app id from the game folder and back up the matching save folders.
    static class SceneSaves
    {
        static readonly string[] Tokens = { "goldberg", "gse", "cpy", "steamemu", "codex", "rune", "skidrow", "empress", "onlinefix", "smartsteam", "plaza", "darksiders", "3dm", "flt", "tenoke", "razor" };

        static string[] Dirs(string p)
        {
            try { return Directory.GetDirectories(p); }
            catch { return new string[0]; }
        }

        static bool IsAppId(string name)
        {
            if (name.Length < 2 || name.Length > 9) return false;
            foreach (char c in name) if (c < '0' || c > '9') return false;
            return true;
        }

        static bool HasToken(string name)
        {
            string n = name.ToLowerInvariant();
            foreach (string t in Tokens) if (n.IndexOf(t, StringComparison.Ordinal) >= 0) return true;
            return false;
        }

        static void Collect(string dir, int depth, Dictionary<string, List<string>> map)
        {
            foreach (string d in Dirs(dir))
            {
                string leaf = Path.GetFileName(d);
                if (IsAppId(leaf))
                {
                    List<string> l;
                    if (!map.TryGetValue(leaf, out l)) { l = new List<string>(); map[leaf] = l; }
                    l.Add(d);
                }
                else if (depth > 1) Collect(d, depth - 1, map);
            }
        }

        static string ReadAppId(string install)
        {
            try
            {
                List<string> dirs = new List<string>();
                dirs.Add(install);
                foreach (string d in Dirs(install)) dirs.Add(d);
                foreach (string d in dirs)
                {
                    string f = Path.Combine(d, "steam_appid.txt");
                    if (File.Exists(f))
                    {
                        Match m = Regex.Match(File.ReadAllText(f), @"\d{2,9}");
                        if (m.Success) return m.Value;
                    }
                    foreach (string ini in new[] { "steam_emu.ini", "ColdClientLoader.ini", "cream_api.ini", "steam_api.ini" })
                    {
                        string fi = Path.Combine(d, ini);
                        if (!File.Exists(fi)) continue;
                        Match m2 = Regex.Match(File.ReadAllText(fi), @"AppId\s*=\s*(\d{2,9})", RegexOptions.IgnoreCase);
                        if (m2.Success) return m2.Groups[1].Value;
                    }
                }
            }
            catch { }
            return "";
        }

        public static void Attach(List<GameEntry> games)
        {
            Dictionary<string, List<string>> map = new Dictionary<string, List<string>>();
            string pub = Environment.GetEnvironmentVariable("PUBLIC");
            string roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string pdata = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            if (!string.IsNullOrEmpty(pub))
            {
                string pd = Path.Combine(pub, "Documents");
                Collect(Path.Combine(pd, "Steam"), 2, map);
                foreach (string d in Dirs(pd)) if (HasToken(Path.GetFileName(d))) Collect(d, 2, map);
            }
            foreach (string root in new[] { roaming, local, pdata })
            {
                Collect(Path.Combine(root, "Steam"), 2, map);
                foreach (string d in Dirs(root)) if (HasToken(Path.GetFileName(d))) Collect(d, 2, map);
            }
            foreach (GameEntry g in games)
            {
                if (g.Provider == "Steam") continue;
                if (g.ArtId == "") g.ArtId = ReadAppId(g.InstallPath);
                if (g.ArtId == "") continue;
                List<string> found;
                if (!map.TryGetValue(g.ArtId, out found)) continue;
                foreach (string f in found)
                {
                    SaveItem si = new SaveItem();
                    si.Folder = f;
                    si.Source = "Steam-emulator saves";
                    si.Selected = true;
                    g.Saves.Add(si);
                }
            }
        }
    }
}
