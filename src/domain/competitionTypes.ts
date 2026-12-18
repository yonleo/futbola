import type { DetailedResult } from './detailedTypes';

export interface CalendarFixture {
  id: string; competitionId: string; date: string; round: number; stage: string;
  homeId: string; awayId: string; tieId?: string; leg?: number; group?: string;
}
export interface CupTie {
  id: string; competitionId: string; stage: number; homeId: string; awayId: string;
  fixtureIds: string[]; winnerId?: string;
}
export interface CompetitionState {
  competitionId: string; stage: number; completed: boolean; championId?: string; ties: CupTie[];
  phase?: 'groups' | 'league-phase' | 'playoffs' | 'knockout';
  groups?: { id: string; clubIds: string[] }[];
  leaguePhase?: { pots: string[][] };
  directQualifiers?: string[]; playoffQualifiers?: string[];
  reservedDates?: string[];
}
export interface CompetitionPlan { fixtures: CalendarFixture[]; states: Record<string, CompetitionState> }
export interface PenaltyShootout {
  homeGoals: number; awayGoals: number; winnerId: string;
  kicks: { clubId: string; playerId: string; keeperId: string; scored: boolean }[];
}
export type CalendarResult = DetailedResult & { shootout?: PenaltyShootout };
