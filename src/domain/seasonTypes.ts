import type { Club, Competition, Player, Standing } from './types';
import type { CalendarOptions } from './calendarTypes';
import type { CalendarFixture, PenaltyShootout } from './competitionTypes';

export interface AnnualPlayerRecord {
  seasonYear: number;
  playerId: string;
  clubId: string;
  name: string;
  appearances: number;
  goals: number;
  assists: number;
  averageRating: number;
}
export interface SeasonHistoryEntry {
  year: number;
  competitions: {
    competitionId: string;
    name: string;
    format: NonNullable<Competition['format']>;
    championId: string;
    runnerUpId?: string;
    table?: Standing[];
  }[];
  // No minute events or momentum: scores and penalties remain available forever.
  matches: (CalendarFixture & {
    homeGoals: number;
    awayGoals: number;
    shootout?: Pick<PenaltyShootout, 'homeGoals' | 'awayGoals' | 'winnerId'>;
  })[];
  annualPlayers: AnnualPlayerRecord[];
  leaders: {
    goals: AnnualPlayerRecord[];
    assists: AnnualPlayerRecord[];
    averageRating: AnnualPlayerRecord[];
  };
}
export interface SeasonState {
  model: 'season-transition-1';
  baseClubs: Club[];
  competitions: Competition[];
  options: Required<CalendarOptions>;
  history: SeasonHistoryEntry[];
  retired: { year: number; clubId: string; player: Player }[];
  youth: { year: number; clubId: string; player: Player; status: 'pending' | 'promoted' | 'released' | 'emergency' | 'ai' }[];
  // Frozen financial records: aging/development never rewrites signed base prices.
  financialPlayers: Record<string, Player>;
}
