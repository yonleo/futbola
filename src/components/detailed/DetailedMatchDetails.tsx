import type { DetailedEvent, DetailedMatch, DetailedResult, DetailedStats, LivePlayer } from '../../domain/detailedTypes';
import type { Career } from '../../domain/types';
import { PLAY_STYLES, TACTICAL_MENTALITIES } from '../../domain/tactics';
import type { PlayerActions } from '../../domain/ratings';
import RetroPanel from '../layout/RetroPanel';
import RetroTable, { type RetroColumn } from '../layout/RetroTable';
import MomentumChart from '../MomentumChart';
import PlayerPitch from './PlayerPitch';

export interface DetailedMatchDetailsProps {
  result: DetailedResult;
  career: Career;
  homeId: string;
  awayId: string;
  match?: DetailedMatch;
}

type StatRow = { key: keyof DetailedStats; label: string; home: number | undefined; away: number | undefined; format?: 'percent' | 'decimal' };
type RatingRow = { id: string; name: string; team: string; rating: number; live?: LivePlayer };
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const xg = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const statFields: { key: StatRow['key']; label: string; format?: StatRow['format'] }[] = [
  { key: 'possession', label: 'Posse de bola', format: 'percent' },
  { key: 'shots', label: 'Finalizações' },
  { key: 'onTarget', label: 'No alvo' },
  { key: 'offTarget', label: 'Fora do alvo' },
  { key: 'blockedShots', label: 'Bloqueadas' },
  { key: 'offensiveRecoveries', label: 'Recuperações ofensivas' },
  { key: 'bigChances', label: 'Grandes chances' },
  { key: 'xg', label: 'Gols esperados (xG)', format: 'decimal' },
  { key: 'corners', label: 'Escanteios' },
  { key: 'fouls', label: 'Faltas' },
  { key: 'yellowCards', label: 'Cartões amarelos' },
  { key: 'redCards', label: 'Cartões vermelhos' },
  { key: 'saves', label: 'Defesas' },
  { key: 'passesAttempted', label: 'Passes tentados' },
  { key: 'passesCompleted', label: 'Passes completos' },
  { key: 'passAccuracy', label: 'Precisão dos passes', format: 'percent' },
];
const actionFields: { key: keyof PlayerActions; label: string }[] = [
  { key: 'minutes', label: 'Minutos' },
  { key: 'goals', label: 'Gols' },
  { key: 'assists', label: 'Assistências' },
  { key: 'shotsOnTarget', label: 'Chutes no alvo' },
  { key: 'shotsOffTarget', label: 'Chutes fora' },
  { key: 'bigChancesMissed', label: 'Grandes chances perdidas' },
  { key: 'keyPasses', label: 'Passes decisivos' },
  { key: 'tackles', label: 'Desarmes' },
  { key: 'interceptions', label: 'Interceptações' },
  { key: 'saves', label: 'Defesas' },
  { key: 'difficultSaves', label: 'Defesas difíceis' },
  { key: 'errors', label: 'Erros' },
  { key: 'goalsConceded', label: 'Gols sofridos' },
  { key: 'yellowCards', label: 'Amarelos' },
  { key: 'redCards', label: 'Vermelhos' },
  { key: 'passesAttempted', label: 'Passes tentados' },
  { key: 'passesCompleted', label: 'Passes completos' },
  { key: 'cleanSheetMinutes', label: 'Minutos sem sofrer gol' },
];
const keyEventTypes: DetailedEvent['type'][] = ['goal', 'shot', 'yellow', 'red', 'substitution', 'tactics', 'error', 'injury'];
function formatStat(row: StatRow, value: number | undefined) {
  if (value === undefined) return '—';
  if (row.format === 'percent') return `${decimal.format(value)}%`;
  if (row.format === 'decimal') return xg.format(value);
  return value;
}

export default function DetailedMatchDetails({ result, career, homeId, awayId, match }: DetailedMatchDetailsProps) {
  const home = career.clubs.find(club => club.id === homeId);
  const away = career.clubs.find(club => club.id === awayId);
  const homeName = home?.name ?? homeId;
  const awayName = away?.name ?? awayId;
  const clubs = new Map(career.clubs.map(club => [club.id, club.name]));
  const players = new Map(career.clubs.flatMap(club => club.players.map(player => [player.id, player] as const)));
  const livePlayers = new Map<string, { live: LivePlayer; teamId: string }>();
  if (match) {
    for (const team of [match.home, match.away]) {
      for (const live of Object.values(team.players)) livePlayers.set(live.player.id, { live, teamId: team.id });
    }
  }
  const playerName = (id?: string) => id ? (livePlayers.get(id)?.live.player.name ?? players.get(id)?.name ?? id) : 'Jogador não identificado';
  const playerTeam = (id: string) => {
    const teamId = livePlayers.get(id)?.teamId ?? players.get(id)?.clubId;
    return teamId ? clubs.get(teamId) ?? teamId : 'Clube não identificado';
  };
  const stats: StatRow[] = statFields.filter(field => result.homeStats[field.key] !== undefined || result.awayStats[field.key] !== undefined).map(field => ({ ...field, home: result.homeStats[field.key], away: result.awayStats[field.key] }));
  const ratings: RatingRow[] = Object.entries(result.ratings).map(([id, value]) => ({
    id, name: playerName(id), team: playerTeam(id), rating: value, live: livePlayers.get(id)?.live,
  }));
  const ratingColumns: RetroColumn<RatingRow>[] = [
    { key: 'name', label: 'Jogador', value: row => row.name },
    { key: 'team', label: 'Clube', value: row => row.team },
    { key: 'rating', label: 'Nota', numeric: true, value: row => row.rating, render: row => decimal.format(row.rating) },
  ];
  if (match) {
    ratingColumns.push(...actionFields.map(({ key, label }): RetroColumn<RatingRow> => ({
      key, label, numeric: true,
      value: row => row.live?.actions[key] ?? '—',
    })));
  }
  function describeEvent(event: DetailedEvent) {
    switch (event.type) {
      case 'goal': return <>Gol de {playerName(event.playerId)}{event.assistId && <>; assistência de {playerName(event.assistId)}</>}.</>;
      case 'shot': return <>Finalização {event.outcome === 'blocked' ? 'bloqueada' : event.outcome === 'save' || event.onTarget ? 'no alvo' : event.outcome === 'offTarget' || event.onTarget === false ? 'fora do alvo' : '(alvo não informado)'} de {playerName(event.playerId)}.</>;
      case 'injury': return <>{playerName(event.playerId)}: {event.description ?? 'Atendimento por lesão; gravidade não informada.'}</>;
      case 'yellow': return <>Cartão amarelo para {playerName(event.playerId)}.</>;
      case 'red': return <>Cartão vermelho para {playerName(event.playerId)}{event.reason === 'secondYellow' ? ' (segundo amarelo)' : event.reason === 'directRed' ? ' (direto)' : ''}.</>;
      case 'substitution': return <>Substituição: sai {playerName(event.playerId)}; entra {playerName(event.otherPlayerId)}.</>;
      case 'tactics': return <>Mudança tática{event.tactics && <>: {TACTICAL_MENTALITIES[event.tactics.mentality]}, {PLAY_STYLES[event.tactics.style]}, {event.tactics.formation}</>}.</>;
      case 'error': return <>Erro de {playerName(event.playerId)}.</>;
      default: return event.type;
    }
  }
  const events = result.events.filter(event => keyEventTypes.includes(event.type));

  return <div className="match-details detailed-match-details">
    <RetroPanel title="Partida" className="detailed-score" aside={match && <span>{match.status === 'finished' ? 'Encerrada' : match.status === 'paused' ? 'Pausada' : 'Ao vivo'} · {match.minute}′</span>}>
      <div className="scoreline">
        <span>{homeName}</span>
        <strong aria-label={`${result.homeGoals} a ${result.awayGoals}`}>{result.homeGoals} × {result.awayGoals}</strong>
        <span>{awayName}</span>
      </div>
      {result.mvp ? <p className="match-mvp"><strong>Melhor da partida{match && match.status !== 'finished' ? ' até agora' : ''}:</strong>{' '}
        {playerName(result.mvp.playerId)} ({playerTeam(result.mvp.playerId)}) — nota {decimal.format(result.mvp.rating)}
      </p> : <p className="muted">Melhor da partida ainda não definido.</p>}
    </RetroPanel>
    <RetroPanel title="Estatísticas da partida">
      <RetroTable<StatRow> caption={`Estatísticas: ${homeName} e ${awayName}`} className="match-stats" rows={stats} rowKey={row => row.key} columns={[
        { key: 'stat', label: 'Estatística', value: row => row.label },
        { key: 'home', label: homeName, numeric: true, value: row => row.home ?? '—', render: row => formatStat(row, row.home) },
        { key: 'away', label: awayName, numeric: true, value: row => row.away ?? '—', render: row => formatStat(row, row.away) },
      ]} />
      <p className="table-help">xG e notas são cálculos do modelo de simulação, não avaliações oficiais.</p>
    </RetroPanel>
    <RetroPanel title="Momentum da partida">
      <MomentumChart points={result.momentumByMinute} events={result.events} homeName={homeName} awayName={awayName} />
    </RetroPanel>
    {match && <RetroPanel title="Jogadores em campo">
      <details className="pitch-team" open>
        <summary>Mandante — {homeName}</summary>
        <PlayerPitch team={match.home} />
      </details>
      <details className="pitch-team">
        <summary>Visitante — {awayName}</summary>
        <PlayerPitch team={match.away} />
      </details>
    </RetroPanel>}
    <RetroPanel title="Notas dos jogadores">
      <RetroTable<RatingRow> caption={`Notas dos jogadores: ${homeName} e ${awayName}`} className="player-ratings" rows={ratings} rowKey={row => row.id} columns={ratingColumns} defaultSort={{ key: 'rating', direction: 'desc' }} />
    </RetroPanel>
    <RetroPanel title="Eventos-chave">
      {events.length ? <ol className="match-events">{events.map(event => <li key={event.id}>
        <span className="goal-minute">{event.minute}′</span>{' '}
        {describeEvent(event)}{' '}
        <span className="muted">({clubs.get(event.teamId) ?? event.teamId})</span>
      </li>)}</ol> : <p className="muted">Nenhum evento-chave registrado.</p>}
    </RetroPanel>
  </div>;
}
