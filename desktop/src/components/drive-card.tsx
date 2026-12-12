export function DriveCard({ drive, selected, disabled, formatBytes, onSelect }: {
  drive: HuskDrive;
  selected: boolean;
  disabled: boolean;
  formatBytes: (value: number) => string;
  onSelect: () => void;
}) {
  const used = drive.total > 0 ? Math.min(100, Math.max(0, 100 - (drive.free / drive.total) * 100)) : 0;
  return <button className={`drive-card ${selected ? 'selected' : ''}`} onClick={onSelect} disabled={disabled}>
    <div className="drive-top"><div className="drive-letter">{drive.root.replace(/[\\/]+$/, '')}</div><div className="drive-description"><strong>{drive.label || 'Local disk'}</strong><span>{drive.type}{drive.format ? ` · ${drive.format}` : ''}</span></div>{selected && <span className="check">✓</span>}</div>
    <div className="meter"><i style={{ width: `${used}%` }} /></div><div className="drive-space"><span>{formatBytes(drive.free)} free</span><span>of {formatBytes(drive.total)}</span></div>
  </button>;
}
