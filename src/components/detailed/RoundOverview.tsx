import type { Career } from '../../domain/types';
import type { DetailedRound } from '../../domain/detailedTypes';
import { liveStandings } from '../../domain/liveStandings';
import RetroPanel from '../layout/RetroPanel';
import RetroTable from '../layout/RetroTable';
import { matchClock } from './MatchScoreboard';
export default function RoundOverview({ career, round, onSelect }: { career: Career; round: DetailedRound; onSelect: (id: string) => void }) {
  const baseline = { ...career, fixtures: career.fixtures.map(fixture => fixture.round === round.round ? { ...fixture, result: null } : fixture) };
  const rows = liveStandings(baseline, round);
  const name = (id: string) => career.clubs.find(club => club.id === id)?.name ?? id;
  return <div className="round-overview">
    <RetroPanel title={round.status === 'finished' ? 'Placares finais da rodada' : 'Jogos da rodada'}>
      <div className="round-scoreboard">{round.matches.map(({ fixtureId, state }) => <button key={fixtureId} type="button" onClick={() => onSelect(fixtureId)} aria-label={`Acompanhar ${name(state.home.id)} contra ${name(state.away.id)}`}>
        <span>{name(state.home.id)}</span><strong className="numeric">{state.result.homeGoals} × {state.result.awayGoals}</strong><span>{name(state.away.id)}</span><small>{state.status === 'finished' ? 'Fim' : matchClock(state.minute)}</small>
      </button>)}</div>
    </RetroPanel>
    <RetroPanel title={round.status === 'finished' ? 'Classificação após a rodada' : 'Tabela ao vivo'}>
      <p className="table-help">Variação comparada ao início da rodada. Placares parciais são apenas uma projeção, sem gravar resultados.</p>
      <RetroTable caption="Classificação projetada com os placares desta rodada" rows={rows} rowKey={row => row.clubId} rowClass={row => row.clubId === career.managedClubId ? 'own-row' : ''} className="live-standings" columns={[
        { key: 'rank', label: '#', numeric: true, value: row => row.rank },
        { key: 'movement', label: 'Variação', value: row => row.movement, render: row => <span aria-label={row.movement > 0 ? `Subiu ${row.movement}` : row.movement < 0 ? `Caiu ${-row.movement}` : 'Sem mudança'}>{row.movement > 0 ? `↑ ${row.movement}` : row.movement < 0 ? `↓ ${-row.movement}` : '—'}</span> },
        { key: 'name', label: 'Clube', value: row => row.name },
        { key: 'points', label: 'P', numeric: true, value: row => row.points },
        { key: 'played', label: 'J', numeric: true, value: row => row.played },
        { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
        { key: 'difference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
      ]} />
    </RetroPanel>
  </div>;
}
