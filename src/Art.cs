// Cover-art fetching: Steam CDN (by app id or name search), optional SteamGridDB, libretro box art for ROMs.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Husk
{
    static class Http
    {
        public static void Init() { }   // touching Http runs the static constructor (TLS settings)

        static Http()
        {
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)(3072 | 768 | 192); } catch { }
            try { ServicePointManager.DefaultConnectionLimit = 16; ServicePointManager.Expect100Continue = false; } catch { }
        }

        public static byte[] GetBytes(string url, int timeoutMs, string bearer)
        {
            try
            {
                HttpWebRequest rq = (HttpWebRequest)WebRequest.Create(url);
                rq.UserAgent = "Mozilla/5.0 Husk/2.0";
                rq.Timeout = timeoutMs;
                rq.ReadWriteTimeout = timeoutMs;
                rq.AllowAutoRedirect = true;
                if (!string.IsNullOrEmpty(bearer)) rq.Headers["Authorization"] = "Bearer " + bearer;
                using (HttpWebResponse rs = (HttpWebResponse)rq.GetResponse())
                using (Stream st = rs.GetResponseStream())
                using (MemoryStream ms = new MemoryStream())
                {
                    st.CopyTo(ms);
                    return ms.ToArray();
                }
            }
            catch { return null; }
        }

        public static string GetString(string url, int timeoutMs, string bearer)
        {
            byte[] b = GetBytes(url, timeoutMs, bearer);
            return b == null ? null : Encoding.UTF8.GetString(b);
        }
    }

    class ArtRequest
    {
        public string Kind = "";   // steam | search | libretro
        public string A = "", B = "";
        public string CacheKey { get { return Kind + "|" + A + "|" + B; } }

        public static ArtRequest Steam(string appId)
        {
            ArtRequest r = new ArtRequest();
            r.Kind = "steam";
            r.A = appId;
            return r;
        }

        public static ArtRequest Search(string name)
        {
            ArtRequest r = new ArtRequest();
            r.Kind = "search";
            r.A = name;
            r.B = string.IsNullOrEmpty(Settings.GridKey) ? "" : "k";
            return r;
        }

        public static ArtRequest Libretro(string system, string title)
        {
            ArtRequest r = new ArtRequest();
            r.Kind = "libretro";
            r.A = system;
            r.B = title;
            return r;
        }

        public static ArtRequest ForGame(GameEntry g)
        {
            if (!string.IsNullOrEmpty(g.ArtId)) return Steam(g.ArtId);
            return Search(string.IsNullOrEmpty(g.ArtName) ? g.Name : g.ArtName);
        }
    }

    static class Art
    {
        static readonly Dictionary<string, Image> mem = new Dictionary<string, Image>();
        static readonly HashSet<string> failed = new HashSet<string>();
        static readonly HashSet<string> pending = new HashSet<string>();
        static readonly Queue<ArtRequest> queue = new Queue<ArtRequest>();
        static int workers;

        // Raised on a worker thread whenever a new image became available.
        public static event Action Changed;

        static string CacheDir
        {
            get
            {
                string d = Path.Combine(U.AppDataDir(), "art");
                try { Directory.CreateDirectory(d); } catch { }
                return d;
            }
        }

        static string Hash(string s)
        {
            using (MD5 md5 = MD5.Create())
            {
                byte[] h = md5.ComputeHash(Encoding.UTF8.GetBytes(s));
                StringBuilder sb = new StringBuilder();
                foreach (byte b in h) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        // Returns the image if it is ready, otherwise null and starts fetching it in the background.
        public static Image Get(ArtRequest r)
        {
            if (r == null) return null;
            string key = r.CacheKey;
            lock (mem)
            {
                Image im;
                if (mem.TryGetValue(key, out im)) return im;
                if (failed.Contains(key) || pending.Contains(key)) return null;
                pending.Add(key);
                queue.Enqueue(r);
                if (workers >= 4) return null;
                workers++;
            }
            Thread t = new Thread(new ThreadStart(Work));
            t.IsBackground = true;
            t.Start();
            return null;
        }

        // Full-size image from the disk cache (for the big detail view). Null if not downloaded yet.
        public static Image LoadLarge(ArtRequest r)
        {
            try
            {
                string file = Path.Combine(CacheDir, Hash(r.CacheKey) + ".jpg");
                if (!File.Exists(file)) return null;
                byte[] data = File.ReadAllBytes(file);
                return Decode(data, 1000, 1500);
            }
            catch { return null; }
        }

        static void Work()
        {
            while (true)
            {
                ArtRequest r;
                lock (mem)
                {
                    if (queue.Count == 0) { workers--; return; }
                    r = queue.Dequeue();
                }
                Image im = null;
                try { im = Resolve(r); } catch { im = null; }
                lock (mem)
                {
                    string k = r.CacheKey;
                    pending.Remove(k);
                    if (im != null) mem[k] = im; else failed.Add(k);
                }
                if (im != null)
                {
                    Action a = Changed;
                    if (a != null) { try { a(); } catch { } }
                }
            }
        }

        static Image Resolve(ArtRequest r)
        {
            string file = Path.Combine(CacheDir, Hash(r.CacheKey) + ".jpg");
            if (File.Exists(file))
            {
                try { return Decode(File.ReadAllBytes(file), 360, 540); } catch { }
            }
            string none = file + ".none";
            if (File.Exists(none))
            {
                try { if ((DateTime.UtcNow - File.GetLastWriteTimeUtc(none)).TotalDays < 3) return null; } catch { }
            }

            byte[] data = null;
            if (r.Kind == "steam") data = SteamImage(r.A);
            else if (r.Kind == "search")
            {
                string id = FindSteamId(r.A);
                if (id != "") data = SteamImage(id);
                if (data == null && !string.IsNullOrEmpty(Settings.GridKey)) data = GridDb(r.A);
            }
            else if (r.Kind == "libretro") data = Libretro(r.A, r.B);

            Image big = data == null ? null : Decode(data, 800, 1200);
            if (big == null)
            {
                try { File.WriteAllText(none, "x"); } catch { }
                return null;
            }
            try { SaveJpeg(big, file); } catch { }
            Image small = Decode(data, 360, 540);
            big.Dispose();
            return small;
        }

        static void SaveJpeg(Image im, string path)
        {
            ImageCodecInfo codec = null;
            foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders())
                if (c.MimeType == "image/jpeg") { codec = c; break; }
            if (codec == null) { im.Save(path, ImageFormat.Jpeg); return; }
            using (EncoderParameters ep = new EncoderParameters(1))
            {
                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 90L);
                im.Save(path, codec, ep);
            }
        }

        static Image Decode(byte[] data, int maxW, int maxH)
        {
            try
            {
                using (MemoryStream ms = new MemoryStream(data))
                using (Image src = Image.FromStream(ms))
                {
                    int w = src.Width, h = src.Height;
                    if (w < 16 || h < 16) return null;
                    double sc = Math.Min(1.0, Math.Min((double)maxW / w, (double)maxH / h));
                    int nw = Math.Max(1, (int)(w * sc)), nh = Math.Max(1, (int)(h * sc));
                    Bitmap bmp = new Bitmap(nw, nh, PixelFormat.Format24bppRgb);
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.Clear(Color.Black);
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.DrawImage(src, 0, 0, nw, nh);
                    }
                    return bmp;
                }
            }
            catch { return null; }
        }

        static byte[] SteamImage(string id)
        {
            string[] files = { "library_600x900_2x.jpg", "library_600x900.jpg", "header.jpg" };
            foreach (string f in files)
            {
                byte[] b = Http.GetBytes("https://cdn.cloudflare.steamstatic.com/steam/apps/" + id + "/" + f, 12000, null);
                if (b != null && b.Length > 2000) return b;
            }
            foreach (string f in files)
            {
                byte[] b2 = Http.GetBytes("https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/" + id + "/" + f, 12000, null);
                if (b2 != null && b2.Length > 2000) return b2;
            }
            return null;
        }

        static string FindSteamId(string name)
        {
            string json = Http.GetString("https://store.steampowered.com/api/storesearch/?term=" + Uri.EscapeDataString(name) + "&l=english&cc=US", 10000, null);
            if (json == null) return "";
            try
            {
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> d = ser.DeserializeObject(json) as Dictionary<string, object>;
                if (d == null || !d.ContainsKey("items")) return "";
                System.Collections.IEnumerable items = d["items"] as System.Collections.IEnumerable;
                if (items == null) return "";
                string q = U.Norm(name);
                string best = "", loose = "";
                foreach (object o in items)
                {
                    Dictionary<string, object> it = o as Dictionary<string, object>;
                    if (it == null) continue;
                    string n = U.Norm(U.Str(it, "name"));
                    string id = U.Str(it, "id");
                    if (id == "" || n == "") continue;
                    if (n == q) { best = id; break; }
                    if (loose == "" && q.Length >= 5 && n.Length >= 5 && (n.StartsWith(q, StringComparison.Ordinal) || q.StartsWith(n, StringComparison.Ordinal))) loose = id;
                }
                return best != "" ? best : loose;
            }
            catch { return ""; }
        }

        static byte[] GridDb(string name)
        {
            string key = Settings.GridKey;
            string s = Http.GetString("https://www.steamgriddb.com/api/v2/search/autocomplete/" + Uri.EscapeDataString(name), 10000, key);
            if (s == null) return null;
            try
            {
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> d = ser.DeserializeObject(s) as Dictionary<string, object>;
                System.Collections.IEnumerable data = d == null ? null : d["data"] as System.Collections.IEnumerable;
                if (data == null) return null;
                string id = "";
                foreach (object o in data)
                {
                    Dictionary<string, object> it = o as Dictionary<string, object>;
                    if (it != null) { id = U.Str(it, "id"); break; }
                }
                if (id == "") return null;
                string g = Http.GetString("https://www.steamgriddb.com/api/v2/grids/game/" + id + "?dimensions=600x900&types=static", 10000, key);
                if (g == null) return null;
                Dictionary<string, object> gd = ser.DeserializeObject(g) as Dictionary<string, object>;
                System.Collections.IEnumerable gl = gd == null ? null : gd["data"] as System.Collections.IEnumerable;
                if (gl == null) return null;
                foreach (object o2 in gl)
                {
                    Dictionary<string, object> it2 = o2 as Dictionary<string, object>;
                    if (it2 == null) continue;
                    string url = U.Str(it2, "url");
                    if (url != "") return Http.GetBytes(url, 15000, null);
                }
            }
            catch { }
            return null;
        }

        static byte[] Libretro(string system, string title)
        {
            char[] bad = { '&', '*', '/', ':', '`', '<', '>', '?', '\\', '|', '"' };
            StringBuilder sb = new StringBuilder();
            foreach (char c in title) sb.Append(Array.IndexOf(bad, c) >= 0 ? '_' : c);
            string t = sb.ToString();
            List<string> tries = new List<string>();
            tries.Add(t);
            int p = t.IndexOf(" (", StringComparison.Ordinal);
            string baseName = p > 0 ? t.Substring(0, p) : t;
            string[] regions = { " (USA)", " (Europe)", " (World)", " (USA, Europe)", " (Japan)" };
            foreach (string rg in regions) if (baseName + rg != t) tries.Add(baseName + rg);
            foreach (string name in tries)
            {
                string url = "https://thumbnails.libretro.com/" + Uri.EscapeDataString(system) + "/Named_Boxarts/" + Uri.EscapeDataString(name) + ".png";
                byte[] b = Http.GetBytes(url, 8000, null);
                if (b != null && b.Length > 1000) return b;
            }
            return null;
        }

        // Nice-looking stand-in until (or if) real art is available.
        public static Bitmap Placeholder(string title, Color accent, int w, int h)
        {
            Bitmap bmp = new Bitmap(w, h);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                Color dark = Color.FromArgb(accent.R / 4, accent.G / 4, accent.B / 4);
                using (LinearGradientBrush br = new LinearGradientBrush(new Rectangle(0, 0, w, h), accent, dark, 60f))
                    g.FillRectangle(br, 0, 0, w, h);
                string ini = "";
                string[] parts = (title ?? "").Split(new[] { ' ', '-', '_', ':' }, StringSplitOptions.RemoveEmptyEntries);
                foreach (string pt in parts)
                {
                    if (ini.Length >= 2) break;
                    if (char.IsLetterOrDigit(pt[0])) ini += char.ToUpperInvariant(pt[0]);
                }
                if (ini == "") ini = "?";
                using (Font f = new Font("Segoe UI", h / 5f, FontStyle.Bold, GraphicsUnit.Pixel))
                using (SolidBrush tb = new SolidBrush(Color.FromArgb(150, 255, 255, 255)))
                {
                    StringFormat sf = new StringFormat();
                    sf.Alignment = StringAlignment.Center;
                    sf.LineAlignment = StringAlignment.Center;
                    g.DrawString(ini, f, tb, new RectangleF(0, 0, w, h * 0.8f), sf);
                }
            }
            return bmp;
        }
    }
}
