import { useEffect, useState } from 'react';
import type { Career } from '../domain/types';
import type { CalendarMedicalPause } from '../domain/calendarTypes';
import type { DetailedCareer, DetailedRound, MatchCommand } from '../domain/detailedTypes';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';
import LiveDecisions from '../components/detailed/LiveDecisions';
import MatchPitch from '../components/detailed/MatchPitch';
import MatchScoreboard from '../components/detailed/MatchScoreboard';
import RoundOverview from '../components/detailed/RoundOverview';
import LiveMatchStats from '../components/detailed/LiveMatchStats';
import LiveEventFeed from '../components/detailed/LiveEventFeed';
import MomentumChart from '../components/MomentumChart';

export default function DetailedLiveRoundScreen({ career, detailed, session, lastRound, paused, speed, onSpeed, onClub, onStart, onPause, onResume, onStep, onFinish, onDecision, lineupError, calendarDate, canStartCalendarMatchday, medicalPause, onMedicalContinue, assistantName }: {
  medicalPause?: CalendarMedicalPause | null; onMedicalContinue?: () => void; assistantName?: string;
  calendarDate?: string; canStartCalendarMatchday?: boolean; career: Career; detailed: DetailedCareer; session: DetailedRound | null; lastRound: DetailedRound | null;
  paused: boolean; speed: '1' | '2' | '4' | '8'; onSpeed: (speed: '1' | '2' | '4' | '8') => void; onClub: () => void; lineupError: string | null;
  onStart: () => void; onPause: () => void; onResume: () => void; onStep: () => void; onFinish: () => void; onDecision: (command: MatchCommand) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'match' | 'round'>('match');
  const [outgoing, setOutgoing] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const round = session ?? lastRound;
  const own = round?.matches.find(item => [item.state.home.id, item.state.away.id].includes(career.managedClubId));
  const selected = round?.matches.find(item => item.fixtureId === selectedId) ?? own ?? round?.matches[0];
  const match = selected?.state;
  const name = (id: string) => career.clubs.find(club => club.id === id)?.name ?? id;
  const playerName = (id: string) => career.clubs.flatMap(club => club.players).find(player => player.id === id)?.name ?? id;
  const closed = !session;
  const canStart = calendarDate ? !!canStartCalendarMatchday : career.fixtures.some(f => f.round === career.round);
  const summaryRound = round?.round ?? career.round - 1;
  const finals = career.fixtures.filter(fixture => (calendarDate ? round?.matches.some(match => match.fixtureId === fixture.id) : fixture.round === summaryRound) && fixture.result);
  const last = finals.find(fixture => [fixture.homeId, fixture.awayId].includes(career.managedClubId));
  const result = match?.result ?? (last ? detailed.results[last.id] : undefined);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !session) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, select, textarea, button, a, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      if (event.code === 'Space' || event.key === ' ') {
        if (medicalPause) return;
        event.preventDefault();
        if (paused) onResume(); else onPause();
      } else {
        const rates: Record<string, '1' | '2' | '4' | '8'> = { '1': '1', '2': '2', '3': '4', '4': '8' };
        const rate = rates[event.key];
        if (rate) { event.preventDefault(); onSpeed(rate); }
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [session, paused, medicalPause, onPause, onResume, onSpeed]);
  const ratings = match ? [match.home, match.away].flatMap(team => Object.values(team.players).map(player => ({ id: player.player.id, name: player.player.name, team: name(team.id), rating: player.enteredAt === null ? null : player.rating })))
    : Object.entries(result?.ratings ?? {}).map(([id, rating]) => ({ id, name: playerName(id), team: name(career.clubs.find(club => club.players.some(player => player.id === id))!.id), rating }));
  const postGame = <RetroPanel title="Resumo Final da Rodada" className="post-round-summary">
    {result?.mvp && <p className="match-mvp"><strong>MVP:</strong> {playerName(result.mvp.playerId)} · nota {result.mvp.rating.toFixed(1)}</p>}
    <div className="screen-actions"><button type="button" className="primary" onClick={onClub}>Voltar ao Menu Principal</button>{canStart && <button type="button" onClick={() => {setTab('match');onStart();}} disabled={!!lineupError}>Acompanhar próxima rodada</button>}</div>
    <details open><summary>Notas de todos os jogadores</summary><h3>Notas dos jogadores</h3><RetroTable caption="Notas finais; quem não jogou aparece sem nota" rows={ratings} rowKey={row => row.id} className="final-ratings" columns={[
      { key: 'name', label: 'Jogador', value: row => row.name }, { key: 'team', label: 'Clube', value: row => row.team },
      { key: 'rating', label: 'Nota', numeric: true, value: row => row.rating ?? -1, render: row => row.rating === null ? 'Não jogou' : row.rating.toFixed(1) },
    ]} /></details>
    <details open><summary>Placares finais da rodada</summary><ul className="final-score-list">{finals.map(fixture => <li key={fixture.id}>{name(fixture.homeId)} <strong className="numeric">{fixture.result!.homeGoals} × {fixture.result!.awayGoals}</strong> {name(fixture.awayId)}</li>)}</ul></details>
  </RetroPanel>;

  if (closed && round && match) return <div className="live-round-center">{postGame}<button type="button" onClick={() => setShowTable(value => !value)}>Ver Classificação</button>{showTable && <RoundOverview career={career} round={round} onSelect={() => {}} />}</div>;

  if (!round || !match) return <div className="live-round-center"><RetroPanel title="Rodada ao vivo">
    {canStart ? <><p>Campo, decisões e classificação ao vivo no motor detalhado.</p><button type="button" className="primary" onClick={onStart} disabled={!!lineupError}>Iniciar ao vivo</button>{lineupError && <p className="error">{lineupError}</p>}</> : <p>{calendarDate ? 'Avance o calendário pelo painel do clube até a próxima data de jogo.' : 'Temporada encerrada.'}</p>}
  </RetroPanel>{result && postGame}</div>;

  function chooseSubstitute(id: string) { onPause(); setOutgoing(id); document.getElementById('coach-panel')?.scrollIntoView({ block: 'nearest' }); }
  return <div className="live-round-center">
    <MatchScoreboard career={career} match={match} />
    {medicalPause && <section className="assistant-medical-banner" role="alert" aria-label="Pausa médica">
      <p><strong>{playerName(medicalPause.playerId)} saiu por lesão aos {medicalPause.minute}′.</strong> {medicalPause.canSubstitute ? 'Escolha um reserva para substituir o atleta antes de continuar.' : 'Não há substituição elegível disponível. Sua equipe precisará continuar com um a menos.'}</p>
      {medicalPause.canSubstitute && <button type="button" onClick={() => {setTab('match'); if (own) setSelectedId(own.fixtureId); chooseSubstitute(medicalPause.playerId);}}>Escolher substituto</button>}
      {onMedicalContinue && <button type="button" onClick={onMedicalContinue}>Continuar com um a menos</button>}
    </section>}
    {session && <div className="live-command-bar live-controls" aria-label="Controles da rodada ao vivo">
      <button type="button" disabled={!!medicalPause} onClick={paused ? onResume : onPause}>{paused ? 'Continuar' : 'Pausar'}</button>
      <button type="button" onClick={onStep} disabled={!paused || !!medicalPause}>Avançar minuto</button>
      <label>Velocidade<select aria-label="Velocidade da simulação" value={speed} onChange={event => onSpeed(event.target.value as typeof speed)}><option value="1">1x</option><option value="2">2x</option><option value="4">4x</option><option value="8">8x</option></select></label>
      <button type="button" disabled={!!medicalPause} onClick={() => {if (window.confirm('Simular o restante da rodada sem novas decisões?')) onFinish();}}>Simular Restante</button>
      {own && <a className="coach-jump" href="#coach-panel">Comandos do técnico</a>}
    </div>}
    <nav className="sub-nav live-subtabs" aria-label="Consultar rodada ao vivo"><button type="button" aria-pressed={tab === 'match'} onClick={() => setTab('match')}>Minha Partida</button><button type="button" aria-pressed={tab === 'round'} onClick={() => setTab('round')}>Jogos da Rodada & Tabela ao Vivo</button></nav>
    {tab === 'round' ? <RoundOverview career={career} round={round} onSelect={id => {setSelectedId(id);setTab('match');}} /> : <>
      {!own && <p className="screen-note">Seu clube folga nesta rodada. Acompanhando outra partida.</p>}
      {own && selected?.fixtureId !== own.fixtureId && <button type="button" onClick={() => setSelectedId(own.fixtureId)}>Voltar à minha partida</button>}
      <div className="match-center-grid">
        <section className="field-column" aria-label="Campo e fluxo"><RetroPanel title="Campo tático"><MatchPitch key={selected!.fixtureId} match={match} managedClubId={career.managedClubId} onChooseSubstitute={chooseSubstitute} onDecision={session && selected?.fixtureId === own?.fixtureId && match.status !== 'finished' ? onDecision : undefined} disabled={!session || match.status === 'finished' || selected?.fixtureId !== own?.fixtureId} /></RetroPanel>
          <RetroPanel title="Fluxo de jogo"><MomentumChart key={selected!.fixtureId} points={match.result.momentumByMinute} events={match.result.events} homeName={name(match.home.id)} awayName={name(match.away.id)} playerNames={Object.fromEntries(career.clubs.flatMap(club => club.players.map(player => [player.id, player.name])))} /></RetroPanel>
        </section>
        <section className="data-column" aria-label="Estatísticas e narração"><RetroPanel title="Estatísticas da partida"><LiveMatchStats result={match.result} homeName={name(match.home.id)} awayName={name(match.away.id)} /></RetroPanel><RetroPanel title="Lances ao vivo"><LiveEventFeed result={match.result} career={career} match={match} /></RetroPanel></section>
        {session && own && <aside id="coach-panel" className="coach-column" aria-label="Comandos do técnico"><LiveDecisions match={own.state} assistantName={assistantName} managedClubId={career.managedClubId} onDecision={onDecision} disabled={own.state.status === 'finished'} outgoingPlayerId={outgoing ?? medicalPause?.playerId} onOutgoingConsumed={() => setOutgoing(null)} /></aside>}
      </div>
      {closed && postGame}
    </>}
    {tab === 'round' && session && own && <details id="coach-panel" className="round-coach" open><summary>Comandos do técnico</summary><LiveDecisions match={own.state} assistantName={assistantName} managedClubId={career.managedClubId} onDecision={onDecision} disabled={own.state.status === 'finished'} outgoingPlayerId={outgoing ?? medicalPause?.playerId} onOutgoingConsumed={() => setOutgoing(null)} /></details>}
    {closed && tab === 'round' && <button type="button" className="primary" onClick={onClub}>Voltar ao Menu Principal</button>}
  </div>;
}
