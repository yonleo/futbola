
import type { Career } from './types';
import type { DetailedCareer } from './detailedTypes';
import { employedManagers, type CalendarCareer } from './calendarTypes';
import { calendarCurrentClubs, calendarNextFixture, calendarCompetitions } from './calendar';
import { daysBetween } from './dates';
export { calendarNextFixture } from './calendar';
import { injuryStatus, medicalReturnEstimate } from './injuries';
import { staffFor } from './staff';
// Compatibility display DTOs only: never save, simulate or mutate these projections.
export function calendarMedicalView(c: CalendarCareer,playerId:string,clubId:string){
  if(!c.medical)return null;
  const record=c.medical.players[playerId]??{history:[]},status=injuryStatus(record,c.currentDate);
  const doctor=staffFor(c,clubId,'head_doctor');
  return {status,estimate:record.active?medicalReturnEstimate(record.active,c.currentDate,doctor?.attributes.diagnostico??0):null,sacrifice:record.sacrifice?{...record.sacrifice}:null};
}

export function calendarCareerView(c: CalendarCareer, managerId = c.humanManagers[0].id): Career | null {
  const manager = c.humanManagers.find(m => m.id === managerId);
  if (!manager)
    throw new Error('Treinador inexistente.');
  if(manager.clubId===null)return null;
  const clubId=manager.clubId;
  const state = c.managerStates[manager.id], competition = calendarCompetitions(c).find(x => (x.format ?? 'league') === 'league' && x.clubIds.includes(clubId)) ?? calendarCompetitions(c).find(x => x.clubIds.includes(clubId))!;
  return {
    schemaVersion: 1,
    engineVersion: 'mvp-1',
    seed: c.origin.seed,
    source: {
      name: c.origin.source.name.slice(0, 100),
      version: c.origin.source.version.slice(0, 40),
      sha256: '0'.repeat(64),
      license: 'calendar-view-only'
    },
    competition,
    competitions: calendarCompetitions(c),
    humanManagers: employedManagers(c),
    managedClubId: manager.clubId,
    clubs: calendarCurrentClubs(c),
    lineup: [...state.lineup],
    mentality: state.tactics.mentality === 'ultraDefensive' ? 'defensive' : state.tactics.mentality === 'ultraAttacking' ? 'attacking' : state.tactics.mentality,
    round: daysBetween(c.seasonStartDate, c.currentDate) + 1,
    fixtures: c.fixtures.map(f => {
      const r = c.results[f.id];
      return {
        ...f,
        result: r ? {
          homeGoals: r.homeGoals,
          awayGoals: r.awayGoals,
          seed: r.seed,
          homeStats: {
            shots: r.homeStats.shots,
            onTarget: r.homeStats.onTarget,
            xg: r.homeStats.xg
          },
          awayStats: {
            shots: r.awayStats.shots,
            onTarget: r.awayStats.onTarget,
            xg: r.awayStats.xg
          },
          events: r.events.filter(e => e.type === 'goal' || e.type === 'shot').map(e => ({
            minute: e.minute,
            teamId: e.teamId,
            playerId: e.playerId!,
            type: e.type as 'goal' | 'shot',
            quality: e.quality!
          }))
        } : null
      };
    })
  };
}

export function calendarDetailedView(c: CalendarCareer, managerId = c.humanManagers[0].id): DetailedCareer | null {
  const view = calendarCareerView(c, managerId);
  if(!view)return null;
  const state = c.managerStates[managerId], fixture = calendarNextFixture(c, view.managedClubId), discipline = fixture ? c.disciplineByCompetition[fixture.competitionId] : undefined;
  return {
    schemaVersion: 3,
    engineVersion: 'detailed-1',
    simulationModel: 'attributes-1',
    origin: {
      ...view,
      fixtures: view.fixtures.map(f => ({
        ...f,
        result: null
      }))
    },
    round: view.round,
    results: c.results,
    players: Object.fromEntries(Object.entries(c.players).map(([id, p]) => [id, {
      ...p,
      suspendedGames: discipline?.[id]?.suspendedGames ?? 0,
      yellowCycle: discipline?.[id]?.yellowCycle ?? 0
    }])),
    tactics: state.tactics,
    lineup: [...state.lineup],
    attributeDevelopment: {
      ...c.attributeDevelopment,
      focus: state.trainingFocus
    },
    management: {
      startedRound: 1,
      watchlist: c.management.watchlist,
      transfers: [],
      ratingTotals: c.management.ratingTotals
    }
  };
}
