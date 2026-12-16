import { useState } from 'react';
import { calculatePositionalOverall, getPlayerAttributes, playerOverall } from '../domain/attributes';
import { TRAINING_FOCI, type TrainingFocus } from '../domain/development';
import IndividualAttributes from '../components/detailed/IndividualAttributes';
import { autoLineup, validateLineup } from '../domain/game';
import type { Career, Mentality, Player } from '../domain/types';
import { MENTALITIES, POSITIONS, SLOTS } from '../domain/types';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

import type { DetailedCareer } from '../domain/detailedTypes';
import { FORMATIONS, type Tactics } from '../domain/tactics';
import TacticsControls from '../components/detailed/TacticsControls';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const forceHelp = 'Atributos gerados para a simulação deste MVP; não representam uma avaliação real dos jogadores.';
const potentialHelp = 'Potencial informado no banco Brasfoot Next 2027; não é a força atual do jogador.';

export default function SquadTacticsScreen({ career, onChange, locked, detailed, onTactics, onTrainingFocus, nextCompetitionName }: {
  nextCompetitionName?: string; onTrainingFocus?: (focus: TrainingFocus) => void; detailed?: DetailedCareer | null; onTactics?: (tactics: Tactics) => void; career: Career; onChange: (career: Career) => void; locked: boolean;
}) {
  const [selectedId, setSelectedId] = useState('');
  const overall = (player: Player) => detailed?.simulationModel === 'attributes-1' ? playerOverall(player) : player.overall;
  const club = career.clubs.find(item => item.id === career.managedClubId);
  if (!club) return <p className="error" role="alert">Clube da carreira não encontrado.</p>;
  const slots = detailed ? FORMATIONS[detailed.tactics.formation].map(slot => slot.position) : SLOTS;
  const availableClub = { ...club, players: club.players.filter(player => !detailed?.players[player.id].suspendedGames) };
  const lineupError = validateLineup(club, career.lineup);
  const playerName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'pt-BR');
  const positionOrder = Object.keys(POSITIONS);
  const players = [...club.players].sort((a, b) => positionOrder.indexOf(a.position) - positionOrder.indexOf(b.position) || overall(b) - overall(a) || playerName(a, b));
  function selectPlayer(index: number, id: string) {
    if (locked) return;
    const player = club!.players.find(item => item.id === id);
    if (!player || career.lineup.some((value, slot) => value === id && slot !== index)) return;
    if ((slots[index] === 'GK') !== (player.position === 'GK')) return;
    onChange({ ...career, lineup: career.lineup.map((value, slot) => slot === index ? id : value) });
  }
  return <div className="squad-layout">
    <RetroPanel title={`Escalação ${detailed?.tactics.formation ?? '4-3-3'}`} className="lineup-section">
      {nextCompetitionName && <p className="table-help">Suspensões para o próximo torneio: {nextCompetitionName}.</p>}
      <fieldset disabled={locked} className="lineup-fields">
        <legend className="sr-only">Titulares e tática</legend>
        {slots.map((position, index) => {
          const eligible = club.players.filter(player => position === 'GK' ? player.position === 'GK' : player.position !== 'GK');
          const matching = eligible.filter(player => player.position === position).sort((a, b) => overall(b) - overall(a) || playerName(a, b));
          const others = eligible.filter(player => player.position !== position).sort(playerName);
          const option = (player: Player) => <option key={player.id} value={player.id} disabled={!!detailed?.players[player.id].suspendedGames || career.lineup.some((id, slot) => id === player.id && slot !== index)}>
            {player.name} · {POSITIONS[player.position]} · {number.format(detailed?.simulationModel === 'attributes-1' ? calculatePositionalOverall(getPlayerAttributes(player), position) : overall(player))}{detailed?.simulationModel === 'attributes-1' ? ` em ${POSITIONS[position]}` : ''}
          </option>;
          return <div className="lineup-row" key={index}>
            <label htmlFor={`slot-${index}`}><span className="slot-number">{index + 1}</span> {POSITIONS[position]}</label>
            <select id={`slot-${index}`} value={career.lineup[index] ?? ''} onChange={event => selectPlayer(index, event.target.value)}>
              {!career.lineup[index] && <option value="" disabled>Escolher jogador</option>}
              <optgroup label={POSITIONS[position]}>{matching.map(option)}</optgroup>
              {others.length > 0 && <optgroup label="Outras posições de linha">{others.map(option)}</optgroup>}
            </select>
          </div>;
        })}
        <button type="button" className="auto-lineup" onClick={() => onChange({ ...career, lineup: autoLineup(availableClub) })}>Autoescalar</button>
        {detailed && onTactics ? <TacticsControls value={detailed.tactics} onChange={onTactics} disabled={locked} idPrefix="pregame" /> : <><label className="tactic-label" htmlFor="mentality">Tática</label>
        <select id="mentality" value={career.mentality} onChange={event => onChange({ ...career, mentality: event.target.value as Mentality })}>
          {(Object.keys(MENTALITIES) as Mentality[]).map(mentality => <option value={mentality} key={mentality}>{MENTALITIES[mentality]}</option>)}
        </select></>}
      </fieldset>
      {detailed?.attributeDevelopment && onTrainingFocus && <div className="lineup-fields">
        <label htmlFor="training-focus">Foco de treino do clube</label>
        <select id="training-focus" value={detailed.attributeDevelopment.focus} disabled={locked} onChange={event => onTrainingFocus(event.target.value as TrainingFocus)}>
          {(Object.keys(TRAINING_FOCI) as TrainingFocus[]).map(focus => <option key={focus} value={focus}>{TRAINING_FOCI[focus]}</option>)}
        </select>
      </div>}
      {lineupError && <p className="error" role="alert">{lineupError}</p>}
    </RetroPanel>
    <RetroPanel title="Elenco" className="roster-section" aside={<span className="muted">{club.players.length} jogadores</span>}>
      <RetroTable<Player>
        caption={`Elenco de ${club.name}. Titulares identificados na coluna Nome. Força e atributos gerados para teste.`}
        className="roster-table"
        rows={players}
        rowKey={player => player.id}
        columns={[
          { key: 'name', label: 'Nome', value: player => player.name, render: player => <>{detailed?.simulationModel === 'attributes-1' ? <button type="button" className="market-player-name" onClick={() => setSelectedId(player.id)} aria-expanded={selectedId === player.id} aria-controls="squad-player-sheet">{player.name}</button> : player.name}{career.lineup.includes(player.id) && <span className="starter" title="Titular"><span aria-hidden="true">T</span><span className="sr-only"> — titular</span></span>}</> },
          { key: 'position', label: 'Posição', value: player => POSITIONS[player.position] },
          ...(detailed ? [{ key: 'energy', label: 'Energia', numeric: true, value: (player: Player) => Math.round(detailed.players[player.id].energy), render: (player: Player) => `${Math.round(detailed.players[player.id].energy)}%` }, { key: 'suspended', label: 'Suspensão', numeric: true, value: (player: Player) => detailed.players[player.id].suspendedGames }] : []),
          { key: 'age', label: 'Idade', numeric: true, value: player => player.age },
          { key: 'overall', label: 'Força simulada', numeric: true, value: player => overall(player), render: player => <span title={forceHelp}>{number.format(overall(player))}</span> },
          { key: 'potential', label: 'Potencial (fonte)', numeric: true, value: player => player.potential, render: player => <span title={potentialHelp}>{number.format(player.potential)}</span> },
        ]}
      />
      {detailed?.simulationModel === 'attributes-1' && selectedId && <section id="squad-player-sheet" onKeyDown={event => { if (event.key === 'Escape') setSelectedId(''); }}>
        <h3>Ficha: {players.find(player => player.id === selectedId)?.name}</h3>
        <button type="button" onClick={() => setSelectedId('')}>Fechar ficha</button>
        {players.find(player => player.id === selectedId) && <IndividualAttributes player={players.find(player => player.id === selectedId)!} detailed={detailed} />}
      </section>}
      <p className="table-help">T = titular. {forceHelp} {potentialHelp}</p>
    </RetroPanel>
  </div>;
}
