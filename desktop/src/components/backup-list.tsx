import { plural } from '@/lib/plural';

export function BackupList({ backups, selected, verification, verifying, formatBytes, onToggle }: {
  backups: HuskBackup[];
  selected: Set<string>;
  verification: Record<string, HuskVerifyResult>;
  verifying: boolean;
  formatBytes: (value: number) => string;
  onToggle: (id: string) => void;
}) {
  if (backups.length === 0) return <div className="empty card">No Husk or GameVault backups were found on the connected drives.</div>;
  return <div className="backup-list">
    {backups.map((backup) => {
      const result = verification[backup.id];
      const isSelected = selected.has(backup.id);
      return <label key={backup.id} className={`backup-row ${isSelected ? 'selected' : ''}`}>
        <input type="checkbox" checked={isSelected} disabled={verifying} onChange={() => onToggle(backup.id)} />
        <div className="backup-main">
          <div className="backup-title"><strong>{backup.name}</strong><span className="tag">{backup.kind}</span>
            {!backup.complete && <span className="tag warn">incomplete</span>}
            {backup.integrity && <span className="tag">integrity</span>}
          </div>
          <div className="backup-meta">
            <span>{backup.provider || 'Unknown source'}</span>
            <span>{backup.date || 'No backup date'}</span>
            <span>{formatBytes(backup.size)}</span>
            <span>{backup.contents || plural(backup.folderCount, 'folder')}</span>
          </div>
          <div className="backup-path" title={backup.directory}>{backup.directory}</div>
          {result && <div className={`backup-result ${result.hasErrors ? 'bad' : 'good'}`}>{result.summary}</div>}
          {result?.issues?.length ? <ul className="backup-issues">
            {result.issues.slice(0, 5).map((issue) => <li key={issue}>{issue}</li>)}
            {result.issues.length > 5 && <li>and {result.issues.length - 5} more…</li>}
          </ul> : null}
        </div>
      </label>;
    })}
  </div>;
}
