import StaffScreen from './screens/StaffScreen';
import AssistantAdvicePanel from './components/AssistantAdvicePanel';
import { staffFor } from './domain/staff';
import type { CalendarMatchday } from './domain/calendarTypes';
import { useEffect, useState } from 'react';
import { clubTheme, crestColors, type ColorMode } from './utils/clubTheme';
import './styles/theme.css';
import { calendarClubFinance } from './domain/calendar';
import { clubFinance } from './domain/management';
import type { ModernDataset } from './domain/types';
import { loadPackageCatalog, loadSelectedPackages } from './data/loadPackages';
import type { PackageManifest } from './domain/dataset';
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
import CalendarCompetitionsScreen from './screens/CalendarCompetitionsScreen';
import { calendarPauseReason, calendarCompetitions } from './domain/calendar';
import { pendingYouthIntake } from './domain/seasonTransition';
import YouthIntakePanel from './screens/YouthIntakePanel';
import { calendarNextFixture } from './domain/calendarView';
import { daysBetween } from './domain/dates';
import ManagerCareerPanel from './components/ManagerCareerPanel';
import RetroPanel from './components/layout/RetroPanel';
import RetroTable from './components/layout/RetroTable';
import type { CalendarCareer } from './domain/calendarTypes';
import type { CalendarFixture } from './domain/competitionTypes';
import type { Standing } from './domain/types';
import { leagueStandings } from './domain/competitions';

export default function App() {
  const [dataset, setDataset] = useState<ModernDataset | null>(null);
  const [catalog, setCatalog] = useState<PackageManifest | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setError(''); setLoading(true);
    (async () => {
      const index = await loadPackageCatalog({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setCatalog(index);
      if (index.packages.length === 1) {
        const ids = [index.packages[0].id];
        const source = await loadSelectedPackages(ids, { catalog: index, signal: controller.signal });
        if (!controller.signal.aborted) { setDataset(source); setSelection(ids); }
      }
    })().catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o catálogo.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  const [request, setRequest] = useState<{ ids: string[]; sequence: number } | null>(null);
  useEffect(() => {
    if (!request || !catalog) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    loadSelectedPackages(request.ids, { catalog, signal: controller.signal }).then(source => {
      if (!controller.signal.aborted) { setDataset(source); setSelection(request.ids); }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a seleção.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, catalog]);
  return <CareerApp dataset={dataset} catalog={catalog} loading={loading} dataError={error} loadedIds={selection}
    onSelectPackages={ids => setRequest(previous => ({ ids, sequence: (previous?.sequence ?? 0) + 1 }))}
    onRetry={() => { if (catalog && request) setRequest(previous => previous ? { ...previous, sequence: previous.sequence + 1 } : null); else setAttempt(value => value + 1); }} />;
}
function CareerApp({ dataset, catalog, loading, dataError, loadedIds, onSelectPackages, onRetry }: {
  dataset: ModernDataset | null; catalog: PackageManifest | null; loading: boolean; dataError: string; loadedIds: string[];
  onSelectPackages: (ids: string[]) => void; onRetry: () => void;
}) {
  const ui = useCareerController(dataset);
  const { career, session, detailed, detailedSession } = ui;
  const hasCareer = !!(ui.calendar || career);
  const manager = ui.calendar?.humanManagers[0];
  const employed = ui.calendar ? manager?.clubId != null : !!career;
  const club = employed ? ui.club : undefined;
  const locked = ui.busy || ui.active;
  const professional = !!ui.calendar?.professional;
  const [theme, setTheme] = useState<ColorMode>(() => { try { return localStorage.getItem('futbola-theme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } });
  const [financeView, setFinanceView] = useState(false);
  useEffect(()=>setFinanceView(false),[ui.careerIdentity]);
  const careerKey = `${ui.careerIdentity}:${ui.calendar?.origin.seed ?? career?.seed ?? ''}:${career?.managedClubId ?? ''}`;
  const [colors, setColors] = useState<string[] | undefined>();
  useEffect(() => { let current = true; setColors(undefined); crestColors(club?.crest).then(value => { if (current) setColors(value); }); return () => { current = false; }; }, [club?.id, club?.crest]);
  const themeStyle = clubTheme(club ? { ...club, colors } : undefined, theme);
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('futbola-theme', theme); } catch { /* Storage may be unavailable. */ } }, [theme]);
  const totalRounds = career ? Math.max(...career.fixtures.map(fixture => fixture.round)) : 38;
  const pause = ui.calendar ? calendarPauseReason(ui.calendar) : null;
  const finished = ui.calendar ? pause?.type === 'finished' : !!career && career.round > totalRounds;
  const nextCalendarFixture = ui.calendar && employed && manager?.clubId ? calendarNextFixture(ui.calendar, manager.clubId) : undefined;
  const calendarMatchday = ui.calendar && pause?.type === 'matchday';
  const ownFixture = career?.fixtures.find(fixture => fixture.round === career.round && [fixture.homeId, fixture.awayId].includes(career.managedClubId));
  const liveSession = detailedSession ?? session;
  const ownLive = employed && career ? liveSession?.matches.find(match => [match.state.home.id, match.state.away.id].includes(career.managedClubId)) ?? liveSession?.matches[0] : undefined;
  const name = (id: string) => career?.clubs.find(club => club.id === id)?.name ?? '';
  const mini = ownLive ? { home: name(ownLive.state.home.id), away: name(ownLive.state.away.id), homeGoals: ownLive.state.result.homeGoals,
    awayGoals: ownLive.state.result.awayGoals, minute: liveSession!.minute, paused: ui.paused } : null;
  const finance = employed && career && (ui.calendar ? calendarClubFinance(ui.calendar, career.managedClubId) : detailed?.management ? clubFinance(detailed, career.managedClubId) : null);
  const professionalDecision = pause?.type === 'decision' && !!ui.calendar?.professional && (
    ui.calendar.professional.notices.some(notice => notice.id === pause.eventId)
    || ui.calendar.professional.offers.some(offer => offer.id === pause.eventId));
  const marketDecision = employed && pause?.type === 'decision' && !!pause.eventId?.startsWith('negotiation:');
  const showProfessional = () => {
    setFinanceView(false); ui.setView('club');
    requestAnimationFrame(() => { const panel = document.getElementById('manager-career-panel'); panel?.focus(); panel?.scrollIntoView({ block: 'start' }); });
  };
  const showMarket = () => { setFinanceView(false); ui.setView('market'); };
  const calendarAction = !!ui.calendar && (!employed || !calendarMatchday);
  const primaryHandler = professionalDecision ? showProfessional : marketDecision ? showMarket
    : pause?.type === 'decision' ? ui.acknowledgeEvent : calendarAction ? ui.advanceCalendar : ui.startLive;
  const primaryLabel = professionalDecision ? pause?.type === 'decision' && pause.decisionKind === 'employment' ? 'Ver proposta de trabalho' : 'Ver aviso profissional'
    : marketDecision ? 'Revisar negociação' : pause?.type === 'decision' ? 'Reconhecer evento' : calendarAction ? 'Avançar Calendário' : 'Jogar rodada';
  const primaryAction = hasCareer && (ui.calendarAdvancing
    ? <button type="button" onClick={ui.stopCalendar} disabled={ui.busy}>Pausar calendário</button>
    : finished ? ui.calendar && <button type="button" className="primary main-action" onClick={ui.advanceSeason} disabled={locked}>Avançar Temporada</button>
    : <button type="button" className="primary main-action" onClick={primaryHandler} disabled={locked || (employed && !!ui.lineupError && (!ui.calendar || !!calendarMatchday))}>{primaryLabel}<span aria-hidden="true"> ▶</span></button>);
  const managerPanel = ui.calendar && professional ? <ManagerCareerPanel calendar={ui.calendar} locked={locked} onResign={ui.resignManager} onApply={ui.applyJob} onRespond={ui.respondJob} onAcknowledge={ui.acknowledgeProfessional} /> : null;
  if (employed && career && ui.view === 'round' && (liveSession || ui.lastRound || (!detailed && career.round > 1))) return <div className="matchday-shell ux-fullscreen" style={themeStyle}><main id="main"><StatusStrip season={career.competition.season} status={ui.status} error={ui.error} active={ui.active} />
    {detailed ? <DetailedLiveRoundScreen medicalPause={(detailedSession as CalendarMatchday|null)?.medicalPause} onMedicalContinue={ui.medicalContinue} assistantName={ui.calendar?.staff&&club?staffFor(ui.calendar,club.id,'assistant_manager')?.name:undefined} calendarDate={ui.calendar?.currentDate} canStartCalendarMatchday={!!calendarMatchday} lastRound={ui.lastRound} speed={ui.speed} onSpeed={ui.setSpeed} onClub={() => ui.setView('club')} career={career} detailed={detailed} session={detailedSession} paused={ui.paused} lineupError={ui.lineupError} onDecision={ui.decision} onStart={ui.startLive} onPause={ui.pause} onResume={ui.resume} onStep={ui.step} onFinish={ui.finishLive} /> : <LiveRoundScreen onClub={() => ui.setView('club')} career={career} session={session} paused={ui.paused} onStart={ui.startLive} onPause={ui.pause} onResume={ui.resume} onStep={ui.step} onFinish={ui.finishLive} />}
  </main></div>;
  return <div className="app-shell ux-fullscreen" style={themeStyle}>
    <a className="skip-link" href="#main">Ir para o conteúdo</a>
    <div className="persistent-chrome">
      <TopBar boardApproval={club ? ui.calendar?.living?.clubs[club.id]?.board.boardApproval : undefined} fanApproval={club ? ui.calendar?.living?.clubs[club.id]?.board.fanApproval : undefined} identity={club ? <><strong><ClubName club={club} /></strong><span className="ux-club-subtitle">{manager?.name ?? 'Treinador solo'} · {career?.competition.name}</span>{ui.calendar?.living && <span className="ux-reputation-stars" role="img" aria-label={`Reputação ${Math.round(ui.calendar.living.clubs[club.id].reputation.value)} de 100`}>{'★'.repeat(Math.round(ui.calendar.living.clubs[club.id].reputation.value/20))}{'☆'.repeat(5-Math.round(ui.calendar.living.clubs[club.id].reputation.value/20))}</span>}</> : hasCareer ? <><strong>{manager?.name ?? 'Carreira do treinador'}</strong><span>Sem clube</span></> : undefined} theme={theme} onTheme={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} primaryAction={primaryAction} cash={finance ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact' }).format(finance.cash) : undefined} currentDate={ui.calendar?.currentDate} roundLabel={ui.calendar ? finished ? 'Temporada encerrada' : nextCalendarFixture ? `Rodada ${nextCalendarFixture.round} · ${nextCalendarFixture.stage === 'league' ? 'Liga' : nextCalendarFixture.stage === 'group' ? 'Grupos' : nextCalendarFixture.stage === 'league-phase' ? 'Fase de liga' : nextCalendarFixture.stage === 'playoffs' ? 'Playoffs' : 'Mata-mata'}` : 'Calendário da temporada' : career ? finished ? 'Temporada encerrada' : `Rodada ${career.round} de ${totalRounds}` : 'Central do treinador'}
        hasCareer={hasCareer} dirty={ui.dirty} busy={ui.busy} active={ui.active} onSave={ui.save} onLoad={() => ui.fileInput.current?.click()} onNew={ui.newCareer} mini={mini} onRound={() => ui.setView('round')}>
        <input ref={ui.fileInput} className="sr-only" type="file" accept=".json,application/json" onChange={ui.load} tabIndex={-1} aria-label="Carregar arquivo de carreira JSON, até 32 MB; clássico até 8 MB" disabled={ui.busy || ui.active} />
      </TopBar>
      {employed && career ? <NavBar staffEnabled={!!ui.calendar?.staff} view={ui.view} finance={financeView} onFinance={() => {setFinanceView(true);ui.setView('market');}} onChange={view => {setFinanceView(false);ui.setView(view);}} /> : hasCareer && <nav className="main-nav" aria-label="Telas da carreira">
        <button type="button" aria-current={ui.view !== 'competitions' ? 'page' : undefined} onClick={showProfessional}><svg className="nav-icon" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="7" r="4" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" /></svg><span>Perfil & Vagas</span></button>
        <button type="button" aria-current={ui.view === 'competitions' ? 'page' : undefined} onClick={() => ui.setView('competitions')}><svg className="nav-icon" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 2v6m10-6v6M3 11h18" /></svg><span>Calendário & Ligas</span></button>
      </nav>}
    </div>
    <div className="app-body">
      <StatusStrip season={ui.calendar?.seasonYear ?? career?.competition.season ?? 2027} status={ui.status} error={ui.error} active={ui.active} />
      <main id="main" aria-busy={ui.busy}>
        {!hasCareer ? <ClubPickerScreen clubs={dataset?.clubs ?? []} competitions={dataset?.competitions ?? []} catalog={catalog} loading={loading} dataError={dataError} loadedIds={loadedIds} onSelectPackages={onSelectPackages} onRetry={onRetry} busy={ui.busy} onStart={ui.start} headingRef={ui.headingRef} /> : !employed && ui.calendar ? <>
          <h1 ref={ui.headingRef} tabIndex={-1}>Carreira do treinador · Sem clube</h1>
          <section className={finished ? 'season-end' : 'next-match'} aria-label="Calendário do treinador">
            <div><h2>{finished ? 'Temporada encerrada' : 'Calendário em andamento'}</h2><p>{pause?.label ?? 'Os clubes continuam jogando enquanto você procura um novo trabalho.'}</p></div>
            {finished && <div className="match-actions"><button type="button" onClick={ui.save} disabled={locked}>Exportar temporada</button></div>}
          </section>
          <div className="screen-content">{ui.view === 'competitions' ? <NeutralCalendar key={careerKey} calendar={ui.calendar} /> : managerPanel ?? <p>Seu treinador está sem clube. Avance o calendário para acompanhar a temporada.</p>}</div>
        </> : employed && career && club && <>
          <div className="career-heading"><h1 ref={ui.headingRef} tabIndex={-1}><ClubName club={club} /></h1><span className="career-competition">{career.competition.name} <span className="numeric">{career.competition.season}</span></span></div>
          {finished ? <section className="season-end" aria-labelledby="champion-heading"><div><h2 id="champion-heading">{ui.calendar ? 'Temporada encerrada' : `Campeão: ${standings(career)[0]?.name}`}</h2><p>{ui.calendar ? 'Consulte os campeões em Campeonatos & Ligas.' : `${totalRounds} rodadas concluídas · ${career.competition.season}`}</p></div><div className="match-actions"><button type="button" onClick={ui.save} disabled={ui.busy}>Exportar temporada</button>{ui.calendar && <button type="button" className="primary" onClick={ui.advanceSeason} disabled={ui.busy || ui.active}>Avançar para Temporada {ui.calendar.seasonYear + 1}</button>}</div></section>
            : ui.calendar ? <section hidden={ui.view === 'squad'} className="next-match" aria-label="Próximo jogo">
              <div><span className="muted">Próximo jogo</span><p>{nextCalendarFixture ? <><strong>{name(nextCalendarFixture.homeId)}</strong> × <strong>{name(nextCalendarFixture.awayId)}</strong><br />{calendarCompetitions(ui.calendar).find(item => item.id === nextCalendarFixture.competitionId)?.name} · {nextCalendarFixture.date.split('-').reverse().join('/')} · {daysBetween(ui.calendar.currentDate, nextCalendarFixture.date)} dias restantes</> : 'Não há próximo jogo do seu clube; o calendário continua para as demais competições.'}</p>
              {pause?.type === 'decision' && <p role="status">{pause.label}</p>}</div>
              <div className="match-actions">{calendarMatchday && !ui.active && <button type="button" onClick={ui.quickRound} disabled={ui.busy || !!ui.lineupError}>Simular partidas da data</button>}</div>
            </section> : !ui.active && <section hidden={ui.view === 'squad'} className="next-match" aria-label="Próximo jogo"><div><span className="muted">Próximo jogo · Rodada {career.round}</span><p>{ownFixture ? <><strong>{name(ownFixture.homeId)}</strong><span className="versus"> × </span><strong>{name(ownFixture.awayId)}</strong></> : `Seu clube folga na rodada ${career.round}.`}</p></div>
              <div className="match-actions"><button type="button" onClick={ui.quickRound} disabled={ui.busy || !!ui.lineupError}>Simular rodada rapidamente</button></div>
            </section>}
          {ui.lineupError && !finished && <p id="round-lineup-error" className="error">Corrija a escalação: {ui.lineupError}</p>}
          {(!detailed || detailed.simulationModel !== 'attributes-1') && <div className="engine-choice">{detailed ? <button type="button" onClick={ui.activateAttributes} disabled={locked}>Ativar atributos individuais</button> : <button type="button" onClick={ui.migrate} disabled={locked}>Ativar motor detalhado</button>}</div>}
          {ui.calendar && <YouthIntakePanel calendar={ui.calendar} clubId={club.id} players={pendingYouthIntake(ui.calendar, club.id)} locked={ui.busy || ui.active} onPromote={ui.promoteYouth} onRelease={ui.releaseYouth} />}
          <div className="screen-content">
            {ui.view === 'club' && <><DashboardScreen detailed={detailed} calendar={ui.calendar} currentDate={ui.calendar?.currentDate} career={career} onSquad={() => ui.setView('squad')} />{ui.calendar?.staff&&<AssistantAdvicePanel calendar={ui.calendar} locked={locked} onApply={ui.assistantSuggestion} />}{managerPanel}</>}
            {ui.view === 'squad' && <SquadTacticsScreen onSetPieceTakers={ui.setPieceTakers} onSacrifice={ui.sacrificePlayer} onAssistantSuggestion={ui.assistantSuggestion} onMarketOffer={ui.marketOffer} onMarketListing={ui.marketListing} onMarketOption={ui.marketOption} calendar={ui.calendar} nextFixture={<section className="next-fixture-card" aria-label="Próximo confronto"><h3>Próximo Confronto</h3>{(nextCalendarFixture ?? ownFixture) ? <><div className="fixture-clubs"><ClubName club={career.clubs.find(item => item.id === (nextCalendarFixture ?? ownFixture)!.homeId)!} /><span>×</span><ClubName club={career.clubs.find(item => item.id === (nextCalendarFixture ?? ownFixture)!.awayId)!} /></div><p>{nextCalendarFixture?.date.split('-').reverse().join('/') ?? `Rodada ${career.round}`} · {nextCalendarFixture?.homeId === club.id || ownFixture?.homeId === club.id ? 'Mandante' : 'Visitante'}</p><p>{ui.calendar && nextCalendarFixture ? calendarCompetitions(ui.calendar).find(item => item.id === nextCalendarFixture.competitionId)?.name : career.competition.name}</p></> : <p>Sem próximo confronto.</p>}<p>{career.clubs.find(item=>item.id===(nextCalendarFixture??ownFixture)?.homeId)?.stadium}</p>{!finished && !ui.active && <div className="match-actions">{ui.calendar ? calendarMatchday && <button type="button" onClick={ui.quickRound} disabled={ui.busy || !!ui.lineupError}>Simular partidas da data</button> : <button type="button" onClick={ui.quickRound} disabled={ui.busy || !!ui.lineupError}>Simular rodada rapidamente</button>}</div>}<div className="ux-team-readiness">{ui.calendar?.living && <span>Confiança <strong>{Math.round(ui.calendar.living.clubs[club.id].board.boardApproval)}%</strong></span>}{detailed && <span>Preparo <strong>{Math.round(career.lineup.reduce((sum,id)=>sum+detailed.players[id].energy,0)/career.lineup.length)}%</strong></span>}</div></section>} nextCompetitionName={ui.calendar && nextCalendarFixture ? calendarCompetitions(ui.calendar).find(item => item.id === nextCalendarFixture.competitionId)?.name : undefined} onTrainingFocus={ui.changeTrainingFocus} detailed={ui.displayDetailed} onTactics={ui.changeTactics} career={career} onChange={ui.changeCareer} locked={ui.busy || finished || ui.active} />}

            {ui.view==='staff'&&ui.calendar?.staff&&<StaffScreen calendar={ui.calendar} locked={locked} onHire={ui.hireStaff} onRenew={ui.renewStaff} onDismiss={ui.dismissStaff} />}
            <div hidden={ui.view !== 'competitions'}>{ui.calendar ? <CalendarCompetitionsScreen key={careerKey} calendar={ui.calendar} career={career} /> : <CompetitionsScreen detailed={detailed} key={careerKey} career={career} round={ui.gamesRound} setRound={ui.setGamesRound} />}</div>
            <div className={financeView ? 'finance-only' : 'market-only'} hidden={ui.view !== 'market'}><MarketScreen onStadiumExpansion={ui.startStadiumExpansion} onMarketOffer={ui.marketOffer} onMarketRespond={ui.marketRespond} onMarketOption={ui.marketOption} financeOnly={financeView} commercialLocked={ui.busy || ui.active} onSignCommercial={ui.signCommercial} onTicketPrice={ui.changeTicketPrice} onMembershipPlan={ui.changeMembershipPlan} calendar={ui.calendar} key={careerKey} career={career} detailed={detailed} active={ui.active} onActivate={ui.activateManagement} onWatchlist={ui.watchPlayer} onTransfer={ui.transferPlayer} /></div>
          </div>
        </>}
      </main>
      <footer><span>Brasfoot Local <span className="footer-separator">/</span> Dados e atributos de teste</span><span>Brasfoot Next 2027 · <a href="./dados/LICENSE.txt" target="_blank" rel="noreferrer">Licença dos dados<span className="sr-only"> (abre em nova aba)</span></a></span></footer>
    </div>
  </div>;
}

/** Read-only calendar without a managed-club compatibility projection. */
function NeutralCalendar({ calendar }: { calendar: CalendarCareer }) {
  const competitions = calendarCompetitions(calendar);
  const [competitionId, setCompetitionId] = useState(competitions[0]?.id ?? '');
  const competition = competitions.find(item => item.id === competitionId) ?? competitions[0];
  if (!competition) return <RetroPanel title="Calendário"><p>Nenhuma competição nesta temporada.</p></RetroPanel>;
  const clubs = new Map(calendar.origin.clubs.map(club => [club.id, club.name]));
  const fixtures = calendar.fixtures.filter(fixture => fixture.competitionId === competition.id);
  const score = (fixture: CalendarFixture) => {
    const result = calendar.results[fixture.id];
    return result ? `${result.homeGoals} × ${result.awayGoals}${result.shootout ? ` (pênaltis ${result.shootout.homeGoals} × ${result.shootout.awayGoals})` : ''}` : 'A jogar';
  };
  return <div className="competitions-screen">
    <div className="competition-picker filter-field"><label htmlFor="neutral-competition-picker">Competição</label><select id="neutral-competition-picker" value={competition.id} onChange={event => setCompetitionId(event.target.value)}>{competitions.map(item => <option key={item.id} value={item.id}>{item.name} · {item.season}</option>)}</select></div>
    {(competition.format ?? 'league') === 'league' && <RetroPanel title="Classificação"><RetroTable<Standing> caption={`Classificação de ${competition.name}`} rows={leagueStandings(competition, calendar.fixtures, calendar.results)} rowKey={row => row.clubId} columns={[
      { key: 'name', label: 'Clube', value: row => clubs.get(row.clubId) ?? row.name },
      { key: 'points', label: 'P', numeric: true, value: row => row.points },
      { key: 'played', label: 'J', numeric: true, value: row => row.played },
      { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
      { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
      { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
    ]} /></RetroPanel>}
    <RetroPanel title="Agenda e resultados"><RetroTable<CalendarFixture> caption={`Partidas de ${competition.name}`} rows={fixtures} rowKey={fixture => fixture.id} columns={[
      { key: 'date', label: 'Data', value: fixture => fixture.date, render: fixture => fixture.date.split('-').reverse().join('/') },
      { key: 'stage', label: 'Fase / rodada', value: fixture => fixture.stage },
      { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId) ?? fixture.homeId },
      { key: 'score', label: 'Placar', value: score },
      { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId) ?? fixture.awayId },
    ]} /></RetroPanel>
    <RetroPanel title="Histórico de Temporadas">
      {calendar.seasonState?.history.length ? calendar.seasonState.history.slice().reverse().map(entry => <details key={entry.year}><summary>Temporada {entry.year}</summary><ul>{entry.competitions.map(item => <li key={item.competitionId}>{item.name} · Campeão: {clubs.get(item.championId) ?? item.championId}</li>)}</ul></details>) : <p>Nenhuma temporada arquivada.</p>}
    </RetroPanel>
  </div>;
}
