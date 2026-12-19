import type { Career, DetailedCareer, Fixture } from '../domain/types';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';
import { daysBetween } from '../domain/dates';
import type { CalendarCareer } from '../domain/calendarTypes';
import { reputationTier } from '../domain/reputation';
import { ClubName } from '../components/ClubName';
import { MatchDetails } from '../components/MatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function DashboardScreen({ calendar, detailed, career, onSquad, currentDate }: { calendar?: CalendarCareer | null; detailed?: DetailedCareer | null; career: Career; onSquad: () => void; currentDate?: string }) {
  const club = career.clubs.find(item => item.id === career.managedClubId);
  if (!club) return <p className="error" role="alert">Clube da carreira não encontrado.</p>;
  const living = calendar?.living?.clubs[club.id];
  const clubs = new Map(career.clubs.map(item => [item.id, item]));
  const ownMatches = career.fixtures.filter(fixture => fixture.homeId === club.id || fixture.awayId === club.id);
  const upcoming = ownMatches.filter(fixture => !fixture.result).sort((a, b) => a.date && b.date ? a.date.localeCompare(b.date) : a.round - b.round).slice(0, 5);
  const lastMatch = ownMatches.filter(fixture => fixture.result).sort((a, b) => a.date && b.date ? b.date.localeCompare(a.date) : b.round - a.round)[0];
  const remaining = career.fixtures.filter(fixture => !fixture.result);
  const nextRound = remaining.length ? Math.min(...remaining.map(fixture => fixture.round)) : null;
  const hasBye = !currentDate && nextRound !== null && !ownMatches.some(fixture => fixture.round === nextRound);
  const postponements = (calendar?.global?.postponements ?? []).filter(item => item.clubIds.includes(club.id)).slice(-5).reverse();
  const dateLabel = (date: string) => date.split('-').reverse().join('/');
  const detailedResult = lastMatch ? calendar?.results[lastMatch.id] ?? detailed?.results[lastMatch.id] : undefined;
  const playerNames = new Map([...career.clubs.flatMap(item => item.players), ...Object.values(calendar?.market?.registry ?? {})].map(player => [player.id, player.name]));
  const stadiumProjects = calendar?.origin.rulesVersion === 'ux-stadium-setpieces-1'
    ? calendar.stadiumProjects?.filter(project => project.clubId === club.id) ?? [] : [];
  const activeProject = stadiumProjects.find(project => project.status === 'active');
  const completedProject = [...stadiumProjects].reverse().find(project => project.status === 'completed');
  const decimal = (value: number, digits = 1) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return <div className="dashboard-layout">
    <RetroPanel title="Meu clube" className="club-overview" aside={<button type="button" onClick={onSquad}>Ver elenco e tática</button>}>
      <div className="club-overview-name"><ClubName club={club} /></div>
      <dl className="club-facts">
        {currentDate && <div><dt>Data atual</dt><dd><time dateTime={currentDate}>{currentDate.split('-').reverse().join('/')}</time></dd></div>}
        <div><dt>Estádio</dt><dd>{club.stadium}</dd></div>
        <div><dt>Capacidade</dt><dd>{club.capacity.toLocaleString('pt-BR')} pessoas</dd></div>
        <div><dt>Competição</dt><dd>{career.competition.name} · {career.competition.season}</dd></div>
        {living && <>
          <div><dt>Reputação do clube</dt><dd>{living.reputation.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} / 100 · {reputationTier(living.reputation.value)}</dd></div>
          <div><dt>Aprovação da diretoria</dt><dd>{living.board.boardApproval.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} / 100</dd></div>
          <div><dt>Aprovação da torcida</dt><dd>{living.board.fanApproval.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} / 100</dd></div>
          <div><dt>Meta na liga</dt><dd>{living.board.targetPosition}º lugar</dd></div>
        </>}
      </dl>
      {(activeProject || completedProject) && <section className="ux-stadium-notices" aria-label="Obras do estádio">
        <h3>Obras do estádio</h3>
        {activeProject && <p role="status">Ampliação em andamento: +{activeProject.seatsAdded.toLocaleString('pt-BR')} lugares, capacidade final {activeProject.targetCapacity.toLocaleString('pt-BR')}. Iniciada em {dateLabel(activeProject.startDate)}, conclusão prevista em <time dateTime={activeProject.completionDate}>{dateLabel(activeProject.completionDate)}</time>; {Math.max(0, daysBetween(calendar!.currentDate, activeProject.completionDate))} dias civis restantes. A capacidade atual permanece disponível.</p>}
        {completedProject && <p role="status">Ampliação concluída em <time dateTime={completedProject.completedDate ?? completedProject.completionDate}>{dateLabel(completedProject.completedDate ?? completedProject.completionDate)}</time>: +{completedProject.seatsAdded.toLocaleString('pt-BR')} lugares, capacidade entregue {completedProject.targetCapacity.toLocaleString('pt-BR')}.</p>}
      </section>}
      {living && <section aria-label="Avisos da diretoria e da torcida">
        <h3>Avisos</h3>
        {living.commercial.boycott && <p role="status">Torcida em boicote: reveja a política de ingressos.</p>}
        {living.board.warnings.length ? <ul>{living.board.warnings.map((warning, index) => <li key={`${warning.type}-${index}`}>{warning.message}</li>)}</ul> : <p className="muted">Nenhum aviso no momento.</p>}
      </section>}
    </RetroPanel>
    <RetroPanel title="Próximos confrontos" className="upcoming-matches">
      {postponements.length > 0 && <section className="global-postponements" aria-label="Remarcações do seu clube">
        <h3>Jogos remarcados</h3>
        <ul>{postponements.map(item => {
          const fixture = calendar?.fixtures.find(match => match.id === item.fixtureId);
          return <li key={item.id}>
            {fixture ? `${clubs.get(fixture.homeId)?.name ?? fixture.homeId} × ${clubs.get(fixture.awayId)?.name ?? fixture.awayId}` : 'Partida do clube'}
            {' · '}<time dateTime={item.from}>{dateLabel(item.from)}</time>{' para '}<time dateTime={item.to}>{dateLabel(item.to)}</time>
            {' · '}{item.reason}
          </li>;
        })}</ul>
      </section>}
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
      {lastMatch && detailedResult ? <div className="ux-last-result-summary">
        <p className="muted">{(calendar?.global?.competitions ?? calendar?.origin.competitions ?? detailed?.competitions ?? career.competitions)?.find(item => item.id === lastMatch.competitionId)?.name ?? career.competition.name}</p>
        <div className="scoreline"><span>{clubs.get(lastMatch.homeId)?.name ?? lastMatch.homeId}</span>
          <strong aria-label={`${detailedResult.homeGoals} a ${detailedResult.awayGoals}`}>{detailedResult.homeGoals} × {detailedResult.awayGoals}</strong>
          <span>{clubs.get(lastMatch.awayId)?.name ?? lastMatch.awayId}</span></div>
        <h3>Gols</h3>
        {detailedResult.events.some(event => event.type === 'goal') ? <ul className="goal-list">{detailedResult.events.filter(event => event.type === 'goal').map(event => <li key={event.id}>
          <span className="goal-minute">{event.minute}′</span>{' '}{playerNames.get(event.playerId ?? '') ?? event.playerId ?? 'Autor não identificado'}{' '}
          <span className="muted">({clubs.get(event.teamId)?.name ?? event.teamId})</span>
        </li>)}</ul> : <p className="muted">Sem gols.</p>}
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Resumo das estatísticas do último resultado"><table className="retro-table ux-last-result-stats">
          <caption className="sr-only">Resumo das estatísticas do último resultado</caption>
          <thead><tr><th scope="col">Estatística</th><th scope="col">{clubs.get(lastMatch.homeId)?.name ?? lastMatch.homeId}</th><th scope="col">{clubs.get(lastMatch.awayId)?.name ?? lastMatch.awayId}</th></tr></thead>
          <tbody>
            <tr><th scope="row">Posse de bola</th><td>{decimal(detailedResult.homeStats.possession)}%</td><td>{decimal(detailedResult.awayStats.possession)}%</td></tr>
            <tr><th scope="row">Finalizações</th><td>{detailedResult.homeStats.shots}</td><td>{detailedResult.awayStats.shots}</td></tr>
            <tr><th scope="row">xG</th><td>{decimal(detailedResult.homeStats.xg, 2)}</td><td>{decimal(detailedResult.awayStats.xg, 2)}</td></tr>
          </tbody>
        </table></div>
        <details key={lastMatch.id} className="ux-last-result-details"><summary>Ver detalhes da partida</summary>
          <DetailedMatchDetails career={career} result={detailedResult} homeId={lastMatch.homeId} awayId={lastMatch.awayId} />
        </details>
      </div> : lastMatch ? <MatchDetails career={career} fixture={lastMatch} /> : <p className="muted">Seu clube ainda não disputou uma partida.</p>}
    </RetroPanel>
  </div>;
}
