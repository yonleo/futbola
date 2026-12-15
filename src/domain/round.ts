import { advanceMatchMinute, autoLineup, startMatch, validateLineup } from './game';
import { hash } from './random';
import type { Career, MatchState } from './types';

// Sessão transitória interna. Não altera o formato público de Career/save.
export interface RoundSession {
  readonly round: number;
  readonly minute: number;
  readonly matches: ReadonlyArray<{ readonly fixtureId: string; readonly state: MatchState }>;
}
export function startRoundSession(career: Career): RoundSession {
  const fixtures = career.fixtures.filter(fixture => fixture.round === career.round);
  if (!fixtures.length) throw new Error('A temporada já terminou.');
  if (fixtures.some(fixture => fixture.result)) throw new Error('Rodada já processada.');
  const own = career.clubs.find(club => club.id === career.managedClubId);
  if (!own) throw new Error('Clube não encontrado.');
  const error = validateLineup(own, career.lineup);
  if (error) throw new Error(error);
  return { round: career.round, minute: 0, matches: fixtures.map(fixture => {
    const home = career.clubs.find(club => club.id === fixture.homeId)!;
    const away = career.clubs.find(club => club.id === fixture.awayId)!;
    return { fixtureId: fixture.id, state: startMatch(home, away,
      home.id === own.id ? career.lineup : autoLineup(home),
      away.id === own.id ? career.lineup : autoLineup(away),
      home.id === own.id ? career.mentality : 'balanced',
      away.id === own.id ? career.mentality : 'balanced', hash(`${career.seed}:${fixture.id}`)) };
  }) };
}
export function advanceRoundMinute(session: RoundSession): RoundSession {
  if (session.minute >= 90) throw new Error('A rodada já terminou.');
  return { ...session, minute: session.minute + 1,
    matches: session.matches.map(match => ({ ...match, state: advanceMatchMinute(match.state) })) };
}
export function finishRoundSession(session: RoundSession): RoundSession {
  while (session.minute < 90) session = advanceRoundMinute(session);
  return session;
}
export function commitRoundSession(career: Career, session: RoundSession): Career {
  if (session.round !== career.round || session.minute !== 90) throw new Error('Rodada incompleta ou já processada.');
  const fixtures = career.fixtures.filter(fixture => fixture.round === career.round);
  if (!fixtures.length || fixtures.some(fixture => fixture.result) || fixtures.length !== session.matches.length || new Set(session.matches.map(match => match.fixtureId)).size !== fixtures.length) throw new Error('Sessão de rodada inconsistente.');
  const results = new Map(session.matches.map(match => [match.fixtureId, match.state]));
  for (const fixture of fixtures) {
    const state = results.get(fixture.id);
    if (!state || state.minute !== 90 || state.home.id !== fixture.homeId || state.away.id !== fixture.awayId || state.result.seed !== hash(`${career.seed}:${fixture.id}`)) throw new Error('Sessão de rodada inconsistente.');
  }
  return { ...career, round: career.round + 1,
    fixtures: career.fixtures.map(fixture => fixture.round === career.round ? { ...fixture, result: structuredClone(results.get(fixture.id)!.result) } : fixture) };
}
