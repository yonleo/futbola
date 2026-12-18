import type { Player } from '../domain/types';
import type { CalendarCareer } from '../domain/calendarTypes';
import { scoutingPotentialEstimate } from '../domain/assistantAdvice';
import { POSITIONS } from '../domain/types';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function YouthIntakePanel({ players, locked, onPromote, onRelease, calendar, clubId }: {
  calendar?: CalendarCareer | null; clubId?: string;
  players: Player[]; locked: boolean; onPromote: (id: string) => void; onRelease: (id: string) => void;
}) {
  if (!players.length) return null;
  const scoutingClubId = clubId ?? calendar?.humanManagers[0]?.clubId;
  const estimate = (player: Player) => calendar?.staff && scoutingClubId ? scoutingPotentialEstimate(calendar, scoutingClubId, player) : null;
  return <RetroPanel title="Leva da Base">
    <p className="table-help">Jovens gerados para esta temporada. Potencial é estimado, não uma garantia de evolução.</p>
    <RetroTable<Player> caption="Jovens aguardando decisão do treinador" rows={players} rowKey={player => player.id} columns={[
      { key: 'name', label: 'Jogador', value: player => player.name },
      { key: 'position', label: 'Posição', value: player => POSITIONS[player.position] },
      { key: 'age', label: 'Idade', numeric: true, value: player => player.age },
      { key: 'potential', label: 'Potencial estimado', numeric: true, value: player => estimate(player)?.min ?? player.potential, render: player => {
        const range = estimate(player);
        return range ? `${range.min}–${range.max}/10` : `${player.potential}/10`;
      } },
      { key: 'actions', label: 'Decisão', value: () => '', render: player => <>
        <button type="button" disabled={locked} onClick={() => onPromote(player.id)} aria-label={`Promover ${player.name}`}>Promover</button>{' '}
        <button type="button" disabled={locked} onClick={() => onRelease(player.id)} aria-label={`Dispensar ${player.name}`}>Dispensar</button>
      </> },
    ]} />
  </RetroPanel>;
}
