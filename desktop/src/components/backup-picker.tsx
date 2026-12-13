export function BackupPicker({ games, selected, disabled, formatBytes, onToggle }: {
  games: HuskGame[];
  selected: Set<string>;
  disabled: boolean;
  formatBytes: (value: number) => string;
  onToggle: (installPath: string) => void;
}) {
  if (games.length === 0) return <div className="empty card">No games are available yet. Scan the Library first.</div>;
  return <div className="game-list">
    {games.map((game) => {
      const checked = selected.has(game.installPath);
      return <label key={game.installPath} className={`game-row selectable ${checked ? 'selected' : ''}`}>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggle(game.installPath)} />
        <div className="game-main">
          <div className="game-title"><span className="provider">{game.provider}</span><strong>{game.name}</strong>
            {game.saves.length > 0 && <span className="tag">{game.saves.length} save folder{game.saves.length === 1 ? '' : 's'}</span>}
          </div>
          <div className="game-path" title={game.installPath}>{game.installPath}</div>
        </div>
        <div className="game-side"><span>{game.size > 0 ? formatBytes(game.size) : 'Size unknown'}</span></div>
      </label>;
    })}
  </div>;
}
