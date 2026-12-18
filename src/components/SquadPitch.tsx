import { useId } from 'react';
import type { Player } from '../domain/types';
import { FORMATIONS, type Tactics } from '../domain/tactics';
import { gridSlots } from '../domain/formations';

const positionLabels = { GK: 'GOL', CB: 'ZAG', FB: 'LAT', MF: 'MEI', FW: 'ATA' } as const;
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export default function SquadPitch({ players, lineup, formation, overall, tactics, gridEnabled = false }: {
  players: Player[];
  lineup: string[];
  formation: Tactics['formation'];
  overall: (player: Player) => number;
  tactics?: Tactics;
  gridEnabled?: boolean;
}) {
  const id = useId();
  const grid = gridEnabled && tactics ? gridSlots(tactics.gridFormation ?? tactics.formation, tactics.anchors) : null;
  const slots = grid ?? FORMATIONS[formation];
  const formationLabel = gridEnabled && tactics ? tactics.gridFormation ?? formation : formation;
  const bench = players.filter(player => !lineup.includes(player.id));
  return <section className="squad-pitch" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>Titulares · {formationLabel}</h3>
    <div className="squad-pitch-field" role="group" aria-label={`Onze titulares em ${formationLabel}`} style={{ position: 'relative' }}>
      <div className="squad-pitch-markings" aria-hidden="true">
        <span className="squad-pitch-halfway" /><span className="squad-pitch-centre-circle" />
        <span className="squad-pitch-area squad-pitch-area-top" /><span className="squad-pitch-area squad-pitch-area-bottom" />
      </div>
      {slots.map((slot, index) => {
        const player = players.find(item => item.id === lineup[index]);
        return <div key={index} className="squad-pitch-token" style={{ position: 'absolute', left: `${slot.x}%`, top: `${96 - slot.y * 0.88}%`, transform: 'translate(-50%, -50%)' }}>
          <span className="squad-pitch-badge" style={{ backgroundColor: 'var(--club-primary)', color: 'var(--club-on-primary)', borderColor: 'var(--club-outline)' }} aria-label={`Vaga ${index + 1}, ${grid?.[index].label ?? positionLabels[slot.position]}`}>{index + 1}</span>
          {grid && <span className="squad-pitch-strength">{grid[index].roleAlias}</span>}
          <span className="squad-pitch-name">{player?.name ?? 'Vaga livre'}</span>
          {player && <span className="squad-pitch-strength" aria-label={`Força ${number.format(overall(player))}`}>{number.format(overall(player))}</span>}
        </div>;
      })}
    </div>
    <section className="squad-bench" aria-labelledby={`${id}-bench`}>
      <h3 id={`${id}-bench`}>Banco <span className="muted">({bench.length})</span></h3>
      <ul className="bench-list">{bench.map(player => <li key={player.id} className="bench-player">
        <span className="bench-position">{positionLabels[player.position]}</span>
        <span className="bench-name">{player.name}</span>
        <span className="bench-strength" aria-label={`Força ${number.format(overall(player))}`}>{number.format(overall(player))}</span>
      </li>)}</ul>
      {!bench.length && <p className="empty-message">Nenhum jogador no banco.</p>}
    </section>
  </section>;
}
