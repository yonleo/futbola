import { useEffect, useId, useRef, useState } from 'react';
import type { DetailedMatch, LivePlayer, LiveTeam, Side } from '../../domain/detailedTypes';
import { FORMATIONS, tacticalSlots, validateGridTactics } from '../../domain/tactics';
import { gridSlots } from '../../domain/formations';
import { POSITIONS } from '../../domain/types';

export interface MatchPitchProps {
  match: DetailedMatch;
  managedClubId: string;
  onChooseSubstitute: (id: string) => void;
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

export default function MatchPitch({ match, managedClubId, onChooseSubstitute }: MatchPitchProps) {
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
    <p id={`${id}-help`} className="match-pitch-help">{gridEnabled ? 'Posições da grade tática; mova sua equipe nos comandos do técnico.' : 'Posições fixas por formação.'} Número indica a vaga, não a camisa. Selecione um jogador para ver suas ações.</p>
    <div className="match-pitch-field" role="group" aria-label="As duas equipes em campo" aria-describedby={`${id}-help`} style={{ position: 'relative' }}>
      <div className="match-pitch-markings" aria-hidden="true">
        <span className="match-pitch-halfway" /><span className="match-pitch-centre-circle" />
        <span className="match-pitch-area match-pitch-area-home" /><span className="match-pitch-area match-pitch-area-away" />
      </div>
      {sides.map(side => {
        const team = match[side];
        const slots = gridEnabled ? tacticalSlots(validateGridTactics(team.tactics)) : FORMATIONS[team.tactics.formation];
        const grid = gridEnabled ? gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors) : null;
        return Object.values(team.players).filter(player => player.status === 'playing' && player.slot !== null).map(player => {
          const slot = slots[player.slot!];
          if (!slot) return null;
          const active = selectedTeam?.id === team.id && selected?.player.id === player.player.id;
          return <div key={`${side}-${player.player.id}`} className={`pitch-token pitch-token-${side}${active ? ' pitch-token-selected' : ''}`} style={{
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
          </div>;
        });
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
