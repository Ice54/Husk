using System;
using System.Drawing;
using System.Windows.Forms;

namespace Husk
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            float scale = 1f;
            try { using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f; } catch { }
            Theme.Init(scale);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
