
import type { Club, Competition, Dataset, HumanManager, ModernDataset } from './types';
import type { DetailedCareer, DetailedRound, ManagerState, MatchCommand, PlayerCareerRecord } from './detailedTypes';
import type { CalendarFixture, CalendarResult, CompetitionState } from './competitionTypes';
import type { CalendarEconomy } from './calendarEconomy';

export interface CalendarEvent {
  id: string;
  date: string;
  type: 'matchday' | 'preseason' | 'transfer-window' | 'payroll' | 'decision';
  label: string;
  requiresDecision: boolean;
  fixtureIds?: string[];
}

export interface CalendarOptions {
  seasonYear?: number;
  seasonStartDate?: string;
  seasonEndDate?: string;
  preseasonEndDate?: string;
  transferWindows?: {
    start: string;
    end: string;
  }[];
  events?: {
    id: string;
    date: string;
    label: string;
    requiresDecision: boolean;
  }[];
}

export interface CalendarOrigin {
  clubs: Club[];
  source: Dataset['source'] | ModernDataset['source'];
  competitions: Competition[];
  seed: number;
  humanManagers: HumanManager[];
  options: Required<CalendarOptions>;
}

export interface CalendarTransfer {
  id: string;
  date: string;
  sequence: number;
  managerId: string;
  playerId: string;
  from: string;
  to: string;
  amount: number;
}

export type CalendarTransition = {
  type: 'addManager';
  manager: HumanManager;
} | {
  type: 'advanceDay';
} | {
  type: 'matchday';
  decisions: {
    fixtureId: string;
    minute: number;
    command: MatchCommand;
    managerId: string;
    clubId: string;
  }[];
} | {
  type: 'lineup';
  actor: CalendarActor;
  lineup: string[];
} | {
  type: 'tactics';
  actor: CalendarActor;
  tactics: ManagerState['tactics'];
} | {
  type: 'focus';
  actor: CalendarActor;
  focus: ManagerState['trainingFocus'];
} | {
  type: 'transfer';
  actor: CalendarActor;
  playerId: string;
  amount: number;
} | {
  type: 'capacity';
  actor: CalendarActor;
  capacity: number;
} | {
  type: 'nextSeason';
} | {
  type: 'promoteYouth' | 'releaseYouth';
  actor: CalendarActor;
  playerId: string;
} | {
  type: 'ack';
  actor: CalendarActor;
  eventId: string;
};

export interface CalendarActor {
  managerId: string;
  clubId: string;
}

export interface CalendarCareer {
  schemaVersion: 4;
  architectureVersion: 'calendar-1';
  engineVersion: 'detailed-1';
  simulationModel: 'attributes-1';
  origin: CalendarOrigin;
  seasonState?: import('./seasonTypes').SeasonState;
  seasonYear: number;
  currentDate: string;
  seasonStartDate: string;
  seasonEndDate: string;
  fixtures: CalendarFixture[];
  competitionStates: CompetitionState[];
  results: Record<string, CalendarResult>;
  players: Record<string, PlayerCareerRecord>;
  disciplineByCompetition: Record<string, Record<string, {
    suspendedGames: number;
    yellowCycle: number;
  }>>;
  humanManagers: HumanManager[];
  managerStates: Record<string, ManagerState>;
  attributeDevelopment: NonNullable<DetailedCareer['attributeDevelopment']>;
  management: {
    economy: CalendarEconomy;
    watchlist: string[];
    transfers: CalendarTransfer[];
    ratingTotals: Record<string, {
      sum: number;
      appearances: number;
    }>;
  };
  acknowledgedEvents: string[];
  transitions: CalendarTransition[];
}

export interface CalendarMatchday extends DetailedRound {
  date: string;
}

export interface CalendarPauseReason {
  type: 'matchday' | 'decision' | 'finished';
  date: string;
  label: string;
  eventId?: string;
}
