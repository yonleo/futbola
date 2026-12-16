import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { DetailedMatch, LivePlayer, MatchCommand } from '../../domain/detailedTypes';
import { FORMATIONS, type PlayStyle, type TacticalMentality } from '../../domain/tactics';
import { POSITIONS } from '../../domain/types';
import RetroPanel from '../layout/RetroPanel';
import TacticsControls from './TacticsControls';

export interface LiveDecisionsProps {
  match: DetailedMatch;
  managedClubId: string;
  onDecision: (command: MatchCommand) => void;
  disabled?: boolean;
  outgoingPlayerId?: string | null;
  onOutgoingConsumed?: () => void;
}

const rating = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const playerOption = (live: LivePlayer) => `${live.player.name} · ${POSITIONS[live.player.position]} · energia ${Math.round(live.energy)}% · ${live.actions.minutes > 0 ? `nota ${rating.format(live.rating)}` : 'sem nota'}`;
const mentalityHints: Record<TacticalMentality, string> = {
  ultraDefensive: 'Fecha espaços e poupa energia, mas reduz a pressão e a presença no ataque.',
  defensive: 'Protege a defesa com menor desgaste, cedendo iniciativa e criação ofensiva.',
  balanced: 'Mantém uma postura intermediária, sem reforçar especialmente ataque ou proteção.',
  attacking: 'Busca mais chances e pressão, com maior desgaste e espaços para o adversário.',
  ultraAttacking: 'Força a criação ofensiva; deixa mais espaços atrás e exige mais energia e cuidado nos passes.',
};
const styleHints: Record<PlayStyle, string> = {
  possession: 'Favorece circulação e precisão dos passes, trocando volume de chances por controle da bola e algum desgaste extra.',
  tikiTaka: 'Prioriza muitas trocas curtas e chances mais trabalhadas; cria com menos frequência e cobra mais energia.',
  counter: 'Cede a bola para buscar chances mais claras, com menos passes e maior gasto nas transições.',
  buildUp: 'Apoia a saída com passes mais seguros e ataque paciente, sem acelerar tanto o volume de chances.',
  longBall: 'Acelera a chegada ao ataque, mas perde precisão nos passes e na qualidade das chances, além de ceder espaços.',
  highPress: 'Pressiona e cria mais, ao custo de energia, faltas e espaços se o adversário escapar.',
  lowBlock: 'Protege espaços e economiza energia, mas abre mão de posse, pressão e volume de ataque.',
};

function RatingBadge({ player }: { player: LivePlayer }) {
  if (player.actions.minutes === 0) return <span className="rating-badge rating-unrated" aria-label="Sem nota: ainda sem minutos jogados">—</span>;
  const band = player.rating < 6 ? 'low' : player.rating < 6.5 ? 'fair' : player.rating < 7 ? 'steady' : player.rating < 8 ? 'good' : 'great';
  return <span className={`rating-badge rating-${band}`} aria-label={`Nota ${rating.format(player.rating)}`}>{rating.format(player.rating)}</span>;
}

export default function LiveDecisions({ match, managedClubId, onDecision, disabled = false, outgoingPlayerId, onOutgoingConsumed }: LiveDecisionsProps) {
  const id = useId();
  const team = match.home.id === managedClubId ? match.home : match.away.id === managedClubId ? match.away : undefined;
  // Invalidate both choices synchronously when a new match or substitution arrives.
  const scope = JSON.stringify([match.home.id, match.away.id, match.result.seed, managedClubId, team?.substitutions]);
  const [selection, setSelection] = useState({ scope, outgoingId: '', incomingId: '' });
  const consumedRequest = useRef<string | null>(null);
  const pendingScope = useRef<string | null>(null);
  const locked = disabled || match.status === 'finished';
  const limitReached = (team?.substitutions ?? 0) >= 5;
  const playing = Object.values(team?.players ?? {}).filter(player => player.status === 'playing' && player.slot !== null).sort((a, b) => a.slot! - b.slot!);
  const outgoing = selection.scope === scope ? playing.find(player => player.player.id === selection.outgoingId) : undefined;
  const keeperSlot = outgoing?.slot != null && team ? FORMATIONS[team.tactics.formation][outgoing.slot]?.position === 'GK' : undefined;
  const reserves = Object.values(team?.players ?? {}).filter(player => player.status === 'bench');
  const compatible = (player: LivePlayer) => keeperSlot !== undefined && (player.player.position === 'GK') === keeperSlot;
  const bench = reserves.filter(compatible);
  const incoming = selection.scope === scope ? bench.find(player => player.player.id === selection.incomingId) : undefined;
  const removed = Object.values(team?.players ?? {}).filter(player => player.status === 'substituted' || player.status === 'sentOff');
  const requestedPlayer = outgoingPlayerId ? playing.find(player => player.player.id === outgoingPlayerId) : undefined;

  useEffect(() => {
    if (!outgoingPlayerId) { consumedRequest.current = null; return; }
    const request = JSON.stringify([match.home.id, match.away.id, match.result.seed, managedClubId, outgoingPlayerId]);
    if (consumedRequest.current === request) return;
    consumedRequest.current = request;
    if (requestedPlayer && !locked && !limitReached) {
      setSelection({ scope, outgoingId: requestedPlayer.player.id, incomingId: '' });
    }
    onOutgoingConsumed?.();
  }, [outgoingPlayerId, requestedPlayer?.player.id, locked, limitReached, scope, managedClubId, match.home.id, match.away.id, match.result.seed, onOutgoingConsumed]);

  // Validate the updater's current choice, including a request consumed above.
  // A red card or formation change can invalidate it without a substitution.
  useEffect(() => {
    pendingScope.current = null;
    setSelection(previous => {
      const current = team?.players[previous.outgoingId];
      if (previous.scope !== scope || !current || current.status !== 'playing' || current.slot === null || locked || limitReached) {
        return previous.scope === scope && !previous.outgoingId && !previous.incomingId ? previous : { scope, outgoingId: '', incomingId: '' };
      }
      const reserve = team?.players[previous.incomingId];
      const isKeeperSlot = FORMATIONS[team!.tactics.formation][current.slot]?.position === 'GK';
      const validReserve = reserve?.status === 'bench' && (reserve.player.position === 'GK') === isKeeperSlot;
      return previous.incomingId && !validReserve ? { ...previous, incomingId: '' } : previous;
    });
  }, [scope, team, locked, limitReached]);

  if (!team) return null;

  function selectOutgoing(playerId: string) {
    if (locked || limitReached) return;
    setSelection({ scope, outgoingId: playerId, incomingId: '' });
  }

  function submitSubstitution(player: LivePlayer | undefined) {
    if (locked || limitReached || !outgoing || !player || !compatible(player) || player.status !== 'bench' || pendingScope.current === scope) return;
    pendingScope.current = scope;
    try {
      // The parent pauses the session when receiving this real domain command.
      onDecision({ type: 'substitute', outgoingId: outgoing.player.id, incomingId: player.player.id });
      setSelection({ scope, outgoingId: '', incomingId: '' });
    } catch (error) {
      pendingScope.current = null;
      throw error;
    }
  }

  function substitute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitSubstitution(incoming);
  }

  return <RetroPanel title="Decisões da sua equipe" className="live-decisions">
    <TacticsControls value={team.tactics} disabled={locked} idPrefix={`${id}-live`} onChange={tactics => {
      if (!locked) onDecision({ type: 'tactics', tactics });
    }} />
    <div className="coach-rosters-tactics-help">
      <p><strong>Mentalidade:</strong> {mentalityHints[team.tactics.mentality]}</p>
      <p><strong>Estilo:</strong> {styleHints[team.tactics.style]}</p>
    </div>
    <p id={`${id}-substitution-count`} role="status">Substituições: {team.substitutions}/5 · Restantes: {Math.max(0, 5 - team.substitutions)}.{limitReached ? ' Limite de cinco substituições atingido.' : ''}</p>
    <div className="coach-rosters" aria-describedby={`${id}-roster-help ${id}-substitution-count`}>
      <p id={`${id}-roster-help`} className="coach-rosters-help">Selecione quem sai; depois clique em um reserva disponível para fazer a troca. Goleiro troca apenas com goleiro. Quem saiu não retorna.</p>
      <section className="coach-rosters-playing" aria-labelledby={`${id}-playing-title`}>
        <h3 id={`${id}-playing-title`}>Em campo ({playing.length})</h3>
        <ul className="coach-rosters-list">{playing.map(player => <li key={player.player.id}>
          <button type="button" className={`roster-choice roster-choice-playing${outgoing?.player.id === player.player.id ? ' roster-choice-selected' : ''}`}
            disabled={locked || limitReached} aria-pressed={outgoing?.player.id === player.player.id}
            aria-label={`Selecionar para sair: ${playerOption(player)}`} onClick={() => selectOutgoing(player.player.id)}>
            <span className="roster-choice-position">{POSITIONS[FORMATIONS[team.tactics.formation][player.slot!].position]} {player.slot! + 1}</span>
            <span className="roster-choice-name">{player.player.name}</span>
            <span className="roster-choice-energy">Energia {Math.round(player.energy)}%</span>
            <RatingBadge player={player} />
          </button>
        </li>)}</ul>
      </section>
      <section className="coach-rosters-bench" aria-labelledby={`${id}-bench-title`}>
        <h3 id={`${id}-bench-title`}>Banco ({reserves.length})</h3>
        <ul className="coach-rosters-list">{reserves.map(player => {
          const valid = compatible(player);
          const reason = !outgoing ? 'Escolha primeiro quem sai.' : !valid ? 'Troca incompatível com a função de goleiro.' : `Entra no lugar de ${outgoing.player.name}.`;
          return <li key={player.player.id}>
            <button type="button" className={`roster-choice roster-choice-bench${!valid ? ' roster-choice-unavailable' : ''}`}
              disabled={locked || limitReached || !outgoing || !valid} title={reason}
              aria-label={`Colocar em campo: ${playerOption(player)}. ${reason}`} onClick={() => submitSubstitution(player)}>
              <span className="roster-choice-position">{POSITIONS[player.player.position]}</span>
              <span className="roster-choice-name">{player.player.name}</span>
              <span className="roster-choice-energy">Energia {Math.round(player.energy)}%</span>
              <RatingBadge player={player} />
            </button>
          </li>;
        })}</ul>
        {!reserves.length && <p>Nenhum reserva disponível.</p>}
      </section>
    </div>
    <form onSubmit={substitute}>
      <fieldset disabled={locked || limitReached} className="substitution-controls">
        <legend>Substituição</legend>
        <label htmlFor={`${id}-outgoing`}>Sai</label>
        <select id={`${id}-outgoing`} value={outgoing?.player.id ?? ''} onChange={event => selectOutgoing(event.target.value)}>
          <option value="">Escolher jogador em campo</option>
          {playing.map(player => <option key={player.player.id} value={player.player.id}>{playerOption(player)}</option>)}
        </select>
        <label htmlFor={`${id}-incoming`}>Entra</label>
        <select id={`${id}-incoming`} value={incoming?.player.id ?? ''} disabled={!outgoing || locked || limitReached} onChange={event => setSelection({ scope, outgoingId: outgoing?.player.id ?? '', incomingId: event.target.value })}>
          <option value="">Escolher reserva</option>
          {bench.map(player => <option key={player.player.id} value={player.player.id}>{playerOption(player)}</option>)}
        </select>
        <button type="submit" disabled={locked || limitReached || !outgoing || !incoming}>Confirmar substituição</button>
      </fieldset>
    </form>
    {outgoing && !bench.length && !limitReached && <p className="muted">Nenhum reserva disponível para esta função.</p>}
    {removed.length > 0 && <section className="coach-rosters-removed">
      <h3>Fora da partida</h3>
      <ul className="removed-players">{removed.map(player => <li key={player.player.id}>
        {player.player.name} — {player.status === 'sentOff' ? 'expulso' : 'substituído'}{player.leftAt !== null ? ` aos ${player.leftAt}′` : ''}; não pode retornar. Energia {Math.round(player.energy)}% · <RatingBadge player={player} />
      </li>)}</ul>
    </section>}
  </RetroPanel>;
}
