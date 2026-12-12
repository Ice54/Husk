// Frontend behavior only. The backend contract is JSON {cmd} in / {evt} out;
// keep all UI work here and keep filesystem/backup logic in the C# host.
"use strict";
/* ===================================================== helpers */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => { if (n == null || n < 0) return "..."; const u = ["B","KB","MB","GB","TB"]; let i = 0, v = n; while (v >= 1024 && i < 4) { v /= 1024; i++; } return (i === 0 ? Math.round(v) : v >= 100 ? Math.round(v) : v.toFixed(1)) + " " + u[i]; };
const hue = s => { let h = 17; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 360; };
const send = o => { try { window.chrome.webview.postMessage(o); } catch (e) { console.log("send", JSON.stringify(o)); } };
const I = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  lib: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
  restore: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7.5V12l3 2"/></svg>',
  act: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>',
  set: '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.4"/><circle cx="8" cy="17" r="2.4"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
const CHK = I.check;

/* ===================================================== state */
const S = {
  page: "home", version: "", admin: false,
  dest: "", vault: "", free: -1, drives: [], lastBackup: "",
  lists: { games: [], emus: [], roms: [], clips: [] },
  scanning: { games: true, emus: true, roms: true, clips: true }, gen: { games: 0, emus: 0, roms: 0, clips: 0 },
  sel: { games: 0, emus: 0, roms: 0, clips: 0, bytes: 0, unknown: false, allCount: 0, allBytes: 0, allUnknown: false },
  opts: { games: true, saves: true },
  busy: false, paused: false, progress: { pct: 0, text: "Ready." },
  tab: "games", q: "", romGroup: "console",
  backups: [], backupsScanning: false, rsel: new Set(), ropt: { games: true, other: true, safety: true, custom: false, customDir: "" },
  settings: { folders: { games: [], emus: [], roms: [], clips: [] }, gridKey: "", admin: false },
  log: [], modal: null
};
const TABS = [
  { k: "games", label: "PC Games", add: "Add game folder" },
  { k: "emus", label: "Emulators", add: "Add emulator folder" },
  { k: "roms", label: "ROMs", add: "Add ROM folder" },
  { k: "clips", label: "Clips", add: "Add clip folder" }
];

/* ===================================================== incoming events */
// updates arrive in bursts while scanning; coalesce them so the page never redraws more than a few times a second
const _sched = {};
function sched(fn, ms) { if (_sched[fn.name]) return; _sched[fn.name] = setTimeout(() => { _sched[fn.name] = 0; fn(); }, ms || 100); }
function onMessage(m) {
  switch (m.evt) {
    case "init": S.version = m.version; S.admin = m.admin; S.dest = m.dest; S.lastBackup = m.lastBackup; S.busy = m.busy; renderSide(); renderHome(); renderDock(); break;
    case "drives": S.drives = m.drives; sched(renderHome); break;
    case "dest": S.dest = m.dest; S.vault = m.vault; S.free = m.free; sched(renderHome); break;
    case "lastBackup": S.lastBackup = m.value; sched(renderHome); break;
    case "list": if (m.gen >= S.gen[m.kind]) { S.lists[m.kind] = m.items; S.gen[m.kind] = m.gen; S.scanning[m.kind] = m.scanning; afterList(m.kind); } break;
    case "items": if (m.gen === S.gen[m.kind]) { m.items.forEach(it => { S.lists[m.kind][it.id] = it; }); afterItems(m.kind, m.items); } break;
    case "scanning": S.scanning[m.kind] = m.on; afterList(m.kind); break;
    case "selection": S.sel = m; sched(renderSelbar); sched(renderHome, 250); sched(renderTabs); break;
    case "busy": S.busy = m.on; if (!m.on) S.paused = false; renderDock(); sched(renderHome); sched(renderSelbar); sched(renderRestore); break;
    case "paused": S.paused = m.on; renderDock(); break;
    case "progress": S.progress = { pct: m.pct >= 0 ? m.pct : S.progress.pct, text: m.text }; updateDock(); break;
    case "log": addLog(m.line); break;
    case "logAll": S.log = m.lines; renderActivity(); break;
    case "backups": S.backups = m.items; S.backupsScanning = m.scanning; S.rsel = new Set(Array.from(S.rsel).filter(i => i < S.backups.length)); renderRestore(); break;
    case "verified": toast(m.summary || "Verification finished."); break;
    case "backupsScanning": S.backupsScanning = m.on; renderRestore(); break;
    case "customDir": S.ropt.custom = true; S.ropt.customDir = m.path; renderRestore(); break;
    case "settings": S.settings = m; S.admin = m.admin; renderSettings(); renderSide(); break;
    case "confirm": showDialog(m); break;
    case "art": retryArt(); break;
  }
}
if (window.chrome && window.chrome.webview) window.chrome.webview.addEventListener("message", e => onMessage(JSON.parse(e.data)));

/* ===================================================== sidebar / navigation */
function renderSide() {
  const mk = (k, icon, label) => `<button data-go="${k}" class="${S.page === k ? "on" : ""}">${icon}<span>${label}</span></button>`;
  $("#nav").innerHTML = mk("home", I.home, "Home") + mk("library", I.lib, "Library") + mk("restore", I.restore, "Restore");
  $("#nav2").innerHTML = mk("activity", I.act, "Activity") + mk("settings", I.set, "Settings");
  $("#ver").textContent = "Husk " + (S.version || "");
  $("#adm").textContent = S.admin ? "Administrator" : "";
}
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]");
  if (g) go(g.dataset.go);
});
function go(p, tab) {
  S.page = p;
  if (tab) S.tab = tab;
  $$(".page").forEach(el => el.classList.toggle("on", el.id === "p-" + p));
  renderSide();
  if (p === "home") renderHome();
  if (p === "library") renderLibrary();
  if (p === "restore") { renderRestore(); if (!S.backups.length && !S.backupsScanning && !S.busy) send({ cmd: "findBackups" }); }
  if (p === "activity") renderActivity();
  if (p === "settings") renderSettings();
  renderSelbar();
  renderDock();
}

/* ===================================================== home */
function totals() { return S.lists.games.length + S.lists.emus.length + S.lists.roms.length + S.lists.clips.length; }
function anyScanning() { return Object.keys(S.scanning).some(k => S.scanning[k]); }
function ago(d) {
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 1) return "just now";
  if (mins < 60) return Math.floor(mins) + " min ago";
  if (mins < 1440) { const h = Math.floor(mins / 60); return h + (h === 1 ? " hour ago" : " hours ago"); }
  const days = Math.floor(mins / 1440);
  return days === 1 ? "yesterday" : days + " days ago";
}
function driveLetter(root) { return String(root).replace(/[\\/]+$/, ""); }
function hero() {
  const found = totals();
  if (!S.dest) return { tone: "warn", pill: "Setup", title: "Pick where your backups go", sub: "Plug in a drive and click it below, or choose a folder or a network share.", btn: "Choose a folder...", act: "browse" };
  if (found === 0) return { tone: "warn", pill: anyScanning() ? "Scanning" : "Nothing found", title: anyScanning() ? "Looking for your games..." : "Nothing found yet", sub: anyScanning() ? "Husk is checking in the background. You can keep using the app." : "Open Library and add a game folder, ROM folder or emulator folder.", btn: "Back up everything now", act: "all", off: true };
  let tone = "warn", pill = "Not backed up", title = "Nothing is backed up yet";
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(S.lastBackup || "");
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    const stale = (Date.now() - d.getTime()) > 7 * 864e5;
    tone = stale ? "warn" : "good"; pill = stale ? "Backup is old" : "Protected"; title = "Last backup " + ago(d);
  }
  let sub = `${found} items found, about ${fmt(S.sel.allBytes)}${S.sel.allUnknown ? "+" : ""}. Backup goes to ${S.vault || S.dest}.`;
  let bad = false;
  if (S.free >= 0 && S.sel.allBytes > S.free) { sub += ` The destination only has ${fmt(S.free)} free. Files already backed up are skipped, so it may still fit.`; bad = true; }
  return { tone, pill, title, sub, btn: "Back up everything now", act: "all", bad };
}
function renderHome() {
  const el = $("#p-home");
  const h = hero();
  const rootsMatch = d => S.dest && driveLetter(d.root).toUpperCase() === driveLetter(S.dest).toUpperCase();
  let anyDrive = false;
  const cards = S.drives.map(d => {
    const on = rootsMatch(d); if (on) anyDrive = true;
    const used = d.total > 0 ? Math.max(0, Math.min(100, 100 - (d.free / d.total) * 100)) : 0;
    const kind = d.type === "Removable" ? "USB drive" : d.type === "Network" ? "Network drive" : d.system ? "Windows drive" : "Disk";
    return `<div class="drive${on ? " on" : ""}" role="button" tabindex="0" data-drive="${esc(d.root)}">
      <div class="top"><div class="bd">${esc(driveLetter(d.root))}</div><div style="min-width:0"><div class="nm">${esc(d.label || "Local Disk")}</div><div class="ty">${kind}${d.format ? " - " + esc(d.format) : ""}</div></div></div>
      <div class="bar"><i class="${used > 92 ? "full" : ""}" style="width:${used}%"></i></div>
      <div class="fr"><span>${d.free >= 0 ? fmt(d.free) + " free" : ""}</span><span>${d.total >= 0 ? "of " + fmt(d.total) : ""}</span></div>
      <span class="tick">${CHK}</span></div>`;
  }).join("");
  const otherOn = !!S.dest && !anyDrive;
  const other = `<div class="drive other${otherOn ? " on" : ""}" role="button" tabindex="0" data-drive="">
      <div class="top"><div class="bd">+</div><div style="min-width:0"><div class="nm">Another folder</div><div class="ty">${otherOn ? esc(S.dest) : "or a network share like \\\\NAS\\Backups"}</div></div></div>
      <span class="tick">${CHK}</span></div>`;
  const L = S.lists, sc = S.scanning;
  const tile = (k, label, bytes) => `<button class="tile" data-tab="${k}"><div class="n">${sc[k] && !L[k].length ? "..." : L[k].length}</div><div class="cap">${label}</div><div class="d">${L[k].length ? fmt(bytes) : ""}</div></button>`;
  const gb = L.games.reduce((a, g) => a + (g.size > 0 ? g.size : 0), 0);
  const eb = L.emus.reduce((a, e) => a + e.comps.reduce((b, c) => b + (c.size > 0 ? c.size : 0), 0), 0);
  const rb = L.roms.reduce((a, r) => a + r.size, 0);
  const cb = L.clips.reduce((a, c) => a + c.size, 0);
  ensureHome(el);
  setHtml($("#hero"), `<div class="tx"><div class="pill ${h.tone}"><i></i>${h.pill}</div><h2>${esc(h.title)}</h2><p class="${h.bad ? "badtxt" : ""}">${esc(h.sub)}</p></div><div class="go"><button class="btn pri big" data-hero="${h.act}" ${h.off || S.busy ? "disabled" : ""}>${esc(h.btn)}</button></div>`);
  setHtml($("#drives"), cards + other);
  setHtml($("#tiles"), tile("games", "PC games", gb) + tile("emus", "Emulators", eb) + tile("roms", "ROMs", rb) + tile("clips", "Clip folders", cb));
}
// The page skeleton is built once and only the parts whose content changed are replaced,
// so a click can never land on an element that was just thrown away by a refresh.
function ensureHome(el) {
  if (el.dataset.built) return;
  el.dataset.built = "1";
  el.innerHTML = `<div class="card hero" id="hero"></div><div class="sec">Back up to</div><div class="drives" id="drives"></div><div class="sec">What Husk found</div><div class="tiles" id="tiles"></div>
    <details class="opt"><summary>Options</summary><div class="body">
      <label class="sw"><input type="checkbox" id="o-games" ${S.opts.games ? "checked" : ""}><span class="tr"></span><span>Game files <span style="color:var(--muted)">(the installed games themselves, can be large)</span></span></label>
      <label class="sw"><input type="checkbox" id="o-saves" ${S.opts.saves ? "checked" : ""}><span class="tr"></span><span>Save data</span></label>
      <div class="hint">Backups are ordinary folders. You can open them in Explorer without Husk. Open the Library to pick individual games, emulators, ROMs or clips instead of everything.</div>
    </div></details>`;
}
function setHtml(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; } }
$("#p-home").addEventListener("click", e => {
  const hb = e.target.closest("[data-hero]");
  if (hb) { send({ cmd: hb.dataset.hero === "browse" ? "browseDest" : "backup", mode: "all" }); return; }
  const dv = e.target.closest("[data-drive]");
  if (dv) { dv.dataset.drive ? send({ cmd: "setDest", path: dv.dataset.drive }) : send({ cmd: "browseDest" }); return; }
  const tl = e.target.closest("[data-tab]");
  if (tl) go("library", tl.dataset.tab);
});
$("#p-home").addEventListener("change", e => {
  if (e.target.id === "o-games" || e.target.id === "o-saves") {
    S.opts.games = $("#o-games").checked; S.opts.saves = $("#o-saves").checked;
    send({ cmd: "opts", games: S.opts.games, saves: S.opts.saves });
  }
});

/* ===================================================== library */
function itemView(kind, it) {
  switch (kind) {
    case "games": { const n = it.saves.filter(s => s.selected).length; return { title: it.name, sub: fmt(it.size) + (n ? "  |  " + n + (n > 1 ? " saves" : " save") : ""), badge: it.provider, group: it.provider, art: "g" }; }
    case "emus": return { title: it.name, sub: it.systems + "  |  " + fmt(it.size), badge: it.installed ? "Installed" : "Settings only", group: "", art: "e" };
    case "roms": { const byF = S.romGroup === "franchise"; return { title: it.title, sub: byF ? it.system : (it.franchise === "Other" ? fmt(it.size) : it.franchise + "  |  " + fmt(it.size)), badge: it.ext, group: byF ? it.franchise : it.system, art: it.art ? "r" : "" }; }
    default: return { title: it.name, sub: it.summary + "  |  " + fmt(it.size), badge: "", group: "", art: "c" };
  }
}
function artUrl(kind, it, v) { return v.art ? `/art/${v.art}/${it.id}?g=${S.gen[kind]}` : ""; }
function visibleItems(kind) {
  const q = S.q.trim().toLowerCase();
  let out = S.lists[kind].map(it => ({ it, v: itemView(kind, it) }));
  if (q) out = out.filter(x => x.v.title.toLowerCase().includes(q) || x.v.sub.toLowerCase().includes(q) || (x.v.group || "").toLowerCase().includes(q));
  if (kind === "roms") out.sort((a, b) => { let ga = a.v.group, gb = b.v.group; if (S.romGroup === "franchise") { if (ga === "Other") ga = "~"; if (gb === "Other") gb = "~"; } return ga.localeCompare(gb) || a.v.title.localeCompare(b.v.title); });
  return out;
}
function cardHtml(kind, x) {
  const it = x.it, v = x.v, a = artUrl(kind, it, v);
  return `<div class="c${it.checked ? " on" : ""}" data-i="${it.id}"><div class="cover" style="--h:${hue(v.title)}"><div class="ph">${esc((v.title || "?").trim().charAt(0).toUpperCase())}</div>${a ? `<img loading="lazy" alt="" src="${a}" onload="this.classList.add('ok')" onerror="this.classList.remove('ok');this.dataset.fail=1">` : ""}<button class="chk" data-act="chk">${CHK}</button>${v.badge ? `<span class="badge">${esc(v.badge)}</span>` : ""}</div><div class="meta"><div class="t" title="${esc(v.title)}">${esc(v.title)}</div><div class="s">${esc(v.sub)}</div></div></div>`;
}
function renderTabs() {
  const t = $("#libtabs"); if (!t) return;
  t.innerHTML = TABS.map(x => `<button class="tab${S.tab === x.k ? " on" : ""}" data-tab2="${x.k}">${x.label}<span class="k">${S.lists[x.k].length}</span></button>`).join("");
}
function renderLibrary() {
  const el = $("#p-library");
  const T = TABS.find(x => x.k === S.tab);
  el.innerHTML = `<h1 class="pt">Library</h1><div class="psub">Tick covers to choose what goes in a backup, or ignore this page and use the big button on Home. Click a cover for details.</div>
    <div class="tabs" id="libtabs"></div>
    <div class="row" style="margin-bottom:18px">
      <label class="field">${I.search}<input id="q" placeholder="Search" value="${esc(S.q)}"></label>
      ${S.tab === "roms" ? `<select class="sel" id="rg"><option value="console"${S.romGroup === "console" ? " selected" : ""}>Group by console</option><option value="franchise"${S.romGroup === "franchise" ? " selected" : ""}>Group by franchise</option></select>` : ""}
      <button class="btn" data-lib="all">Select all shown</button>
      <button class="btn ghost" data-lib="none">Clear</button>
      <div class="sp"></div>
      <button class="btn" data-lib="rescan">${I.refresh}Rescan</button>
      <button class="btn" data-lib="add">${I.plus}${T.add}</button>
    </div>
    <div id="libbody"></div>`;
  renderTabs();
  renderGrid();
}
function renderGrid() {
  const body = $("#libbody"); if (!body) return;
  const kind = S.tab, vis = visibleItems(kind);
  if (!vis.length) {
    const empties = { games: "No games found. Use \"Add game folder\" to add one by hand.", emus: "No emulators found. Use \"Add emulator folder\" if yours lives somewhere unusual.", roms: "No ROMs found. Use \"Add ROM folder\" to point Husk at your collection.", clips: "No clips found. NVIDIA recordings are normally in Videos\\<game name>." };
    body.innerHTML = `<div class="lib-empty"><b>${S.scanning[kind] ? "Scanning..." : (S.q ? "No matches" : "Nothing here yet")}</b>${S.scanning[kind] ? "This runs in the background. You can keep using Husk." : (S.q ? "Try a different search." : esc(empties[kind]))}</div>`;
    return;
  }
  let html = "", cur = null, open = false;
  const grouped = vis.some(x => x.v.group);
  vis.forEach(x => {
    if (grouped && x.v.group !== cur) {
      if (open) html += "</div>";
      cur = x.v.group;
      const members = vis.filter(y => y.v.group === cur), all = members.every(y => y.it.checked), some = members.some(y => y.it.checked);
      html += `<div class="ghead" data-group="${esc(cur)}"><span class="chk${all ? " on" : some ? " part" : ""}">${CHK}</span><span>${esc(cur)}</span><span class="cnt">${members.length}</span></div><div class="grid">`;
      open = true;
    } else if (!grouped && !open) { html += '<div class="grid">'; open = true; }
    html += cardHtml(kind, x);
  });
  if (open) html += "</div>";
  body.innerHTML = html;
}
function setChecked(kind, ids, on) {
  ids.forEach(i => { if (S.lists[kind][i]) S.lists[kind][i].checked = on; });
  send({ cmd: "check", kind, ids, on });
  renderGrid();
  S.sel[kind] = S.lists[kind].filter(x => x.checked).length;
  renderSelbar();
}
$("#p-library").addEventListener("click", e => {
  const t2 = e.target.closest("[data-tab2]");
  if (t2) { S.tab = t2.dataset.tab2; S.q = ""; renderLibrary(); return; }
  const lb = e.target.closest("[data-lib]");
  if (lb) {
    const a = lb.dataset.lib;
    if (a === "all") setChecked(S.tab, visibleItems(S.tab).map(x => x.it.id), true);
    else if (a === "none") setChecked(S.tab, S.lists[S.tab].filter(x => x.checked).map(x => x.id), false);
    else if (a === "rescan") send({ cmd: "rescan", what: S.tab });
    else if (a === "add") send({ cmd: "addFolder", kind: S.tab });
    return;
  }
  const gh = e.target.closest(".ghead");
  if (gh) {
    const g = gh.dataset.group, ids = visibleItems(S.tab).filter(x => x.v.group === g).map(x => x.it);
    setChecked(S.tab, ids.map(i => i.id), !ids.every(i => i.checked));
    return;
  }
  const card = e.target.closest(".c");
  if (card) {
    const id = +card.dataset.i, it = S.lists[S.tab][id];
    if (!it) return;
    if (e.target.closest(".chk")) { setChecked(S.tab, [id], !it.checked); return; }
    if (S.tab === "clips") { send({ cmd: "openClip", id }); return; }
    openModal(S.tab, id);
  }
});
$("#p-library").addEventListener("input", e => { if (e.target.id === "q") { S.q = e.target.value; clearTimeout(S._qt); S._qt = setTimeout(renderGrid, 90); } });
$("#p-library").addEventListener("change", e => { if (e.target.id === "rg") { S.romGroup = e.target.value; renderGrid(); } });
function afterList(kind) { if (S.page === "library" && S.tab === kind) { renderTabs(); renderGrid(); } else if (S.page === "library") renderTabs(); if (S.page === "home") sched(renderHome, 250); }
function afterItems(kind, items) {
  if (S.page === "library" && S.tab === kind) {
    items.forEach(it => { const c = $(`#libbody .c[data-i="${it.id}"] .s`); if (c) c.textContent = itemView(kind, it).sub; });
  }
  if (S.modal && S.modal.kind === kind && items.some(i => i.id === S.modal.id)) renderModal();
  if (S.page === "home") sched(renderHome, 250);
}
function retryArt() {
  if (S.page !== "library") return;
  const h = window.innerHeight;
  $$("#libbody img[data-fail]").forEach(img => {
    const r = img.getBoundingClientRect();
    if (r.bottom > -200 && r.top < h + 300) { delete img.dataset.fail; img.src = img.src.replace(/&r=\d+/, "") + "&r=" + (Date.now() % 100000); }
  });
}
$("#p-library").addEventListener("scroll", () => { clearTimeout(S._st); S._st = setTimeout(retryArt, 160); });

/* selection bar (library only) */
function renderSelbar() {
  const bar = $("#selbar");
  const n = S.sel.games + S.sel.emus + S.sel.roms + S.sel.clips;
  const show = S.page === "library" && n > 0 && !S.busy;
  bar.classList.toggle("on", show);
  if (!show) return;
  const parts = [];
  if (S.sel.games) parts.push(S.sel.games + (S.sel.games === 1 ? " game" : " games"));
  if (S.sel.emus) parts.push(S.sel.emus + (S.sel.emus === 1 ? " emulator" : " emulators"));
  if (S.sel.roms) parts.push(S.sel.roms + (S.sel.roms === 1 ? " ROM" : " ROMs"));
  if (S.sel.clips) parts.push(S.sel.clips + " clip folder" + (S.sel.clips === 1 ? "" : "s"));
  bar.innerHTML = `<div class="tx"><b>${parts.join(", ")}</b> <span>selected, about ${fmt(S.sel.bytes)}${S.sel.unknown ? "+" : ""}</span></div>
    <button class="btn ghost" data-sel="clear">Clear</button><button class="btn pri" data-sel="go">Back up selected</button>`;
}
$("#selbar").addEventListener("click", e => {
  const b = e.target.closest("[data-sel]"); if (!b) return;
  if (b.dataset.sel === "go") { send({ cmd: "backup", mode: "selected" }); return; }
  ["games", "emus", "roms", "clips"].forEach(k => {
    const ids = S.lists[k].filter(x => x.checked).map(x => x.id);
    if (ids.length) { ids.forEach(i => { S.lists[k][i].checked = false; }); send({ cmd: "check", kind: k, ids, on: false }); S.sel[k] = 0; }
  });
  renderGrid(); renderSelbar();
});

/* ===================================================== details modal */
function openModal(kind, id) { S.modal = { kind, id }; renderModal(); $("#veil").classList.add("on"); }
function closeModal() { S.modal = null; $("#veil").classList.remove("on"); $("#veil").innerHTML = ""; }
function renderModal() {
  const m = S.modal; if (!m) return;
  const it = S.lists[m.kind][m.id]; if (!it) { closeModal(); return; }
  const v = itemView(m.kind, it), a = artUrl(m.kind, it, v);
  let tag = "", kv = "", list = "";
  if (m.kind === "games") {
    tag = it.provider;
    kv = `<span>Location</span><span><a class="lnk" data-open="${esc(it.path)}">${esc(it.path)}</a></span><span>Size on disk</span><span>${fmt(it.size)}</span>`;
    list = `<div class="sub">Save folders to include in backups</div>` + (it.saves.length ? it.saves.map((s, i) => `<div class="sv" data-save="${i}"><span class="chk${s.selected ? " on" : ""}">${CHK}</span><div class="p"><b title="${esc(s.folder)}">${esc(s.folder)}</b><small>${esc(s.source)}</small></div><span class="z">${s.size >= 0 ? fmt(s.size) : "..."}</span></div>`).join("") : `<div class="hint" style="padding:6px 12px">No save folders were found automatically. Use "Add folder" if you know where this game keeps them.</div>`);
  } else if (m.kind === "emus") {
    tag = "Emulator";
    kv = `<span>Systems</span><span>${esc(it.systems)}</span><span>Program</span><span>${it.exe ? `<a class="lnk" data-open="${esc(it.exe)}">${esc(it.exe)}</a>` : "Program folder not found. Only its settings and saves were located."}</span>`;
    list = `<div class="sub">What to back up</div>` + it.comps.map((c, i) => `<div class="sv" data-save="${i}"><span class="chk${c.selected ? " on" : ""}">${CHK}</span><div class="p"><b title="${esc(c.folder)}">${esc(c.label)}</b><small>${esc(c.folder)}</small></div><span class="z">${c.size >= 0 ? fmt(c.size) : "..."}</span></div>`).join("");
  } else {
    tag = it.system;
    kv = `<span>Console</span><span>${esc(it.system)}</span><span>Franchise</span><span>${esc(it.franchise)}</span>${it.header ? `<span>Title in ROM</span><span>${esc(it.header)}</span>` : ""}<span>File</span><span><a class="lnk" data-open="${esc(it.path)}">${esc(it.path)}</a></span><span>Size</span><span>${fmt(it.size)}${it.saves ? " (includes " + it.saves + " save file" + (it.saves > 1 ? "s" : "") + ")" : ""}</span>${it.parts ? `<span>Extra files</span><span>${it.parts}</span>` : ""}`;
  }
  $("#veil").innerHTML = `<div class="modal"><div class="art"><div class="cover" style="--h:${hue(v.title)}"><div class="ph">${esc(v.title.charAt(0).toUpperCase())}</div>${a ? `<img alt="" src="${a}" onload="this.classList.add('ok')">` : ""}</div></div>
    <div class="bd"><h2>${esc(v.title)}</h2><div><span class="tag">${esc(tag)}</span></div><div class="kv">${kv}</div>
    <div class="scroll">${list}</div>
    <div class="mf">${m.kind !== "roms" ? `<button class="btn" data-m="add">${I.plus}Add folder</button>` : ""}<div class="sp"></div><button class="btn" data-m="chk">${it.checked ? "Remove from backup" : "Add to backup"}</button><button class="btn pri" data-m="close">Done</button></div></div></div>`;
}
$("#veil").addEventListener("click", e => {
  if (e.target.id === "veil") { closeModal(); return; }
  const m = S.modal; if (!m) return;
  const op = e.target.closest("[data-open]"); if (op) { send({ cmd: "openFolder", path: op.dataset.open }); return; }
  const sv = e.target.closest("[data-save]");
  if (sv) { const i = +sv.dataset.save, it = S.lists[m.kind][m.id]; const cur = (m.kind === "games" ? it.saves[i].selected : it.comps[i].selected); send({ cmd: "toggleSave", kind: m.kind, id: m.id, index: i, on: !cur }); return; }
  const b = e.target.closest("[data-m]"); if (!b) return;
  if (b.dataset.m === "close") closeModal();
  else if (b.dataset.m === "add") send({ cmd: "addSaveFolder", kind: m.kind, id: m.id });
  else if (b.dataset.m === "chk") { const it = S.lists[m.kind][m.id]; setChecked(m.kind, [m.id], !it.checked); renderModal(); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && S.modal) closeModal(); });

/* ===================================================== restore */
function renderRestore() {
  const el = $("#p-restore");
  const groups = {}; S.backups.forEach(b => { (groups[b.kind] = groups[b.kind] || []).push(b); });
  const o = S.ropt;
  let list = "";
  if (S.backupsScanning && !S.backups.length) list = `<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>`;
  else if (!S.backups.length) list = `<div class="card lib-empty"><b>No Husk backups found</b>Plug in the drive that holds your backup, then press "Find backups". You can also open a backup folder by hand.</div>`;
  else list = Object.keys(groups).map(k => `<div class="list" style="margin-bottom:16px"><div class="lh"><span class="chk${groups[k].every(b => S.rsel.has(b.id)) ? " on" : groups[k].some(b => S.rsel.has(b.id)) ? " part" : ""}" data-rg="${esc(k)}">${CHK}</span>${esc(k)} <span class="cnt">${groups[k].length}</span></div>` +
    groups[k].map(b => `<div class="li" data-b="${b.id}"><span class="chk${S.rsel.has(b.id) ? " on" : ""}">${CHK}</span><div style="min-width:0"><div class="nm">${esc(b.name)}</div><div class="pth" title="${esc(b.dir)}">${esc(b.dir)}</div></div><div class="mu">${esc(b.date)}</div><div class="mu">${fmt(b.size)}</div><div class="mu ${b.complete ? "" : "warn"}">${esc(b.contents)}${b.complete ? "" : " (incomplete!)"}</div></div>`).join("") + `</div>`).join("");
  el.innerHTML = `<h1 class="pt">Restore</h1><div class="psub">Find backups on any connected drive, check that selected files are present and the same size as recorded, or restore them. Legacy backups without a file index get basic folder/manifest checks.</div>
    <div class="row" style="margin-bottom:18px"><button class="btn" data-r="find" ${S.busy || S.backupsScanning ? "disabled" : ""}>${I.refresh}Find backups on all drives</button><button class="btn" data-r="browse">${I.folder}Open backup folder...</button><div class="sp"></div><button class="btn ghost" data-r="all">Select all</button><button class="btn ghost" data-r="none">Clear</button><button class="btn" data-r="verify" ${S.busy || !S.rsel.size ? "disabled" : ""}>Verify selected${S.rsel.size ? " (" + S.rsel.size + ")" : ""}</button></div>
    ${list}
    <div class="card opts">
      <label class="sw"><input type="checkbox" data-ro="games" ${o.games ? "checked" : ""}><span class="tr"></span><span>PC game files</span></label>
      <label class="sw"><input type="checkbox" data-ro="other" ${o.other ? "checked" : ""}><span class="tr"></span><span>Save data, emulator setups, clips and ROMs</span></label>
      <label class="sw"><input type="checkbox" data-ro="safety" ${o.safety ? "checked" : ""}><span class="tr"></span><span>Keep a safety copy of current PC game saves first</span></label>
      <div class="row"><div class="radio${o.custom ? "" : " on"}" data-rc="orig"><i></i>Put everything back where it was</div>
        <div class="radio${o.custom ? " on" : ""}" data-rc="custom"><i></i>Restore into a folder:</div>
        <label class="field" style="min-width:300px"><input id="cdir" placeholder="Choose a folder" value="${esc(o.customDir)}"></label><button class="btn" data-r="bcustom">Browse...</button></div>
      <div class="row"><button class="btn pri" data-r="go" ${S.busy || !S.rsel.size ? "disabled" : ""}>Start restore${S.rsel.size ? " (" + S.rsel.size + ")" : ""}</button>${S.admin ? "" : `<button class="btn" data-r="admin">Restart as administrator</button>`}</div>
    </div>`;
}
$("#p-restore").addEventListener("click", e => {
  const r = e.target.closest("[data-r]");
  if (r) {
    const a = r.dataset.r;
    if (a === "find") send({ cmd: "findBackups" });
    else if (a === "browse") send({ cmd: "browseBackup" });
    else if (a === "bcustom") send({ cmd: "browseCustom" });
    else if (a === "admin") send({ cmd: "restartAdmin" });
    else if (a === "all") { S.backups.forEach(b => S.rsel.add(b.id)); renderRestore(); }
    else if (a === "none") { S.rsel.clear(); renderRestore(); }
    else if (a === "go") send({ cmd: "restore", ids: Array.from(S.rsel), games: S.ropt.games, other: S.ropt.other, safety: S.ropt.safety, custom: S.ropt.custom, customDir: S.ropt.customDir });
    else if (a === "verify") send({ cmd: "verify", ids: Array.from(S.rsel) });
    return;
  }
  const rg = e.target.closest("[data-rg]");
  if (rg) { const g = S.backups.filter(b => b.kind === rg.dataset.rg), all = g.every(b => S.rsel.has(b.id)); g.forEach(b => all ? S.rsel.delete(b.id) : S.rsel.add(b.id)); renderRestore(); return; }
  const li = e.target.closest("[data-b]");
  if (li) { const id = +li.dataset.b; S.rsel.has(id) ? S.rsel.delete(id) : S.rsel.add(id); renderRestore(); return; }
  const rc = e.target.closest("[data-rc]");
  if (rc) { S.ropt.custom = rc.dataset.rc === "custom"; renderRestore(); }
});
$("#p-restore").addEventListener("change", e => { const k = e.target.dataset.ro; if (k) S.ropt[k] = e.target.checked; });
$("#p-restore").addEventListener("input", e => { if (e.target.id === "cdir") { S.ropt.customDir = e.target.value; if (e.target.value) S.ropt.custom = true; } });

/* ===================================================== activity */
function addLog(line) {
  S.log.push(line); if (S.log.length > 600) S.log.shift();
  const b = $("#logbox");
  if (b) { const stick = b.scrollTop + b.clientHeight >= b.scrollHeight - 30; b.textContent += line + "\n"; if (stick) b.scrollTop = b.scrollHeight; }
}
function renderActivity() {
  $("#p-activity").innerHTML = `<h1 class="pt">Activity</h1><div class="psub">Everything Husk does is logged here. The same log is saved to %AppData%\\Husk\\husk.log.</div><div id="logbox"></div>`;
  const b = $("#logbox"); b.textContent = S.log.join("\n") + (S.log.length ? "\n" : ""); b.scrollTop = b.scrollHeight;
}

/* ===================================================== settings */
function renderSettings() {
  const F = S.settings.folders || {};
  const fl = (title, hint, kind) => `<div class="card set"><h3>${title}</h3><div class="hint">${hint}</div><div class="flist">${(F[kind] || []).length ? F[kind].map(p => `<div class="it">${I.folder}<span title="${esc(p)}">${esc(p)}</span><button class="xbtn" data-rm="${kind}" data-p="${esc(p)}" title="Remove">${I.x}</button></div>`).join("") : `<div class="none">None added</div>`}</div><button class="btn" data-add="${kind}">${I.plus}Add folder</button></div>`;
  $("#p-settings").innerHTML = `<h1 class="pt">Settings</h1><div class="psub">Everything is detected automatically. These are only for things Husk can't find by itself.</div>
    ${fl("Extra game folders", "Old, cracked or portable games and anything the launchers don't know about.", "games")}
    ${fl("Extra ROM folders", "Folders that contain ROMs or game images (subfolders are included).", "roms")}
    ${fl("Extra emulator folders", "Folders that contain an emulator (searched a few levels deep).", "emus")}
    ${fl("Extra clip folders", "Folders with game recordings or screenshots, for example an OBS or Xbox Game Bar folder.", "clips")}
    <div class="card set"><h3>Cover art</h3><div class="hint">Steam games get high-resolution covers automatically. For other games, a free key from steamgriddb.com (Preferences, API) gives much better coverage.</div>
      <div class="row"><label class="field" style="flex:1;max-width:460px"><input id="gk" placeholder="SteamGridDB API key (optional)" value="${esc(S.settings.gridKey || "")}"></label><button class="btn" data-set="key">Save key</button></div></div>
    <div class="card set"><h3>Tools</h3><div class="row" style="margin-top:10px"><button class="btn" data-set="data">Open Husk data folder</button><button class="btn" data-set="art">Clear cover-art cache</button></div></div>`;
}
$("#p-settings").addEventListener("click", e => {
  const a = e.target.closest("[data-add]"); if (a) { send({ cmd: "addFolder", kind: a.dataset.add }); return; }
  const r = e.target.closest("[data-rm]"); if (r) { send({ cmd: "removeFolder", kind: r.dataset.rm, path: r.dataset.p }); return; }
  const s = e.target.closest("[data-set]"); if (!s) return;
  if (s.dataset.set === "key") { send({ cmd: "saveKey", key: $("#gk").value }); toast("Cover-art key saved"); }
  else if (s.dataset.set === "data") send({ cmd: "openDataFolder" });
  else if (s.dataset.set === "art") { send({ cmd: "clearArt" }); toast("Cover-art cache cleared"); }
});

/* ===================================================== progress dock + toast */
function renderDock() {
  const d = $("#dock");
  d.classList.toggle("on", S.busy);
  if (!S.busy) { d.innerHTML = ""; return; }
  d.innerHTML = `<div class="tx"><div class="st" id="dtext"></div><div class="bar"><i id="dbar"></i></div></div><div class="pc" id="dpct"></div>
    <button class="btn" data-d="pause">${S.paused ? "Resume" : "Pause"}</button><button class="btn danger" data-d="cancel">Cancel</button>`;
  updateDock();
}
function updateDock() {
  const t = $("#dtext"); if (!t) return;
  t.textContent = (S.paused ? "Paused - " : "") + S.progress.text;
  $("#dbar").style.width = S.progress.pct + "%";
  $("#dpct").textContent = S.progress.pct + "%";
}
$("#dock").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) send({ cmd: b.dataset.d }); });
function toast(t) { const el = document.createElement("div"); el.className = "toast"; el.textContent = t; $("#toast").appendChild(el); setTimeout(() => el.remove(), 2600); }

/* ===================================================== in-page dialogs (replace the grey Windows message boxes) */
const dlgQueue = [];
function showDialog(m) { dlgQueue.push(m); if (!$("#dlg").classList.contains("on")) nextDialog(); }
function nextDialog() {
  const m = dlgQueue.shift(), d = $("#dlg");
  if (!m) { d.classList.remove("on"); d.innerHTML = ""; d._id = 0; return; }
  d.classList.add("on");
  d._id = m.id;
  d.innerHTML = `<div class="dbox"><h3>${esc(m.title)}</h3><div class="dtx">${esc(m.text)}</div><div class="mf">${m.no ? `<button class="btn" data-dlg="0">${esc(m.no)}</button>` : ""}<button class="btn pri" data-dlg="1">${esc(m.yes)}</button></div></div>`;
}
function answerDialog(ok) { const d = $("#dlg"); if (d._id) send({ cmd: "confirmResult", id: d._id, ok }); nextDialog(); }
$("#dlg").addEventListener("click", e => { const b = e.target.closest("[data-dlg]"); if (b) answerDialog(b.dataset.dlg === "1"); });
document.addEventListener("keydown", e => {
  if (!$("#dlg").classList.contains("on")) return;
  if (e.key === "Escape") answerDialog(false); else if (e.key === "Enter") answerDialog(true);
});

/* ===================================================== boot */
renderSide(); renderHome(); renderLibrary(); renderRestore(); renderActivity(); renderSettings();
go("home");
send({ cmd: "ready" });
