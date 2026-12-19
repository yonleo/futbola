import { useEffect, useReducer, useRef, useState, type ChangeEvent } from 'react';
import { advanceRound, validateLineup } from '../domain/game';
import { isModernCareer } from '../domain/architecture';
import { startRoundSession, advanceRoundMinute, finishRoundSession, commitRoundSession, type RoundSession } from '../domain/round';
import { decodeCareerSave, encodeCareerSave } from '../domain/save';
import { upgradeManagement, toggleWatchlist, finalizeTransfer } from '../domain/management';
import { createModernCareer, setManagerLineup, setManagerTactics, setManagerTrainingFocus, activateIndividualAttributes, setTrainingFocus, migrateCareer, prepareNextRound, startRound, pauseRound, resumeRound, stepMinute, finishRound, commitRound, decideRound } from '../domain/roundSimulator';
import { careerView } from '../domain/careerView';
import type { DetailedCareer, DetailedRound, MatchCommand } from '../domain/detailedTypes';
import type { TrainingFocus } from '../domain/development';
import type { Tactics } from '../domain/tactics';
import type { Career, Dataset, ModernDataset } from '../domain/types';
import type { View } from '../components/layout/NavBar';
import type { CalendarCareer, CalendarMatchday } from '../domain/calendarTypes';
import { createCalendarCareer, isCalendarCareer, advanceDay, resolveCalendarAIDate, calendarPauseReason, startCalendarMatchday, commitCalendarMatchday, setCalendarLineup, setCalendarTactics, setCalendarFocus, acknowledgeCalendarEvent } from '../domain/calendar';
import { calendarCareerView, calendarDetailedView } from '../domain/calendarView';
import { finalizeCalendarTransfer, toggleCalendarWatchlist } from '../domain/calendar';
import { advanceToNextSeason, promoteYouthPlayer, releaseYouthPlayer } from '../domain/seasonTransition';
import { signCommercialOffer, setTicketPrice, setMembershipPlan, type CommercialKind, type CommercialProfile, type MembershipPlan } from '../domain/commercial';
import { proposeMarket, respondMarket } from '../domain/negotiation';
import { setMarketListing, exerciseLoanOption, type DealKind, type MarketTerms } from '../domain/contracts';
import { hireStaff, renewStaff, dismissStaff, type StaffTerms } from '../domain/staff';
import { applyAssistantSuggestion } from '../domain/assistantAdvice';
import { calendarMedicalPause, setCalendarSacrifice, medicallyAvailable, calendarNextFixture, stepCalendarMatchday, finishCalendarMatchday, acknowledgeCalendarMedicalPause } from '../domain/calendar';
import { resignManager, applyManager, respondJobOffer, acknowledgeProfessional } from '../domain/managerCareer';
import { setCalendarSetPieceTakers } from '../domain/calendar';
import { startStadiumExpansion, type StadiumExpansionSize } from '../domain/calendarEconomy';
import type { SetPieceTakers } from '../domain/detailedTypes';
const displayDate = (date: string) => date.split('-').reverse().join('/');

interface State { calendar: CalendarCareer | null; calendarAdvancing: boolean; career: Career | null; detailed: DetailedCareer | null; session: RoundSession | null; detailedSession: DetailedRound | null; lastRound: DetailedRound | null; speed: '1' | '2' | '4' | '8'; paused: boolean; dirty: boolean; busy: boolean; status: string; error: string }
type Action = {type:'setPieceTakers';takers:SetPieceTakers} | {type:'stadiumExpansion';size:StadiumExpansionSize} | {type:'staffHire';staffId:string;terms:StaffTerms} | {type:'staffRenew';staffId:string;terms:StaffTerms} | {type:'staffDismiss';staffId:string} | {type:'sacrifice';playerId:string;enabled:boolean} | {type:'assistantSuggestion';suggestionId:string} | {type:'medicalContinue'} | {type:'managerResign'} | {type:'managerApply';vacancyId:string} | {type:'managerOffer';offerId:string;accept:boolean} | {type:'managerAck';noticeId:string} | {type:'marketOffer';playerId:string;kind:DealKind;terms:MarketTerms} | {type:'marketRespond';negotiationId:string;response:'accept'|'reject'|'counter';terms?:MarketTerms} | {type:'marketListing';playerId:string;listing:'sale'|'loan'|null} | {type:'marketOption';playerId:string} | { type: 'replace'; career: Career | DetailedCareer | CalendarCareer; imported: boolean } | { type: 'change'; career: Career } |
  { type: 'nextSeason' } | { type: 'promoteYouth' | 'releaseYouth'; id: string } |
  { type: 'commercial'; kind: CommercialKind; profile: CommercialProfile } | { type: 'ticket'; price: number } | { type: 'membership'; plan: MembershipPlan } |
  { type: 'attributes' } | { type: 'training'; focus: TrainingFocus } | { type: 'watch'; id: string } | { type: 'transfer'; id: string; amount: number } | { type: 'management' } | { type: 'speed'; speed: State['speed'] } | { type: 'tactics'; tactics: Tactics } | { type: 'decision'; command: MatchCommand } |
  { type: 'new' | 'migrate' | 'quick' | 'startLive' | 'tick' | 'step' | 'pause' | 'resume' | 'finish' | 'saved' | 'calendarStart' | 'calendarTick' | 'calendarStop' | 'calendarAck' } |
  { type: 'busy'; value: boolean } | { type: 'error'; error: unknown };
const initial: State = { calendar: null, calendarAdvancing: false, career: null, detailed: null, session: null, detailedSession: null, lastRound: null, speed: '1', paused: true, dirty: false, busy: false, status: '', error: '' };
const active = (state: State) => state.calendarAdvancing || !!(state.session || state.detailedSession);
// The current UI is solo; the domain validates this explicit actor for every modern command.
const actorFor = (career: DetailedCareer | CalendarCareer) => {
  const manager = career.humanManagers?.[0];
  return manager && manager.clubId !== null ? { managerId: manager.id, clubId: manager.clubId } : undefined;
};
function calendarState(state: State, calendar: CalendarCareer, status = ''): State {
  return { ...state, calendar, career: calendarCareerView(calendar), detailed: null, dirty: true, error: '', status };
}
function completedCalendar(state: State, calendar: CalendarCareer, lastRound: DetailedRound): State {
  return { ...calendarState(state, calendar, `Partidas de ${displayDate(calendar.currentDate)} concluídas.`),
    session: null, detailedSession: null, lastRound, paused: true, calendarAdvancing: false };
}
function completed(state: State, source: Career | DetailedCareer, lastRound: DetailedRound | null = null): State {
  const detailed = source.schemaVersion !== 1 ? prepareNextRound(source) : null;
  const career = detailed ? careerView(detailed) : source as Career;
  const round = career.round - 1;
  const own = career.fixtures.find(f => f.round === round && [f.homeId, f.awayId].includes(career.managedClubId));
  const name = (id: string) => career.clubs.find(club => club.id === id)!.name;
  return { ...state, career, detailed, session: null, detailedSession: null, lastRound, paused: true, dirty: true, error: '',
    status: own?.result ? `Rodada ${round}: ${name(own.homeId)} ${own.result.homeGoals} × ${own.result.awayGoals} ${name(own.awayId)}.` : `Rodada ${round} concluída. Seu clube folgou.` };
}
function reducer(state: State, action: Action): State {
  try {
    switch (action.type) {
      case 'setPieceTakers': case 'stadiumExpansion': {
        if (!state.calendar || active(state) || state.busy) return state;
        const actor = actorFor(state.calendar); if (!actor) throw new Error('Treinador sem autoridade de clube.');
        const calendar = action.type === 'setPieceTakers' ? setCalendarSetPieceTakers(state.calendar,actor,action.takers) : startStadiumExpansion(state.calendar,actor,action.size);
        return calendarState(state,calendar,action.type === 'setPieceTakers' ? 'Preferências de cobradores atualizadas.' : 'Obra iniciada. A capacidade atual permanece disponível até a entrega.');
      }
      case 'staffHire': case 'staffRenew': case 'staffDismiss': case 'sacrifice': case 'assistantSuggestion': {
        if(!state.calendar?.staff||active(state)||state.busy)return state;
        const c=state.calendar,actor=actorFor(c);if(!actor)throw new Error('Treinador sem autoridade de clube.');
        const next=action.type==='staffHire'?hireStaff(c,actor,action.staffId,action.terms):action.type==='staffRenew'?renewStaff(c,actor,action.staffId,action.terms):action.type==='staffDismiss'?dismissStaff(c,actor,action.staffId):action.type==='assistantSuggestion'?applyAssistantSuggestion(c,actor,action.suggestionId):setCalendarSacrifice(c,actor,action.playerId,calendarNextFixture(c,actor.clubId)?.id??'',action.enabled);
        return calendarState(state,next,'Comissão técnica e planejamento atualizados.');
      }
      case 'medicalContinue': {
        if(!state.calendar?.medical||!state.detailedSession)return state;
        return {...state,detailedSession:acknowledgeCalendarMedicalPause(state.detailedSession as CalendarMatchday),paused:true,status:'Equipe continuará com a vaga médica desocupada.'};
      }
      case 'managerResign': case 'managerApply': case 'managerOffer': case 'managerAck': {
        if (!state.calendar?.professional || active(state) || state.busy) return state;
        const c=state.calendar, id=c.humanManagers[0].id;
        const next=action.type==='managerResign'?resignManager(c,id):action.type==='managerApply'?applyManager(c,id,action.vacancyId):action.type==='managerOffer'?respondJobOffer(c,id,action.offerId,action.accept):acknowledgeProfessional(c,id,action.noticeId);
        return calendarState(state,next,'Carreira profissional atualizada.');
      }
      case 'marketOffer': case 'marketRespond': case 'marketListing': case 'marketOption': {
        if (!state.calendar?.market || active(state) || state.busy) return state;
        const c = state.calendar, actor = actorFor(c)!;
        const next = action.type === 'marketOffer' ? proposeMarket(c,actor,action.playerId,action.kind,action.terms)
          : action.type === 'marketRespond' ? respondMarket(c,actor,action.negotiationId,action.response,action.terms)
          : action.type === 'marketListing' ? setMarketListing(c,actor,action.playerId,action.listing)
          : exerciseLoanOption(c,actor,action.playerId);
        return calendarState(state,next,'Mercado atualizado. Respostas seguem o calendário.');
      }
      case 'replace': {
        if (active(state)) return state;
        if (isCalendarCareer(action.career)) return { ...calendarState(initial, action.career, action.imported ? 'Carreira carregada.' : 'Carreira iniciada. Avance o calendário até o próximo jogo.'), dirty: !action.imported };
        const detailed = action.career.schemaVersion !== 1 ? action.career : null;
        return { ...initial, detailed, career: detailed ? careerView(detailed) : action.career as Career, dirty: !action.imported, status: action.imported ? 'Carreira carregada.' : 'Carreira iniciada. Salve um arquivo para guardar seu progresso.' };
      }
      case 'new': return active(state) || state.busy ? state : initial;
      case 'migrate': {
        if (!state.career || state.calendar || state.detailed || active(state) || state.busy) return state;
        const detailed = prepareNextRound(migrateCareer(state.career));
        return { ...state, detailed, career: careerView(detailed), dirty: true, error: '', status: 'Motor detalhado ativado. Os próximos arquivos usam save v2; o histórico antigo foi preservado.' };
      }
      case 'change': {
        if (active(state) || state.busy) return state;
        if (state.calendar) return calendarState(state, setCalendarLineup(state.calendar, actorFor(state.calendar)!, action.career.lineup));
        const detailed = state.detailed ? isModernCareer(state.detailed)
          ? setManagerLineup(state.detailed, actorFor(state.detailed)!, action.career.lineup)
          : { ...state.detailed, lineup: [...action.career.lineup] } : null;
        return { ...state, detailed, career: detailed ? careerView(detailed) : action.career, dirty: true, error: '', status: '' };
      }
      case 'management': {
        if (!state.career || state.calendar || active(state) || state.busy) return state;
        const detailed = upgradeManagement(state.detailed ?? prepareNextRound(migrateCareer(state.career)));
        return { ...state, detailed, career: careerView(detailed), dirty: true, error: '', status: 'Gestão ativada. Os próximos arquivos usam save v3.' };
      }
      case 'attributes': {
        if (!state.detailed || active(state) || state.busy) return state;
        const detailed = activateIndividualAttributes(state.detailed);
        return { ...state, detailed, career: careerView(detailed), dirty: true, error: '', status: 'Atributos individuais ativados. Próximas partidas usam attributes-1; histórico preservado.' };
      }
      case 'training': {
        if (state.calendar) return active(state) || state.busy ? state : calendarState(state, setCalendarFocus(state.calendar, actorFor(state.calendar)!, action.focus), 'Foco de treino atualizado.');
        if (!state.detailed || active(state) || state.busy) return state;
        const detailed = isModernCareer(state.detailed)
          ? setManagerTrainingFocus(state.detailed, actorFor(state.detailed)!, action.focus)
          : setTrainingFocus(state.detailed, action.focus);
        return { ...state, detailed, dirty: true, error: '', status: 'Foco de treino atualizado para a próxima rodada.' };
      }
      case 'watch': {
        if (state.calendar) return state.busy || state.calendarAdvancing ? state : calendarState(state, toggleCalendarWatchlist(state.calendar, action.id), 'Lista de observação atualizada.');
        if (!state.detailed || state.busy) return state;
        const detailed = toggleWatchlist(state.detailed, action.id);
        return { ...state, detailed, dirty: true, error: '', status: 'Lista de observação atualizada.' };
      }
      case 'transfer': {
        if (state.calendar) return state.busy ? state : calendarState(state, finalizeCalendarTransfer(state.calendar, action.id, action.amount, active(state), actorFor(state.calendar)!), 'Transferência concluída. Jogador disponível no elenco.');
        if (!state.detailed || state.busy) return state;
        const detailed = finalizeTransfer(state.detailed, action.id, action.amount, active(state), actorFor(state.detailed));
        return { ...state, detailed, career: careerView(detailed), dirty: true, error: '', status: 'Transferência concluída. Jogador disponível no elenco.' };
      }
      case 'commercial': {
        if (!state.calendar?.living || active(state) || state.busy) return state;
        return calendarState(state, signCommercialOffer(state.calendar, actorFor(state.calendar)!, action.kind, action.profile), 'Contrato comercial assinado.');
      }
      case 'ticket': {
        if (!state.calendar?.living || active(state) || state.busy) return state;
        if (!Number.isSafeInteger(action.price) || action.price < 0) throw new Error('Informe um ingresso em reais inteiros, maior ou igual a zero.');
        return calendarState(state, setTicketPrice(state.calendar, actorFor(state.calendar)!, action.price), 'Preço do ingresso atualizado.');
      }
      case 'membership': {
        if (!state.calendar?.living || active(state) || state.busy) return state;
        return calendarState(state, setMembershipPlan(state.calendar, actorFor(state.calendar)!, action.plan), 'Estratégia de sócio-torcedor atualizada.');
      }
      case 'nextSeason': {
        if (!state.calendar || active(state) || state.busy) return state;
        const calendar = advanceToNextSeason(state.calendar);
        return { ...calendarState(state, calendar, `Temporada ${calendar.seasonYear} iniciada. Confira a Leva da Base.`), lastRound: null, paused: true };
      }
      case 'promoteYouth':
      case 'releaseYouth': {
        if (!state.calendar || active(state) || state.busy) return state;
        const operation = action.type === 'promoteYouth' ? promoteYouthPlayer : releaseYouthPlayer;
        return calendarState(state, operation(state.calendar, action.id, actorFor(state.calendar)!), action.type === 'promoteYouth' ? 'Jovem promovido ao elenco.' : 'Jovem dispensado da leva.');
      }
      case 'calendarStart': return state.calendar && !active(state) && !state.busy ? { ...state, calendarAdvancing: true, lastRound: null, error: '' } : state;
      case 'calendarStop': return { ...state, calendarAdvancing: false };
      case 'calendarTick': {
        if (!state.calendar || !state.calendarAdvancing) return state;
        const pause = calendarPauseReason(state.calendar);
        if (pause) return { ...state, calendarAdvancing: false, status: pause.label };
        const resolved = resolveCalendarAIDate(state.calendar);
        const calendar = calendarPauseReason(resolved) ? resolved : advanceDay(resolved), nextPause = calendarPauseReason(calendar);
        return { ...calendarState(state, calendar, nextPause?.label ?? `Calendário: ${displayDate(calendar.currentDate)}`), calendarAdvancing: !nextPause };
      }
      case 'calendarAck': {
        if (!state.calendar || active(state)) return state;
        const pause = calendarPauseReason(state.calendar);
        if (pause?.decisionKind === 'employment') return state;
        if (pause?.decisionKind === 'notice' && pause.managerId && pause.eventId) return calendarState(state,acknowledgeProfessional(state.calendar,pause.managerId,pause.eventId),'Aviso reconhecido.');
        return pause?.eventId ? calendarState(state, acknowledgeCalendarEvent(state.calendar, actorFor(state.calendar)!, pause.eventId), 'Evento reconhecido.') : state;
      }
      case 'speed': return { ...state, speed: action.speed };
      case 'tactics': {
        if (state.calendar) return active(state) || state.busy ? state : calendarState(state, setCalendarTactics(state.calendar, actorFor(state.calendar)!, action.tactics));
        if (!state.detailed || active(state) || state.busy) return state;
        const detailed = isModernCareer(state.detailed)
          ? setManagerTactics(state.detailed, actorFor(state.detailed)!, action.tactics)
          : { ...state.detailed, tactics: action.tactics };
        return { ...state, detailed, career: careerView(detailed), dirty: true, error: '', status: '' };
      }
      case 'decision': {
        if (!state.detailedSession || !state.career) return state;
        const match = state.detailedSession.matches.find(item => [item.state.home.id, item.state.away.id].includes(state.career!.managedClubId));
        if (!match) return state;
        const decided=pauseRound(decideRound(state.detailedSession,{fixtureId:match.fixtureId,command:action.command,...actorFor((state.calendar??state.detailed)!)}));
        const detailedSession=state.calendar?.medical?{...decided,medicalPause:calendarMedicalPause(decided as CalendarMatchday)}:decided;
        return {...state,calendarAdvancing:false,paused:true,detailedSession,dirty:true,error:'',status:'Decisão aplicada à partida. Rodada pausada para revisar.'};
      }
      case 'busy': return { ...state, busy: action.value };
      case 'error': throw action.error;
      case 'saved': return { ...state, dirty: false, error: '', status: 'Arquivo gerado. Confira o download.' };
      case 'quick': {
        if (state.calendar && !active(state) && !state.busy) { const session=startCalendarMatchday(state.calendar),finished=state.calendar.medical?finishCalendarMatchday(session):finishRound(session); return finished.status==='finished'?completedCalendar(state,commitCalendarMatchday(state.calendar,finished as CalendarMatchday),finished):{...state,detailedSession:finished,lastRound:null,paused:true,dirty:true,error:'',status:'Lesão em campo: decisão médica necessária.'}; }
        if (!state.career || active(state) || state.busy) return state;
        if (!state.detailed) return completed(state, advanceRound(state.career));
        const detailed = prepareNextRound(state.detailed);
        const finished = finishRound(startRound(detailed));
        return completed(state, commitRound(detailed, finished), finished);
      }
      case 'startLive': {
        if (state.calendar && !active(state) && !state.busy) return { ...state, detailedSession: startCalendarMatchday(state.calendar), lastRound: null, paused: false, dirty: true, error: '', status: 'Partidas da data ao vivo iniciadas.' };
        if (!state.career || active(state) || state.busy) return state;
        const detailed = state.detailed ? prepareNextRound(state.detailed) : null;
        return { ...state, detailed, career: detailed ? careerView(detailed) : state.career,
          session: detailed ? null : startRoundSession(state.career), detailedSession: detailed ? startRound(detailed) : null,
          lastRound: null, paused: false, dirty: true, status: 'Rodada ao vivo iniciada. Você pode consultar as outras abas.', error: '' };
      }
      case 'pause': return { ...state, calendarAdvancing: false, paused: true, detailedSession: state.detailedSession ? pauseRound(state.detailedSession) : null };
      case 'resume': if(state.calendar?.medical&&(state.detailedSession as CalendarMatchday|null)?.medicalPause)return state; return { ...state, paused: false, detailedSession: state.detailedSession ? resumeRound(state.detailedSession) : null };
      case 'tick': if (state.paused) return state;
      // Passo manual retoma somente para avançar um minuto e volta à pausa.
      case 'step': {
        if (action.type === 'step' && !state.paused) return state;
        if (!state.career) return state;
        if (state.calendar && state.detailedSession) { const session = state.calendar.medical?stepCalendarMatchday(state.detailedSession as CalendarMatchday):stepMinute(resumeRound(state.detailedSession)); return session.status === 'finished' ? completedCalendar(state, commitCalendarMatchday(state.calendar, session as CalendarMatchday), session) : { ...state, detailedSession: state.paused ? pauseRound(session) : session,paused:state.paused||!!(session as CalendarMatchday).medicalPause }; }
        if (state.detailed && state.detailedSession) {
          const session = stepMinute(resumeRound(state.detailedSession));
          return session.status === 'finished' ? completed(state, commitRound(state.detailed, session), session) : { ...state, detailedSession: state.paused ? pauseRound(session) : session };
        }
        if (!state.session) return state;
        const session = advanceRoundMinute(state.session);
        return session.minute === 90 ? completed(state, commitRoundSession(state.career, session)) : { ...state, session };
      }
      case 'finish': {
        if (state.calendar && state.detailedSession) { const finished=state.calendar.medical?finishCalendarMatchday(state.detailedSession as CalendarMatchday):finishRound(state.detailedSession); return finished.status==='finished'?completedCalendar(state,commitCalendarMatchday(state.calendar,finished as CalendarMatchday),finished):{...state,detailedSession:finished,paused:true,status:'Lesão em campo: decisão médica necessária.'}; }
        if (state.detailed && state.detailedSession) { const finished = finishRound(state.detailedSession); return completed(state, commitRound(state.detailed, finished), finished); }
        return !state.career || !state.session ? state : completed(state, commitRoundSession(state.career, finishRoundSession(state.session)));
      }
    }
  } catch (reason) {
    return { ...state, calendarAdvancing: false, paused: true, detailedSession: state.detailedSession ? pauseRound(state.detailedSession) : null, error: reason instanceof Error ? reason.message : 'Não foi possível concluir. Tente novamente.', status: '' };
  }
}
export function useCareerController(dataset: Dataset | ModernDataset | null) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [view, setView] = useState<View>('squad');
  const [gamesRound, setGamesRound] = useState(1);
  const [careerIdentity,setCareerIdentity] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const current = useRef(state); current.current = state;
  const isActive = active(state);
  useEffect(() => {
    if (!state.dirty && !isActive) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty, isActive]);
  useEffect(() => {
    if (!state.calendarAdvancing) return;
    const timer = window.setInterval(() => dispatch({ type: 'calendarTick' }), 40);
    return () => window.clearInterval(timer);
  }, [state.calendarAdvancing]);
  useEffect(() => {
    if (!(state.session || state.detailedSession) || state.paused) return;
    const timer = window.setInterval(() => dispatch({ type: 'tick' }), 1000 / Number(state.speed));
    return () => window.clearInterval(timer);
  }, [!!state.session, !!state.detailedSession, state.paused, state.speed]);
  useEffect(() => { if (state.career) setGamesRound(Math.max(1, state.career.round - 1)); }, [state.career?.round]);
  const focusHeading = () => requestAnimationFrame(() => headingRef.current?.focus());
  const fail = (error: unknown) => dispatch({ type: 'error', error });
  function start(id: string) {
    if (isActive || state.busy || !dataset) return;
    try {
      const career = createCalendarCareer(dataset, id, crypto.getRandomValues(new Uint32Array(1))[0], 'Treinador solo', undefined, 'ux-stadium-setpieces-1');
      setCareerIdentity(value=>value+1); dispatch({ type: 'replace', career, imported: false }); setView('squad'); setGamesRound(1); focusHeading();
    } catch (reason) { fail(reason); }
  }
  function migrate() {
    if (!state.career || state.detailed || isActive || state.busy) return;
    if (window.confirm('Ativar o motor detalhado de eventos por setores nesta carreira? O histórico será preservado; as próximas partidas usarão events-1 e os novos saves serão v2, sem conversão de volta. Exporte antes um backup clássico se quiser mantê-lo.')) dispatch({ type: 'migrate' });
  }
  function newCareer() {
    if (isActive || state.busy || !window.confirm(state.dirty ? 'Abandonar a carreira? Há progresso não exportado.' : 'Sair desta carreira e escolher outro clube?')) return;
    dispatch({ type: 'new' }); setView('squad'); focusHeading();
  }
  function save() {
    if ((!state.career && !state.calendar) || state.busy || isActive) return;
    try {
      const blob = new Blob([encodeCareerSave((state.calendar ?? state.detailed ?? state.career)!)], { type: 'application/json' });
      const limit = state.calendar || state.detailed ? 32 : 8;
      if (blob.size > limit * 1024 * 1024) throw new Error(`O arquivo excede o limite de ${limit} MB.`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url;
      anchor.download = state.calendar ? `brasfoot-calendario-${state.calendar.currentDate}.json` : `brasfoot-${state.detailed ? 'detalhado-' : ''}${state.career!.competition.season}-rodada-${state.career!.round - 1}.json`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      dispatch({ type: 'saved' });
    } catch (reason) { fail(reason); }
  }
  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || state.busy || isActive) return;
    if (file.size > 32 * 1024 * 1024) { fail(new Error('Arquivo muito grande. Escolha um save JSON de até 32 MB (clássico: 8 MB).')); return; }
    dispatch({ type: 'busy', value: true });
    try {
      const text = await file.text();
      const career = decodeCareerSave(text);
      const latest = current.current;
      if (active(latest)) return;
      if ((latest.career || latest.calendar) && !window.confirm(latest.dirty ? 'Substituir a carreira pelo arquivo? Há progresso não exportado.' : 'Substituir a carreira atual pelo arquivo?')) return;
      setCareerIdentity(value=>value+1); dispatch({ type: 'replace', career, imported: true }); setView('squad'); setGamesRound(Math.max(1, isCalendarCareer(career) ? 1 : career.round - 1)); focusHeading();
    } catch (reason) { fail(reason); }
    finally { dispatch({ type: 'busy', value: false }); }
  }
  const club = state.career?.clubs.find(club => club.id === state.career?.managedClubId);
  const visibleDetailed = state.calendar ? calendarDetailedView(state.calendar) : state.detailed;
  const suspensionError = visibleDetailed && state.career?.lineup.some(id => visibleDetailed!.players[id].suspendedGames > 0) ? 'Há jogador suspenso entre os titulares. Troque-o ou use Autoescalar.' : null;
  const manager = state.detailed?.humanManagers?.[0];
  const managerState = state.detailed && isModernCareer(state.detailed) && manager ? state.detailed.managerStates[manager.id] : null;
  // Read-only adapter for old pregame controls, never passed to save/commit.
  const displayDetailed = managerState && state.detailed ? { ...state.detailed, tactics: managerState.tactics, lineup: managerState.lineup,
    attributeDevelopment: state.detailed.attributeDevelopment ? { ...state.detailed.attributeDevelopment, focus: managerState.trainingFocus } : undefined } : visibleDetailed;
  return { ...state, careerIdentity, detailed: visibleDetailed, displayDetailed, active: isActive, view, setView, gamesRound, setGamesRound, headingRef, fileInput, club,
    lineupError: state.career && club ? validateLineup(club, state.career.lineup) || suspensionError || (state.calendar?.medical&&state.career.lineup.some(id=>!medicallyAvailable(state.calendar!,id,club.id,calendarNextFixture(state.calendar!,club.id)?.id))?'Há atleta afastado ou em transição sem autorização de sacrifício.':null) : null,
    start, migrate, newCareer, save, load,
    setPieceTakers:(takers:SetPieceTakers)=>dispatch({type:'setPieceTakers',takers}),
    startStadiumExpansion:(size:StadiumExpansionSize)=>dispatch({type:'stadiumExpansion',size}),
    hireStaff:(staffId:string,terms:StaffTerms)=>dispatch({type:'staffHire',staffId,terms}),
    renewStaff:(staffId:string,terms:StaffTerms)=>dispatch({type:'staffRenew',staffId,terms}),
    dismissStaff:(staffId:string)=>dispatch({type:'staffDismiss',staffId}),
    assistantSuggestion:(suggestionId:string)=>dispatch({type:'assistantSuggestion',suggestionId}),
    sacrificePlayer:(playerId:string,enabled:boolean)=>{if(!enabled||window.confirm('Escalar no sacrifício até a próxima partida? O atleta terá redução física e risco elevado de recaída ou agravamento. A autorização termina após esse jogo, alta ou saída do atleta.'))dispatch({type:'sacrifice',playerId,enabled});},
    medicalContinue:()=>dispatch({type:'medicalContinue'}),
    resignManager: () => { if (!isActive && !state.busy && window.confirm('Pedir demissão? Você perderá a autoridade sobre este clube e poderá buscar uma vaga sem encerrar a carreira.')) dispatch({type:'managerResign'}); },
    applyJob: (vacancyId:string) => dispatch({type:'managerApply',vacancyId}),
    respondJob: (offerId:string,accept:boolean) => dispatch({type:'managerOffer',offerId,accept}),
    acknowledgeProfessional: (noticeId:string) => dispatch({type:'managerAck',noticeId}),
    advanceSeason: () => {
      if (state.calendar && !isActive && !state.busy && window.confirm(`Avançar para a temporada ${state.calendar.seasonYear + 1}? O histórico será arquivado e os elencos/competições serão atualizados. Exporte um backup se desejar.`)) {
        dispatch({ type: 'nextSeason' }); setView('club');
      }
    },
    promoteYouth: (id: string) => dispatch({ type: 'promoteYouth', id }),
    releaseYouth: (id: string) => {
      if (window.confirm('Dispensar este jovem da leva da base? A decisão não poderá ser desfeita nesta carreira.')) dispatch({ type: 'releaseYouth', id });
    },
    advanceCalendar: () => dispatch({ type: 'calendarStart' }), stopCalendar: () => dispatch({ type: 'calendarStop' }), acknowledgeEvent: () => dispatch({ type: 'calendarAck' }),
    activateAttributes: () => { if (state.detailed && state.detailed.simulationModel !== 'attributes-1' && !isActive && !state.busy && window.confirm('Ativar atributos individuais (attributes-1)? As próximas partidas terão energia e evolução por jogador. O histórico e a origem serão preservados, sem retorno automático ao modelo anterior. Exporte um backup antes, se desejar.')) dispatch({ type: 'attributes' }); },
    changeTrainingFocus: (focus: TrainingFocus) => dispatch({ type: 'training', focus }),
    activateManagement: () => { if (!isActive && !state.busy && window.confirm('Ativar gestão com economia simulada provisória e motor detalhado? Os próximos saves serão v3, sem conversão de volta. Exporte um backup antes, se desejar.')) dispatch({ type: 'management' }); },
    watchPlayer: (id: string) => dispatch({ type: 'watch', id }),
    transferPlayer: (id: string, amount: number) => dispatch({ type: 'transfer', id, amount }),
    marketOffer: (playerId:string,kind:DealKind,terms:MarketTerms) => dispatch({type:'marketOffer',playerId,kind,terms}),
    marketRespond: (negotiationId:string,response:'accept'|'reject'|'counter',terms?:MarketTerms) => dispatch({type:'marketRespond',negotiationId,response,terms}),
    marketListing: (playerId:string,listing:'sale'|'loan'|null) => dispatch({type:'marketListing',playerId,listing}),
    marketOption: (playerId:string) => dispatch({type:'marketOption',playerId}),
    signCommercial: (kind: CommercialKind, profile: CommercialProfile) => dispatch({ type: 'commercial', kind, profile }),
    changeTicketPrice: (price: number) => dispatch({ type: 'ticket', price }),
    changeMembershipPlan: (plan: MembershipPlan) => dispatch({ type: 'membership', plan }),
    changeCareer: (career: Career) => dispatch({ type: 'change', career }),
    changeTactics: (tactics: Tactics) => dispatch({ type: 'tactics', tactics }),
    decision: (command: MatchCommand) => dispatch({ type: 'decision', command }),
    quickRound: () => {dispatch({ type: 'quick' });if(state.calendar?.medical)setView('round');},
    startLive: () => { dispatch({ type: 'startLive' }); setView('round'); },
    pause: () => dispatch({ type: 'pause' }), resume: () => dispatch({ type: 'resume' }),
    setSpeed: (speed: State['speed']) => dispatch({ type: 'speed', speed }),
    step: () => dispatch({ type: 'step' }), finishLive: () => dispatch({ type: 'finish' }),
  };
}
