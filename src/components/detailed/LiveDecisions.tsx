import { useEffect, useId, useState, type FormEvent } from 'react';
import type { DetailedMatch, LivePlayer, MatchCommand } from '../../domain/detailedTypes';
import { FORMATIONS } from '../../domain/tactics';
import { POSITIONS } from '../../domain/types';
import RetroPanel from '../layout/RetroPanel';
import TacticsControls from './TacticsControls';

export interface LiveDecisionsProps {
  match: DetailedMatch;
  managedClubId: string;
  onDecision: (command: MatchCommand) => void;
  disabled?: boolean;
}

const rating = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const playerOption = (live: LivePlayer) => `${live.player.name} · ${POSITIONS[live.player.position]} · energia ${Math.round(live.energy)}% · nota ${rating.format(live.rating)}`;

export default function LiveDecisions({ match, managedClubId, onDecision, disabled = false }: LiveDecisionsProps) {
  const id = useId();
  const [outgoingId, setOutgoingId] = useState('');
  const [incomingId, setIncomingId] = useState('');
  const team = match.home.id === managedClubId ? match.home : match.away.id === managedClubId ? match.away : undefined;
  useEffect(() => {
    setOutgoingId('');
    setIncomingId('');
  }, [match.result.seed, managedClubId, team?.substitutions]);
  if (!team) return null;

  const locked = disabled || match.status === 'finished';
  const limitReached = team.substitutions >= 5;
  const playing = Object.values(team.players).filter(player => player.status === 'playing' && player.slot !== null);
  const outgoing = playing.find(player => player.player.id === outgoingId);
  const keeperSlot = outgoing?.slot != null ? FORMATIONS[team.tactics.formation][outgoing.slot]?.position === 'GK' : undefined;
  const bench = Object.values(team.players).filter(player => player.status === 'bench' && keeperSlot !== undefined && (player.player.position === 'GK') === keeperSlot);
  const incoming = bench.find(player => player.player.id === incomingId);
  const removed = Object.values(team.players).filter(player => player.status === 'substituted' || player.status === 'sentOff');

  function substitute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || limitReached || !outgoing || !incoming) return;
    onDecision({ type: 'substitute', outgoingId: outgoing.player.id, incomingId: incoming.player.id });
    setOutgoingId('');
    setIncomingId('');
  }

  return <RetroPanel title="Decisões da sua equipe" className="live-decisions">
    <TacticsControls value={team.tactics} disabled={locked} idPrefix={`${id}-live`} onChange={tactics => {
      if (!locked) onDecision({ type: 'tactics', tactics });
    }} />
    <form onSubmit={substitute}>
      <fieldset disabled={locked || limitReached} className="substitution-controls">
        <legend>Substituição</legend>
        <label htmlFor={`${id}-outgoing`}>Sai</label>
        <select id={`${id}-outgoing`} value={outgoing?.player.id ?? ''} onChange={event => {
          setOutgoingId(event.target.value);
          setIncomingId('');
        }}>
          <option value="">Escolher jogador em campo</option>
          {playing.map(player => <option key={player.player.id} value={player.player.id}>{playerOption(player)}</option>)}
        </select>
        <label htmlFor={`${id}-incoming`}>Entra</label>
        <select id={`${id}-incoming`} value={incoming?.player.id ?? ''} disabled={!outgoing || locked || limitReached} onChange={event => setIncomingId(event.target.value)}>
          <option value="">Escolher reserva</option>
          {bench.map(player => <option key={player.player.id} value={player.player.id}>{playerOption(player)}</option>)}
        </select>
        <button type="submit" disabled={locked || limitReached || !outgoing || !incoming}>Confirmar substituição</button>
      </fieldset>
    </form>
    <p role="status">Substituições: {team.substitutions}/5.{limitReached ? ' Limite de cinco substituições atingido.' : ''}</p>
    {outgoing && !bench.length && !limitReached && <p className="muted">Nenhum reserva disponível para esta função.</p>}
    {removed.length > 0 && <>
      <h3>Fora da partida</h3>
      <ul className="removed-players">{removed.map(player => <li key={player.player.id}>
        {player.player.name} — {player.status === 'sentOff' ? 'expulso' : 'substituído'}{player.leftAt !== null ? ` aos ${player.leftAt}′` : ''}; não pode retornar.
      </li>)}</ul>
    </>}
  </RetroPanel>;
}
