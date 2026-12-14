import { useState } from 'react';

export function SettingsView({ settings, onSaveKey, onClearArt, onOpenData, onAddFolder, onRemoveFolder }: {
  settings: HuskSettings | null;
  onSaveKey: (key: string) => Promise<void> | void;
  onClearArt: () => Promise<void> | void;
  onOpenData: () => Promise<void> | void;
  onAddFolder: (kind: HuskLibraryFolderKind) => Promise<void> | void;
  onRemoveFolder: (kind: HuskLibraryFolderKind, folder: string) => Promise<void> | void;
}) {
  const [key, setKey] = useState(settings?.gridKey || '');
  const kinds: Array<{ kind: HuskLibraryFolderKind; label: string }> = [
    { kind: 'games', label: 'Game folders' },
    { kind: 'emulators', label: 'Emulator folders' },
    { kind: 'roms', label: 'ROM folders' },
    { kind: 'clips', label: 'Clip folders' },
  ];
  return <div className="settings-grid">
    <div className="card"><div className="section-head"><div><h2>Cover art</h2><p className="muted">SteamGridDB key is optional. Without it Husk uses Steam and libretro art where available. The key is stored locally in your Husk settings.</p></div></div>
      <div className="field-row"><input className="text-input" value={key} onChange={(e) => setKey(e.target.value)} placeholder="SteamGridDB API key (optional)" /><button className="button" onClick={() => void onSaveKey(key)}>Save key</button><button className="button secondary" onClick={() => void onClearArt()}>Clear cached art</button></div>
      <p className="muted" style={{marginTop:10}}>Current: {settings?.gridKey ? 'Key saved locally.' : 'No key saved.'}</p>
    </div>
    <div className="card"><div className="section-head"><div><h2>Library folders</h2><p className="muted">Add folders Husk should scan. Removing a folder only removes it from scanning.</p></div><button className="button secondary" onClick={() => void onOpenData()}>Open Husk data folder</button></div>
      <div className="folder-groups">{kinds.map(({ kind, label }) => {
        const items = settings?.folders?.[kind] || [];
        return <div key={kind} className="folder-group"><div className="folder-group-head"><strong>{label}</strong><button className="button secondary small" onClick={() => void onAddFolder(kind)}>Add folder</button></div>
          {items.length === 0 ? <p className="muted">No extra folders.</p> : <div className="folder-list">{items.map((folder) => <div key={folder} className="folder-row"><span title={folder}>{folder}</span><button className="button secondary small" onClick={() => void onRemoveFolder(kind, folder)}>Remove</button></div>)}</div>}
        </div>;
      })}</div>
    </div>
    <div className="card"><div className="section-head"><div><h2>About this build</h2><p className="muted">Desktop Next.js/Electron port. Backups remain local plain files compatible with legacy Husk/GameVault layouts. C# build remains the fallback until real end-to-end backup/restore validation is complete.</p></div></div>
      <div className="meta-list"><div className="meta-row"><span>Data folder</span><code>{settings ? 'See “Open Husk data folder”' : '...'}</code></div><div className="meta-row"><span>Destination</span><code>{settings?.destination || 'Not set'}</code></div></div>
    </div>
  </div>;
}
