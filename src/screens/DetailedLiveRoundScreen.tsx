import { useState } from 'react';
import type { Career } from '../domain/types';
import type { DetailedCareer, DetailedRound, MatchCommand } from '../domain/detailedTypes';
import RetroPanel from '../components/layout/RetroPanel';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';
import LiveDecisions from '../components/detailed/LiveDecisions';

export default function DetailedLiveRoundScreen({ career, detailed, session, paused, onStart, onPause, onResume, onStep, onFinish, onDecision, lineupError }: {
  career: Career; detailed: DetailedCareer; session: DetailedRound | null; paused: boolean; lineupError: string | null;
  onStart: () => void; onPause: () => void; onResume: () => void; onStep: () => void; onFinish: () => void; onDecision: (command: MatchCommand) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const name = (id: string) => career.clubs.find(club => club.id === id)?.name ?? id;
  if (!session) {
    const last = career.fixtures.find(f => f.round === career.round - 1 && [f.homeId, f.awayId].includes(career.managedClubId));
    const result = last && detailed.results[last.id];
    return <div><RetroPanel title="Rodada ao vivo">
      {career.fixtures.some(f => f.round === career.round) ? <><p>Motor detalhado: acréscimos, decisões e cinco substituições. Consulte as outras abas sem perder a partida.</p><button type="button" className="primary" onClick={onStart} disabled={!!lineupError}>Iniciar ao vivo</button>{lineupError && <p className="error">{lineupError}</p>}</> : <p>Temporada encerrada.</p>}
    </RetroPanel>{last && result && <DetailedMatchDetails career={career} result={result} homeId={last.homeId} awayId={last.awayId} />}</div>;
  }
  const own = session.matches.find(item => [item.state.home.id, item.state.away.id].includes(career.managedClubId));
  const selected = session.matches.find(item => item.fixtureId === selectedId) ?? own ?? session.matches[0];
  return <div className="detailed-live-layout">
    <RetroPanel title={`Rodada ${session.round} ao vivo`} aside={<strong className="live-minute">{session.minute}′ · {paused ? 'Pausada' : 'Em andamento'}</strong>}>
      <div className="live-controls" aria-label="Controles da rodada ao vivo">
        <button type="button" onClick={paused ? onResume : onPause}>{paused ? 'Continuar' : 'Pausar'}</button>
        <button type="button" onClick={onStep} disabled={!paused}>Avançar minuto</button>
        <button type="button" className="primary" onClick={onFinish}>Finalizar rodada</button>
      </div>
      <div className="round-scoreboard" aria-label="Placares ao vivo">{session.matches.map(({ fixtureId, state }) => <button key={fixtureId} type="button" aria-pressed={selected?.fixtureId === fixtureId} onClick={() => setSelectedId(fixtureId)}>
        <span>{name(state.home.id)}</span><strong className="numeric">{state.result.homeGoals} × {state.result.awayGoals}</strong><span>{name(state.away.id)}</span><small>{state.status === 'finished' ? 'Fim' : `${state.minute}′`}</small>
      </button>)}</div>
    </RetroPanel>
    {!own && <p>Seu clube folga nesta rodada. Acompanhe as outras partidas.</p>}
    {own && <LiveDecisions match={own.state} managedClubId={career.managedClubId} onDecision={onDecision} disabled={own.state.status === 'finished'} />}
    {selected && <DetailedMatchDetails career={career} result={selected.state.result} homeId={selected.state.home.id} awayId={selected.state.away.id} match={selected.state} />}
  </div>;
}
