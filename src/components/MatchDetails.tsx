import type { Career, Fixture } from '../domain/types';
import RetroTable from './layout/RetroTable';

type StatRow = { key: string; label: string; home: number; away: number; decimal?: boolean };

export function MatchDetails({ career, fixture, live = false }: { career: Career; fixture: Fixture; live?: boolean }) {
  const home = career.clubs.find(club => club.id === fixture.homeId);
  const away = career.clubs.find(club => club.id === fixture.awayId);
  if (!home || !away) return <p className="muted">Clubes da partida não encontrados.</p>;
  const result = fixture.result;
  const players = new Map(career.clubs.flatMap(club => club.players).map(player => [player.id, player]));
  const goals = result?.events.filter(event => event.type === 'goal') ?? [];
  const stats: StatRow[] = result ? [
    { key: 'shots', label: 'Finalizações', home: result.homeStats.shots, away: result.awayStats.shots },
    { key: 'on-target', label: 'No alvo', home: result.homeStats.onTarget, away: result.awayStats.onTarget },
    { key: 'xg', label: 'xG (modelo de teste)', home: result.homeStats.xg, away: result.awayStats.xg, decimal: true },
  ] : [];
  const format = (row: StatRow, value: number) => row.decimal
    ? value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : value;
  return <div className="match-details">
    <div className="scoreline">
      <span>{home.name}</span>
      <strong aria-label={result ? `${result.homeGoals} a ${result.awayGoals}` : 'A jogar'}>
        {result ? `${result.homeGoals} × ${result.awayGoals}` : '×'}
      </strong>
      <span>{away.name}</span>
    </div>
    {!result ? <p className="muted">A jogar · {home.stadium}</p> : <>
      <RetroTable<StatRow>
        caption={`Estatísticas: ${home.name} e ${away.name}`}
        className="match-stats"
        rows={stats}
        rowKey={row => row.key}
        columns={[
          { key: 'stat', label: 'Estatística', value: row => row.label },
          { key: 'home', label: home.name, numeric: true, value: row => row.home, render: row => format(row, row.home) },
          { key: 'away', label: away.name, numeric: true, value: row => row.away, render: row => format(row, row.away) },
        ]}
      />
      <h3>Gols</h3>
      {goals.length ? <ul className="goal-list">{goals.map((goal, index) => <li key={`${goal.minute}-${index}`}>
        <span className="goal-minute">{goal.minute}′</span>
        <span>{players.get(goal.playerId)?.name ?? 'Jogador'} <span className="muted">({goal.teamId === home.id ? home.name : away.name})</span></span>
      </li>)}</ul> : <p className="muted">Sem gols.</p>}
      {live && <>
        <h3>Eventos da partida</h3>
        {result.events.length ? <ol className="match-events">{result.events.map((event, index) => <li key={`${event.minute}-${index}`}>
          <span className="goal-minute">{event.minute}′</span>{' '}
          {event.type === 'goal' ? 'Gol' : 'Finalização'} de {players.get(event.playerId)?.name ?? 'Jogador'}{' '}
          <span className="muted">({event.teamId === home.id ? home.name : away.name})</span>
        </li>)}</ol> : <p className="muted">Nenhum evento até este minuto.</p>}
      </>}
    </>}
  </div>;
}
