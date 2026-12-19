import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from 'react';
import type { DetailedMatch, LivePlayer, MatchCommand } from '../../domain/detailedTypes';
import { FORMATIONS, MENTALITY_TRADEOFFS, STYLE_TRADEOFFS, tacticalSlots, validateGridTactics } from '../../domain/tactics';
import { gridSlots } from '../../domain/formations';
import { POSITIONS } from '../../domain/types';
import RetroPanel from '../layout/RetroPanel';
import TacticsControls from './TacticsControls';
import { canLiveSubstitute, endLivePlayerDrag, liveDragMatches, readLivePlayerDrag, startLivePlayerDrag } from './MatchPitch';
import { getPlayerAttributes, type AttributeName } from '../../domain/attributes';

const TAKER_FIELDS = [
  { key: 'penalty', label: 'Pênaltis', attribute: 'cobrancaDePenalti' },
  { key: 'freeKick', label: 'Faltas', attribute: 'cobrancaDeFalta' },
  { key: 'corner', label: 'Escanteios', attribute: 'cruzamento' },
] as const satisfies readonly { key: 'penalty' | 'freeKick' | 'corner'; label: string; attribute: AttributeName }[];

export interface LiveDecisionsProps {
  match: DetailedMatch;
  managedClubId: string;
  onDecision: (command: MatchCommand) => void;
  disabled?: boolean;
  assistantName?: string;
  outgoingPlayerId?: string | null;
  onOutgoingConsumed?: () => void;
}

const outgoingSlot = (player: LivePlayer): number | null => player.status === 'playing' ? player.slot
  : player.status === 'substituted' && player.medical?.substitutionPending ? player.medical.injuredSlot ?? null : null;

const rating = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const playerOption = (live: LivePlayer) => `${live.player.name} · ${POSITIONS[live.player.position]} · energia ${Math.round(live.energy)}% · ${live.actions.minutes > 0 ? `nota ${rating.format(live.rating)}` : 'sem nota'}`;
const mentalityHints = MENTALITY_TRADEOFFS;
const styleHints = STYLE_TRADEOFFS;

function RatingBadge({ player }: { player: LivePlayer }) {
  if (player.actions.minutes === 0) return <span className="rating-badge rating-unrated" aria-label="Sem nota: ainda sem minutos jogados">—</span>;
  const band = player.rating < 6 ? 'low' : player.rating < 6.5 ? 'fair' : player.rating < 7 ? 'steady' : player.rating < 8 ? 'good' : 'great';
  return <span className={`rating-badge rating-${band}`} aria-label={`Nota ${rating.format(player.rating)}`}>{rating.format(player.rating)}</span>;
}

export default function LiveDecisions({ match, managedClubId, onDecision, disabled = false, outgoingPlayerId, onOutgoingConsumed, assistantName }: LiveDecisionsProps) {
  const id = useId();
  const team = match.home.id === managedClubId ? match.home : match.away.id === managedClubId ? match.away : undefined;
  const gridEnabled = match.tacticalRules === 'manager-career-1';
  const slots = team ? gridEnabled ? tacticalSlots(validateGridTactics(team.tactics)) : FORMATIONS[team.tactics.formation] : [];
  const grid = team && gridEnabled ? gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors) : null;
  // Invalidate both choices synchronously when a new match or substitution arrives.
  const scope = JSON.stringify([match.home.id, match.away.id, match.result.seed, managedClubId, team?.substitutions]);
  const [selection, setSelection] = useState({ scope, outgoingId: '', incomingId: '' });
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ playerId: string; valid: boolean } | null>(null);
  const [dragFeedback, setDragFeedback] = useState('');
  const consumedRequest = useRef<string | null>(null);
  const pendingScope = useRef<string | null>(null);
  const locked = disabled || match.status === 'finished';
  const limitReached = (team?.substitutions ?? 0) >= 5;
  const playing = Object.values(team?.players ?? {}).filter(player => player.status === 'playing' && player.slot !== null).sort((a, b) => a.slot! - b.slot!);
  const medicalOut = Object.values(team?.players ?? {}).filter(player => player.status === 'substituted' && player.medical?.substitutionPending && outgoingSlot(player) !== null);
  const eligibleOutgoing = [...playing, ...medicalOut];
  const outgoing = selection.scope === scope ? eligibleOutgoing.find(player => player.player.id === selection.outgoingId) : undefined;
  const slot = outgoing ? outgoingSlot(outgoing) : null;
  const keeperSlot = slot !== null && team ? slots[slot]?.position === 'GK' : undefined;
  const reserves = Object.values(team?.players ?? {}).filter(player => player.status === 'bench');
  const compatible = (player: LivePlayer) => keeperSlot !== undefined && (player.player.position === 'GK') === keeperSlot
    && (!match.medicalContext || (player.energy > 0 && !player.medical?.injury));
  const bench = reserves.filter(compatible);
  const incoming = selection.scope === scope ? bench.find(player => player.player.id === selection.incomingId) : undefined;
  const removed = Object.values(team?.players ?? {}).filter(player => (player.status === 'substituted' && !player.medical?.substitutionPending) || player.status === 'sentOff');
  const requestedPlayer = outgoingPlayerId ? eligibleOutgoing.find(player => player.player.id === outgoingPlayerId) : undefined;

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
      if (previous.scope !== scope || !current || outgoingSlot(current) === null || locked || limitReached) {
        return previous.scope === scope && !previous.outgoingId && !previous.incomingId ? previous : { scope, outgoingId: '', incomingId: '' };
      }
      const reserve = team?.players[previous.incomingId];
      const isKeeperSlot = (gridEnabled ? tacticalSlots(validateGridTactics(team!.tactics)) : FORMATIONS[team!.tactics.formation])[outgoingSlot(current)!]?.position === 'GK';
      const validReserve = reserve?.status === 'bench' && (reserve.player.position === 'GK') === isKeeperSlot
        && (!match.medicalContext || (reserve.energy > 0 && !reserve.medical?.injury));
      return previous.incomingId && !validReserve ? { ...previous, incomingId: '' } : previous;
    });
  }, [scope, team, locked, limitReached, gridEnabled]);

  if (!team) return null;

  function selectOutgoing(playerId: string) {
    if (locked || limitReached) return;
    setSelection({ scope, outgoingId: playerId, incomingId: '' });
  }

  function submitSubstitution(player: LivePlayer | undefined, source = outgoing) {
    if (locked || !team || !canLiveSubstitute(match, team, source, player) || pendingScope.current === scope) return;
    pendingScope.current = scope;
    try {
      // The parent pauses the session when receiving this real domain command.
      onDecision({ type: 'substitute', outgoingId: source!.player.id, incomingId: player!.player.id });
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
  function droppedOutgoing(event: DragEvent<HTMLElement>, reserve: LivePlayer, preview = false) {
    if (locked || !team) return undefined;
    const payload = readLivePlayerDrag(event, preview);
    if (!liveDragMatches(payload, match, team)) return undefined;
    const source = team.players[payload.playerId];
    return canLiveSubstitute(match, team, source, reserve) ? source : undefined;
  }

  return <RetroPanel title="Decisões da sua equipe" className="live-decisions">
    {assistantName && <p className="assistant-coach-indicator">Auxiliar: {assistantName}</p>}
    {medicalOut.length > 0 && <section className="assistant-medical-details" aria-label="Atletas retirados por lesão">
      <h3>Retirados por lesão</h3>
      <ul className="coach-rosters-list">{medicalOut.map(player => <li key={player.player.id}><button type="button"
        className={`roster-choice roster-choice-playing${outgoing?.player.id === player.player.id ? ' roster-choice-selected' : ''}`}
        disabled={locked || limitReached} aria-pressed={outgoing?.player.id === player.player.id}
        aria-label={`Substituir lesionado: ${player.player.name}`} onClick={() => selectOutgoing(player.player.id)}>
        <span className="roster-choice-position">{POSITIONS[slots[outgoingSlot(player)!].position]}</span>
        <span className="roster-choice-name">{player.player.name} — lesão; troca pendente</span>
        <RatingBadge player={player} />
      </button></li>)}</ul>
    </section>}
    <TacticsControls value={team.tactics} disabled={locked} idPrefix={`${id}-live`} gridEnabled={gridEnabled}
      movableSlots={playing.map(player => player.slot!)}
      slotLabels={slots.map((_, slot) => playing.find(player => player.slot === slot)?.player.name ?? 'Vaga livre')}
      onMoveSlot={gridEnabled ? (slot, anchorId) => {
        if (!locked && playing.some(player => player.slot === slot)) onDecision({ type: 'tactics', tactics: team.tactics, moveSlot: { slot, anchorId } });
      } : undefined}
      onChange={tactics => {
        if (!locked) onDecision({ type: 'tactics', tactics });
      }} />
    {match.setPieceContext?.rules === 'ux-stadium-setpieces-1' && <details className="ux-live-takers">
      <summary>Cobradores</summary>
      <p className="screen-note">Preferência manual; fora de campo, o motor escolhe automaticamente. Notas de atributos geradas, não avaliações reais.</p>
      {TAKER_FIELDS.map(({ key, label, attribute }) => <label key={key} htmlFor={`${id}-taker-${key}`}>{label}
        <select aria-label={label} id={`${id}-taker-${key}`} value={team.setPieceTakers?.[key] ?? ''} disabled={locked} onChange={event => {
          if (!locked && (!event.target.value || Object.hasOwn(team.players, event.target.value))) {
            const currentTakers = Object.fromEntries(Object.entries(team.setPieceTakers ?? {}).filter(([, playerId]) => playerId === null || typeof playerId === 'string' && Object.hasOwn(team.players, playerId)));
            onDecision({ type: 'tactics', tactics: team.tactics, setPieceTakers: { ...currentTakers, [key]: event.target.value || null } });
          }
        }}>
          <option value="">Automático</option>
          {Object.values(team.players).map(player => <option key={player.player.id} value={player.player.id}>{player.player.name} · {label === 'Escanteios' ? 'Cruzamento' : label === 'Pênaltis' ? 'Cobrança de pênalti' : 'Cobrança de falta'} {getPlayerAttributes(player.player)[attribute]} · {player.status === 'playing' ? 'em campo' : player.status === 'bench' ? 'banco' : 'fora da partida'}</option>)}
        </select>
      </label>)}
    </details>}
    <div className="coach-rosters-tactics-help">
      <p><strong>Mentalidade:</strong> {mentalityHints[team.tactics.mentality]}</p>
      <p><strong>Estilo:</strong> {styleHints[team.tactics.style]}</p>
    </div>
    <p id={`${id}-substitution-count`} role="status">Substituições: {team.substitutions}/5 · Restantes: {Math.max(0, 5 - team.substitutions)}.{limitReached ? ' Limite de cinco substituições atingido.' : ''}</p>
    <div className="coach-rosters" aria-describedby={`${id}-roster-help ${id}-substitution-count`}>
      <p id={`${id}-roster-help`} className="coach-rosters-help">Selecione quem sai; depois clique em um reserva disponível para fazer a troca. Ou arraste banco → campo / campo → reserva. Goleiro troca apenas com goleiro. Quem saiu não retorna.</p>
      <p className="ux-drag-feedback" role="status" aria-live="polite">{dragFeedback}</p>
      <section className="coach-rosters-playing" aria-labelledby={`${id}-playing-title`}>
        <h3 id={`${id}-playing-title`}>Em campo ({playing.length})</h3>
        <ul className="coach-rosters-list">{playing.map(player => <li key={player.player.id}>
          <button type="button" className={`roster-choice roster-choice-playing${outgoing?.player.id === player.player.id ? ' roster-choice-selected' : ''}`}
            disabled={locked || limitReached} aria-pressed={outgoing?.player.id === player.player.id}
            aria-label={`Selecionar para sair: ${playerOption(player)}`} onClick={() => selectOutgoing(player.player.id)}>
            <span className="roster-choice-position">{grid?.[player.slot!].roleAlias ?? POSITIONS[slots[player.slot!].position]} {player.slot! + 1}</span>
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
          const healthy = !match.medicalContext || player.energy > 0 && !player.medical?.injury;
          const canDrag = !locked && !limitReached && healthy;
          const reason = !healthy ? 'Reserva indisponível por condição médica ou energia.' : !outgoing ? 'Escolha primeiro quem sai, ou arraste este reserva para o campo.' : !valid ? 'Troca incompatível com a função de goleiro.' : `Entra no lugar de ${outgoing.player.name}.`;
          const targetClass = dropTarget?.playerId === player.player.id ? dropTarget.valid ? ' ux-drop-target' : ' ux-drop-invalid' : '';
          return <li key={player.player.id} className={`ux-live-reserve${dragging === player.player.id ? ' ux-drag-source' : ''}${targetClass}`}
            data-player-id={player.player.id} data-live-player-id={player.player.id} draggable={canDrag} title={reason}
            onDragStart={event => {
              if (!canDrag) { event.preventDefault(); return; }
              // Preserve feedback height while the browser owns native drag geometry.
              startLivePlayerDrag(event, match, team, player); setDragging(player.player.id);
            }}
            onDragEnd={() => { endLivePlayerDrag(); setDragging(null); setDropTarget(null); }}
            onDragOver={event => {
              event.preventDefault();
              const validDrop = !!droppedOutgoing(event, player, true);
              event.dataTransfer.dropEffect = validDrop ? 'move' : 'none';
              setDropTarget(previous => previous?.playerId === player.player.id && previous.valid === validDrop ? previous : { playerId: player.player.id, valid: validDrop });
            }} onDragLeave={() => setDropTarget(null)} onDrop={event => {
              event.preventDefault(); event.stopPropagation();
              const source = droppedOutgoing(event, player);
              endLivePlayerDrag(); setDropTarget(null); setDragging(null);
              if (!source) { setDragFeedback('Troca inválida. Revise equipe, função, energia e limite de substituições.'); return; }
              submitSubstitution(player, source);
              setDragFeedback('Substituição enviada; rodada pausada para revisão.');
            }}>
            <button type="button" className={`roster-choice roster-choice-bench${!valid ? ' roster-choice-unavailable' : ''}`}
              disabled={locked || limitReached || !outgoing || !valid} title={reason}
              aria-label={`Colocar em campo: ${playerOption(player)}. ${reason}`} onClick={() => submitSubstitution(player)}>
              <span className="roster-choice-position">{POSITIONS[player.player.position]}</span>
              <span className="roster-choice-name">{player.player.name}</span>
              <span className="roster-choice-energy">Energia {Math.round(player.energy)}%</span>
              <RatingBadge player={player} />
            </button>
            {dropTarget?.playerId === player.player.id && dropTarget.valid && <span className="ux-drop-badge ux-live-drop-badge" aria-hidden="true">Substituir</span>}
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
          {eligibleOutgoing.map(player => <option key={player.player.id} value={player.player.id}>{playerOption(player)}{player.medical?.substitutionPending ? ' · lesionado' : ''}</option>)}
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
        {player.player.name} — {player.status === 'sentOff' ? 'expulso' : player.medical?.injury ? 'retirado por lesão' : 'substituído'}{player.leftAt !== null ? ` aos ${player.leftAt}′` : ''}; não pode retornar. Energia {Math.round(player.energy)}% · <RatingBadge player={player} />
      </li>)}</ul>
    </section>}
  </RetroPanel>;
}
