import { autoLineup, validateLineup } from '../domain/game';
import type { Career, Mentality, Player } from '../domain/types';
import { MENTALITIES, POSITIONS, SLOTS } from '../domain/types';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const forceHelp = 'Atributos gerados para a simulação deste MVP; não representam uma avaliação real dos jogadores.';
const potentialHelp = 'Potencial informado no banco Brasfoot Next 2027; não é a força atual do jogador.';

export default function SquadTacticsScreen({ career, onChange, locked }: {
  career: Career; onChange: (career: Career) => void; locked: boolean;
}) {
  const club = career.clubs.find(item => item.id === career.managedClubId);
  if (!club) return <p className="error" role="alert">Clube da carreira não encontrado.</p>;
  const lineupError = validateLineup(club, career.lineup);
  const playerName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'pt-BR');
  const positionOrder = Object.keys(POSITIONS);
  const players = [...club.players].sort((a, b) => positionOrder.indexOf(a.position) - positionOrder.indexOf(b.position) || b.overall - a.overall || playerName(a, b));
  function selectPlayer(index: number, id: string) {
    if (locked) return;
    const player = club!.players.find(item => item.id === id);
    if (!player || career.lineup.some((value, slot) => value === id && slot !== index)) return;
    if ((SLOTS[index] === 'GK') !== (player.position === 'GK')) return;
    onChange({ ...career, lineup: career.lineup.map((value, slot) => slot === index ? id : value) });
  }
  return <div className="squad-layout">
    <RetroPanel title="Escalação 4-3-3" className="lineup-section">
      <fieldset disabled={locked} className="lineup-fields">
        <legend className="sr-only">Titulares e tática</legend>
        {SLOTS.map((position, index) => {
          const eligible = club.players.filter(player => position === 'GK' ? player.position === 'GK' : player.position !== 'GK');
          const matching = eligible.filter(player => player.position === position).sort((a, b) => b.overall - a.overall || playerName(a, b));
          const others = eligible.filter(player => player.position !== position).sort(playerName);
          const option = (player: Player) => <option key={player.id} value={player.id} disabled={career.lineup.some((id, slot) => id === player.id && slot !== index)}>
            {player.name} · {POSITIONS[player.position]} · {number.format(player.overall)}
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
        <button type="button" className="auto-lineup" onClick={() => onChange({ ...career, lineup: autoLineup(club) })}>Autoescalar</button>
        <label className="tactic-label" htmlFor="mentality">Tática</label>
        <select id="mentality" value={career.mentality} onChange={event => onChange({ ...career, mentality: event.target.value as Mentality })}>
          {(Object.keys(MENTALITIES) as Mentality[]).map(mentality => <option value={mentality} key={mentality}>{MENTALITIES[mentality]}</option>)}
        </select>
      </fieldset>
      {lineupError && <p className="error" role="alert">{lineupError}</p>}
    </RetroPanel>
    <RetroPanel title="Elenco" className="roster-section" aside={<span className="muted">{club.players.length} jogadores</span>}>
      <RetroTable<Player>
        caption={`Elenco de ${club.name}. Titulares identificados na coluna Nome. Força e atributos gerados para teste.`}
        className="roster-table"
        rows={players}
        rowKey={player => player.id}
        columns={[
          { key: 'name', label: 'Nome', value: player => player.name, render: player => <>{player.name}{career.lineup.includes(player.id) && <span className="starter" title="Titular"><span aria-hidden="true">T</span><span className="sr-only"> — titular</span></span>}</> },
          { key: 'position', label: 'Posição', value: player => POSITIONS[player.position] },
          { key: 'age', label: 'Idade', numeric: true, value: player => player.age },
          { key: 'overall', label: 'Força simulada', numeric: true, value: player => player.overall, render: player => <span title={forceHelp}>{number.format(player.overall)}</span> },
          { key: 'potential', label: 'Potencial (fonte)', numeric: true, value: player => player.potential, render: player => <span title={potentialHelp}>{number.format(player.potential)}</span> },
        ]}
      />
      <p className="table-help">T = titular. {forceHelp} {potentialHelp}</p>
    </RetroPanel>
  </div>;
}
