// NVIDIA ShadowPlay / Instant Replay clip detection, Explorer thumbnails, and ffmpeg helpers.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace Husk
{
    class ClipFile
    {
        public string Path = "", Name = "";
        public DateTime Date;
        public long Size;
        public bool IsVideo;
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
            foreach (string f in files)
            {
                string ext = System.IO.Path.GetExtension(f);
                bool isV = VideoExt.Contains(ext), isI = ImageExt.Contains(ext);
                if (!isV && !isI) continue;
                try
                {
                    FileInfo fi = new FileInfo(f);
                    size += fi.Length;
                    if (isV) vid++; else img++;
                    if (isV && fi.LastWriteTime > newest) { newest = fi.LastWriteTime; newestFile = f; }
                    else if (newestFile == "" && isI) newestFile = f;
                }
                catch { }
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

        public static List<ClipFile> LoadFiles(ClipGroup g)
        {
            List<ClipFile> res = new List<ClipFile>();
            try
            {
                foreach (string f in Directory.GetFiles(g.Folder))
                {
                    string ext = System.IO.Path.GetExtension(f);
                    bool isV = VideoExt.Contains(ext);
                    if (!isV && !ImageExt.Contains(ext)) continue;
                    FileInfo fi = new FileInfo(f);
                    ClipFile c = new ClipFile();
                    c.Path = f;
                    c.Name = fi.Name;
                    c.Date = fi.LastWriteTime;
                    c.Size = fi.Length;
                    c.IsVideo = isV;
                    res.Add(c);
                }
            }
            catch { }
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

    // ffmpeg is only needed for trimming clips and grabbing frames. It is found next to the app, in AppData, or on PATH,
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
                    string err = p.StandardError.ReadToEnd();
                    p.StandardOutput.ReadToEnd();
                    p.WaitForExit();
                    output = err;
                    return p.ExitCode == 0;
                }
            }
            catch (Exception ex) { output = ex.Message; return false; }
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
