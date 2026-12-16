import { standings } from './game';
import type { Career, Standing } from './types';
import type { DetailedRound } from './detailedTypes';

export type LiveStanding = Standing & { rank: number; previousRank: number; movement: number };
/** Projeção de consulta: placares parciais nunca são registrados na carreira. */
export function liveStandings(career: Career, round: DetailedRound, competitionId?: string): LiveStanding[] {
  const previous = new Map(standings(career, competitionId).map((row, index) => [row.clubId, index + 1]));
  const matches = new Map(round.matches.map(match => [match.fixtureId, match.state.result]));
  const view: Career = { ...career, fixtures: career.fixtures.map(fixture => {
    const result = matches.get(fixture.id);
    if (!result) return fixture;
    return { ...fixture, result: { homeGoals: result.homeGoals, awayGoals: result.awayGoals, seed: result.seed,
      homeStats: { shots: result.homeStats.shots, onTarget: result.homeStats.onTarget, xg: result.homeStats.xg },
      awayStats: { shots: result.awayStats.shots, onTarget: result.awayStats.onTarget, xg: result.awayStats.xg }, events: [] } };
  }) };
  return standings(view, competitionId).map((row, index) => ({ ...row, rank: index + 1, previousRank: previous.get(row.clubId)!, movement: previous.get(row.clubId)! - index - 1 }));
}
