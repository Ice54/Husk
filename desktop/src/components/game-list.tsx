export function GameList({ games, formatBytes, onOpen }: {
  games: HuskGame[];
  formatBytes: (value: number) => string;
  onOpen: (folder: string) => void;
}) {
  if (games.length === 0) return <div className="empty card">No installed games were found in the scanned launchers and folders.</div>;
  return <div className="game-list">
    {games.map((game) => <div key={game.installPath} className="game-row">
      <div className="game-main">
        <div className="game-title"><span className={`provider provider-${game.provider.toLowerCase().replace(/[^a-z]/g, '')}`}>{game.provider}</span><strong>{game.name}</strong>
          {game.saves.length > 0 && <span className="tag">{game.saves.length} save folder{game.saves.length === 1 ? '' : 's'}</span>}
        </div>
        <div className="game-path" title={game.installPath}>{game.installPath}</div>
        {game.saves.length > 0 && <div className="game-saves">{game.saves.map((save) => <span key={save.folder} title={save.folder}>{save.source}</span>)}</div>}
      </div>
      <div className="game-side">
        <span>{game.size > 0 ? formatBytes(game.size) : 'Size unknown'}</span>
        <button className="button secondary small" onClick={() => onOpen(game.installPath)}>Open folder</button>
      </div>
    </div>)}
  </div>;
}
