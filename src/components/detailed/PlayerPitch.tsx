import type { LiveTeam } from '../../domain/detailedTypes';
import { pitchPlayers } from '../../domain/matchEngine';
import { POSITIONS } from '../../domain/types';

export interface PlayerPitchProps { team: LiveTeam }

const rating = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function shortName(name: string) {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0][0]}. ${words[words.length - 1]}` : name;
}

export default function PlayerPitch({ team }: PlayerPitchProps) {
  const players = pitchPlayers(team);
  return <div className="player-pitch-view">
    <p className="pitch-formation">Formação {team.tactics.formation} · {players.length} em campo · E: energia · N: nota</p>
    <div className="player-pitch" aria-hidden="true" style={{ position: 'relative' }}>
      {players.map(player => <div key={player.id} className="pitch-player" style={{
        position: 'absolute', left: `${player.x}%`, top: `${100 - player.y}%`, transform: 'translate(-50%, -50%)',
      }}>
        <span className="pitch-player-name">{shortName(team.players[player.id].player.name)}</span>
        <span className="pitch-player-values">E {Math.round(player.energy)}%<br />N {rating.format(player.rating)}</span>
      </div>)}
    </div>
    <details className="pitch-player-list">
      <summary>Jogadores em campo em lista</summary>
      <ul>{players.map(player => <li key={player.id}>
        {team.players[player.id].player.name} — função {POSITIONS[player.position]}, energia {Math.round(player.energy)}%, nota {rating.format(player.rating)}.
      </li>)}</ul>
      {!players.length && <p className="muted">Nenhum jogador em campo.</p>}
    </details>
  </div>;
}
