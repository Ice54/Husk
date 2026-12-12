// Backup + restore engine (runs on a worker thread). Part of MainForm.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace Husk
{
    partial class MainForm
    {
        const string ReadMe =
            "HUSK BACKUP\r\n" +
            "================\r\n\r\n" +
            "This folder was made by Husk. Everything in here is plain files - you can browse it with Explorer.\r\n\r\n" +
            "  PC Games\\<Launcher>\\<Game>\\   game\\ = the installed game, saves\\ = save data, launcher\\ = launcher manifest\r\n" +
            "  Emulators\\<Emulator>\\          program\\ = the emulator itself, data1\\... = its settings, saves, firmware, keys\r\n" +
            "  ROMs\\<Console>\\<Franchise>\\   your game files sorted by console and series (Mario, Zelda, Pokemon...), plus _catalog.txt\r\n" +
            "  Clips\\<Game>\\files\\           NVIDIA instant replays / ShadowPlay clips and screenshots\r\n\r\n" +
            "Each sub-folder has _about.txt (what it is), manifest.json (used by Restore), and a compressed per-file size inventory for Verify.\r\n" +
            "To get everything back: open Husk > Restore. The emulators come back with their settings, so no re-setup is needed.\r\n";

        static void WriteText(string path, string text)
        {
            try { File.WriteAllText(path, text, new UTF8Encoding(false)); } catch { }
        }

        void WriteManifest(string root, Dictionary<string, object> man, string kind, string provider, string name, bool good)
        {
            man["tool"] = "Husk";
            man["version"] = 2;
            man["kind"] = kind;
            man["provider"] = provider;
            man["name"] = name;
            man["date"] = DateTime.Now.ToString("yyyy-MM-dd HH:mm");
            man["machine"] = Environment.MachineName;
            man["complete"] = good;
            int indexedFiles, partialFiles;
            long indexedBytes;
            bool indexComplete;
            runner.StatusBase = "Indexing files for verification: " + name;
            runner.Report("");
            bool indexWritten = BackupIntegrity.Build(root, out indexedFiles, out indexedBytes, out partialFiles, out indexComplete);
            if (!indexWritten) Log("  Could not write the verification inventory for " + name + ".");
            else if (!indexComplete) Log("  Verification inventory is incomplete for " + name + ".");
            man["integrityVersion"] = 1;
            man["integrityFile"] = "_integrity.jsonl.gz";
            man["integrityFileCount"] = indexedFiles;
            man["integrityBytes"] = indexedBytes;
            man["integrityPartialFiles"] = partialFiles;
            man["integrityComplete"] = indexWritten && indexComplete;
            File.WriteAllText(Path.Combine(root, "manifest.json"), U.ToJson(man), new UTF8Encoding(false));
        }

        static Dictionary<string, object> LoadMan(string root)
        {
            string mf = Path.Combine(root, "manifest.json");
            if (File.Exists(mf)) { try { Dictionary<string, object> d = U.ReadJson(mf); if (d != null) return d; } catch { } }
            return new Dictionary<string, object>();
        }

        static bool RcOk(int rc) { return rc >= 0 && rc < 8; }

        // ------------------------------------------------------------------ backup
        void RunBackup(Selection sel, bool doGames, bool doSaves, string vault)
        {
            Log("=== Backup started -> " + vault + " ===");
            Directory.CreateDirectory(vault);
            WriteText(Path.Combine(vault, "_READ ME FIRST.txt"), ReadMe);

            long total = 0;
            foreach (GameEntry g in sel.Games)
            {
                if (doGames && g.Size > 0) total += g.Size;
                if (doSaves) foreach (SaveItem s in g.Saves) if (s.Selected && s.Size > 0) total += s.Size;
            }
            foreach (EmuEntry e in sel.Emus) total += e.SelectedSize();
            foreach (RomInfo r in sel.Roms) total += r.TotalSize;
            foreach (ClipGroup c in sel.Clips) total += c.Size;
            runner.Total = total;
            runner.Done = 0;

            string droot = Path.GetPathRoot(vault);
            int ok = 0, bad = 0, i = 0, count = sel.Games.Count + sel.Emus.Count + sel.Clips.Count + (sel.Roms.Count > 0 ? 1 : 0);
            List<string> problems = new List<string>();

            foreach (GameEntry g in sel.Games)
            {
                if (runner.Cancelled) break;
                i++;
                if (!Directory.Exists(droot)) { Log("Destination drive " + droot + " was disconnected - stopping."); break; }
                SetStatus("[" + i + "/" + count + "] " + g.Name);
                Log("[" + i + "/" + count + "] " + g.Provider + ": " + g.Name);
                bool good;
                try { good = BackupOne(vault, g, doGames, doSaves); }
                catch (Exception ex) { Log("  ERROR: " + ex.Message); good = false; }
                if (good) ok++; else { bad++; problems.Add(g.Name); }
            }

            Dictionary<string, int> emuNames = new Dictionary<string, int>();
            foreach (EmuEntry em in sel.Emus)
            {
                if (runner.Cancelled) break;
                i++;
                if (!Directory.Exists(droot)) { Log("Destination drive " + droot + " was disconnected - stopping."); break; }
                SetStatus("[" + i + "/" + count + "] " + em.DisplayName);
                Log("[" + i + "/" + count + "] Emulator: " + em.DisplayName);
                int n;
                emuNames.TryGetValue(em.DisplayName, out n);
                emuNames[em.DisplayName] = n + 1;
                bool good;
                try { good = BackupEmulator(vault, em, n); }
                catch (Exception ex) { Log("  ERROR: " + ex.Message); good = false; }
                if (good) ok++; else { bad++; problems.Add(em.DisplayName); }
            }

            if (sel.Roms.Count > 0 && !runner.Cancelled && Directory.Exists(droot))
            {
                i++;
                SetStatus("[" + i + "/" + count + "] ROMs");
                Log("[" + i + "/" + count + "] " + sel.Roms.Count + " ROM(s)");
                bool good;
                try { good = BackupRoms(vault, sel.Roms); }
                catch (Exception ex) { Log("  ERROR: " + ex.Message); good = false; }
                if (good) ok++; else { bad++; problems.Add("ROMs"); }
            }

            foreach (ClipGroup c in sel.Clips)
            {
                if (runner.Cancelled) break;
                i++;
                if (!Directory.Exists(droot)) { Log("Destination drive " + droot + " was disconnected - stopping."); break; }
                SetStatus("[" + i + "/" + count + "] Clips: " + c.Name);
                Log("[" + i + "/" + count + "] Clips: " + c.Name);
                bool good;
                try { good = BackupClips(vault, c); }
                catch (Exception ex) { Log("  ERROR: " + ex.Message); good = false; }
                if (good) ok++; else { bad++; problems.Add("Clips: " + c.Name); }
            }

            bool cancelled = runner.Cancelled;
            Log("=== Backup " + (cancelled ? "cancelled" : "finished") + ": " + ok + " OK, " + bad + " with problems ===");
            if (!cancelled && ok > 0)
            {
                Settings.LastBackup = DateTime.Now.ToString("yyyy-MM-dd HH:mm", System.Globalization.CultureInfo.InvariantCulture);
                Settings.LastInfo = ok + " items";
                Settings.Save();
            }
            string msg = ok + " item(s) backed up" + (bad > 0 ? ", " + bad + " with problems (see log): " + string.Join(", ", problems.ToArray()) : "") +
                ".\r\n\r\nLocation: " + vault + "\r\n\r\nOpen the backup folder?";
            UI(delegate
            {
                if (cancelled) return;
                Ask("Backup complete", msg, "Open folder", "Close", delegate(bool open)
                {
                    if (open) OpenFolder(vault);
                });
            });
        }

        bool BackupOne(string vault, GameEntry g, bool doGames, bool doSaves)
        {
            string root = Path.Combine(Path.Combine(vault, "PC Games"), Path.Combine(U.SafeName(g.Provider), U.SafeName(g.Name)));
            Dictionary<string, object> man = LoadMan(root);
            if (g.Id != "" && U.Str(man, "id") != "" && U.Str(man, "id") != g.Id)
            {
                root = root + " (" + U.SafeName(g.Id) + ")";
                man = LoadMan(root);
            }
            Directory.CreateDirectory(root);
            bool good = true;

            if (doGames)
            {
                if (!Directory.Exists(g.InstallPath))
                {
                    Log("  Install folder missing: " + g.InstallPath);
                    good = false;
                }
                else
                {
                    Log("  Copying game files (" + U.Size(g.Size) + ")...");
                    int rc = runner.Robocopy(g.InstallPath, Path.Combine(root, "game"));
                    if (!RcOk(rc)) good = false; else man["hasGame"] = true;
                }
                if (!string.IsNullOrEmpty(g.LauncherFile) && File.Exists(g.LauncherFile))
                {
                    string ld = Path.Combine(root, "launcher");
                    Directory.CreateDirectory(ld);
                    File.Copy(g.LauncherFile, Path.Combine(ld, Path.GetFileName(g.LauncherFile)), true);
                    man["launcherFile"] = Path.GetFileName(g.LauncherFile);
                }
                man["gameSize"] = g.Size < 0 ? 0 : g.Size;
            }

            if (doSaves)
            {
                List<object> saves = new List<object>();
                int idx = 0;
                foreach (SaveItem s in g.Saves)
                {
                    if (!s.Selected || !Directory.Exists(s.Folder)) continue;
                    if (runner.Cancelled) { good = false; break; }
                    idx++;
                    string sub = "saves\\" + idx;
                    Log("  Copying saves: " + s.Folder);
                    int rc2 = runner.Robocopy(s.Folder, Path.Combine(root, sub));
                    if (!RcOk(rc2)) { good = false; continue; }
                    Dictionary<string, object> se = new Dictionary<string, object>();
                    se["stored"] = U.Tokenize(s.Folder);
                    se["dir"] = sub;
                    se["size"] = s.Size < 0 ? 0 : s.Size;
                    se["label"] = s.Source;
                    saves.Add(se);
                }
                man["saves"] = saves;
            }

            man["id"] = g.Id;
            man["installPath"] = g.InstallPath;
            man["installFolder"] = g.InstallFolder;
            man["steamAppsDir"] = g.SteamAppsDir;
            man["steamRoot"] = Scanner.GetSteamRoot() ?? "";
            WriteManifest(root, man, "pcgame", g.Provider, g.Name, good);
            WriteText(Path.Combine(root, "_about.txt"),
                g.Name + " (" + g.Provider + ")\r\nBacked up " + DateTime.Now.ToString("yyyy-MM-dd HH:mm") + " from " + Environment.MachineName + "\r\n\r\n" +
                "game\\      installed game files (originally " + g.InstallPath + ")\r\n" +
                "saves\\     save data folders (numbered; manifest.json says where each one goes)\r\n" +
                "launcher\\  launcher manifest so the launcher recognises the restored game\r\n");
            Log(good ? "  OK" : "  Finished with problems");
            return good;
        }

        bool BackupEmulator(string vault, EmuEntry em, int dupIndex)
        {
            string name = U.SafeName(em.DisplayName) + (dupIndex > 0 ? " (" + (dupIndex + 1) + ")" : "");
            string root = Path.Combine(Path.Combine(vault, "Emulators"), name);
            Directory.CreateDirectory(root);
            Dictionary<string, object> man = new Dictionary<string, object>();
            List<object> saves = new List<object>();
            bool good = true;
            int idx = 0;
            StringBuilder about = new StringBuilder();
            about.Append(em.DisplayName + " (" + em.Def.Systems + ")\r\nBacked up " + DateTime.Now.ToString("yyyy-MM-dd HH:mm") + "\r\n\r\n");
            foreach (EmuComp c in em.Comps)
            {
                if (!c.Selected || !Directory.Exists(c.Folder)) continue;
                if (runner.Cancelled) { good = false; break; }
                bool isProgram = c.Label.StartsWith("Program", StringComparison.Ordinal);
                string sub = isProgram ? "program" : "data" + (++idx);
                Log("  Copying " + (isProgram ? "program folder" : "settings/saves") + ": " + c.Folder);
                string extra = "";
                foreach (string x in c.Exclude) extra += " /XD \"" + x + "\"";
                int rc = runner.Robocopy(c.Folder, Path.Combine(root, sub), true, extra.Trim());
                if (!RcOk(rc)) { good = false; continue; }
                Dictionary<string, object> se = new Dictionary<string, object>();
                se["stored"] = U.Tokenize(c.Folder);
                se["dir"] = sub;
                se["size"] = c.Size < 0 ? 0 : c.Size;
                se["label"] = c.Label;
                saves.Add(se);
                about.Append(sub + "\\   " + c.Label + "  (from " + c.Folder + ")\r\n");
            }
            man["saves"] = saves;
            man["installPath"] = em.ProgramDir;
            man["launcherFile"] = string.IsNullOrEmpty(em.Exe) ? "" : Path.GetFileName(em.Exe);
            WriteManifest(root, man, "emulator", "Emulators", em.DisplayName, good);
            WriteText(Path.Combine(root, "_about.txt"), about.ToString());
            Log(good ? "  OK" : "  Finished with problems");
            return good;
        }

        bool BackupRoms(string vault, List<RomInfo> roms)
        {
            bool allGood = true;
            Dictionary<string, List<RomInfo>> bySys = new Dictionary<string, List<RomInfo>>();
            foreach (RomInfo r in roms)
            {
                string sn = r.Sys == null ? "Other" : r.Sys.Name;
                List<RomInfo> l;
                if (!bySys.TryGetValue(sn, out l)) { l = new List<RomInfo>(); bySys[sn] = l; }
                l.Add(r);
            }
            foreach (KeyValuePair<string, List<RomInfo>> kv in bySys)
            {
                if (runner.Cancelled) return false;
                string root = Path.Combine(Path.Combine(vault, "ROMs"), U.SafeName(kv.Key));
                Directory.CreateDirectory(root);
                Dictionary<string, object> man = LoadMan(root);
                // keep files from earlier backups of this console
                Dictionary<string, Dictionary<string, object>> files = new Dictionary<string, Dictionary<string, object>>(StringComparer.OrdinalIgnoreCase);
                object eo;
                if (man.TryGetValue("files", out eo) && eo is System.Collections.IEnumerable && !(eo is string))
                    foreach (object o in (System.Collections.IEnumerable)eo)
                    {
                        Dictionary<string, object> fd = o as Dictionary<string, object>;
                        if (fd != null) files[U.Str(fd, "file")] = fd;
                    }
                Log("  " + kv.Key + ": " + kv.Value.Count + " game(s)");
                foreach (RomInfo r in kv.Value)
                {
                    if (runner.Cancelled) return false;
                    string fr = U.SafeName(r.Franchise);
                    string sub = fr;
                    bool multi = r.Parts.Count > 0;
                    if (multi) sub = Path.Combine(fr, U.SafeName(r.Title));
                    List<string[]> items = new List<string[]>();   // src, isSave
                    items.Add(new string[] { r.Path, "0" });
                    foreach (string p in r.Parts) items.Add(new string[] { p, "0" });
                    foreach (string p in r.Saves) items.Add(new string[] { p, "1" });
                    foreach (string[] it in items)
                    {
                        if (!File.Exists(it[0])) continue;
                        string rel = Path.Combine(sub, Path.GetFileName(it[0]));
                        if (!runner.CopyFile(it[0], Path.Combine(root, rel))) { allGood = false; continue; }
                        Dictionary<string, object> fd = new Dictionary<string, object>();
                        fd["file"] = rel;
                        fd["original"] = U.Tokenize(it[0]);
                        fd["title"] = r.Title;
                        fd["franchise"] = r.Franchise;
                        fd["system"] = kv.Key;
                        fd["size"] = new FileInfo(it[0]).Length;
                        fd["isSave"] = it[1] == "1";
                        files[rel] = fd;
                    }
                }
                List<object> fl = new List<object>();
                foreach (Dictionary<string, object> d in files.Values) fl.Add(d);
                man["files"] = fl;
                WriteManifest(root, man, "roms", "ROMs", kv.Key, allGood);

                StringBuilder cat = new StringBuilder();
                cat.Append(kv.Key + " - catalogue\r\nBacked up " + DateTime.Now.ToString("yyyy-MM-dd HH:mm") + "\r\n\r\n");
                List<string> lines = new List<string>();
                foreach (Dictionary<string, object> d in files.Values)
                    if (!U.Bool(d, "isSave"))
                        lines.Add(U.Str(d, "franchise") + "  |  " + U.Str(d, "title") + "  |  " + U.Str(d, "file") + "  |  " + U.Size(U.Long(d, "size")));
                lines.Sort(StringComparer.CurrentCultureIgnoreCase);
                foreach (string l in lines) cat.Append(l + "\r\n");
                WriteText(Path.Combine(root, "_catalog.txt"), cat.ToString());
                WriteText(Path.Combine(root, "_about.txt"),
                    kv.Key + " games, sorted by series (Mario, Zelda, Pokemon...). Save files / save states that sat next to the games are included.\r\n" +
                    "_catalog.txt lists everything. manifest.json remembers where each file came from.\r\n");
            }
            Log(allGood ? "  OK" : "  Finished with problems");
            return allGood;
        }

        bool BackupClips(string vault, ClipGroup c)
        {
            string root = Path.Combine(Path.Combine(vault, "Clips"), U.SafeName(c.Name));
            Directory.CreateDirectory(root);
            string filesDir = Path.Combine(root, "files");
            bool good = true;
            long size = 0;
            List<ClipFile> files = ClipScanner.LoadFiles(c);
            HashSet<string> copied = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            int copiedCount = 0;
            foreach (ClipFile f in files)
            {
                List<string> sources = new List<string>();
                sources.Add(f.Path);
                sources.AddRange(f.AudioTracks);
                foreach (string source in sources)
                {
                    if (runner.Cancelled) return false;
                    if (!copied.Add(U.NormPath(source))) continue;
                    string leaf = Path.GetFileName(source);
                    string rel = U.IsUnder(source, c.Folder) ? source.Substring(c.Folder.TrimEnd('\\').Length).TrimStart('\\') : leaf;
                    if (!runner.CopyFile(source, Path.Combine(filesDir, rel))) good = false;
                    else
                    {
                        try { size += new FileInfo(source).Length; } catch { }
                        copiedCount++;
                    }
                }
            }
            Dictionary<string, object> man = new Dictionary<string, object>();
            List<object> saves = new List<object>();
            Dictionary<string, object> se = new Dictionary<string, object>();
            se["stored"] = U.Tokenize(c.Folder);
            se["dir"] = "files";
            se["size"] = size;
            se["label"] = "Clips and screenshots";
            saves.Add(se);
            man["saves"] = saves;
            WriteManifest(root, man, "clips", "Clips", c.Name, good);
            WriteText(Path.Combine(root, "_about.txt"),
                "Instant replays / clips and screenshots for " + c.Name + " (" + copiedCount + " files, including separate audio tracks).\r\nOriginal folder: " + c.Folder + "\r\n");
            Log(good ? "  OK" : "  Finished with problems");
            return good;
        }

        // ------------------------------------------------------------------ restore
        void RunRestore(List<BackupEntry> sel, bool doGames, bool doOther, bool custom, string customDir, bool safety)
        {
            Log("=== Restore started ===");
            string curSteam = Scanner.GetSteamRoot();
            string safetyRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                "Husk Restore Safety", DateTime.Now.ToString("yyyy-MM-dd_HHmmss"));
            long total = 0;
            foreach (BackupEntry e in sel)
            {
                if (doGames && e.HasGame) total += e.GameSize;
                foreach (BackupSave s in e.Saves) total += s.Size;
                foreach (RomFileRec r in e.Roms) total += r.Size;
            }
            runner.Total = total;
            runner.Done = 0;
            HashSet<string> notes = new HashSet<string>();
            int ok = 0, bad = 0, i = 0;
            foreach (BackupEntry e in sel)
            {
                if (runner.Cancelled) break;
                i++;
                SetStatus("[" + i + "/" + sel.Count + "] " + e.Name);
                Log("[" + i + "/" + sel.Count + "] " + e.Provider + ": " + e.Name);
                bool good = true;
                try
                {
                    if (e.Kind == "emulator") good = RestoreEmulator(e, doGames, doOther, custom, customDir, safety, safetyRoot);
                    else if (e.Kind == "roms") good = RestoreRoms(e, doGames, doOther, custom, customDir);
                    else if (e.Kind == "clips") good = RestoreSaves(e, false, safetyRoot, curSteam);
                    else
                    {
                        if (doGames && e.HasGame) good = RestoreGame(e, custom, customDir, notes) && good;
                        if (doOther && e.Saves.Count > 0) good = RestoreSaves(e, safety, safetyRoot, curSteam) && good;
                    }
                }
                catch (Exception ex) { Log("  ERROR: " + ex.Message); good = false; }
                if (good) ok++; else bad++;
            }
            bool cancelled = runner.Cancelled;
            Log("=== Restore " + (cancelled ? "cancelled" : "finished") + ": " + ok + " OK, " + bad + " with problems ===");

            StringBuilder msg = new StringBuilder();
            msg.Append(ok + " item(s) restored" + (bad > 0 ? ", " + bad + " with problems (see log)" : "") + ".\r\n");
            if (notes.Contains("steam")) msg.Append("\r\nSteam: restart Steam completely so it picks up the games.");
            foreach (string n in notes)
                if (n.StartsWith("steamlib:", StringComparison.Ordinal))
                    msg.Append("\r\nSteam: if " + n.Substring(9) + " isn't a library yet, add its folder in Steam > Settings > Storage.");
            if (notes.Contains("epic")) msg.Append("\r\nEpic: close and reopen the Epic Games Launcher; if a game shows as not installed, use Install and point it at the restored folder so it verifies the files.");
            if (notes.Contains("other")) msg.Append("\r\nGOG / Ubisoft / EA / others: files are back, but the launcher may need you to 'locate' or 'scan for' the game once.");
            if (notes.Contains("emu")) msg.Append("\r\nEmulators: settings, saves and firmware were put back, so they should open already set up.");
            if (safety) msg.Append("\r\n\r\nExisting saves that were replaced were copied to Documents\\Husk Restore Safety first.");
            UI(delegate
            {
                if (!cancelled) Tell("Restore complete", msg.ToString());
            });
        }

        bool RestoreGame(BackupEntry e, bool custom, string customDir, HashSet<string> notes)
        {
            string src = Path.Combine(e.Dir, "game");
            if (!Directory.Exists(src)) { Log("  This backup has no game files."); return false; }
            string folder = string.IsNullOrEmpty(e.InstallFolder) ? U.SafeName(e.Name) : e.InstallFolder;
            string target;
            string steamApps = null;
            if (!custom)
            {
                target = e.InstallPath;
                steamApps = e.SteamAppsDir;
                string root = Path.GetPathRoot(target);
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root))
                {
                    Log("  Original drive " + root + " is not connected. Connect it, or restore to 'Another drive/folder'.");
                    return false;
                }
            }
            else if (e.Provider == "Steam")
            {
                string b = customDir.TrimEnd('\\', '/');
                steamApps = string.Equals(Path.GetFileName(b), "steamapps", StringComparison.OrdinalIgnoreCase) ? b : Path.Combine(b, "steamapps");
                target = Path.Combine(Path.Combine(steamApps, "common"), folder);
                notes.Add("steamlib:" + steamApps);
            }
            else target = Path.Combine(customDir, folder);

            Log("  Restoring game files to " + target);
            int rc = runner.Robocopy(src, target);
            if (!RcOk(rc)) return false;

            string lf = string.IsNullOrEmpty(e.LauncherFile) ? null : Path.Combine(Path.Combine(e.Dir, "launcher"), e.LauncherFile);
            if (e.Provider == "Steam")
            {
                if (lf != null && File.Exists(lf) && !string.IsNullOrEmpty(steamApps))
                {
                    Directory.CreateDirectory(steamApps);
                    File.Copy(lf, Path.Combine(steamApps, e.LauncherFile), true);
                }
                notes.Add("steam");
            }
            else if (e.Provider == "Epic")
            {
                if (lf != null && File.Exists(lf)) RestoreEpicManifest(lf, e.InstallPath, target);
                notes.Add("epic");
            }
            else notes.Add("other");
            return true;
        }

        void RestoreEpicManifest(string lf, string oldInstall, string newInstall)
        {
            try
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                    @"Epic\EpicGamesLauncher\Data\Manifests");
                Directory.CreateDirectory(dir);
                string text = File.ReadAllText(lf);
                if (U.NormPath(oldInstall) != U.NormPath(newInstall))
                {
                    string a = oldInstall.TrimEnd('\\', '/').Replace("\\", "\\\\");
                    string b = newInstall.TrimEnd('\\', '/').Replace("\\", "\\\\");
                    text = Regex.Replace(text, Regex.Escape(a), b.Replace("$", "$$"), RegexOptions.IgnoreCase);
                }
                File.WriteAllText(Path.Combine(dir, Path.GetFileName(lf)), text, new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Log("  Could not write the Epic manifest (" + ex.Message + "). Close the Epic launcher and try 'Restart as administrator'.");
            }
        }

        bool RestoreSaves(BackupEntry e, bool safety, string safetyRoot, string curSteam)
        {
            bool good = true;
            int idx = 0;
            foreach (BackupSave s in e.Saves)
            {
                if (runner.Cancelled) return false;
                idx++;
                string src = Path.Combine(e.Dir, s.Dir);
                if (!Directory.Exists(src)) { Log("  Data missing from backup: " + s.Dir); good = false; continue; }
                string dst = Environment.ExpandEnvironmentVariables(s.Stored);
                if (!string.IsNullOrEmpty(e.SteamRoot) && !string.IsNullOrEmpty(curSteam) && U.IsUnder(dst, e.SteamRoot))
                    dst = Path.Combine(curSteam, dst.Substring(e.SteamRoot.TrimEnd('\\').Length).TrimStart('\\'));
                string droot = Path.GetPathRoot(dst);
                if (string.IsNullOrEmpty(droot) || !Directory.Exists(droot)) { Log("  Drive for " + dst + " not available."); good = false; continue; }
                if (safety && Directory.Exists(dst) && U.HasAny(dst))
                {
                    string sd = Path.Combine(Path.Combine(safetyRoot, U.SafeName(e.Name)), idx.ToString());
                    Log("  Saving a safety copy of current data -> " + sd);
                    runner.Robocopy(dst, sd, false);
                }
                Log("  Restoring to " + dst);
                if (!RcOk(runner.Robocopy(src, dst))) good = false;
            }
            return good;
        }

        bool RestoreEmulator(BackupEntry e, bool doProgram, bool doData, bool custom, string customDir, bool safety, string safetyRoot)
        {
            bool good = true;
            int idx = 0;
            foreach (BackupSave s in e.Saves)
            {
                if (runner.Cancelled) return false;
                idx++;
                bool isProgram = s.Dir == "program";
                if (isProgram && !doProgram) continue;
                if (!isProgram && !doData) continue;
                string src = Path.Combine(e.Dir, s.Dir);
                if (!Directory.Exists(src)) { Log("  Missing from backup: " + s.Dir); good = false; continue; }
                string dst = Environment.ExpandEnvironmentVariables(s.Stored);
                // the program folder can go somewhere new; settings must go back to where the emulator looks for them
                if (isProgram && custom) dst = Path.Combine(customDir, U.SafeName(e.Name));
                string droot = Path.GetPathRoot(dst);
                if (string.IsNullOrEmpty(droot) || !Directory.Exists(droot)) { Log("  Drive for " + dst + " not available."); good = false; continue; }
                if (safety && !isProgram && Directory.Exists(dst) && U.HasAny(dst))
                {
                    string sd = Path.Combine(Path.Combine(safetyRoot, U.SafeName(e.Name)), idx.ToString());
                    Log("  Saving a safety copy of current settings -> " + sd);
                    runner.Robocopy(dst, sd, false);
                }
                Log("  Restoring " + (isProgram ? "program" : "settings/saves") + " to " + dst);
                if (!RcOk(runner.Robocopy(src, dst))) good = false;
            }
            return good;
        }

        bool RestoreRoms(BackupEntry e, bool doRoms, bool doSaves, bool custom, string customDir)
        {
            bool good = true;
            foreach (RomFileRec r in e.Roms)
            {
                if (runner.Cancelled) return false;
                if (r.IsSave ? !doSaves : !doRoms) continue;
                string src = Path.Combine(e.Dir, r.File);
                if (!File.Exists(src)) { Log("  Missing from backup: " + r.File); good = false; continue; }
                string dst;
                if (custom)
                    dst = Path.Combine(Path.Combine(customDir, U.SafeName(r.System)), r.File);
                else
                {
                    dst = Environment.ExpandEnvironmentVariables(r.Original);
                    string droot = Path.GetPathRoot(dst);
                    if (string.IsNullOrEmpty(droot) || !Directory.Exists(droot))
                    {
                        // original drive is gone - fall back to a tidy folder next to the user's documents
                        dst = Path.Combine(Path.Combine(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Husk ROMs"),
                            U.SafeName(r.System)), r.File);
                    }
                }
                if (!runner.CopyFile(src, dst)) good = false;
            }
            Log(good ? "  OK" : "  Finished with problems");
            return good;
        }
    }
}
