import { useEffect, useReducer, useRef, useState, type ChangeEvent } from 'react';
import { advanceRound, createCareer, validateLineup } from '../domain/game';
import { startRoundSession, advanceRoundMinute, finishRoundSession, commitRoundSession, type RoundSession } from '../domain/round';
import { decodeSave, encodeSave } from '../domain/save';
import type { Career, Dataset } from '../domain/types';
import type { View } from '../components/layout/NavBar';

interface State { career: Career | null; session: RoundSession | null; paused: boolean; dirty: boolean; busy: boolean; status: string; error: string }
type Action = { type: 'replace'; career: Career; imported: boolean } | { type: 'change'; career: Career } |
  { type: 'new' | 'quick' | 'startLive' | 'tick' | 'step' | 'pause' | 'resume' | 'finish' | 'saved' } |
  { type: 'busy'; value: boolean } | { type: 'error'; error: unknown };
const initial: State = { career: null, session: null, paused: true, dirty: false, busy: false, status: '', error: '' };
function completed(state: State, career: Career): State {
  const round = career.round - 1;
  const own = career.fixtures.find(f => f.round === round && [f.homeId, f.awayId].includes(career.managedClubId));
  const name = (id: string) => career.clubs.find(club => club.id === id)!.name;
  return { ...state, career, session: null, paused: true, dirty: true, error: '',
    status: own?.result ? `Rodada ${round}: ${name(own.homeId)} ${own.result.homeGoals} × ${own.result.awayGoals} ${name(own.awayId)}.` : `Rodada ${round} concluída. Seu clube folgou.` };
}
function reducer(state: State, action: Action): State {
  try {
    switch (action.type) {
      case 'replace': return state.session ? state : { ...initial, career: action.career, dirty: !action.imported, status: action.imported ? 'Carreira carregada.' : 'Carreira iniciada. Salve um arquivo para guardar seu progresso.' };
      case 'new': return state.session || state.busy ? state : initial;
      case 'change': return state.session || state.busy ? state : { ...state, career: action.career, dirty: true, error: '', status: '' };
      case 'busy': return { ...state, busy: action.value };
      case 'error': throw action.error;
      case 'saved': return { ...state, dirty: false, error: '', status: 'Arquivo gerado. Confira o download.' };
      case 'quick': return !state.career || state.session || state.busy ? state : completed(state, advanceRound(state.career));
      case 'startLive': return !state.career || state.session || state.busy ? state : { ...state, session: startRoundSession(state.career), paused: false, dirty: true, status: 'Rodada ao vivo iniciada. Você pode consultar as outras abas.', error: '' };
      case 'pause': return { ...state, paused: true };
      case 'resume': return { ...state, paused: false };
      case 'tick': if (state.paused) return state; // Ticks enfileirados após Pausar não avançam.
      // fall through: o passo manual só é permitido durante a pausa.
      case 'step':
        if (action.type === 'step' && !state.paused) return state;
        if (!state.career || !state.session) return state;
        { const session = advanceRoundMinute(state.session);
          return session.minute === 90 ? completed(state, commitRoundSession(state.career, session)) : { ...state, session };
        }
      case 'finish': return !state.career || !state.session ? state : completed(state, commitRoundSession(state.career, finishRoundSession(state.session)));
    }
  } catch (reason) {
    return { ...state, paused: true, error: reason instanceof Error ? reason.message : 'Não foi possível concluir. Tente novamente.', status: '' };
  }
}
export function useCareerController(dataset: Dataset) {
  const [state, dispatch] = useReducer(reducer, initial);
  const [view, setView] = useState<View>('squad');
  const [gamesRound, setGamesRound] = useState(1);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const current = useRef(state); current.current = state;
  useEffect(() => {
    if (!state.dirty && !state.session) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty, !!state.session]);
  useEffect(() => {
    if (!state.session || state.paused) return;
    // O relógio independe da tela: trocar de aba não recria a partida.
    const timer = window.setInterval(() => dispatch({ type: 'tick' }), 650);
    return () => window.clearInterval(timer);
  }, [!!state.session, state.paused]);
  useEffect(() => { if (state.career) setGamesRound(Math.max(1, state.career.round - 1)); }, [state.career?.round]);
  const focusHeading = () => requestAnimationFrame(() => headingRef.current?.focus());
  const fail = (error: unknown) => dispatch({ type: 'error', error });
  function start(id: string) {
    if (state.session || state.busy) return;
    try {
      const career = createCareer(dataset, id, crypto.getRandomValues(new Uint32Array(1))[0]);
      dispatch({ type: 'replace', career, imported: false }); setView('squad'); setGamesRound(1); focusHeading();
    } catch (reason) { fail(reason); }
  }
  function newCareer() {
    if (state.session || state.busy || !window.confirm(state.dirty ? 'Abandonar a carreira? Há progresso não exportado.' : 'Sair desta carreira e escolher outro clube?')) return;
    dispatch({ type: 'new' }); setView('squad'); focusHeading();
  }
  function save() {
    if (!state.career || state.busy || state.session) return;
    try {
      const blob = new Blob([encodeSave(state.career)], { type: 'application/json' });
      if (blob.size > 8 * 1024 * 1024) throw new Error('O arquivo excede o limite de 8 MB.');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url;
      anchor.download = `brasfoot-${state.career.competition.season}-rodada-${state.career.round - 1}.json`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      dispatch({ type: 'saved' });
    } catch (reason) { fail(reason); }
  }
  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || state.busy || state.session) return;
    if (file.size > 8 * 1024 * 1024) { fail(new Error('Arquivo muito grande. Escolha um save JSON de até 8 MB.')); return; }
    dispatch({ type: 'busy', value: true });
    try {
      const career = decodeSave(await file.text());
      const latest = current.current;
      if (latest.session) return;
      if (latest.career && !window.confirm(latest.dirty ? 'Substituir a carreira pelo arquivo? Há progresso não exportado.' : 'Substituir a carreira atual pelo arquivo?')) return;
      dispatch({ type: 'replace', career, imported: true }); setView('squad'); setGamesRound(Math.max(1, career.round - 1)); focusHeading();
    } catch (reason) { fail(reason); }
    finally { dispatch({ type: 'busy', value: false }); }
  }
  const club = state.career?.clubs.find(club => club.id === state.career?.managedClubId);
  return { ...state, view, setView, gamesRound, setGamesRound, headingRef, fileInput, club,
    lineupError: state.career && club ? validateLineup(club, state.career.lineup) : null,
    start, newCareer, save, load,
    changeCareer: (career: Career) => dispatch({ type: 'change', career }),
    quickRound: () => dispatch({ type: 'quick' }),
    startLive: () => { dispatch({ type: 'startLive' }); setView('round'); },
    pause: () => dispatch({ type: 'pause' }), resume: () => dispatch({ type: 'resume' }),
    step: () => dispatch({ type: 'step' }), finishLive: () => dispatch({ type: 'finish' }),
  };
}
