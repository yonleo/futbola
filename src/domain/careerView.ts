import { isModernCareer } from './architecture';
import { currentClubs } from './management';
import type { Career, MatchResult } from './types';
import type { DetailedCareer } from './detailedTypes';

// Projeção somente leitura para telas legadas. Nunca serialize como save v1:
// origem/rodada histórica permanecem no contrato v2 e as estatísticas completas em results.
export function careerView(career: DetailedCareer, managerId?: string): Career {
  const manager = isModernCareer(career) ? career.humanManagers.find(m => m.id === (managerId ?? career.humanManagers[0].id)) : undefined;
  if (isModernCareer(career) && !manager) throw new Error('Treinador não encontrado.');
  const state = manager && isModernCareer(career) ? career.managerStates[manager.id] : undefined;
  const tactics = state?.tactics ?? career.tactics;
  return { ...career.origin,
    ...(manager && isModernCareer(career) ? { managedClubId: manager.clubId, competition: career.competitions.find(c=>c.clubIds.includes(manager.clubId))!, competitions: career.competitions, humanManagers: career.humanManagers } : {}), clubs: currentClubs(career), round: career.round, lineup: [...(state?.lineup ?? career.lineup ?? career.origin.lineup)],
    mentality: tactics.mentality === 'ultraDefensive' ? 'defensive' : tactics.mentality === 'ultraAttacking' ? 'attacking' : tactics.mentality,
    fixtures: career.origin.fixtures.map(fixture => {
      const detailed = career.results[fixture.id];
      if (!detailed) return fixture;
      const result: MatchResult = { homeGoals: detailed.homeGoals, awayGoals: detailed.awayGoals, seed: detailed.seed,
        homeStats: { shots: detailed.homeStats.shots, onTarget: detailed.homeStats.onTarget, xg: detailed.homeStats.xg },
        awayStats: { shots: detailed.awayStats.shots, onTarget: detailed.awayStats.onTarget, xg: detailed.awayStats.xg },
        events: detailed.events.filter(event => event.type === 'goal' || event.type === 'shot').map(event => ({ minute: event.minute, teamId: event.teamId, playerId: event.playerId!, type: event.type as 'goal' | 'shot', quality: event.quality! })) };
      return { ...fixture, result };
    }) };
}
