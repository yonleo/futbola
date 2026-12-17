import type { Player } from '../domain/types';
import { POSITIONS } from '../domain/types';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function YouthIntakePanel({ players, locked, onPromote, onRelease }: {
  players: Player[]; locked: boolean; onPromote: (id: string) => void; onRelease: (id: string) => void;
}) {
  if (!players.length) return null;
  return <RetroPanel title="Leva da Base">
    <p className="table-help">Jovens gerados para esta temporada. Potencial é estimado, não uma garantia de evolução.</p>
    <RetroTable<Player> caption="Jovens aguardando decisão do treinador" rows={players} rowKey={player => player.id} columns={[
      { key: 'name', label: 'Jogador', value: player => player.name },
      { key: 'position', label: 'Posição', value: player => POSITIONS[player.position] },
      { key: 'age', label: 'Idade', numeric: true, value: player => player.age },
      { key: 'potential', label: 'Potencial estimado', numeric: true, value: player => player.potential, render: player => `${player.potential}/10` },
      { key: 'actions', label: 'Decisão', value: () => '', render: player => <>
        <button type="button" disabled={locked} onClick={() => onPromote(player.id)} aria-label={`Promover ${player.name}`}>Promover</button>{' '}
        <button type="button" disabled={locked} onClick={() => onRelease(player.id)} aria-label={`Dispensar ${player.name}`}>Dispensar</button>
      </> },
    ]} />
  </RetroPanel>;
}
