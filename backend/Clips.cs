// NVIDIA ShadowPlay / Instant Replay clip detection, Explorer thumbnails, and ffmpeg helpers.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Husk
{
    class ClipFile
    {
        public string Path = "", Name = "";
        public DateTime Date;
        public long Size;
        public bool IsVideo;
        public List<string> AudioTracks = new List<string>();
    }

    class ClipGroup
    {
        public string Name = "", Folder = "";
        public int Videos, Images;
        public long Size;
        public bool Checked;
        public string NewestFile = "";
        public DateTime Newest;
        public Image Thumb;

        public string Summary
        {
            get
            {
                string s = Videos + (Videos == 1 ? " clip" : " clips");
                if (Images > 0) s += ", " + Images + (Images == 1 ? " screenshot" : " screenshots");
                return s;
            }
        }
    }

    static class ClipScanner
    {
        public static readonly HashSet<string> VideoExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp4", ".mkv", ".mov", ".webm", ".avi", ".m4v", ".wmv" };
        public static readonly HashSet<string> ImageExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".png", ".jpg", ".jpeg", ".webp", ".bmp" };

        // Folders where NVIDIA (GeForce Experience / NVIDIA app) saves recordings, plus Xbox Game Bar and user-added folders.
        public static List<string> Roots(out HashSet<string> explicitRoots)
        {
            List<string> roots = new List<string>();
            explicitRoots = new HashSet<string>();
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\NVIDIA Corporation\Global\ShadowPlay\NVSPCAPS"))
                {
                    if (k != null)
                    {
                        object v = k.GetValue("DefaultPathW");
                        string s = null;
                        byte[] bytes = v as byte[];
                        if (bytes != null) s = Encoding.Unicode.GetString(bytes).TrimEnd('\0');
                        else if (v is string) s = ((string)v).TrimEnd('\0');
                        if (!string.IsNullOrEmpty(s) && Directory.Exists(s)) { roots.Add(s); explicitRoots.Add(U.NormPath(s)); }
                    }
                }
            }
            catch { }
            string vids = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
            if (!string.IsNullOrEmpty(vids))
            {
                roots.Add(Path.Combine(vids, "NVIDIA"));
                explicitRoots.Add(U.NormPath(Path.Combine(vids, "NVIDIA")));
                roots.Add(Path.Combine(vids, "Captures"));
                roots.Add(vids);
            }
            foreach (string c in Settings.ClipFolders)
            {
                roots.Add(c);
                explicitRoots.Add(U.NormPath(c));
            }
            return roots;
        }

        static void ScanDir(string dir, int depth, bool includeSelf, List<ClipGroup> list, HashSet<string> seen)
        {
            if (!seen.Add(U.NormPath(dir))) return;
            string[] files;
            try { files = Directory.GetFiles(dir); }
            catch { files = new string[0]; }
            int vid = 0, img = 0;
            long size = 0;
            DateTime newest = DateTime.MinValue;
            string newestFile = "";
            List<string> videoStems = new List<string>();
            List<FileInfo> audioFiles = new List<FileInfo>();
            foreach (string f in files)
            {
                string ext = System.IO.Path.GetExtension(f);
                bool isV = VideoExt.Contains(ext), isI = ImageExt.Contains(ext), isA = AudioExt.Contains(ext);
                if (!isV && !isI && !isA) continue;
                try
                {
                    FileInfo fi = new FileInfo(f);
                    if (isA) { audioFiles.Add(fi); continue; }
                    size += fi.Length;
                    if (isV) { vid++; videoStems.Add(Path.GetFileNameWithoutExtension(f)); }
                    else img++;
                    if (isV && fi.LastWriteTime > newest) { newest = fi.LastWriteTime; newestFile = f; }
                    else if (newestFile == "" && isI) newestFile = f;
                }
                catch { }
            }
            HashSet<string> countedAudio = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (FileInfo af in audioFiles)
                foreach (string stem in videoStems)
                    if (IsSidecarFor(stem, Path.GetFileNameWithoutExtension(af.Name)))
                    {
                        if (countedAudio.Add(U.NormPath(af.FullName))) { try { size += af.Length; } catch { } }
                        break;
                    }
            if ((vid + img) > 0 && includeSelf)
            {
                ClipGroup g = new ClipGroup();
                g.Folder = dir;
                string leaf = System.IO.Path.GetFileName(dir.TrimEnd('\\'));
                g.Name = (leaf.Equals("NVIDIA", StringComparison.OrdinalIgnoreCase) || leaf.Equals("Videos", StringComparison.OrdinalIgnoreCase) || leaf.Equals("Captures", StringComparison.OrdinalIgnoreCase)) ? "Desktop / other captures" : leaf;
                g.Videos = vid; g.Images = img; g.Size = size; g.Newest = newest; g.NewestFile = newestFile;
                list.Add(g);
            }
            if (depth >= 2) return;
            string[] subs;
            try { subs = Directory.GetDirectories(dir); }
            catch { return; }
            foreach (string s in subs)
            {
                string n = System.IO.Path.GetFileName(s);
                if (n.StartsWith(".", StringComparison.Ordinal) || n.StartsWith("$", StringComparison.Ordinal)) continue;
                ScanDir(s, depth + 1, true, list, seen);
            }
        }

        public static List<ClipGroup> Scan()
        {
            HashSet<string> explicitRoots;
            List<string> roots = Roots(out explicitRoots);
            List<ClipGroup> list = new List<ClipGroup>();
            HashSet<string> seen = new HashSet<string>();
            foreach (string r in roots)
            {
                if (!Directory.Exists(r)) continue;
                ScanDir(r, 0, explicitRoots.Contains(U.NormPath(r)), list, seen);
            }
            list.Sort(delegate(ClipGroup a, ClipGroup b) { return b.Newest.CompareTo(a.Newest); });
            return list;
        }

        static readonly HashSet<string> AudioExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".aac", ".ac3", ".eac3", ".m4a", ".mka", ".mp3", ".wav", ".aif", ".aiff", ".caf", ".flac", ".ogg", ".opus", ".wma" };

        static bool IsSidecarFor(string videoStem, string audioStem)
        {
            if (string.Equals(videoStem, audioStem, StringComparison.OrdinalIgnoreCase)) return true;
            if (!audioStem.StartsWith(videoStem, StringComparison.OrdinalIgnoreCase) || audioStem.Length <= videoStem.Length) return false;
            char sep = audioStem[videoStem.Length];
            if (sep != '_' && sep != '-' && sep != '.' && sep != ' ') return false;
            string suffix = audioStem.Substring(videoStem.Length + 1).ToLowerInvariant();
            string[] roles = { "mic", "microphone", "game", "desktop", "system", "discord", "voice", "audio", "track", "capture" };
            foreach (string role in roles) if (suffix.StartsWith(role, StringComparison.Ordinal)) return true;
            return suffix == "1" || suffix == "2" || suffix == "3";
        }

        public static List<ClipFile> LoadFiles(ClipGroup g)
        {
            List<ClipFile> res = new List<ClipFile>();
            List<string> audio = new List<string>();
            string[] files;
            try { files = Directory.GetFiles(g.Folder); }
            catch { files = new string[0]; }
            foreach (string f in files)
            {
                string ext = System.IO.Path.GetExtension(f);
                bool isV = VideoExt.Contains(ext), isI = ImageExt.Contains(ext);
                if (!isV && !isI)
                {
                    if (AudioExt.Contains(ext)) audio.Add(f);
                    continue;
                }
                try
                {
                    FileInfo fi = new FileInfo(f);
                    ClipFile c = new ClipFile();
                    c.Path = f;
                    c.Name = fi.Name;
                    c.Date = fi.LastWriteTime;
                    c.Size = fi.Length;
                    c.IsVideo = isV;
                    res.Add(c);
                }
                catch { }
            }
            foreach (ClipFile c in res)
            {
                if (!c.IsVideo) continue;
                string stem = Path.GetFileNameWithoutExtension(c.Path);
                foreach (string a in audio)
                {
                    string aStem = Path.GetFileNameWithoutExtension(a);
                    if (IsSidecarFor(stem, aStem)) c.AudioTracks.Add(a);
                }
            }
            res.Sort(delegate(ClipFile a, ClipFile b) { return b.Date.CompareTo(a.Date); });
            return res;
        }
    }

    // Explorer's own thumbnail for a file (works for any video format Windows can preview).
    static class ShellThumb
    {
        [StructLayout(LayoutKind.Sequential)]
        struct SIZE { public int cx; public int cy; }

        [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItemImageFactory
        {
            [PreserveSig]
            int GetImage(SIZE size, int flags, out IntPtr phbm);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);

        [DllImport("gdi32.dll")]
        static extern bool DeleteObject(IntPtr h);

        public static Bitmap Get(string path, int w, int h)
        {
            IntPtr hb = IntPtr.Zero;
            try
            {
                Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
                IShellItemImageFactory f;
                SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out f);
                SIZE sz = new SIZE();
                sz.cx = w; sz.cy = h;
                int hr = f.GetImage(sz, 0, out hb);
                if (hr != 0 || hb == IntPtr.Zero) return null;
                using (Bitmap raw = Image.FromHbitmap(hb))
                {
                    return new Bitmap(raw);
                }
            }
            catch { return null; }
            finally { if (hb != IntPtr.Zero) DeleteObject(hb); }
        }
    }

    // ffmpeg handles multi-track playback mixes, trims and frame grabs. It is found next to the app, in AppData, or on PATH,
    // and can be downloaded (with the user's OK) from inside the clip window.
    static class Ffmpeg
    {
        public static string Find()
        {
            try
            {
                string a = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ffmpeg.exe");
                if (File.Exists(a)) return a;
                string b = Path.Combine(U.AppDataDir(), @"ffmpeg\ffmpeg.exe");
                if (File.Exists(b)) return b;
                string path = Environment.GetEnvironmentVariable("PATH") ?? "";
                foreach (string p in path.Split(';'))
                {
                    if (p.Trim().Length == 0) continue;
                    string c = Path.Combine(p.Trim(), "ffmpeg.exe");
                    if (File.Exists(c)) return c;
                }
            }
            catch { }
            return null;
        }

        public static bool Run(string exe, string args, out string output)
        {
            output = "";
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exe, args);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardError = true;
                psi.RedirectStandardOutput = true;
                using (Process p = Process.Start(psi))
                {
                    try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
                    string err = p.StandardError.ReadToEnd();
                    p.StandardOutput.ReadToEnd();
                    p.WaitForExit();
                    output = err;
                    return p.ExitCode == 0;
                }
            }
            catch (Exception ex) { output = ex.Message; return false; }
        }

        // ffmpeg prints stream metadata to stderr when invoked with an input and no output.
        public static int AudioTrackCount(string exe, string path)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exe, "-hide_banner -i \"" + path + "\"");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardError = true;
                psi.RedirectStandardOutput = true;
                using (Process p = Process.Start(psi))
                {
                    string text = p.StandardError.ReadToEnd();
                    p.StandardOutput.ReadToEnd();
                    p.WaitForExit();
                    return Regex.Matches(text, @"Stream #0:\d+.*?Audio:", RegexOptions.IgnoreCase).Count;
                }
            }
            catch { return 0; }
        }

        static string MixCacheName(string video, List<string> sidecars)
        {
            StringBuilder key = new StringBuilder("mix-v1|");
            Action<string> addFile = delegate(string path)
            {
                try
                {
                    FileInfo fi = new FileInfo(path);
                    key.Append(U.NormPath(path)).Append('|').Append(fi.Length).Append('|').Append(fi.LastWriteTimeUtc.Ticks).Append('|');
                }
                catch { key.Append(U.NormPath(path)).Append("|missing|"); }
            };
            addFile(video);
            foreach (string p in sidecars) addFile(p);
            using (SHA256 sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(key.ToString()))).Replace("-", "");
        }

        static void PruneMixCache(string dir, string keep)
        {
            try
            {
                FileInfo[] files = new DirectoryInfo(dir).GetFiles("*.m4a");
                Array.Sort(files, delegate(FileInfo a, FileInfo b) { return b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc); });
                long bytes = 0;
                int kept = 0;
                foreach (FileInfo f in files)
                {
                    if (string.Equals(f.FullName, keep, StringComparison.OrdinalIgnoreCase)) { bytes += f.Length; kept++; continue; }
                    if (kept < 6 && bytes < 300L * 1024L * 1024L) { bytes += f.Length; kept++; continue; }
                    try { f.Delete(); } catch { }
                }
            }
            catch { }
        }

        // Returns true if probing succeeded. A non-empty mixPath means there were multiple
        // audio streams and a cached, AAC-mixed sidecar is ready for synchronized playback.
        public static bool PrepareAudioMix(string exe, string video, List<string> sidecars, out string mixPath, out int trackCount, out string error)
        {
            mixPath = "";
            trackCount = 0;
            error = "";
            try
            {
                int embedded = AudioTrackCount(exe, video);
                trackCount = embedded + (sidecars == null ? 0 : sidecars.Count);
                if (trackCount <= 1) return true;

                string dir = Path.Combine(U.AppDataDir(), "clip-audio-cache");
                Directory.CreateDirectory(dir);
                string target = Path.Combine(dir, MixCacheName(video, sidecars ?? new List<string>()) + ".m4a");
                if (File.Exists(target) && new FileInfo(target).Length > 1024)
                {
                    try { File.SetLastWriteTimeUtc(target, DateTime.UtcNow); } catch { }
                    mixPath = target;
                    return true;
                }

                List<string> labels = new List<string>();
                for (int i = 0; i < embedded; i++) labels.Add("[0:a:" + i + "]");
                List<string> args = new List<string>();
                args.Add("-hide_banner -loglevel error -y -i \"" + video + "\"");
                int input = 1;
                if (sidecars != null)
                    foreach (string p in sidecars)
                    {
                        args.Add("-i \"" + p + "\"");
                        labels.Add("[" + input + ":a:0]");
                        input++;
                    }
                string filter = string.Join("", labels.ToArray()) + "amix=inputs=" + labels.Count + ":duration=longest:dropout_transition=0:normalize=1[mix]";
                string tmp = target + "." + Guid.NewGuid().ToString("N") + ".part";
                string cmd = string.Join(" ", args.ToArray()) + " -filter_complex_threads 1 -filter_complex \"" + filter + "\" -map \"[mix]\" -vn -c:a aac -threads 1 -b:a 192k -f ipod \"" + tmp + "\"";
                string output;
                bool ok = Run(exe, cmd, out output);
                if (!ok || !File.Exists(tmp) || new FileInfo(tmp).Length <= 1024)
                {
                    error = output;
                    try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                    return false;
                }
                if (File.Exists(target)) File.Delete(target);
                File.Move(tmp, target);
                PruneMixCache(dir, target);
                mixPath = target;
                return true;
            }
            catch (Exception ex) { error = ex.Message; return false; }
        }

        public static string Download()
        {
            try
            {
                Http.Init();
                string dir = Path.Combine(U.AppDataDir(), "ffmpeg");
                Directory.CreateDirectory(dir);
                string zip = Path.Combine(dir, "ffmpeg.zip");
                using (WebClient wc = new WebClient())
                {
                    wc.Headers["User-Agent"] = "Husk/2.0";
                    wc.DownloadFile("https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip", zip);
                }
                string target = Path.Combine(dir, "ffmpeg.exe");
                using (System.IO.Compression.ZipArchive z = System.IO.Compression.ZipFile.OpenRead(zip))
                {
                    foreach (System.IO.Compression.ZipArchiveEntry en in z.Entries)
                    {
                        if (en.FullName.EndsWith("bin/ffmpeg.exe", StringComparison.OrdinalIgnoreCase))
                        {
                            System.IO.Compression.ZipFileExtensions.ExtractToFile(en, target, true);
                            break;
                        }
                    }
                }
                try { File.Delete(zip); } catch { }
                return File.Exists(target) ? target : null;
            }
            catch { return null; }
        }
    }
}
