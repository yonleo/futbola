import type { Career } from '../../domain/types';
import type { DetailedMatch } from '../../domain/detailedTypes';
import { ClubName } from '../ClubName';
export function matchClock(minute: number) { return minute > 90 ? `90′+${minute - 90}` : `${String(minute).padStart(2, '0')}′`; }
export default function MatchScoreboard({ career, match }: { career: Career; match: DetailedMatch }) {
  const names = new Map(career.clubs.flatMap(club => club.players.map(player => [player.id, player.name] as const)));
  return <section className="match-scoreboard" aria-label="Placar da partida">
    <div className="electronic-score">
      {(['home', 'away'] as const).map((side, index) => <div key={side} className={`score-team score-team-${side}`}>
        <ClubName club={career.clubs.find(club => club.id === match[side].id)!} />
        <strong className="score-goals numeric" aria-label={`Gols ${side === 'home' ? 'do mandante' : 'do visitante'}`}>{index ? match.result.awayGoals : match.result.homeGoals}</strong>
        <ul className="score-scorers" aria-label={`Gols ${side === 'home' ? 'mandante' : 'visitante'}`}>{match.result.events.filter(event => event.type === 'goal' && event.teamId === match[side].id).map(event => <li key={event.id}>⚽ {names.get(event.playerId!)} {matchClock(event.minute)}</li>)}</ul>
      </div>)}
      <div className="score-timer"><strong>{matchClock(match.minute)}</strong><span>{match.status === 'finished' ? 'Encerrada' : match.status === 'paused' ? 'Pausada' : 'Ao vivo'}</span></div>
    </div>
    <progress className="match-time-progress" max={match.endMinute} value={match.minute} aria-label="Tempo da partida" />
  </section>;
}
