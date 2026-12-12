// Read-only, size-based backup verification. No file contents are hashed or modified.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Husk
{
    class BackupVerifyResult
    {
        public string Name = "", Detail = "";
        public int CheckedFiles, MissingFiles, SizeMismatches, UnsafePaths, PartialFiles;
        public long BytesChecked;
        public List<string> Issues = new List<string>();
        public bool HasIndex, IndexComplete, ManifestComplete = true;
        public bool HasErrors { get { return MissingFiles + SizeMismatches + UnsafePaths > 0 || !ManifestComplete || HasIndex && !IndexComplete; } }
        public string Summary
        {
            get
            {
                if (!HasIndex) return Name + ": basic legacy checks only (no per-file inventory); " + Detail;
                string s = Name + ": checked " + CheckedFiles + " files / " + U.Size(BytesChecked);
                if (MissingFiles > 0) s += ", " + MissingFiles + " missing";
                if (SizeMismatches > 0) s += ", " + SizeMismatches + " size mismatches";
                if (UnsafePaths > 0) s += ", " + UnsafePaths + " unsafe paths";
                if (PartialFiles > 0) s += ", " + PartialFiles + " partial files";
                if (!ManifestComplete || !IndexComplete) s += ", backup/index marked incomplete";
                if (Detail != "") s += " — " + Detail;
                return s;
            }
        }
    }

    static class BackupIntegrity
    {
        const int Version = 1;
        const string IndexName = "_integrity.jsonl.gz";

        static Dictionary<string, object> Obj(params object[] kv)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }

        static string Relative(string root, string path)
        {
            string prefix = root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
            return path.Substring(prefix.Length);
        }

        public static bool Build(string root, out int count, out long bytes, out int partial, out bool complete)
        {
            count = 0; bytes = 0; partial = 0; complete = true;
            string target = Path.Combine(root, IndexName);
            string temp = target + ".tmp";
            ThreadPriority oldPriority = System.Threading.Thread.CurrentThread.Priority;
            try
            {
                try { System.Threading.Thread.CurrentThread.Priority = ThreadPriority.BelowNormal; } catch { }
                string fullRoot = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                string prefix = fullRoot + Path.DirectorySeparatorChar;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                Stack<string> dirs = new Stack<string>();
                HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                dirs.Push(fullRoot);
                using (FileStream fs = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
                using (GZipStream gz = new GZipStream(fs, CompressionMode.Compress))
                using (StreamWriter w = new StreamWriter(gz, new UTF8Encoding(false)))
                {
                    while (dirs.Count > 0)
                    {
                        string dir = dirs.Pop();
                        if (!seen.Add(U.NormPath(dir))) continue;
                        string[] subs;
                        try { subs = Directory.GetDirectories(dir); }
                        catch { complete = false; subs = new string[0]; }
                        foreach (string sub in subs)
                        {
                            try
                            {
                                if ((File.GetAttributes(sub) & FileAttributes.ReparsePoint) == 0) dirs.Push(sub);
                            }
                            catch { complete = false; }
                        }
                        string[] files;
                        try { files = Directory.GetFiles(dir); }
                        catch { complete = false; continue; }
                        foreach (string file in files)
                        {
                            string leaf = Path.GetFileName(file);
                            if (string.Equals(file, target, StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(file, temp, StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(leaf, "manifest.json", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(leaf, "_about.txt", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(leaf, "_catalog.txt", StringComparison.OrdinalIgnoreCase)) continue;
                            if (leaf.EndsWith(".gvpart", StringComparison.OrdinalIgnoreCase)) { partial++; complete = false; continue; }
                            try
                            {
                                if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) { complete = false; continue; }
                                FileInfo fi = new FileInfo(file);
                                string rel = file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) ? file.Substring(prefix.Length) : Relative(fullRoot, file);
                                w.WriteLine(ser.Serialize(Obj("type", "file", "path", rel, "size", fi.Length)));
                                count++; bytes += fi.Length;
                            }
                            catch { complete = false; }
                        }
                    }
                    w.WriteLine(ser.Serialize(Obj("type", "end", "version", Version, "count", count, "bytes", bytes, "partial", partial, "complete", complete)));
                }
                if (File.Exists(target))
                {
                    try { File.Replace(temp, target, null); }
                    catch { File.Delete(target); File.Move(temp, target); }
                }
                else File.Move(temp, target);
                return true;
            }
            catch
            {
                try { if (File.Exists(temp)) File.Delete(temp); } catch { }
                complete = false;
                return false;
            }
            finally { try { System.Threading.Thread.CurrentThread.Priority = oldPriority; } catch { } }
        }

        static bool UnderRoot(string root, string relative, out string full)
        {
            full = "";
            try
            {
                string basePath = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                full = Path.GetFullPath(Path.Combine(root, relative));
                return full.StartsWith(basePath, StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }

        static void AddIssue(BackupVerifyResult result, string text)
        {
            if (result.Issues.Count < 30) result.Issues.Add(text);
        }

        static void LegacyCheck(string root, BackupEntry e, BackupVerifyResult result, Action<long, string> progress)
        {
            result.Detail = "Legacy backup has no per-file inventory.";
            if (e.HasGame && !Directory.Exists(Path.Combine(root, "game"))) { result.MissingFiles++; AddIssue(result, "missing game folder"); }
            foreach (BackupSave s in e.Saves)
            {
                string dir = Path.Combine(root, s.Dir ?? "");
                if (!Directory.Exists(dir)) { result.MissingFiles++; AddIssue(result, "missing folder: " + s.Dir); continue; }
                long size = U.DirSize(dir);
                if (s.Size > 0 && size != s.Size) { result.SizeMismatches++; AddIssue(result, "folder size differs: " + s.Dir); }
                result.BytesChecked += Math.Max(0, size);
                if (progress != null) progress(Math.Max(0, size), dir);
            }
            foreach (RomFileRec f in e.Roms)
            {
                string path;
                if (!UnderRoot(root, f.File, out path)) { result.UnsafePaths++; AddIssue(result, "unsafe path in manifest: " + f.File); continue; }
                if (!File.Exists(path)) { result.MissingFiles++; AddIssue(result, "missing file: " + f.File); continue; }
                long size = 0; try { size = new FileInfo(path).Length; } catch { }
                if (f.Size > 0 && size != f.Size) { result.SizeMismatches++; AddIssue(result, "file size differs: " + f.File); }
                result.CheckedFiles++; result.BytesChecked += size;
                if (progress != null) progress(size, path);
            }
        }

        public static BackupVerifyResult Verify(string root, Action<long, string> progress)
        {
            BackupVerifyResult result = new BackupVerifyResult();
            result.Name = Path.GetFileName(root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
            try
            {
                Dictionary<string, object> manifest = U.ReadJson(Path.Combine(root, "manifest.json"));
                if (manifest == null || (U.Str(manifest, "tool") != "Husk" && U.Str(manifest, "tool") != "GameVault"))
                {
                    result.MissingFiles++;
                    result.Detail = "manifest is missing or not a Husk/GameVault backup.";
                    return result;
                }
                result.ManifestComplete = U.Bool(manifest, "complete");
                string index = U.Str(manifest, "integrityFile");
                if (index == "") index = IndexName;
                string indexPath;
                if (!UnderRoot(root, index, out indexPath)) { result.UnsafePaths++; return result; }
                if (!File.Exists(indexPath))
                {
                    if (U.Long(manifest, "integrityVersion") > 0)
                    {
                        result.HasIndex = true; result.IndexComplete = false; result.MissingFiles++;
                        result.Detail = "manifest references a missing integrity index.";
                        return result;
                    }
                    BackupEntry old = BackupEntry.Load(root);
                    if (old == null) { result.MissingFiles++; result.Detail = "manifest could not be read."; }
                    else LegacyCheck(root, old, result, progress);
                    return result;
                }
                result.HasIndex = true;
                bool manifestIndexComplete = U.Bool(manifest, "integrityComplete");
                string rootFull = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                ser.RecursionLimit = 32;
                bool footer = false;
                using (FileStream fs = new FileStream(indexPath, FileMode.Open, FileAccess.Read, FileShare.Read))
                using (GZipStream gz = new GZipStream(fs, CompressionMode.Decompress))
                using (StreamReader reader = new StreamReader(gz, Encoding.UTF8))
                {
                    string line;
                    while ((line = reader.ReadLine()) != null)
                    {
                        Dictionary<string, object> row = ser.DeserializeObject(line) as Dictionary<string, object>;
                        if (row == null) { result.IndexComplete = false; continue; }
                        if (U.Str(row, "type") == "end")
                        {
                            footer = true;
                            result.IndexComplete = manifestIndexComplete && U.Long(row, "version") == Version && U.Bool(row, "complete") &&
                                U.Long(row, "count") == result.CheckedFiles + result.MissingFiles + result.SizeMismatches &&
                                U.Long(row, "count") == U.Long(manifest, "integrityFileCount") && U.Long(row, "bytes") == U.Long(manifest, "integrityBytes");
                            result.PartialFiles += (int)U.Long(row, "partial");
                            continue;
                        }
                        if (U.Str(row, "type") != "file") continue;
                        string rel = U.Str(row, "path"), file;
                        long expected = U.Long(row, "size");
                        result.BytesChecked += Math.Max(0, expected);
                        if (!UnderRoot(rootFull, rel, out file)) { result.UnsafePaths++; AddIssue(result, "unsafe inventory path: " + rel); continue; }
                        if (!File.Exists(file)) { result.MissingFiles++; AddIssue(result, "missing file: " + rel); }
                        else
                        {
                            long actual = -1;
                            try
                            {
                                if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                                {
                                    result.UnsafePaths++; AddIssue(result, "reparse-point file: " + rel);
                                }
                                else actual = new FileInfo(file).Length;
                            }
                            catch { }
                            if (actual >= 0 && actual != expected) { result.SizeMismatches++; AddIssue(result, "file size differs: " + rel); }
                            else if (actual == expected) result.CheckedFiles++;
                        }
                        if (progress != null) progress(Math.Max(0, expected), file);
                    }
                }
                if (!footer) result.IndexComplete = false;
                if (!result.IndexComplete) result.Detail = "inventory is incomplete or truncated.";
                else if (result.PartialFiles > 0) result.Detail = "partial copy files were found during indexing.";
                else if (result.ManifestComplete) result.Detail = "missing files and size changes checked; hashes are not included.";
                else result.Detail = "backup manifest marked this backup incomplete.";
            }
            catch (Exception ex) { result.HasIndex = true; result.IndexComplete = false; result.Detail = "verification failed: " + ex.Message; }
            return result;
        }
    }
}
