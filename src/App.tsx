import { useEffect, useState } from 'react';
import type { ModernDataset } from './domain/types';
import { loadDataPackages } from './data/loadPackages';
import { standings } from './domain/game';
import { useCareerController } from './hooks/useCareerController';
import TopBar from './components/layout/TopBar';
import NavBar from './components/layout/NavBar';
import StatusStrip from './components/layout/StatusStrip';
import { ClubName } from './components/ClubName';
import ClubPickerScreen from './screens/ClubPickerScreen';
import DashboardScreen from './screens/DashboardScreen';
import SquadTacticsScreen from './screens/SquadTacticsScreen';
import LiveRoundScreen from './screens/LiveRoundScreen';
import DetailedLiveRoundScreen from './screens/DetailedLiveRoundScreen';
import CompetitionsScreen from './screens/CompetitionsScreen';
import MarketScreen from './screens/MarketScreen';

export default function App() {
  const [dataset, setDataset] = useState<ModernDataset | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setDataset(null); setError('');
    loadDataPackages({ signal: controller.signal }).then(source => {
      if (!controller.signal.aborted) setDataset(source);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o banco de dados.');
    });
    return () => controller.abort();
  }, [attempt]);
  if (!dataset) return <div className="app-shell"><main id="main" className="app-body">
    <h1>Brasfoot Local</h1>
    {error ? <section aria-label="Banco de dados indisponível"><p role="alert">{error}</p>
      <p>Confira o índice dados/manifest.json e os pacotes JSON da pasta public/dados. Nenhuma carreira foi alterada.</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></section>
      : <p role="status">Carregando e validando os bancos de dados…</p>}
  </main></div>;
  return <CareerApp dataset={dataset} />;
}
function CareerApp({ dataset }: { dataset: ModernDataset }) {
  const ui = useCareerController(dataset);
  const { career, club, session, detailed, detailedSession } = ui;
  const totalRounds = career ? Math.max(...career.fixtures.map(fixture => fixture.round)) : 38;
  const finished = !!career && career.round > totalRounds;
  const ownFixture = career?.fixtures.find(fixture => fixture.round === career.round && [fixture.homeId, fixture.awayId].includes(career.managedClubId));
  const liveSession = detailedSession ?? session;
  const ownLive = liveSession?.matches.find(match => [match.state.home.id, match.state.away.id].includes(career!.managedClubId)) ?? liveSession?.matches[0];
  const name = (id: string) => career?.clubs.find(club => club.id === id)?.name ?? '';
  const mini = ownLive ? { home: name(ownLive.state.home.id), away: name(ownLive.state.away.id), homeGoals: ownLive.state.result.homeGoals,
    awayGoals: ownLive.state.result.awayGoals, minute: liveSession!.minute, paused: ui.paused } : null;
  return <div className="app-shell">
    <a className="skip-link" href="#main">Ir para o conteúdo</a>
    <div className="persistent-chrome">
      <TopBar roundLabel={career ? finished ? 'Temporada encerrada' : `Rodada ${career.round} de ${totalRounds}` : 'Central do treinador'}
        hasCareer={!!career} dirty={ui.dirty} busy={ui.busy} active={ui.active} onSave={ui.save} onLoad={() => ui.fileInput.current?.click()} onNew={ui.newCareer} mini={mini} onRound={() => ui.setView('round')}>
        <input ref={ui.fileInput} className="sr-only" type="file" accept=".json,application/json" onChange={ui.load} tabIndex={-1} aria-label="Carregar arquivo de carreira JSON, até 32 MB; clássico até 8 MB" disabled={ui.busy || ui.active} />
      </TopBar>
      {career && <NavBar view={ui.view} onChange={ui.setView} />}
    </div>
    <div className="app-body">
      <StatusStrip season={career?.competition.season ?? 2027} status={ui.status} error={ui.error} active={ui.active} />
      <main id="main" aria-busy={ui.busy}>
        {!career ? <ClubPickerScreen clubs={dataset.clubs} busy={ui.busy} onStart={ui.start} headingRef={ui.headingRef} /> : club && <>
          <div className="career-heading"><h1 ref={ui.headingRef} tabIndex={-1}><ClubName club={club} /></h1><span className="career-competition">{career.competition.name} <span className="numeric">{career.competition.season}</span></span></div>
          {finished ? <section className="season-end" aria-labelledby="champion-heading"><div><h2 id="champion-heading">Campeão: {standings(career)[0]?.name}</h2><p>{totalRounds} rodadas concluídas · {career.competition.season}</p></div><button type="button" className="primary" onClick={ui.save} disabled={ui.busy}>Exportar temporada</button></section>
            : !ui.active && <section className="next-match" aria-label="Próximo jogo"><div><span className="muted">Próximo jogo · Rodada {career.round}</span><p>{ownFixture ? <><strong>{name(ownFixture.homeId)}</strong><span className="versus"> × </span><strong>{name(ownFixture.awayId)}</strong></> : `Seu clube folga na rodada ${career.round}.`}</p></div>
              <div className="match-actions"><button type="button" className="primary" onClick={ui.startLive} disabled={ui.busy || !!ui.lineupError} aria-describedby={ui.lineupError ? 'round-lineup-error' : undefined}>Jogar rodada</button><button type="button" onClick={ui.quickRound} disabled={ui.busy || !!ui.lineupError}>Simular rodada rapidamente</button></div>
            </section>}
          {ui.lineupError && !finished && <p id="round-lineup-error" className="error">Corrija a escalação: {ui.lineupError}</p>}
          <div className="engine-choice">{detailed ? <><p>Motor detalhado {detailed.simulationModel === 'attributes-1' ? 'attributes-1 · atributos individuais' : detailed.simulationModel === 'events-1' ? 'por eventos/setores' : 'anterior'} · descanso de três dias entre rodadas · save v{detailed.schemaVersion}</p>{detailed.simulationModel !== 'attributes-1' && <button type="button" onClick={ui.activateAttributes} disabled={ui.active || ui.busy}>Ativar atributos individuais</button>}</> : <><p>Motor clássico · save v1</p><button type="button" onClick={ui.migrate} disabled={ui.active || ui.busy}>Ativar motor detalhado</button></>}</div>
          <div className="screen-content">
            {ui.view === 'club' && <DashboardScreen career={career} onSquad={() => ui.setView('squad')} />}
            {ui.view === 'squad' && <SquadTacticsScreen onTrainingFocus={ui.changeTrainingFocus} detailed={ui.displayDetailed} onTactics={ui.changeTactics} career={career} onChange={ui.changeCareer} locked={ui.busy || finished || ui.active} />}
            {ui.view === 'round' && (detailed ? <DetailedLiveRoundScreen lastRound={ui.lastRound} speed={ui.speed} onSpeed={ui.setSpeed} onClub={() => ui.setView('club')} career={career} detailed={detailed} session={detailedSession} paused={ui.paused} lineupError={ui.lineupError} onDecision={ui.decision} onStart={ui.startLive} onPause={ui.pause} onResume={ui.resume} onStep={ui.step} onFinish={ui.finishLive} /> : <LiveRoundScreen career={career} session={session} paused={ui.paused} onStart={ui.startLive} onPause={ui.pause} onResume={ui.resume} onStep={ui.step} onFinish={ui.finishLive} />)}
            <div hidden={ui.view !== 'competitions'}><CompetitionsScreen detailed={detailed} key={career.managedClubId} career={career} round={ui.gamesRound} setRound={ui.setGamesRound} /></div>
            <div hidden={ui.view !== 'market'}><MarketScreen key={career.managedClubId} career={career} detailed={detailed} active={ui.active} onActivate={ui.activateManagement} onWatchlist={ui.watchPlayer} onTransfer={ui.transferPlayer} /></div>
          </div>
        </>}
      </main>
      <footer><span>Brasfoot Local <span className="footer-separator">/</span> Dados e atributos de teste</span><span>Brasfoot Next 2027 · <a href="./dados/LICENSE.txt" target="_blank" rel="noreferrer">Licença dos dados<span className="sr-only"> (abre em nova aba)</span></a></span></footer>
    </div>
  </div>;
}
