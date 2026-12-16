import { useLayoutEffect, useRef } from 'react';
import type { DetailedEvent, DetailedMatch, DetailedResult } from '../../domain/detailedTypes';
import { PLAY_STYLES, TACTICAL_MENTALITIES } from '../../domain/tactics';
import type { Career } from '../../domain/types';

export interface LiveEventFeedProps {
  result: DetailedResult;
  career: Career;
  match?: DetailedMatch;
}

type ScrollAnchor = { id?: string; offset: number; top: number };
const keyEvents = new Set<DetailedEvent['type']>(['goal', 'shot', 'yellow', 'red', 'substitution', 'tactics', 'error', 'injury']);

export default function LiveEventFeed({ result, career, match }: LiveEventFeedProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const anchor = useRef<ScrollAnchor>({ offset: 0, top: 0 });
  const previousMatch = useRef('');
  const identity = `${result.seed}:${match?.home.id ?? ''}:${match?.away.id ?? ''}`;
  const events = result.events.filter(event => keyEvents.has(event.type)).reverse();
  const clubs = new Map(career.clubs.map(club => [club.id, club.name]));
  const players = new Map(career.clubs.flatMap(club => club.players.map(player => [player.id, player.name] as const)));
  if (match) {
    for (const team of [match.home, match.away]) {
      for (const live of Object.values(team.players)) players.set(live.player.id, live.player.name);
    }
  }
  const playerName = (id?: string) => id ? players.get(id) ?? id : 'Jogador não identificado';
  const teamName = (id: string) => clubs.get(id) ?? id;
  // Finished career projections retain the fixture seed; a live snapshot supplies both IDs.
  const fixtures = career.fixtures.filter(fixture => fixture.result?.seed === result.seed);
  const fixture = fixtures.length === 1 ? fixtures[0] : undefined;
  const teamIds = [...new Set(result.events.map(event => event.teamId))];
  function opposingName(teamId: string) {
    const homeId = match?.home.id ?? fixture?.homeId;
    const awayId = match?.away.id ?? fixture?.awayId;
    const otherId = teamId === homeId ? awayId : teamId === awayId ? homeId
      : teamIds.length === 2 ? teamIds.find(id => id !== teamId) : undefined;
    return otherId ? teamName(otherId) : 'equipe adversária';
  }
  function describe(event: DetailedEvent) {
    switch (event.type) {
      case 'goal': return <>Gol de {playerName(event.playerId)}{event.assistId && <>; assistência de {playerName(event.assistId)}</>}.</>;
      case 'shot': return event.outcome === 'blocked'
        ? <>Finalização bloqueada de {playerName(event.playerId)}.</>
        : event.outcome === 'save' || event.onTarget
          ? <>Finalização no alvo de {playerName(event.playerId)}. <strong>Defesa{event.quality !== undefined && event.quality >= .18 ? ' difícil' : ''}</strong> de {opposingName(event.teamId)}.</>
          : <>Finalização {event.outcome === 'offTarget' || event.onTarget === false ? 'fora do alvo' : '(alvo não informado)'} de {playerName(event.playerId)}.</>;
      case 'injury': return <>{playerName(event.playerId)}: {event.description ?? 'Atendimento por lesão; gravidade não informada.'}</>;
      case 'yellow': return <>Cartão amarelo para {playerName(event.playerId)}.</>;
      case 'red': return <>Cartão vermelho para {playerName(event.playerId)}{event.reason === 'secondYellow' ? ' (segundo amarelo)' : event.reason === 'directRed' ? ' (direto)' : ''}.</>;
      case 'substitution': return <>Substituição: sai {playerName(event.playerId)}; entra {playerName(event.otherPlayerId)}.</>;
      case 'tactics': return <>Mudança tática{event.tactics && <>: {TACTICAL_MENTALITIES[event.tactics.mentality]}, {PLAY_STYLES[event.tactics.style]}, {event.tactics.formation}</>}.</>;
      case 'error': return <>Erro de {playerName(event.playerId)}.</>;
      default: return null;
    }
  }

  function rememberPosition() {
    const node = viewport.current;
    if (!node) return;
    const top = node.getBoundingClientRect().top + node.clientTop;
    const item = Array.from(node.querySelectorAll<HTMLLIElement>('li[data-event-id]'))
      .find(element => element.getBoundingClientRect().bottom > top);
    anchor.current = { id: item?.dataset.eventId, offset: item ? item.getBoundingClientRect().top - top : 0, top: node.scrollTop };
  }

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const saved = anchor.current;
    if (previousMatch.current !== identity) {
      node.scrollTop = 0;
      previousMatch.current = identity;
    } else if (saved.top > 0) {
      // Preserve the visible historical event when new entries are prepended.
      // Do not call scrollIntoView: that would also move the surrounding page.
      const item = Array.from(node.querySelectorAll<HTMLLIElement>('li[data-event-id]'))
        .find(element => element.dataset.eventId === saved.id);
      if (item) node.scrollTop += item.getBoundingClientRect().top - node.getBoundingClientRect().top - node.clientTop - saved.offset;
      else node.scrollTop = saved.top;
    } else {
      node.scrollTop = 0;
    }
    rememberPosition();
  }, [identity, events.length, events[0]?.id]);

  return <section className="live-event-feed" aria-label="Eventos da partida">
    <p className="live-event-order">Mais recentes primeiro · ordem inversa dos acontecimentos.</p>
    <div className="live-event-scroll" ref={viewport} onScroll={rememberPosition} tabIndex={0}
      aria-label="Histórico de eventos, mais recentes primeiro" aria-live="off"
      style={{ maxHeight: '24rem', overflowY: 'auto', overflowAnchor: 'none' }}>
      {events.length ? <ol className="match-events live-events" reversed>
        {events.map(event => <li key={event.id} data-event-id={event.id}
          className={`live-event event-${event.type}`}>
          <span className="goal-minute">{event.minute}′</span>{' '}
          <span className="event-description">{describe(event)}</span>{' '}
          <span className="event-team">({teamName(event.teamId)})</span>
        </li>)}
      </ol> : <p className="muted">Nenhum evento-chave registrado.</p>}
    </div>
  </section>;
}
