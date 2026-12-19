import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import type { DetailedMatch, LivePlayer, LiveTeam, MatchCommand, Side } from '../../domain/detailedTypes';
import { FORMATIONS, tacticalSlots, validateGridTactics } from '../../domain/tactics';
import { GRID_ANCHORS, gridSlots, moveAnchor, validateAnchors } from '../../domain/formations';
import { POSITIONS } from '../../domain/types';

export interface MatchPitchProps {
  match: DetailedMatch;
  managedClubId: string;
  onChooseSubstitute: (id: string) => void;
  onDecision?: (command: MatchCommand) => void;
  disabled?: boolean;
}

const LIVE_PLAYER_MIME = 'application/x-futbola-player';
interface LivePlayerDrag { playerId: string; clubId: string; scope: 'live'; matchSeed: number }
// Native dragover hides DataTransfer contents. This hint only previews targets;
// drop always re-reads the payload and validates the current match snapshot.
let liveDragHint: LivePlayerDrag | null = null;
export function startLivePlayerDrag(event: DragEvent<HTMLElement>, match: DetailedMatch, team: LiveTeam, player: LivePlayer) {
  const payload: LivePlayerDrag = { playerId: player.player.id, clubId: team.id, scope: 'live', matchSeed: match.result.seed };
  const json = JSON.stringify(payload);
  event.dataTransfer.setData(LIVE_PLAYER_MIME, json);
  event.dataTransfer.setData('text/plain', json);
  event.dataTransfer.effectAllowed = 'move';
  liveDragHint = payload;
}
export function endLivePlayerDrag() { liveDragHint = null; }
export function readLivePlayerDrag(event: DragEvent<HTMLElement>, preview = false): LivePlayerDrag | null {
  try {
    const json = event.dataTransfer.getData(LIVE_PLAYER_MIME) || event.dataTransfer.getData('text/plain');
    if (!json) return preview ? liveDragHint : null;
    const value: unknown = JSON.parse(json);
    if (!value || typeof value !== 'object') return null;
    const p = value as Partial<LivePlayerDrag>;
    return typeof p.playerId === 'string' && typeof p.clubId === 'string' && p.scope === 'live'
      && typeof p.matchSeed === 'number' && Number.isFinite(p.matchSeed) ? p as LivePlayerDrag : null;
  } catch { return null; }
}
export function liveDragMatches(payload: LivePlayerDrag | null, match: DetailedMatch, team: LiveTeam): payload is LivePlayerDrag {
  return !!payload && payload.clubId === team.id && payload.matchSeed === match.result.seed && payload.scope === 'live';
}
export function canLiveSubstitute(match: DetailedMatch, team: LiveTeam, outgoing: LivePlayer | undefined, incoming: LivePlayer | undefined): boolean {
  if (match.status === 'finished' || team.substitutions >= 5 || !outgoing || !incoming || incoming.status !== 'bench'
    || team.players[outgoing.player.id] !== outgoing || team.players[incoming.player.id] !== incoming || team.lineup.includes(incoming.player.id)) return false;
  const medicalSlot = match.medicalContext && outgoing.status === 'substituted' && outgoing.medical?.substitutionPending ? outgoing.medical.injuredSlot : undefined;
  const slot = medicalSlot ?? outgoing.slot;
  if (slot === null || slot === undefined || !Number.isInteger(slot) || slot < 0 || slot >= team.lineup.length) return false;
  if (medicalSlot !== undefined ? team.lineup[slot] !== null : outgoing.status !== 'playing' || team.lineup[slot] !== outgoing.player.id) return false;
  if (match.medicalContext && (incoming.energy <= 0 || incoming.medical?.injury)) return false;
  const slots = match.tacticalRules === 'manager-career-1' ? tacticalSlots(validateGridTactics(team.tactics)) : FORMATIONS[team.tactics.formation];
  return !!slots[slot] && (slots[slot].position === 'GK') === (incoming.player.position === 'GK');
}

const ratingFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const sideLabel: Record<Side, string> = { home: 'Mandante', away: 'Visitante' };
const sides: readonly Side[] = ['home', 'away'];

function shortName(name: string) {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0][0]}. ${words[words.length - 1]}` : name;
}

function ratingClass(value: number) {
  return value < 6 ? 'rating-low' : value < 6.5 ? 'rating-fair' : value < 7 ? 'rating-steady' : value < 8 ? 'rating-good' : 'rating-great';
}

function RatingBadge({ player }: { player: LivePlayer }) {
  return player.actions.minutes > 0
    ? <span className={`rating-badge ${ratingClass(player.rating)}`} aria-label={`Nota ${ratingFormat.format(player.rating)}`}>{ratingFormat.format(player.rating)}</span>
    : <span className="rating-badge rating-unrated" aria-label="Sem nota: ainda sem minutos jogados">—</span>;
}

function playerSummary(player: LivePlayer) {
  return `${player.player.name}, ${POSITIONS[player.player.position]}, energia ${Math.round(player.energy)}%, ${player.actions.minutes > 0 ? `nota ${ratingFormat.format(player.rating)}` : 'sem nota'}`;
}

function PlayerMarks({ player, team, match }: { player: LivePlayer; team: LiveTeam; match: DetailedMatch }) {
  const substitutions = match.result.events.filter(event => event.teamId === team.id && event.type === 'substitution' && (event.playerId === player.player.id || event.otherPlayerId === player.player.id));
  return <span className="pitch-token-marks">
    {player.actions.goals > 0 && <span className="pitch-token-mark pitch-token-mark-goal" role="img" aria-label={`${player.actions.goals} gol(s)`} title={`${player.actions.goals} gol(s)`}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" /><path d="m8 4 3 2-1 4H6L5 6Zm0 0V1.5M11 6l3-1M10 10l2 3M6 10l-2 3M5 6 2 5" fill="none" stroke="currentColor" /></svg>
      <span aria-hidden="true">{player.actions.goals}</span>
    </span>}
    {player.actions.yellowCards > 0 && <span className="pitch-token-mark pitch-token-mark-yellow" role="img" aria-label={`${player.actions.yellowCards} cartão(ões) amarelo(s)`} title={`${player.actions.yellowCards} cartão(ões) amarelo(s)`}>
      <svg viewBox="0 0 12 16" width="9" height="12" aria-hidden="true"><rect x="2" y="1" width="8" height="14" rx="1" fill="currentColor" /></svg>
      <span aria-hidden="true">{player.actions.yellowCards}</span>
    </span>}
    {player.actions.redCards > 0 && <span className="pitch-token-mark pitch-token-mark-red" role="img" aria-label="Cartão vermelho" title="Cartão vermelho">
      <svg viewBox="0 0 12 16" width="9" height="12" aria-hidden="true"><rect x="2" y="1" width="8" height="14" rx="1" fill="currentColor" /></svg>
    </span>}
    {substitutions.map(event => {
      const entered = event.otherPlayerId === player.player.id;
      const label = `${entered ? 'Entrou' : 'Saiu'} aos ${event.minute} minutos`;
      return <span key={event.id} className={`pitch-token-mark pitch-token-mark-sub-${entered ? 'in' : 'out'}`} role="img" aria-label={label} title={label}>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d={entered ? 'M8 14V2M3 7l5-5 5 5' : 'M8 2v12M3 9l5 5 5-5'} fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      </span>;
    })}
  </span>;
}

export default function MatchPitch({ match, managedClubId, onChooseSubstitute, onDecision, disabled = false }: MatchPitchProps) {
  const id = useId();
  const gridEnabled = match.tacticalRules === 'manager-career-1';
  const formationLabel = (team: LiveTeam) => gridEnabled ? team.tactics.gridFormation ?? team.tactics.formation : team.tactics.formation;
  const matchKey = JSON.stringify([match.home.id, match.away.id, match.result.seed]);
  const [selection, setSelection] = useState<{ matchKey: string; side: Side; playerId: string } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const selectedTeam = selection?.matchKey === matchKey ? match[selection.side] : undefined;
  const selected = selection && selectedTeam?.players[selection.playerId];
  const selectionKey = selected && selection ? `${matchKey}:${selection.side}:${selected.player.id}` : null;
  const locked = disabled || !onDecision || match.status === 'finished';
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; valid: boolean } | null>(null);
  const [feedback, setFeedback] = useState('');
  const pendingCommand = useRef<DetailedMatch | null>(null);

  function dropCommand(event: DragEvent<HTMLElement>, side: Side, targetPlayer?: LivePlayer, anchorId?: string, preview = false): MatchCommand | null {
    const team = match[side];
    const payload = readLivePlayerDrag(event, preview);
    if (locked || team.id !== managedClubId || !liveDragMatches(payload, match, team)) return null;
    const source = team.players[payload.playerId];
    if (!source) return null;
    if (source.status === 'bench') {
      const outgoing = targetPlayer ?? Object.values(team.players).find(p => p.status === 'substituted' && p.medical?.substitutionPending
        && p.medical.injuredSlot !== undefined && gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors)[p.medical.injuredSlot]?.anchorId === anchorId);
      return canLiveSubstitute(match, team, outgoing, source) ? { type: 'substitute', outgoingId: outgoing!.player.id, incomingId: source.player.id } : null;
    }
    if (!gridEnabled || source.status !== 'playing' || source.slot === null || team.lineup[source.slot] !== source.player.id
      || match.medicalContext && (source.energy <= 0 || source.medical?.injury)) return null;
    const anchors = gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors);
    const targetSlot = targetPlayer?.slot ?? anchors.findIndex(anchor => anchor.anchorId === anchorId);
    const destination = anchorId ?? (targetSlot !== null && targetSlot >= 0 ? anchors[targetSlot]?.anchorId : undefined);
    if (!destination || destination === anchors[source.slot]?.anchorId) return null;
    const destinationAnchor = GRID_ANCHORS.find(anchor => anchor.anchorId === destination);
    if (!destinationAnchor || (destinationAnchor.position === 'GK') !== (source.player.position === 'GK')) return null;
    try {
      if (targetSlot !== null && targetSlot >= 0) {
        // A dismissed/medically removed slot is not a free tactical anchor.
        const occupant = Object.values(team.players).find(p => p.status === 'playing' && p.slot === targetSlot);
        if (!occupant || occupant.player.id === source.player.id || match.medicalContext && (occupant.energy <= 0 || occupant.medical?.injury)) return null;
        const next = anchors.map(anchor => anchor.anchorId);
        [next[source.slot], next[targetSlot]] = [next[targetSlot], next[source.slot]];
        const tactics = validateGridTactics({ ...team.tactics, anchors: validateAnchors(next) });
        const slots = tacticalSlots(tactics);
        if (team.lineup.some((id, i) => id && (team.players[id].player.position === 'GK') !== (slots[i].position === 'GK'))) return null;
        return { type: 'tactics', tactics };
      }
      moveAnchor(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors, source.slot, destination);
      return { type: 'tactics', tactics: team.tactics, moveSlot: { slot: source.slot, anchorId: destination } };
    } catch { return null; }
  }
  function dragOver(event: DragEvent<HTMLElement>, key: string, side: Side, player?: LivePlayer, anchorId?: string) {
    event.preventDefault();
    const valid = !!dropCommand(event, side, player, anchorId, true);
    event.dataTransfer.dropEffect = valid ? 'move' : 'none';
    setDropTarget(previous => previous?.key === key && previous.valid === valid ? previous : { key, valid });
  }
  function drop(event: DragEvent<HTMLElement>, side: Side, player?: LivePlayer, anchorId?: string) {
    event.preventDefault(); event.stopPropagation();
    const command = dropCommand(event, side, player, anchorId);
    setDropTarget(null); setDragging(null); endLivePlayerDrag();
    if (!command || pendingCommand.current === match) { setFeedback('Destino inválido. Revise equipe, função, energia e limite de substituições.'); return; }
    pendingCommand.current = match;
    onDecision?.(command);
    setFeedback(command.type === 'substitute' ? 'Substituição enviada; rodada pausada para revisão.' : 'Movimento tático enviado; rodada pausada para revisão.');
  }
  function targetClass(key: string) { return dropTarget?.key === key ? dropTarget.valid ? ' ux-drop-target' : ' ux-drop-invalid' : ''; }

  // Focus follows an explicit selection, never the minute-by-minute snapshot.
  useEffect(() => {
    if (selectionKey) closeRef.current?.focus();
  }, [selectionKey]);

  function choosePlayer(side: Side, playerId: string, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setSelection({ matchKey, side, playerId });
  }

  function closeCard() {
    setSelection(null);
    if (triggerRef.current?.isConnected) triggerRef.current.focus();
  }

  return <section className="match-pitch" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`} className="match-pitch-title">Campo da partida</h3>
    <div className="match-pitch-legend">
      {sides.map(side => <span key={side} className={`match-pitch-team match-pitch-team-${side}`}>
        {sideLabel[side]}{match[side].id === managedClubId ? ' · sua equipe' : ''} · {formationLabel(match[side])}
      </span>)}
    </div>
    <p id={`${id}-help`} className="match-pitch-help">{gridEnabled ? 'Arraste sua equipe para uma âncora livre ou troque posições entre atletas de linha.' : 'Posições fixas por formação.'} Arraste um reserva sobre quem sai, ou um atleta do campo sobre o reserva. Número indica a vaga, não a camisa. Clique para ver ações; as listas e comandos continuam disponíveis por teclado.</p>
    <p className="ux-drag-feedback" role="status" aria-live="polite">{feedback}</p>
    <div className="match-pitch-field" role="group" aria-label="As duas equipes em campo" aria-describedby={`${id}-help`} style={{ position: 'relative' }}>
      <div className="match-pitch-markings" aria-hidden="true">
        <span className="match-pitch-halfway" /><span className="match-pitch-centre-circle" />
        <span className="match-pitch-area match-pitch-area-home" /><span className="match-pitch-area match-pitch-area-away" />
      </div>
      {sides.map(side => {
        const team = match[side];
        const slots = gridEnabled ? tacticalSlots(validateGridTactics(team.tactics)) : FORMATIONS[team.tactics.formation];
        const grid = gridEnabled ? gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors) : null;
        const own = team.id === managedClubId;
        return <div key={side} className={`ux-live-side${!own ? ' ux-drag-blocked' : ''}`} data-club-id={team.id}>
          {gridEnabled && own && !locked && GRID_ANCHORS.filter(anchor => !grid!.some(slot => slot.anchorId === anchor.anchorId)
            || Object.values(team.players).some(p => p.status === 'substituted' && p.medical?.substitutionPending && grid![p.medical.injuredSlot ?? -1]?.anchorId === anchor.anchorId)).map(anchor => {
            const key = `${side}-anchor-${anchor.anchorId}`;
            return <span key={key} className={`ux-live-anchor${targetClass(key)}`} data-anchor-id={anchor.anchorId}
              aria-label={`Âncora ${anchor.label}`} title={anchor.label} style={{ position: 'absolute', left: `${side === 'home' ? anchor.x : 100 - anchor.x}%`, top: `${side === 'home' ? 4 + anchor.y * .43 : 96 - anchor.y * .43}%`, transform: 'translate(-50%, -50%)' }}
              onDragOver={event => dragOver(event, key, side, undefined, anchor.anchorId)}
              onDragLeave={() => setDropTarget(null)} onDrop={event => drop(event, side, undefined, anchor.anchorId)}>{anchor.roleAlias}</span>;
          })}
          {Object.values(team.players).filter(player => player.status === 'playing' && player.slot !== null).map(player => {
          const slot = slots[player.slot!];
          if (!slot) return null;
          const active = selectedTeam?.id === team.id && selected?.player.id === player.player.id;
          const key = `${side}-${player.player.id}`;
          const canDrag = own && !locked && (!match.medicalContext || player.energy > 0 && !player.medical?.injury);
          return <div key={key} className={`pitch-token pitch-token-${side}${active ? ' pitch-token-selected' : ''}${dragging === player.player.id ? ' ux-drag-source' : ''}${!own ? ' ux-drag-blocked' : ''}${targetClass(key)}`}
            data-player-id={player.player.id} data-live-player-id={player.player.id} data-anchor-id={grid?.[player.slot!].anchorId}
            draggable={canDrag} title={!own ? 'Equipe adversária: somente consulta.' : undefined}
            onDragStart={event => {
              if (!canDrag) { event.preventDefault(); return; }
              // Keep existing feedback in flow: clearing it here moves the pitch
              // under the native pointer and invalidates the intended drop target.
              startLivePlayerDrag(event, match, team, player); setDragging(player.player.id);
            }}
            onDragEnd={() => { endLivePlayerDrag(); setDragging(null); setDropTarget(null); }}
            onDragOver={event => dragOver(event, key, side, player)} onDragLeave={() => setDropTarget(null)} onDrop={event => drop(event, side, player)} style={{
            position: 'absolute', left: `${side === 'home' ? slot.x : 100 - slot.x}%`,
            top: `${side === 'home' ? 4 + slot.y * 0.43 : 96 - slot.y * 0.43}%`, transform: 'translate(-50%, -50%)',
          }}>
            <button type="button" className="pitch-token-button" aria-label={`${sideLabel[side]}, vaga ${player.slot! + 1}, função ${grid?.[player.slot!].label ?? POSITIONS[slot.position]}, ${playerSummary(player)}`}
              aria-expanded={active} aria-controls={active ? `${id}-player-card` : undefined}
              onClick={event => choosePlayer(side, player.player.id, event.currentTarget)}>
              <span className="pitch-token-position">{grid?.[player.slot!].roleAlias ?? POSITIONS[slot.position]} <span className="pitch-token-number">{player.slot! + 1}</span></span>
              <span className="pitch-token-name">{shortName(player.player.name)}</span>
              <RatingBadge player={player} />
            </button>
            <progress className="pitch-token-energy" max={100} value={player.energy} aria-label={`Energia de ${player.player.name}`} aria-valuetext={`${Math.round(player.energy)}%`}>{Math.round(player.energy)}%</progress>
            <PlayerMarks player={player} team={team} match={match} />
            {dropTarget?.key === key && dropTarget.valid && dragging === null && <span className="ux-drop-badge ux-live-drop-badge" aria-hidden="true">Substituir</span>}
          </div>;
        })}</div>;
      })}
    </div>
    {selected && selectedTeam && <section id={`${id}-player-card`} className="quick-player-card" aria-labelledby={`${id}-player-name`} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); closeCard(); }
    }}>
      <header className="quick-player-card-header">
        <h3 id={`${id}-player-name`}>{selected.player.name}</h3>
        <button ref={closeRef} type="button" className="quick-player-card-close" onClick={closeCard} aria-label={`Fechar detalhes de ${selected.player.name}`}>Fechar</button>
      </header>
      <p className="quick-player-card-summary">{selectedTeam.id === match.home.id ? 'Mandante' : 'Visitante'} · {POSITIONS[selected.player.position]} · {selected.status === 'playing' ? 'Em campo' : selected.status === 'bench' ? 'No banco' : selected.status === 'sentOff' ? 'Expulso' : 'Substituído'} · Energia {Math.round(selected.energy)}% · <RatingBadge player={selected} /></p>
      <PlayerMarks player={selected} team={selectedTeam} match={match} />
      <dl className="quick-player-card-stats">
        <div><dt>Minutos</dt><dd>{selected.actions.minutes}</dd></div>
        <div><dt>Gols</dt><dd>{selected.actions.goals}</dd></div>
        <div><dt>Assistências</dt><dd>{selected.actions.assists}</dd></div>
        <div><dt>Chutes no alvo / fora</dt><dd>{selected.actions.shotsOnTarget} / {selected.actions.shotsOffTarget}</dd></div>
        <div><dt>Grandes chances perdidas</dt><dd>{selected.actions.bigChancesMissed}</dd></div>
        <div><dt>Passes certos / tentados</dt><dd>{selected.actions.passesCompleted} / {selected.actions.passesAttempted}</dd></div>
        <div><dt>Passes decisivos</dt><dd>{selected.actions.keyPasses}</dd></div>
        <div><dt>Desarmes / interceptações</dt><dd>{selected.actions.tackles} / {selected.actions.interceptions}</dd></div>
        <div><dt>Defesas (difíceis)</dt><dd>{selected.actions.saves} ({selected.actions.difficultSaves})</dd></div>
        <div><dt>Erros</dt><dd>{selected.actions.errors}</dd></div>
        <div><dt>Gols sofridos em campo</dt><dd>{selected.actions.goalsConceded}</dd></div>
        <div><dt>Amarelos / vermelhos</dt><dd>{selected.actions.yellowCards} / {selected.actions.redCards}</dd></div>
      </dl>
      {selectedTeam.id === managedClubId && selected.status === 'playing' && selected.slot !== null && match.status !== 'finished' && <button type="button" className="quick-player-card-substitute" disabled={selectedTeam.substitutions >= 5} onClick={() => onChooseSubstitute(selected.player.id)}>Substituir este jogador</button>}
    </section>}
    <details className="match-pitch-list">
      <summary>Jogadores em lista — nomes completos</summary>
      {sides.map(side => {
        const team = match[side];
        const players = Object.values(team.players).filter(player => player.status === 'playing' && player.slot !== null);
        return <section key={side} className={`match-pitch-list-team match-pitch-list-${side}`}>
          <h4>{sideLabel[side]} · {formationLabel(team)}</h4>
          <ul>{players.map(player => <li key={player.player.id}>
            <button type="button" onClick={event => choosePlayer(side, player.player.id, event.currentTarget)}>{playerSummary(player)} · vaga {player.slot! + 1}</button>
          </li>)}</ul>
          {!players.length && <p>Nenhum jogador em campo.</p>}
        </section>;
      })}
    </details>
    {sides.map(side => {
      const team = match[side];
      const removed = Object.values(team.players).filter(player => player.status === 'substituted' || player.status === 'sentOff');
      return removed.length > 0 && <section key={side} className="match-pitch-removed" aria-labelledby={`${id}-${side}-removed`}>
        <h4 id={`${id}-${side}-removed`}>{sideLabel[side]} — fora da partida</h4>
        <ul>{removed.map(player => <li key={player.player.id}>
          <button type="button" onClick={event => choosePlayer(side, player.player.id, event.currentTarget)}>{player.player.name}</button>
          {' — '}{player.status === 'sentOff' ? 'Expulso' : 'Substituído'}{player.leftAt !== null ? ` aos ${player.leftAt}′` : ''}. Não pode retornar. <RatingBadge player={player} />
          <PlayerMarks player={player} team={team} match={match} />
        </li>)}</ul>
      </section>;
    })}
  </section>;
}
