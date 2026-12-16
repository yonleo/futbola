import type { Career, Club, Player } from './types';
import type { Tactics, FormationSlot } from './tactics';
import type { PlayerActions } from './ratings';

export type SimulationModel = 'attributes-1' | 'events-1' | 'legacy';
export type Zone = 'defensive' | 'midfield' | 'attacking';
export type Phase = 'recovery' | 'progression' | 'creation' | 'finish' | 'restart';
export type Side = 'home' | 'away';
export interface LivePlayer {
  player: Player;
  energy: number;
  status: 'bench' | 'playing' | 'substituted' | 'sentOff';
  slot: number | null;
  enteredAt: number | null;
  leftAt: number | null;
  actions: PlayerActions;
  rating: number;
}
export interface LiveTeam {
  id: string;
  tactics: Tactics;
  lineup: (string | null)[];
  players: Record<string, LivePlayer>;
  substitutions: number;
  ai: boolean;
}
export interface DetailedStats {
  possession: number;
  possessionUnits: number;
  shots: number;
  onTarget: number;
  offTarget: number;
  blockedShots?: number;
  offensiveRecoveries?: number;
  bigChances: number;
  xg: number;
  corners: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  saves: number;
  passesAttempted: number;
  passesCompleted: number;
  passAccuracy: number;
}
export type DetailedEventType = 'goal' | 'shot' | 'yellow' | 'red' | 'substitution' | 'tactics' | 'corner' | 'foul' | 'tackle' | 'interception' | 'error' | 'recovery' | 'progression' | 'pass' | 'turnover' | 'injury';
export interface DetailedEvent {
  id: string;
  minute: number;
  teamId: string;
  type: DetailedEventType;
  playerId?: string;
  otherPlayerId?: string;
  assistId?: string;
  sequenceId?: string;
  zone?: Zone;
  phase?: Phase;
  outcome?: 'goal' | 'save' | 'offTarget' | 'blocked';
  completed?: boolean;
  description?: string;
  attackType?: 'positional' | 'counter' | 'setPiece' | 'rebound';
  delivery?: 'openPlay' | 'header' | 'penalty' | 'directFreeKick' | 'crossFreeKick';
  quality?: number;
  onTarget?: boolean;
  tactics?: Tactics;
  reason?: 'secondYellow' | 'directRed' | 'decision';
}
export interface MomentumPoint { minute: number; value: number; eventIds: string[] }
export interface DetailedResult {
  simulationModel?: SimulationModel;
  context?: { competitionId?: string; homeStrength: number; awayStrength: number };
  homeGoals: number;
  awayGoals: number;
  homeStats: DetailedStats;
  awayStats: DetailedStats;
  events: DetailedEvent[];
  seed: number;
  momentumByMinute: MomentumPoint[];
  ratings: Record<string, number>;
  mvp: { playerId: string; rating: number } | null;
}
export interface DetailedMatch {
  simulationModel?: SimulationModel;
  possession?: { side: Side; zone: Zone; transition: boolean; restart?: 'corner' | 'rebound' | 'freeKick' | 'penalty' | 'kickoff' | 'goalKick' | 'keeperHold' };
  sequenceCount?: number;
  stateVersion: 2;
  engineVersion: 'detailed-1';
  minute: number;
  endMinute: number; // 90 + acréscimos determinados no início, entre 3 e 7.
  rngState: number;
  neutral: boolean;
  status: 'playing' | 'paused' | 'finished';
  home: LiveTeam;
  away: LiveTeam;
  result: DetailedResult;
  decisions: { minute: number; side: Side; command: MatchCommand }[];
}
export type MatchCommand = { type: 'tactics'; tactics: Tactics } |
  { type: 'substitute'; outgoingId: string; incomingId: string };
export interface MatchOptions {
  simulationModel?: SimulationModel;
  competitionId?: string;
  seed: number;
  homeLineup?: string[];
  awayLineup?: string[];
  homeTactics?: Tactics;
  awayTactics?: Tactics;
  homeAI?: boolean;
  awayAI?: boolean;
  neutral?: boolean;
  initialEnergy?: Record<string, number>;
}
export interface PitchPlayer extends FormationSlot { id: string; energy: number; rating: number }
export interface PlayerCareerRecord {
  energy: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  suspendedGames: number;
  yellowCycle: number;
}
// Migração explícita: origin preserva integralmente o estado mvp-1 no ponto da migração.
// Resultados novos não são convertidos em gols/chutes fictícios do formato antigo.
export interface DetailedCareer {
  simulationModel?: SimulationModel;
  attributeDevelopment?: {
    model: 'attributes-1';
    players: Record<string, { attributes: import('./attributes').PlayerAttributes; lastDelta: Partial<import('./attributes').PlayerAttributes>; overallDelta: number }>;
    focus: import('./development').TrainingFocus;
  };
  schemaVersion: 2 | 3;
  management?: import('./management').Management;
  engineVersion: 'detailed-1';
  origin: Career;
  round: number;
  results: Record<string, DetailedResult>;
  players: Record<string, PlayerCareerRecord>;
  tactics: Tactics;
  lineup?: string[];
  restedRound?: number;
}
export interface DetailedRound {
  stateVersion: 2;
  engineVersion: 'detailed-1';
  round: number;
  minute: number;
  status: 'playing' | 'paused' | 'finished';
  managedClubId: string;
  careerFingerprint: string;
  matches: { fixtureId: string; state: DetailedMatch }[];
}
export interface RoundDecision { fixtureId: string; command: MatchCommand }
export type MatchInput = { home: Club; away: Club; options: MatchOptions };
