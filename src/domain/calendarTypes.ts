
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

export interface CalendarHumanManager { id: string; name: string; clubId: string | null }
export function employedManagers(c: Pick<CalendarCareer,'humanManagers'>): HumanManager[] {
  return c.humanManagers.flatMap(m => m.clubId === null ? [] : [{...m,clubId:m.clubId}]);
}
export interface CalendarOrigin {
  clubs: Club[];
  source: Dataset['source'] | ModernDataset['source'];
  competitions: Competition[];
  seed: number;
  humanManagers: HumanManager[];
  options: Required<CalendarOptions>;
  rulesVersion?: 'living-club-1' | 'market-contracts-1' | 'manager-career-1' | 'staff-injuries-1' | 'global-competitions-1' | 'ux-stadium-setpieces-1';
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

export type CalendarTransition = ({ type:'setPieceTakers'; actor:CalendarActor; takers:import('./detailedTypes').SetPieceTakers } | { type:'startStadiumExpansion'; actor:CalendarActor; size:import('./calendarEconomy').StadiumExpansionSize } |{type:'staffHire'|'staffRenew';actor:CalendarActor;staffId:string;terms:import('./staff').StaffTerms} | {type:'staffDismiss';actor:CalendarActor;staffId:string} | {type:'sacrifice';actor:CalendarActor;playerId:string;fixtureId:string;enabled:boolean} | {type:'assistantSuggestion';actor:CalendarActor;suggestionId:string} | {type:'managerResign';managerId:string} | {type:'managerApply';managerId:string;vacancyId:string} | {type:'managerOffer';managerId:string;offerId:string;accept:boolean} | {type:'managerAck';managerId:string;noticeId:string} | {
  type: 'marketOffer'; actor: CalendarActor; playerId: string; kind: import('./contracts').DealKind; terms: import('./contracts').MarketTerms;
} | {
  type: 'marketRespond'; actor: CalendarActor; negotiationId: string; response: 'accept'|'reject'|'counter'; terms?: import('./contracts').MarketTerms;
} | {
  type: 'marketListing'; actor: CalendarActor; playerId: string; listing: 'sale'|'loan'|null;
} | {
  type: 'marketOption'; actor: CalendarActor; playerId: string;
} | {
  type: 'commercial'; actor: CalendarActor; kind: import('./commercial').CommercialKind; profile: import('./commercial').CommercialProfile;
} | {
  type: 'ticketPrice'; actor: CalendarActor; price: number;
} | {
  type: 'membership'; actor: CalendarActor; plan: import('./commercial').MembershipPlan;
} | {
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
}) & { marketDeals?: import('./contracts').SignedMarketDeal[] };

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
  living?: import('./commercial').LivingClubState;
  market?: import('./contracts').MarketState;
  professional?: import('./managerCareer').ProfessionalState;
  staff?: import('./staff').StaffState;
  medical?: import('./injuries').MedicalState;
  international?: import('./nationalTeams').NationalTeamsState;
  stadiumProjects?: import('./calendarEconomy').StadiumProject[];
  global?: { model: 'global-competitions-1'; competitions: Competition[]; postponements: { id: string; fixtureId: string; from: string; to: string; reason: string; clubIds: string[] }[] };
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
  humanManagers: CalendarHumanManager[];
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

export interface CalendarMedicalPause { fixtureId: string; playerId: string; clubId: string; managerId: string; minute: number; canSubstitute: boolean }
export interface CalendarMatchday extends DetailedRound {
  date: string;
  medicalPause?: CalendarMedicalPause;
  acknowledgedMedical?: string[];
}

export interface CalendarPauseReason {
  type: 'matchday' | 'decision' | 'finished';
  date: string;
  label: string;
  eventId?: string;
  managerId?: string;
  decisionKind?: 'notice'|'employment'|'market';
}
