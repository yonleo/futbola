import { validateLineup } from '../domain/game';
import type { RoundSession } from '../domain/round';
import type { Career, Fixture } from '../domain/types';
import { ClubName } from '../components/ClubName';
import { MatchDetails } from '../components/MatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function LiveRoundScreen({ career, session, paused, onStart, onPause, onResume, onStep, onFinish }: {
  career: Career;
  session: RoundSession | null;
  paused: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStep: () => void;
  onFinish: () => void;
}) {
  const clubs = new Map(career.clubs.map(club => [club.id, club]));
  const isOwn = (fixture: Fixture) => fixture.homeId === career.managedClubId || fixture.awayId === career.managedClubId;
  const remaining = career.fixtures.filter(fixture => !fixture.result);
  const nextRound = remaining.length ? Math.min(...remaining.map(fixture => fixture.round)) : null;
  const nextMatch = remaining.find(fixture => fixture.round === nextRound && isOwn(fixture));
  const club = clubs.get(career.managedClubId);
  const lineupError = club ? validateLineup(club, career.lineup) : 'Clube da carreira não encontrado.';
  if (!session) return <RetroPanel title="Rodada ao vivo" className="live-round-screen">
    {nextRound === null ? <p className="muted">A temporada foi encerrada. Consulte os resultados em Competições.</p> : <>
      <p className="muted">Rodada {nextRound}</p>
      {nextMatch ? <MatchDetails career={career} fixture={nextMatch} /> : <p>Seu clube folga nesta rodada. Você pode acompanhar as outras partidas da liga.</p>}
      <p className="live-help">Acompanhe minuto a minuto, pause ou finalize a rodada. Para simular direto, use Jogar rodada na barra da carreira.</p>
      <button type="button" className="primary" disabled={!!lineupError} onClick={onStart}>Iniciar ao vivo</button>
      {lineupError && <p className="error">Corrija a escalação: {lineupError}</p>}
    </>}
  </RetroPanel>;

  // Partial results stay in presentation only; never mutate Career or expose a partial save.
  const matches: Fixture[] = session.matches.map(match => {
    const fixture = career.fixtures.find(item => item.id === match.fixtureId);
    return {
      id: match.fixtureId,
      round: session.round,
      homeId: fixture?.homeId ?? match.state.home.id,
      awayId: fixture?.awayId ?? match.state.away.id,
      result: match.state.result,
    };
  });
  const selected = matches.find(isOwn) ?? matches[0];
  const finished = session.minute >= 90;
  const ownBye = !matches.some(isOwn);
  return <div className="live-round-layout">
    <RetroPanel title={`Rodada ${session.round} ao vivo`} className="live-round-screen" aside={<span className="live-minute">{session.minute}′ · {finished ? 'Encerrada' : paused ? 'Pausada' : 'Em andamento'}</span>}>
      <div className="live-controls" aria-label="Controles da rodada ao vivo">
        <button type="button" onClick={paused ? onResume : onPause} disabled={finished}>{paused ? 'Continuar' : 'Pausar'}</button>
        <button type="button" onClick={onStep} disabled={!paused || finished}>Avançar minuto</button>
        <button type="button" className="primary" onClick={onFinish} disabled={finished}>Finalizar rodada</button>
      </div>
      <RetroTable<Fixture>
        caption={`Placares ao vivo da rodada ${session.round}`}
        className="games-table live-games-table"
        rows={matches}
        rowKey={fixture => fixture.id}
        rowClass={fixture => isOwn(fixture) ? 'own-row' : ''}
        columns={[
          { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.homeId)!} /> },
          { key: 'score', label: 'Placar', value: fixture => fixture.result!.homeGoals + fixture.result!.awayGoals, render: fixture => <strong className="score-cell" aria-label={`${fixture.result!.homeGoals} a ${fixture.result!.awayGoals}`}>{fixture.result!.homeGoals} × {fixture.result!.awayGoals}</strong> },
          { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.awayId)!} /> },
        ]}
      />
    </RetroPanel>
    {selected && <RetroPanel title="Detalhes da partida" className="live-match-details">
      {ownBye && <p className="muted">Seu clube folga nesta rodada. Acompanhando a primeira partida da liga.</p>}
      <MatchDetails career={career} fixture={selected} live />
    </RetroPanel>}
  </div>;
}
