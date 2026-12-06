// Detail dialog (cover art + checklist of folders) used for games and emulators.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace Husk
{
    class CheckEntry
    {
        public string Text = "", Path = "";
        public bool Checked = true;
        public object Tag;
        public override string ToString() { return Text; }
    }

    class DetailForm : Form
    {
        readonly CheckedListBox clb = new CheckedListBox();
        public List<CheckEntry> Entries = new List<CheckEntry>();

        public DetailForm(string title, string subtitle, string info, Image art, List<CheckEntry> entries, string caption, bool allowAdd)
        {
            Theme.Init(Theme.Scale);
            Text = title;
            BackColor = Theme.Bg;
            ForeColor = Theme.Text;
            Font = Theme.Base;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(Theme.S(880), Theme.S(520));
            MinimumSize = new Size(Theme.S(680), Theme.S(420));
            ShowInTaskbar = false;

            TableLayoutPanel root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 2;
            root.RowCount = 1;
            root.Padding = new Padding(Theme.S(16));
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, art != null ? Theme.S(250) : 0));
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            if (art != null)
            {
                PictureBox pb = new PictureBox();
                pb.Dock = DockStyle.Top;
                pb.Height = Theme.S(375);
                pb.SizeMode = PictureBoxSizeMode.Zoom;
                pb.Image = art;
                pb.BackColor = Theme.Panel;
                root.Controls.Add(pb, 0, 0);
            }

            TableLayoutPanel right = new TableLayoutPanel();
            right.Dock = DockStyle.Fill;
            right.ColumnCount = 1;
            right.RowCount = 5;
            right.Padding = new Padding(art != null ? Theme.S(18) : 0, 0, 0, 0);
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            right.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            right.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            Label t = new Label();
            t.Text = title;
            t.Font = Theme.Title;
            t.AutoSize = true;
            t.MaximumSize = new Size(Theme.S(560), 0);
            t.ForeColor = Theme.Text;
            right.Controls.Add(t, 0, 0);

            Label st = new Label();
            st.Text = subtitle;
            st.ForeColor = Theme.Accent;
            st.AutoSize = true;
            st.Margin = new Padding(0, 0, 0, Theme.S(8));
            right.Controls.Add(st, 0, 1);

            Label inf = new Label();
            inf.Text = info;
            inf.ForeColor = Theme.Muted;
            inf.AutoSize = true;
            inf.MaximumSize = new Size(Theme.S(560), 0);
            inf.Margin = new Padding(0, 0, 0, Theme.S(10));
            right.Controls.Add(inf, 0, 2);

            Panel listHost = new Panel();
            listHost.Dock = DockStyle.Fill;
            Label cap = new Label();
            cap.Text = caption;
            cap.ForeColor = Theme.Text;
            cap.Font = Theme.Bold;
            cap.Dock = DockStyle.Top;
            cap.Height = Theme.S(26);
            clb.Dock = DockStyle.Fill;
            clb.CheckOnClick = true;
            clb.HorizontalScrollbar = true;
            clb.BackColor = Theme.Panel2;
            clb.ForeColor = Theme.Text;
            clb.BorderStyle = BorderStyle.None;
            clb.Font = Theme.Base;
            foreach (CheckEntry ce in entries) { clb.Items.Add(ce, ce.Checked); }
            listHost.Controls.Add(clb);
            listHost.Controls.Add(cap);
            right.Controls.Add(listHost, 0, 3);

            FlowLayoutPanel row = Ui.Flow();
            row.Dock = DockStyle.Fill;
            row.Margin = new Padding(0, Theme.S(10), 0, 0);
            if (allowAdd)
            {
                row.Controls.Add(Ui.Btn("Add folder...", delegate { AddFolder(); }, false));
                row.Controls.Add(Ui.Btn("Remove selected", delegate { if (clb.SelectedIndex >= 0) clb.Items.RemoveAt(clb.SelectedIndex); }, false));
            }
            row.Controls.Add(Ui.Btn("Open folder", delegate { OpenSelected(); }, false));
            Button ok = Ui.Btn("Save", null, true);
            ok.DialogResult = DialogResult.OK;
            ok.Click += delegate { Apply(); };
            Button cancel = Ui.Btn("Cancel", null, false);
            cancel.DialogResult = DialogResult.Cancel;
            row.Controls.Add(ok);
            row.Controls.Add(cancel);
            right.Controls.Add(row, 0, 4);

            root.Controls.Add(right, 1, 0);
            Controls.Add(root);
            AcceptButton = ok;
            CancelButton = cancel;
        }

        void AddFolder()
        {
            using (FolderBrowserDialog fb = new FolderBrowserDialog())
            {
                fb.Description = "Pick a folder to include";
                if (fb.ShowDialog(this) != DialogResult.OK) return;
                foreach (object o in clb.Items)
                    if (U.NormPath(((CheckEntry)o).Path) == U.NormPath(fb.SelectedPath)) return;
                CheckEntry ce = new CheckEntry();
                ce.Path = fb.SelectedPath;
                ce.Text = fb.SelectedPath + "    [added manually]";
                clb.Items.Add(ce, true);
            }
        }

        void OpenSelected()
        {
            CheckEntry ce = clb.SelectedItem as CheckEntry;
            if (ce == null || !Directory.Exists(ce.Path)) return;
            try { Process.Start("explorer.exe", "\"" + ce.Path + "\""); } catch { }
        }

        void Apply()
        {
            Entries = new List<CheckEntry>();
            for (int i = 0; i < clb.Items.Count; i++)
            {
                CheckEntry ce = (CheckEntry)clb.Items[i];
                ce.Checked = clb.GetItemChecked(i);
                Entries.Add(ce);
            }
        }
    }
}
