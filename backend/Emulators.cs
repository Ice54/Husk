// Emulator detection (program folders + settings/saves/firmware) and ROM identification.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace Husk
{
    class EmuDef
    {
        public string Name, Systems;
        public string[] Exes, DataDirs, Exclude;
        public EmuDef(string name, string systems, string[] exes, string[] data, string[] exclude)
        {
            Name = name; Systems = systems; Exes = exes; DataDirs = data; Exclude = exclude;
        }
    }

    class EmuComp
    {
        public string Label = "", Folder = "";
        public bool Selected = true;
        public long Size = -1;
        public string[] Exclude = new string[0];
        public override string ToString() { return Label + ":  " + Folder; }
    }

    class EmuEntry
    {
        public EmuDef Def;
        public string Exe = "", ProgramDir = "";
        public bool Checked;
        public List<EmuComp> Comps = new List<EmuComp>();
        public Image Icon;
        public string DisplayName { get { return Def.Name; } }
        public long SelectedSize()
        {
            long t = 0;
            foreach (EmuComp c in Comps) if (c.Selected && c.Size > 0) t += c.Size;
            return t;
        }
    }

    static class EmuScanner
    {
        static readonly List<EmuDef> Defs = new List<EmuDef>();

        static string[] A(params string[] x) { return x; }

        static EmuScanner()
        {
            string[] cache = A("cache", "logs", "log");
            Defs.Add(new EmuDef("Dolphin", "GameCube / Wii", A("dolphin.exe"), A(@"%APPDATA%\Dolphin Emulator", @"{DOCS}\Dolphin Emulator", @"%LOCALAPPDATA%\Dolphin Emulator"), A("Cache", "Logs")));
            Defs.Add(new EmuDef("PCSX2", "PlayStation 2", A("pcsx2-qt.exe", "pcsx2.exe", "pcsx2x64.exe", "pcsx2-qtx64.exe", "pcsx2-qtx64-avx2.exe", "pcsx2x64-avx2.exe"), A(@"{DOCS}\PCSX2", @"%APPDATA%\PCSX2"), A("cache", "logs", "covers")));
            Defs.Add(new EmuDef("RPCS3", "PlayStation 3", A("rpcs3.exe"), A(), A("cache", "log")));
            Defs.Add(new EmuDef("DuckStation", "PlayStation", A("duckstation-qt-x64-releasefast.exe", "duckstation-qt-x64-release.exe", "duckstation-nogui-x64-releasefast.exe", "duckstation-qt.exe"), A(@"{DOCS}\DuckStation", @"%APPDATA%\DuckStation"), A("cache", "covers")));
            Defs.Add(new EmuDef("PPSSPP", "PSP", A("ppssppwindows64.exe", "ppssppwindows.exe", "ppssppsdl.exe"), A(@"{DOCS}\PPSSPP", @"%USERPROFILE%\PPSSPP"), A("cache")));
            Defs.Add(new EmuDef("Cemu", "Wii U", A("cemu.exe"), A(@"%LOCALAPPDATA%\Cemu", @"%APPDATA%\Cemu"), A("shaderCache", "cache")));
            Defs.Add(new EmuDef("Ryujinx", "Nintendo Switch", A("ryujinx.exe", "ryujinx.ava.exe"), A(@"%APPDATA%\Ryujinx"), cache));
            Defs.Add(new EmuDef("Yuzu", "Nintendo Switch", A("yuzu.exe"), A(@"%APPDATA%\yuzu"), A("shader", "cache", "log")));
            Defs.Add(new EmuDef("Suyu", "Nintendo Switch", A("suyu.exe"), A(@"%APPDATA%\suyu"), A("shader", "cache", "log")));
            Defs.Add(new EmuDef("Eden", "Nintendo Switch", A("eden.exe"), A(@"%APPDATA%\eden"), A("shader", "cache", "log")));
            Defs.Add(new EmuDef("Citra", "Nintendo 3DS", A("citra-qt.exe", "citra.exe"), A(@"%APPDATA%\Citra"), A("shaders", "log")));
            Defs.Add(new EmuDef("Lime3DS", "Nintendo 3DS", A("lime3ds-gui.exe", "lime3ds.exe"), A(@"%APPDATA%\Lime3DS"), A("shaders", "log")));
            Defs.Add(new EmuDef("Azahar", "Nintendo 3DS", A("azahar.exe"), A(@"%APPDATA%\Azahar"), A("shaders", "log")));
            Defs.Add(new EmuDef("melonDS", "Nintendo DS", A("melonds.exe"), A(@"%APPDATA%\melonDS"), cache));
            Defs.Add(new EmuDef("DeSmuME", "Nintendo DS", A("desmume.exe"), A(), cache));
            Defs.Add(new EmuDef("mGBA", "Game Boy / Color / Advance", A("mgba-qt.exe", "mgba.exe", "mgba-sdl.exe"), A(@"%APPDATA%\mGBA", @"%LOCALAPPDATA%\mGBA"), cache));
            Defs.Add(new EmuDef("VisualBoyAdvance-M", "Game Boy / Advance", A("visualboyadvance-m.exe", "vbam.exe"), A(@"%APPDATA%\visualboyadvance-m"), cache));
            Defs.Add(new EmuDef("Project64", "Nintendo 64", A("project64.exe"), A(), cache));
            Defs.Add(new EmuDef("Snes9x", "Super Nintendo", A("snes9x-x64.exe", "snes9x.exe"), A(), cache));
            Defs.Add(new EmuDef("Mesen", "NES / SNES / Game Boy / PC Engine", A("mesen.exe", "mesen2.exe"), A(@"{DOCS}\Mesen2", @"{DOCS}\Mesen"), cache));
            Defs.Add(new EmuDef("FCEUX", "NES", A("fceux.exe"), A(), cache));
            Defs.Add(new EmuDef("Nestopia", "NES", A("nestopia.exe"), A(@"%APPDATA%\Nestopia"), cache));
            Defs.Add(new EmuDef("BizHawk", "Multi-system", A("emuhawk.exe"), A(), cache));
            Defs.Add(new EmuDef("RetroArch", "Multi-system (cores)", A("retroarch.exe"), A(@"%APPDATA%\RetroArch"), A("thumbnails", "logs")));
            Defs.Add(new EmuDef("Mednafen", "Multi-system", A("mednafen.exe"), A(), cache));
            Defs.Add(new EmuDef("Ares", "Multi-system", A("ares.exe"), A(@"{DOCS}\ares", @"%APPDATA%\ares"), cache));
            Defs.Add(new EmuDef("Flycast", "Dreamcast / Naomi", A("flycast.exe"), A(@"%APPDATA%\flycast", @"{DOCS}\flycast"), cache));
            Defs.Add(new EmuDef("Redream", "Dreamcast", A("redream.exe"), A(), cache));
            Defs.Add(new EmuDef("Xemu", "Original Xbox", A("xemu.exe"), A(@"%APPDATA%\xemu"), cache));
            Defs.Add(new EmuDef("Xenia", "Xbox 360", A("xenia.exe", "xenia_canary.exe"), A(), cache));
            Defs.Add(new EmuDef("Vita3K", "PlayStation Vita", A("vita3k.exe"), A(@"%APPDATA%\Vita3K"), cache));
            Defs.Add(new EmuDef("ScummVM", "Classic adventure games", A("scummvm.exe"), A(@"%APPDATA%\ScummVM"), cache));
            Defs.Add(new EmuDef("DOSBox", "Old DOS games", A("dosbox.exe", "dosbox-x.exe", "dosbox-staging.exe"), A(@"%LOCALAPPDATA%\DOSBox", @"%LOCALAPPDATA%\dosbox-staging", @"%APPDATA%\DOSBox"), cache));
        }

        public static EmuDef FindDef(string name)
        {
            foreach (EmuDef d in Defs) if (string.Equals(d.Name, name, StringComparison.OrdinalIgnoreCase)) return d;
            return null;
        }

        public static string Expand(string p)
        {
            string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            return Environment.ExpandEnvironmentVariables(p.Replace("{DOCS}", docs));
        }

        static readonly HashSet<string> SkipDirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "windows", "$recycle.bin", "system volume information", "appdata", "node_modules", ".git", "steamapps", "steamlibrary",
            "roms", "rom", "isos", "saves", "windowsapps", "recovery", "msocache", "programdata", "users"
        };

        static void Walk(string dir, int depth, int maxDepth, int minDepth, Dictionary<string, EmuDef> byExe, List<KeyValuePair<EmuDef, string>> hits)
        {
            if (depth >= minDepth)
            {
                string[] files;
                try { files = Directory.GetFiles(dir, "*.exe"); }
                catch { files = new string[0]; }
                foreach (string f in files)
                {
                    EmuDef def;
                    if (byExe.TryGetValue(Path.GetFileName(f), out def)) hits.Add(new KeyValuePair<EmuDef, string>(def, f));
                }
            }
            if (depth >= maxDepth) return;
            string[] subs;
            try { subs = Directory.GetDirectories(dir); }
            catch { return; }
            foreach (string sub in subs)
            {
                if (SkipDirs.Contains(Path.GetFileName(sub))) continue;
                Walk(sub, depth + 1, maxDepth, minDepth, byExe, hits);
            }
        }

        public static List<EmuEntry> Scan(List<string> drives)
        {
            Dictionary<string, EmuDef> byExe = new Dictionary<string, EmuDef>(StringComparer.OrdinalIgnoreCase);
            foreach (EmuDef d in Defs) foreach (string x in d.Exes) byExe[x] = d;

            List<KeyValuePair<EmuDef, string>> hits = new List<KeyValuePair<EmuDef, string>>();
            foreach (string dr in drives)
            {
                Walk(dr, 0, 1, 1, byExe, hits);
                string[] sub = { "Emulators", "Emulation", "Emu", @"Games\Emulators", "Tools", "Program Files", "Program Files (x86)", "Games", "Software", "Apps", "Retro" };
                foreach (string s in sub)
                {
                    string p = Path.Combine(dr, s);
                    if (Directory.Exists(p)) Walk(p, 0, 3, 1, byExe, hits);
                }
            }
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string[] userDirs = {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"),
                Path.Combine(home, "Downloads"), Path.Combine(home, "Desktop"), Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
            };
            foreach (string ud in userDirs) if (Directory.Exists(ud)) Walk(ud, 0, 3, 0, byExe, hits);
            foreach (string uf in Settings.EmuFolders) if (Directory.Exists(uf)) Walk(uf, 0, 4, 0, byExe, hits);

            // one entry per (emulator, program folder)
            List<EmuEntry> list = new List<EmuEntry>();
            HashSet<string> seenDirs = new HashSet<string>();
            HashSet<EmuDef> dataGiven = new HashSet<EmuDef>();
            foreach (KeyValuePair<EmuDef, string> h in hits)
            {
                string dir = Path.GetDirectoryName(h.Value);
                if (!seenDirs.Add(h.Key.Name + "|" + U.NormPath(dir))) continue;
                EmuEntry e = new EmuEntry();
                e.Def = h.Key;
                e.Exe = h.Value;
                e.ProgramDir = dir;
                EmuComp pc = new EmuComp();
                pc.Label = "Program folder (portable settings, firmware, saves)";
                pc.Folder = dir;
                pc.Exclude = h.Key.Exclude;
                e.Comps.Add(pc);
                try { using (Icon ic = Icon.ExtractAssociatedIcon(h.Value)) { if (ic != null) e.Icon = ic.ToBitmap(); } } catch { }
                list.Add(e);
            }
            // settings / saves / firmware living in AppData or Documents
            foreach (EmuDef d in Defs)
            {
                List<string> dataDirs = new List<string>();
                foreach (string raw in d.DataDirs)
                {
                    string p = Expand(raw);
                    if (Directory.Exists(p) && !dataDirs.Contains(p)) dataDirs.Add(p);
                }
                if (dataDirs.Count == 0) continue;
                EmuEntry target = null;
                foreach (EmuEntry e in list) if (e.Def == d) { target = e; break; }
                if (target == null)
                {
                    target = new EmuEntry();
                    target.Def = d;
                    list.Add(target);
                }
                if (!dataGiven.Add(d)) continue;
                foreach (string p in dataDirs)
                {
                    bool covered = false;
                    foreach (EmuEntry e in list)
                        if (e.Def == d && e.ProgramDir != "" && (U.NormPath(e.ProgramDir) == U.NormPath(p) || U.IsUnder(p, e.ProgramDir))) covered = true;
                    if (covered) continue;
                    EmuComp c = new EmuComp();
                    c.Label = "Settings, saves, firmware & keys";
                    c.Folder = p;
                    c.Exclude = d.Exclude;
                    target.Comps.Add(c);
                }
            }
            list.RemoveAll(delegate(EmuEntry x) { return x.Comps.Count == 0; });
            list.Sort(delegate(EmuEntry a, EmuEntry b) { return string.Compare(a.Def.Name, b.Def.Name, StringComparison.CurrentCultureIgnoreCase); });
            return list;
        }
    }

    // =====================================================================
    //  ROMs
    // =====================================================================
    class SysInfo
    {
        public string Id, Name, Libretro;
        public SysInfo(string id, string name, string lib) { Id = id; Name = name; Libretro = lib; }
    }

    class RomInfo
    {
        public string Path = "", FileName = "", Title = "", HeaderTitle = "", ArtTitle = "", Franchise = "Other";
        public SysInfo Sys;
        public long Size;
        public bool Checked;
        public List<string> Parts = new List<string>();     // extra files the game needs (e.g. .bin tracks for a .cue)
        public List<string> Saves = new List<string>();     // save files / save states next to the ROM
        public long TotalSize;
    }

    static class Roms
    {
        public static readonly Dictionary<string, SysInfo> Systems = new Dictionary<string, SysInfo>();
        static readonly Dictionary<string, string> ExtMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        static readonly Dictionary<string, string> Hints = new Dictionary<string, string>();
        static readonly HashSet<string> SaveExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { ".sav", ".srm", ".sa1", ".eep", ".fla", ".dsv", ".sv", ".mcr", ".mc", ".mcd", ".brm", ".nv", ".rtc", ".fs" };
        static readonly List<KeyValuePair<string, string[]>> Franchises = new List<KeyValuePair<string, string[]>>();

        static void Sys(string id, string name, string lib) { Systems[id] = new SysInfo(id, name, lib); }
        static void Ext(string sys, params string[] exts) { foreach (string e in exts) ExtMap[e] = sys; }
        static void Hint(string sys, params string[] keys) { foreach (string k in keys) Hints[k] = sys; }
        static void Fr(string name, params string[] keys) { Franchises.Add(new KeyValuePair<string, string[]>(name, keys)); }

        static Roms()
        {
            Sys("nes", "Nintendo NES", "Nintendo - Nintendo Entertainment System");
            Sys("snes", "Super Nintendo", "Nintendo - Super Nintendo Entertainment System");
            Sys("n64", "Nintendo 64", "Nintendo - Nintendo 64");
            Sys("gb", "Game Boy", "Nintendo - Game Boy");
            Sys("gbc", "Game Boy Color", "Nintendo - Game Boy Color");
            Sys("gba", "Game Boy Advance", "Nintendo - Game Boy Advance");
            Sys("nds", "Nintendo DS", "Nintendo - Nintendo DS");
            Sys("3ds", "Nintendo 3DS", "Nintendo - Nintendo 3DS");
            Sys("gc", "GameCube", "Nintendo - GameCube");
            Sys("wii", "Wii", "Nintendo - Wii");
            Sys("wiiu", "Wii U", "Nintendo - Wii U");
            Sys("switch", "Nintendo Switch", "Nintendo - Nintendo Switch");
            Sys("genesis", "Sega Genesis - Mega Drive", "Sega - Mega Drive - Genesis");
            Sys("sms", "Sega Master System", "Sega - Master System - Mark III");
            Sys("gg", "Sega Game Gear", "Sega - Game Gear");
            Sys("saturn", "Sega Saturn", "Sega - Saturn");
            Sys("dc", "Sega Dreamcast", "Sega - Dreamcast");
            Sys("ps1", "PlayStation", "Sony - PlayStation");
            Sys("ps2", "PlayStation 2", "Sony - PlayStation 2");
            Sys("psp", "PlayStation Portable", "Sony - PlayStation Portable");
            Sys("pce", "PC Engine - TurboGrafx", "NEC - PC Engine - TurboGrafx 16");
            Sys("a2600", "Atari 2600", "Atari - 2600");
            Sys("disc", "Disc images (system unknown)", "");

            Ext("nes", ".nes", ".unf", ".unif"); Ext("snes", ".sfc", ".smc", ".fig", ".swc");
            Ext("n64", ".z64", ".n64", ".v64"); Ext("gb", ".gb"); Ext("gbc", ".gbc"); Ext("gba", ".gba");
            Ext("nds", ".nds", ".dsi"); Ext("3ds", ".3ds", ".cia", ".cxi"); Ext("gc", ".gcm");
            Ext("wii", ".wbfs", ".wad", ".rvz"); Ext("wiiu", ".wux", ".wua"); Ext("switch", ".nsp", ".xci", ".nsz", ".xcz");
            Ext("genesis", ".md", ".gen", ".smd"); Ext("sms", ".sms"); Ext("gg", ".gg"); Ext("pce", ".pce");
            Ext("a2600", ".a26"); Ext("psp", ".cso", ".pbp");

            Hint("nes", "nes", "famicom", "nintendoentertainmentsystem"); Hint("snes", "snes", "sfc", "superfamicom", "supernintendo");
            Hint("n64", "n64", "nintendo64"); Hint("gb", "gb", "gameboy"); Hint("gbc", "gbc", "gameboycolor");
            Hint("gba", "gba", "gameboyadvance"); Hint("nds", "nds", "ds", "nintendods"); Hint("3ds", "3ds", "nintendo3ds");
            Hint("gc", "gc", "gamecube", "ngc"); Hint("wii", "wii"); Hint("wiiu", "wiiu"); Hint("switch", "switch", "nintendoswitch");
            Hint("genesis", "genesis", "megadrive", "md", "segagenesis"); Hint("sms", "sms", "mastersystem", "segamastersystem");
            Hint("gg", "gg", "gamegear"); Hint("saturn", "saturn", "segasaturn"); Hint("dc", "dc", "dreamcast", "segadreamcast");
            Hint("ps1", "psx", "ps1", "playstation", "playstation1"); Hint("ps2", "ps2", "playstation2");
            Hint("psp", "psp", "playstationportable"); Hint("pce", "pce", "pcengine", "turbografx16", "tg16"); Hint("a2600", "atari2600", "a2600");

            Fr("Pokemon", "pokemon", "pokémon", "pokmon", "pocketmonster", "pokepark", "pokmn");
            Fr("Zelda", "zelda", "linksawakening", "ocarinaoftime", "majorasmask", "windwaker", "twilightprincess", "minishcap", "alinktothepast", "oracleofseasons", "oracleofages", "skywardsword", "phantomhourglass", "spirittracks", "breathofthewild", "tearsofthekingdom");
            Fr("Smash Bros", "smashbros", "supersmash", "smashbrawl");
            Fr("Mario", "mario", "luigi", "wario", "yoshi");
            Fr("Donkey Kong", "donkeykong");
            Fr("Metroid", "metroid"); Fr("Kirby", "kirby"); Fr("Fire Emblem", "fireemblem"); Fr("Animal Crossing", "animalcrossing");
            Fr("Star Fox", "starfox"); Fr("F-Zero", "fzero"); Fr("Xenoblade", "xenoblade"); Fr("Splatoon", "splatoon"); Fr("Pikmin", "pikmin");
            Fr("Sonic", "sonic"); Fr("Final Fantasy", "finalfantasy"); Fr("Dragon Quest", "dragonquest", "dragonwarrior");
            Fr("Mega Man", "megaman", "rockman"); Fr("Castlevania", "castlevania", "akumajo"); Fr("Resident Evil", "residentevil", "biohazard");
            Fr("Metal Gear", "metalgear"); Fr("Street Fighter", "streetfighter"); Fr("Mortal Kombat", "mortalkombat"); Fr("Tekken", "tekken");
            Fr("Crash Bandicoot", "crashbandicoot", "crashteamracing", "crashbash"); Fr("Spyro", "spyro"); Fr("Kingdom Hearts", "kingdomhearts");
            Fr("Persona", "persona"); Fr("Pac-Man", "pacman"); Fr("Tetris", "tetris"); Fr("Grand Theft Auto", "grandtheftauto");
            Fr("God of War", "godofwar"); Fr("Tony Hawk", "tonyhawk"); Fr("Gran Turismo", "granturismo"); Fr("Silent Hill", "silenthill");
            Fr("Ratchet & Clank", "ratchet"); Fr("Earthbound / Mother", "earthbound", "mother3"); Fr("Harvest Moon", "harvestmoon");
            Fr("Contra", "contra"); Fr("Mario Kart", "mariokart");
        }

        public static string FranchiseOf(string a, string b)
        {
            string n = U.Norm(a + " " + b);
            // Mario Kart is checked before generic Mario only for grouping clarity
            if (n.Contains("mariokart")) return "Mario";
            foreach (KeyValuePair<string, string[]> f in Franchises)
                foreach (string k in f.Value)
                    if (n.Contains(k)) return f.Key == "Mario Kart" ? "Mario" : f.Key;
            return "Other";
        }

        static string HintSystem(string path)
        {
            string[] segs = path.Split('\\');
            for (int i = segs.Length - 2; i >= 0; i--)
            {
                string key = U.Norm(segs[i]);
                string id;
                if (key.Length > 0 && Hints.TryGetValue(key, out id)) return id;
            }
            return "";
        }

        static string Clean(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder();
            foreach (char c in s) if (c >= 32 && c < 127) sb.Append(c);
            return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        }

        static byte[] ReadAt(FileStream fs, long off, int n)
        {
            if (off + n > fs.Length) return null;
            byte[] b = new byte[n];
            fs.Seek(off, SeekOrigin.Begin);
            int got = 0;
            while (got < n)
            {
                int r = fs.Read(b, got, n - got);
                if (r <= 0) return null;
                got += r;
            }
            return b;
        }

        static string Ascii(byte[] b, int off, int n)
        {
            if (b == null) return "";
            StringBuilder sb = new StringBuilder();
            for (int i = off; i < off + n && i < b.Length; i++) sb.Append(b[i] >= 32 && b[i] < 127 ? (char)b[i] : ' ');
            return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        }

        // Reads the game title stored inside the ROM itself (so oddly named files are still recognised).
        static string HeaderTitle(string sys, string path, long size)
        {
            try
            {
                using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    switch (sys)
                    {
                        case "gba": return Ascii(ReadAt(fs, 0xA0, 12), 0, 12);
                        case "gb":
                        case "gbc": return Ascii(ReadAt(fs, 0x134, 15), 0, 15);
                        case "nds": return Ascii(ReadAt(fs, 0, 12), 0, 12);
                        case "n64":
                            {
                                byte[] b = ReadAt(fs, 0, 0x40);
                                if (b == null) return "";
                                if (b[0] == 0x37) { for (int i = 0; i + 1 < b.Length; i += 2) { byte t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; } }
                                else if (b[0] == 0x40) { for (int i = 0; i + 3 < b.Length; i += 4) { Array.Reverse(b, i, 4); } }
                                else if (b[0] != 0x80) return "";
                                return Ascii(b, 0x20, 20);
                            }
                        case "snes":
                            {
                                long[] cands = { 0x7FC0, 0xFFC0, 0x7FC0 + 512, 0xFFC0 + 512 };
                                foreach (long c in cands)
                                {
                                    byte[] b = ReadAt(fs, c, 32);
                                    if (b == null) continue;
                                    int comp = b[0x1C] | (b[0x1D] << 8), sum = b[0x1E] | (b[0x1F] << 8);
                                    if ((comp ^ sum) == 0xFFFF) return Ascii(b, 0, 21);
                                }
                                return "";
                            }
                        case "genesis":
                            {
                                byte[] hd = ReadAt(fs, 0x100, 0x80);
                                if (hd == null || Ascii(hd, 0, 4) != "SEGA" && Ascii(hd, 0, 5) != "SEGA ") return "";
                                byte[] t = ReadAt(fs, 0x150, 48);
                                return Ascii(t, 0, 48);
                            }
                        case "gc":
                        case "wii":
                            {
                                byte[] b = ReadAt(fs, 0, 0x60);
                                return b == null ? "" : Ascii(b, 0x20, 64);
                            }
                    }
                }
            }
            catch { }
            return "";
        }

        static string IsoSystem(string path)
        {
            try
            {
                using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    byte[] b = ReadAt(fs, 0, 0x20);
                    if (b == null) return "";
                    if (b[0x18] == 0x5D && b[0x19] == 0x1C && b[0x1A] == 0x9E && b[0x1B] == 0xA3) return "wii";
                    if (b[0x1C] == 0xC2 && b[0x1D] == 0x33 && b[0x1E] == 0x9F && b[0x1F] == 0x3D) return "gc";
                }
            }
            catch { }
            return "";
        }

        static string ZipSystem(string path)
        {
            try
            {
                using (System.IO.Compression.ZipArchive z = System.IO.Compression.ZipFile.OpenRead(path))
                {
                    foreach (System.IO.Compression.ZipArchiveEntry en in z.Entries)
                    {
                        string id;
                        if (ExtMap.TryGetValue(Path.GetExtension(en.Name), out id)) return id;
                    }
                }
            }
            catch { }
            return "";
        }

        static string StripTags(string name)
        {
            string t = Regex.Replace(name, @"\s*[\(\[][^\)\]]*[\)\]]", "");
            t = t.Replace('_', ' ').Trim();
            return t.Length == 0 ? name : t;
        }

        public static List<string> AutoRoots(List<string> drives)
        {
            List<string> roots = new List<string>();
            string[] names = { "ROMs", "Roms", "roms", @"Emulation\roms", @"Emulation\ROMs", @"Emulation\Roms", @"Games\ROMs", @"Games\Roms", @"Emulators\ROMs", @"Emulators\Roms", "Retro", "Retro Games" };
            foreach (string dr in drives)
                foreach (string n in names)
                {
                    string p = Path.Combine(dr, n);
                    if (Directory.Exists(p) && !roots.Contains(p)) roots.Add(p);
                }
            string docRoms = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "ROMs");
            if (Directory.Exists(docRoms)) roots.Add(docRoms);
            foreach (string r in Settings.RomFolders) if (Directory.Exists(r)) roots.Add(r);
            return roots;
        }

        public static List<RomInfo> Scan(List<string> drives)
        {
            List<RomInfo> list = new List<RomInfo>();
            HashSet<string> seen = new HashSet<string>();
            foreach (string root in AutoRoots(drives)) ScanDir(root, 0, list, seen);
            list.Sort(delegate(RomInfo a, RomInfo b)
            {
                int c = string.Compare(a.Sys.Name, b.Sys.Name, StringComparison.CurrentCultureIgnoreCase);
                return c != 0 ? c : string.Compare(a.Title, b.Title, StringComparison.CurrentCultureIgnoreCase);
            });
            return list;
        }

        static void ScanDir(string dir, int depth, List<RomInfo> list, HashSet<string> seen)
        {
            string[] files;
            try { files = Directory.GetFiles(dir); }
            catch { files = new string[0]; }
            HashSet<string> cueBases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string f in files) if (Path.GetExtension(f).Equals(".cue", StringComparison.OrdinalIgnoreCase)) cueBases.Add(Path.GetFileNameWithoutExtension(f));

            foreach (string f in files)
            {
                string ext = Path.GetExtension(f).ToLowerInvariant();
                string sysId = "";
                if (ExtMap.TryGetValue(ext, out sysId)) { }
                else
                {
                    sysId = "";
                    if (ext == ".iso" || ext == ".gcm") sysId = IsoSystem(f);
                    if (sysId == "" && (ext == ".iso" || ext == ".cue" || ext == ".chd" || ext == ".img" || ext == ".mdf" || ext == ".ecm" || ext == ".zip" || ext == ".7z" || ext == ".rar" || ext == ".bin" || ext == ".rvz"))
                    {
                        if (ext == ".bin" && cueBases.Contains(Path.GetFileNameWithoutExtension(f))) continue;
                        if (ext == ".zip") sysId = ZipSystem(f);
                        if (sysId == "") sysId = HintSystem(f);
                        if (sysId == "" && (ext == ".iso" || ext == ".cue" || ext == ".chd" || ext == ".img" || ext == ".mdf")) sysId = "disc";
                    }
                    if (sysId == "") continue;
                }
                if (!seen.Add(U.NormPath(f))) continue;
                SysInfo si;
                if (!Systems.TryGetValue(sysId, out si)) continue;

                FileInfo fi;
                try { fi = new FileInfo(f); } catch { continue; }
                if (fi.Length < 8 * 1024) continue;
                RomInfo r = new RomInfo();
                r.Path = f;
                r.FileName = fi.Name;
                r.Size = fi.Length;
                r.Sys = si;
                string baseName = Path.GetFileNameWithoutExtension(f);
                r.ArtTitle = baseName;
                r.Title = StripTags(baseName);
                r.HeaderTitle = HeaderTitle(sysId, f, fi.Length);
                r.Franchise = FranchiseOf(r.Title, r.HeaderTitle);
                r.TotalSize = r.Size;

                string prefix = baseName + ".";
                foreach (string o in files)
                {
                    if (o == f) continue;
                    string on = Path.GetFileName(o);
                    if (!on.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) continue;
                    string oe = Path.GetExtension(o);
                    if (SaveExt.Contains(oe) || oe.StartsWith(".ss", StringComparison.OrdinalIgnoreCase) || oe.StartsWith(".state", StringComparison.OrdinalIgnoreCase))
                    {
                        r.Saves.Add(o);
                        try { r.TotalSize += new FileInfo(o).Length; } catch { }
                    }
                }
                if (ext == ".cue")
                {
                    try
                    {
                        foreach (Match m in Regex.Matches(File.ReadAllText(f), "FILE\\s+\"([^\"]+)\""))
                        {
                            string part = Path.Combine(dir, m.Groups[1].Value);
                            if (File.Exists(part) && !r.Parts.Contains(part))
                            {
                                r.Parts.Add(part);
                                seen.Add(U.NormPath(part));
                                r.TotalSize += new FileInfo(part).Length;
                            }
                        }
                    }
                    catch { }
                }
                list.Add(r);
            }

            if (depth >= 8) return;
            string[] subs;
            try { subs = Directory.GetDirectories(dir); }
            catch { return; }
            foreach (string s in subs) ScanDir(s, depth + 1, list, seen);
        }
    }
}
