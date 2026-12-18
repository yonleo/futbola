// Contratos detailed-1 são versionados à parte; mvp-1 permanece estável.
export type { DetailedMatch, DetailedResult, DetailedCareer, DetailedRound, MatchCommand, DetailedStats, MomentumPoint } from './detailedTypes';
export type Position = 'GK' | 'CB' | 'FB' | 'MF' | 'FW';
export type Mentality = 'defensive' | 'balanced' | 'attacking';
export interface Attributes { passing: number; finishing: number; defending: number; goalkeeping: number; stamina: number }
export interface Player {
  id: string; clubId: string; name: string; position: Position; side: 'L' | 'R' | 'B'; age: number;
  country: string; potential: number; sourceStarter: boolean; traits: string[]; overall: number; attributes: Attributes;
  // Camada individual versionada; atributos históricos permanecem congelados.
  individualAttributes?: import('./attributes').PlayerAttributes;
  // Optional source flags; never infer awards from overall. starStatus is a read projection.
  star?: boolean;
  world_class?: boolean;
  starStatus?: import('./stars').StarLevel;
}
export interface Club {
  id: string; name: string; country: string; state: string; sourceLevel: number; reputation: number;
  stadium: string; capacity: number; crest?: string; players: Player[];
}
export type Confederation = 'CONMEBOL' | 'UEFA' | 'AFC' | 'CAF' | 'CONCACAF' | 'OFC';
export interface Competition {
  id: string; name: string; tier: number; promotionSlots: number; relegationSlots: number; clubIds: string[];
  season: number; selection: string; doubleRound: boolean;
  // Optional calendar-1 metadata; absence preserves the historical league contract.
  format?: 'league' | 'cup' | 'group-knockout' | 'league-phase-knockout';
  groups?: { size: 4; advancePerGroup?: 1 | 2; doubleRound?: boolean };
  leaguePhase?: { matchesPerClub: 8 };
  region?: Confederation;
  generated?: 'continental-1' | 'intercontinental-1' | 'superworld-1';
  continental?: 'primary' | 'secondary';
  prestige?: import('./reputation').CompetitionPrestige;
  tvRights?: 'collective' | 'individual';
  scope?: 'club' | 'national-team';
  pyramidId?: string;
  country?: string;
  schedule?: { dates?: string[]; startDate?: string; intervalDays?: number };
  tieBreakers?: ('points' | 'wins' | 'goalDifference' | 'goalsFor' | 'clubId')[];
  prizeByPosition?: number[];
  cup?: { legs: 1 | 2; finalLegs?: 1 | 2; advancePrize?: number; titlePrize?: number };
}
export interface HumanManager { id: string; name: string; clubId: string }
export interface ModernDataset {
  schemaVersion: 2; namespace: string;
  source: { name: string; version: string; importedAt: string; selectedClubCount: number; selectedPlayerCount: number; sha256?: string; license?: string };
  competitions: Competition[]; clubs: Club[];
  provenance?: ModernDataset['source'][];
}
// Compatibility contract for immutable mvp-1 datasets/saves.
export interface Dataset {
  competitions?: Competition[]; humanManagers?: HumanManager[];
  schemaVersion: 1; source: { name: string; version: string; sha256: string; license: string };
  competition: { id: string; name: string; season: number; selection: string; doubleRound: boolean };
  clubs: Club[];
}
export interface MatchEvent { minute: number; teamId: string; playerId: string; type: 'shot' | 'goal'; quality: number }
export interface MatchStats { shots: number; onTarget: number; xg: number }
export interface MatchResult {
  homeGoals: number; awayGoals: number; homeStats: MatchStats; awayStats: MatchStats; events: MatchEvent[]; seed: number;
}
// Snapshot interno do motor, independente do save da carreira e da interface.
export interface MatchTeamState {
  readonly id: string;
  readonly defense: number; readonly midfield: number; readonly attack: number; readonly keeper: number;
  readonly shooters: ReadonlyArray<{ readonly id: string; readonly finishing: number }>;
  readonly mentality: Mentality;
}
export interface MatchState {
  readonly stateVersion: 1;
  readonly engineVersion: 'mvp-1';
  readonly minute: number; // Minutos já concluídos: 0 a 90.
  readonly rngState: number;
  readonly neutral: boolean;
  readonly home: MatchTeamState;
  readonly away: MatchTeamState;
  // xG permanece sem arredondar até o término, para preservar mvp-1.
  readonly result: MatchResult;
}
export interface Fixture { competitionId?: string; date?: string; stage?: string; id: string; round: number; homeId: string; awayId: string; result: MatchResult | null }
export interface Career {
  competitions?: Competition[]; humanManagers?: HumanManager[];
  schemaVersion: 1; engineVersion: 'mvp-1'; seed: number; source: Dataset['source']; competition: Dataset['competition'];
  managedClubId: string; clubs: Club[]; lineup: string[]; mentality: Mentality; round: number; fixtures: Fixture[];
}
export interface Standing { clubId: string; name: string; played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number; points: number; form: ('V' | 'E' | 'D')[] }
export const POSITIONS: Record<Position, string> = { GK: 'GOL', CB: 'ZAG', FB: 'LAT', MF: 'MEI', FW: 'ATA' };
export const MENTALITIES: Record<Mentality, string> = { defensive: 'Defensiva', balanced: 'Equilibrada', attacking: 'Ofensiva' };
export const SLOTS: Position[] = ['GK', 'FB', 'CB', 'CB', 'FB', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'];
