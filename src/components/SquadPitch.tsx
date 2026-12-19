import { useId, type HTMLAttributes } from 'react';
import type { Player } from '../domain/types';
import { FORMATIONS, type Tactics } from '../domain/tactics';
import { GRID_ANCHORS, gridSlots } from '../domain/formations';

const positionLabels = { GK: 'GOL', CB: 'ZAG', FB: 'LAT', MF: 'MEI', FW: 'ATA' } as const;
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export type SquadDropTarget = { kind: 'slot'; slot: number } | { kind: 'anchor'; anchorId: string } | { kind: 'bench'; playerId?: string };
export interface SquadDragInteractions {
  sourceId: string | null;
  sourceProps: (playerId: string) => HTMLAttributes<HTMLElement>;
  targetProps: (target: SquadDropTarget) => HTMLAttributes<HTMLElement>;
  targetClass: (target: SquadDropTarget) => string;
  activatePlayer: (playerId: string) => void;
  activateTarget: (target: SquadDropTarget) => void;
}
export function squadPositionClass(position: Player['position'], roleAlias?: string): string {
  if (roleAlias === 'VOL') return 'ux-position-holding';
  if (position === 'FW') return 'ux-position-attack';
  if (position === 'MF') return 'ux-position-midfield';
  return 'ux-position-defense';
}

export default function SquadPitch({ players, lineup, formation, overall, tactics, gridEnabled = false, drag }: {
  players: Player[];
  lineup: string[];
  formation: Tactics['formation'];
  overall: (player: Player) => number;
  tactics?: Tactics;
  gridEnabled?: boolean;
  drag?: SquadDragInteractions;
}) {
  const id = useId();
  const grid = gridEnabled && tactics ? gridSlots(tactics.gridFormation ?? tactics.formation, tactics.anchors) : null;
  const slots = grid ?? FORMATIONS[formation];
  const formationLabel = gridEnabled && tactics ? tactics.gridFormation ?? formation : formation;
  const bench = players.filter(player => !lineup.includes(player.id));
  const benchTarget: SquadDropTarget = { kind: 'bench' };
  return <section className={`squad-pitch${drag?.sourceId ? ' ux-drag-active' : ''}`} aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>Titulares · {formationLabel}</h3>
    <div className="squad-pitch-field" role="group" aria-label={`Onze titulares em ${formationLabel}`} style={{ position: 'relative' }}>
      <div className="squad-pitch-markings" aria-hidden="true">
        <span className="squad-pitch-halfway" /><span className="squad-pitch-centre-circle" />
        <span className="squad-pitch-area squad-pitch-area-top" /><span className="squad-pitch-area squad-pitch-area-bottom" />
      </div>
      {grid && drag && GRID_ANCHORS.filter(anchor => !grid.some(slot => slot.anchorId === anchor.anchorId)).map(anchor => {
        const target: SquadDropTarget = { kind: 'anchor', anchorId: anchor.anchorId };
        return <button key={anchor.anchorId} type="button" className={`ux-pitch-anchor ux-anchor-target ${squadPositionClass(anchor.position, anchor.roleAlias)}${drag.targetClass(target)}`}
          data-anchor-id={anchor.anchorId} data-drop-anchor={anchor.anchorId} {...drag.targetProps(target)}
          style={{ position: 'absolute', left: `${anchor.x}%`, top: `${96 - anchor.y * 0.88}%`, transform: 'translate(-50%, -50%)' }}
          aria-label={`Mover para ${anchor.label}`} title={anchor.label} disabled={!drag.sourceId} onClick={() => drag.activateTarget(target)}>
          <span aria-hidden="true">+</span>
        </button>;
      })}
      {slots.map((slot, index) => {
        const player = players.find(item => item.id === lineup[index]);
        const target: SquadDropTarget = { kind: 'slot', slot: index };
        return <button type="button" key={index} data-player-id={player?.id} data-slot={index} data-anchor-id={grid?.[index].anchorId} data-drop-slot={index}
          {...(player ? drag?.sourceProps(player.id) : {})} {...drag?.targetProps(target)}
          className={`squad-pitch-token ${squadPositionClass(slot.position, grid?.[index].roleAlias)}${player && drag?.sourceId === player.id ? ' ux-drag-source' : ''}${drag?.targetClass(target) ?? ''}`}
          aria-label={`Vaga ${index + 1}, ${grid?.[index].label ?? positionLabels[slot.position]}: ${player?.name ?? 'Vaga livre'}`}
          aria-pressed={!!player && drag?.sourceId === player.id} onClick={() => player ? drag?.activatePlayer(player.id) : drag?.activateTarget(target)}
          style={{ position: 'absolute', left: `${slot.x}%`, top: `${96 - slot.y * 0.88}%`, transform: 'translate(-50%, -50%)' }}>
          <span className="squad-pitch-badge" style={{ backgroundColor: 'var(--club-primary)', color: 'var(--club-on-primary)', borderColor: 'var(--club-outline)' }} aria-label={`Vaga ${index + 1}, ${grid?.[index].label ?? positionLabels[slot.position]}`}>{index + 1}</span>
          {grid && <span className="squad-pitch-strength">{grid[index].roleAlias}</span>}
          <span className="squad-pitch-name">{player?.name ?? 'Vaga livre'}</span>
          {player && <span className="squad-pitch-strength" aria-label={`Força ${number.format(overall(player))}`}>{number.format(overall(player))}</span>}
        </button>;
      })}
    </div>
    <section className={`squad-bench${drag?.targetClass(benchTarget) ?? ''}`} data-drop-bench="" {...drag?.targetProps(benchTarget)} aria-labelledby={`${id}-bench`}>
      <h3 id={`${id}-bench`}>Banco <span className="muted">({bench.length})</span></h3>
      {drag && <button type="button" className="ux-bench-drop" disabled={!drag.sourceId} style={{ visibility: drag.sourceId ? 'visible' : 'hidden' }} onClick={() => drag.activateTarget(benchTarget)}>Trocar pelo primeiro reserva disponível</button>}
      <ul className="bench-list">{bench.map(player => {
        const target: SquadDropTarget = { kind: 'bench', playerId: player.id };
        return <li key={player.id} data-player-id={player.id} data-drop-bench={player.id}
          {...drag?.sourceProps(player.id)} {...drag?.targetProps(target)}
          className={`bench-player ${squadPositionClass(player.position)}${drag?.sourceId === player.id ? ' ux-drag-source' : ''}${drag?.targetClass(target) ?? ''}`}>
          <span className="bench-position">{positionLabels[player.position]}</span>
          <button type="button" className="bench-name ux-drag-handle" aria-label={`Mover ${player.name}`} aria-pressed={drag?.sourceId === player.id} onClick={() => drag?.activatePlayer(player.id)}>{player.name}</button>
          <span className="bench-strength" aria-label={`Força ${number.format(overall(player))}`}>{number.format(overall(player))}</span>
        </li>;
      })}</ul>
      {!bench.length && <p className="empty-message">Nenhum jogador no banco.</p>}
    </section>
  </section>;
}
