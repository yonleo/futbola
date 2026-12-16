import type { Career, Fixture } from '../domain/types';
import { ClubName } from '../components/ClubName';
import { MatchDetails } from '../components/MatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function DashboardScreen({ career, onSquad, currentDate }: { career: Career; onSquad: () => void; currentDate?: string }) {
  const club = career.clubs.find(item => item.id === career.managedClubId);
  if (!club) return <p className="error" role="alert">Clube da carreira não encontrado.</p>;
  const clubs = new Map(career.clubs.map(item => [item.id, item]));
  const ownMatches = career.fixtures.filter(fixture => fixture.homeId === club.id || fixture.awayId === club.id);
  const upcoming = ownMatches.filter(fixture => !fixture.result).sort((a, b) => a.date && b.date ? a.date.localeCompare(b.date) : a.round - b.round).slice(0, 5);
  const lastMatch = ownMatches.filter(fixture => fixture.result).sort((a, b) => a.date && b.date ? b.date.localeCompare(a.date) : b.round - a.round)[0];
  const remaining = career.fixtures.filter(fixture => !fixture.result);
  const nextRound = remaining.length ? Math.min(...remaining.map(fixture => fixture.round)) : null;
  const hasBye = !currentDate && nextRound !== null && !ownMatches.some(fixture => fixture.round === nextRound);
  return <div className="dashboard-layout">
    <RetroPanel title="Meu clube" className="club-overview" aside={<button type="button" onClick={onSquad}>Ver elenco e tática</button>}>
      <div className="club-overview-name"><ClubName club={club} /></div>
      <dl className="club-facts">
        {currentDate && <div><dt>Data atual</dt><dd><time dateTime={currentDate}>{currentDate.split('-').reverse().join('/')}</time></dd></div>}
        <div><dt>Estádio</dt><dd>{club.stadium}</dd></div>
        <div><dt>Capacidade</dt><dd>{club.capacity.toLocaleString('pt-BR')} pessoas</dd></div>
        <div><dt>Competição</dt><dd>{career.competition.name} · {career.competition.season}</dd></div>
      </dl>
    </RetroPanel>
    <RetroPanel title="Próximos confrontos" className="upcoming-matches">
      {hasBye && <p className="muted">Seu clube folga na rodada {nextRound}.</p>}
      {upcoming.length ? <RetroTable<Fixture>
        caption={`Próximos confrontos de ${club.name}`}
        className="upcoming-table"
        rows={upcoming}
        rowKey={fixture => fixture.id}
        columns={[
          ...(currentDate ? [{ key: 'date', label: 'Data', value: (fixture: Fixture) => fixture.date ?? '', render: (fixture: Fixture) => fixture.date?.split('-').reverse().join('/') ?? '—' }, { key: 'competition', label: 'Competição', value: (fixture: Fixture) => career.competitions?.find(item => item.id === fixture.competitionId)?.name ?? career.competition.name }] : [{ key: 'round', label: 'Rodada', numeric: true, value: (fixture: Fixture) => fixture.round }]),
          { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.homeId)!} /> },
          { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.awayId)!} /> },
        ]}
      /> : <p className="muted">Não há mais confrontos do seu clube nesta temporada.</p>}
    </RetroPanel>
    <RetroPanel title="Último resultado" className="last-match" aside={lastMatch ? <span className="muted">{currentDate && lastMatch.date ? lastMatch.date.split('-').reverse().join('/') : `Rodada ${lastMatch.round}`}</span> : undefined}>
      {lastMatch ? <MatchDetails career={career} fixture={lastMatch} /> : <p className="muted">Seu clube ainda não disputou uma partida.</p>}
    </RetroPanel>
  </div>;
}
