import { z } from 'zod';
import type { ModernDataset } from './types';
import { isValidDate } from './dates';
import { buildCompetitionPlan } from './competitions';

// Pure contracts: no fetch, filesystem, clocks, career creation or mutation of inputs.
export const DATA_LIMITS = {
  packages: 32, manifestBytes: 64 * 1024, packageBytes: 16 * 1024 * 1024,
  totalBytes: 32 * 1024 * 1024, clubs: 512, playersPerClub: 100,
  players: 20_000, competitions: 32,
} as const;
const reserved = new Set(['__proto__', 'prototype', 'constructor', 'merged']);
const segment = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine(value => !reserved.has(value), 'Identificador reservado.');
export const namespaceSchema = segment;
const id = z.string().max(100).refine(value => {
  const parts = value.split(':');
  return parts.length >= 2 && parts.length <= 3 && parts.every(part => segment.safeParse(part).success);
}, 'ID deve usar namespace e segmentos seguros separados por dois-pontos.');
const text = z.string().trim().min(1).max(200);
const rating = z.number().int().min(1).max(100);
const attributesSchema = z.object({ passing: rating, finishing: rating, defending: rating, goalkeeping: rating, stamina: rating }).strict();
const playerSchema = z.object({
  id, clubId: id, name: text, position: z.enum(['GK', 'CB', 'FB', 'MF', 'FW']),
  side: z.enum(['L', 'R', 'B']), age: z.number().int().min(16).max(45),
  country: z.string().regex(/^[A-Z]{3}$/), potential: z.number().int().min(1).max(10),
  sourceStarter: z.boolean(), traits: z.array(z.string().min(1).max(80)).max(8),
  overall: rating, attributes: attributesSchema,
}).strict();
const clubSchema = z.object({
  id, name: text, country: z.string().regex(/^[A-Z]{3}$/), state: z.string().max(8),
  sourceLevel: z.number().int().min(1).max(30), reputation: z.number().min(0).max(10),
  stadium: text, capacity: z.number().int().min(0).max(300_000),
  // Data-only PNG; never external URLs, SVG, HTML or script payloads.
  crest: z.string().max(150_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
  players: z.array(playerSchema).min(11).max(DATA_LIMITS.playersPerClub),
}).strict();
const competitionSchema = z.object({
  id, name: z.string().trim().min(1).max(100), season: z.number().int().min(1900).max(3000), selection: z.string().max(500),
  doubleRound: z.boolean(), tier: z.number().int().min(1).max(100),
  promotionSlots: z.number().int().min(0), relegationSlots: z.number().int().min(0),
  clubIds: z.array(id).min(2).max(32),
  format: z.enum(['league', 'cup', 'group-knockout']).optional(),
  scope: z.enum(['club', 'national-team']).optional(),
  pyramidId: z.string().min(1).max(100).optional(),
  country: z.string().regex(/^[A-Z]{3}$/).optional(),
  schedule: z.object({
    dates: z.array(z.string().refine(isValidDate, 'Data inválida.')).min(1).max(128).optional(),
    startDate: z.string().refine(isValidDate, 'Data inválida.').optional(),
    intervalDays: z.number().int().min(1).max(366).optional(),
  }).strict().refine(value => !value.dates || (value.startDate === undefined && value.intervalDays === undefined), 'Use datas explícitas ou início/intervalo.').optional(),
  tieBreakers: z.array(z.enum(['points', 'wins', 'goalDifference', 'goalsFor', 'clubId'])).min(1).max(5)
    .refine(value => new Set(value).size === value.length, 'Critério repetido.').optional(),
  prizeByPosition: z.array(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).max(32).optional(),
  cup: z.object({ legs: z.union([z.literal(1), z.literal(2)]), finalLegs: z.union([z.literal(1), z.literal(2)]).optional(),
    advancePrize: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(), titlePrize: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  }).strict().optional(),
}).strict();
const sourceSchema = z.object({
  name: z.string().trim().min(1).max(100), version: z.string().trim().min(1).max(40), importedAt: z.iso.datetime(),
  selectedClubCount: z.number().int().min(1).max(DATA_LIMITS.clubs),
  selectedPlayerCount: z.number().int().min(1).max(DATA_LIMITS.players),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(), license: text.optional(),
}).strict();
export const dataPackageSchema = z.object({
  schemaVersion: z.literal(2), namespace: namespaceSchema, source: sourceSchema,
  competitions: z.array(competitionSchema).min(1).max(DATA_LIMITS.competitions),
  clubs: z.array(clubSchema).min(2).max(DATA_LIMITS.clubs),
}).strict().superRefine((data, ctx) => {
  const add = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  const seen = new Set<string>();
  const register = (value: string, path: (string | number)[], parent?: string) => {
    if (seen.has(value)) add(path, `ID duplicado: ${value}.`);
    seen.add(value);
    const parts = value.split(':');
    if (parts[0] !== data.namespace || parts.length !== (parent ? 3 : 2) || (parent && !value.startsWith(`${parent}:`))) {
      add(path, 'ID fora do namespace ou do clube de origem.');
    }
  };
  let playerCount = 0;
  const clubs = new Set(data.clubs.map(club => club.id));
  data.clubs.forEach((club, c) => {
    register(club.id, ['clubs', c, 'id']);
    playerCount += club.players.length;
    if (!club.players.some(player => player.position === 'GK') || club.players.filter(player => player.position !== 'GK').length < 10) {
      add(['clubs', c, 'players'], 'Elenco exige ao menos um goleiro e dez jogadores de linha.');
    }
    club.players.forEach((player, p) => {
      register(player.id, ['clubs', c, 'players', p, 'id'], club.id);
      if (player.clubId !== club.id) add(['clubs', c, 'players', p, 'clubId'], 'Jogador vinculado a outro clube.');
    });
  });
  if (playerCount > DATA_LIMITS.players) add(['clubs'], 'Limite de jogadores excedido.');
  if (data.source.selectedClubCount !== data.clubs.length || data.source.selectedPlayerCount !== playerCount) add(['source'], 'Contagens da fonte não correspondem ao pacote.');
  const memberships = new Set<string>();
  const membershipCompetitions = new Map<string, typeof data.competitions>();
  data.competitions.forEach((competition, c) => {
    register(competition.id, ['competitions', c, 'id']);
    const ids = new Set(competition.clubIds);
    const longestIds = [...ids].map(value => value.length).sort((a, b) => b - a).slice(0, 2);
    if (competition.id.length + 6 + longestIds.reduce((sum, length) => sum + length, 0) > 200) {
      add(['competitions', c, 'clubIds'], 'IDs muito longos para o calendário persistível; encurte namespace e IDs de clubes/competição.');
    }
    if (ids.size !== competition.clubIds.length) add(['competitions', c, 'clubIds'], 'Clube repetido na competição.');
    competition.clubIds.forEach((clubId, i) => {
      if (!clubs.has(clubId)) add(['competitions', c, 'clubIds', i], 'Clube da competição não encontrado neste pacote.');
      const previous = membershipCompetitions.get(clubId) ?? [];
      if (previous.length && (!competition.format || previous.some(item => !item.format) || (competition.format === 'league' && previous.some(item => item.format === 'league')))) add(['competitions', c, 'clubIds', i], 'Clube em mais de uma competição ativa exige formatos explícitos e ligas disjuntas.');
      membershipCompetitions.set(clubId, [...previous, competition]);
      memberships.add(clubId);
    });
    if (competition.promotionSlots + competition.relegationSlots > ids.size) add(['competitions', c], 'Faixas de acesso/rebaixamento excedem o número de clubes.');
    if (competition.format === 'cup' && (!competition.cup || competition.promotionSlots || competition.relegationSlots)) add(['competitions', c], 'Copa exige regulamento e não possui acesso/rebaixamento.');
    if (competition.format !== 'cup' && competition.cup) add(['competitions', c, 'cup'], 'Regulamento de copa exige formato cup.');
    if (competition.prizeByPosition && competition.prizeByPosition.length > ids.size) add(['competitions', c, 'prizeByPosition'], 'Premiações excedem os participantes.');
  });
  if ([...clubs].some(clubId => !memberships.has(clubId))) add(['competitions'], 'Todo clube deve participar de uma competição.');
  // Old packages keep their exact shape and historical disjoint validation. Future
  // formats remain data contracts only; the playable API rejects them explicitly.
  const playable = data.competitions.filter(c => (c.format || c.schedule || c.tieBreakers || c.prizeByPosition) && c.format !== 'group-knockout' && (c.scope ?? 'club') === 'club');
  for (const year of new Set(playable.map(c => c.season))) {
    try { buildCompetitionPlan(playable.filter(c => c.season === year), year, `${year}-01-01`, `${year}-12-31`, 0); }
    catch (error) { add(['competitions'], error instanceof Error ? error.message : 'Calendário inválido.'); }
  }
});
// URL paths are intentionally unencoded and relative to public/dados, not to the app root.
export const packagePathSchema = z.string().max(240).regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.json$/)
  .refine(value => value !== 'manifest.json', 'Manifesto não pode apontar para si mesmo.');
export const packageManifestSchema = z.object({
  version: z.literal(1), packages: z.array(z.object({ id: segment, namespace: namespaceSchema, path: packagePathSchema, name: text }).strict()).min(1).max(DATA_LIMITS.packages),
}).strict().superRefine((manifest, ctx) => {
  for (const key of ['id', 'namespace', 'path'] as const) {
    const seen = new Set<string>();
    manifest.packages.forEach((entry, i) => {
      if (seen.has(entry[key])) ctx.addIssue({ code: 'custom', path: ['packages', i, key], message: `Entrada ${key} duplicada no manifesto.` });
      seen.add(entry[key]);
    });
  }
});
export type PackageManifest = z.infer<typeof packageManifestSchema>;
export type DataErrorCode = 'manifest' | 'package' | 'network' | 'size' | 'json' | 'collision' | 'aborted';
export class DataPackageError extends Error {
  readonly name = 'DataPackageError';
  constructor(public readonly code: DataErrorCode, message: string, public readonly packageId?: string, public readonly path?: string) { super(message); }
}
function issueSummary(error: z.ZodError): string {
  return error.issues.slice(0, 3).map(issue => `${issue.path.join('.') || 'raiz'}: ${issue.message}`).join('; ');
}
export function validatePackageManifest(value: unknown): PackageManifest {
  const result = packageManifestSchema.safeParse(value);
  if (!result.success) throw new DataPackageError('manifest', `Manifesto de dados inválido. ${issueSummary(result.error)}`);
  return result.data;
}
export function validateDataPackage(value: unknown, packageId?: string): ModernDataset {
  const result = dataPackageSchema.safeParse(value);
  if (!result.success) throw new DataPackageError('package', `Pacote ${packageId || 'local'} inválido. ${issueSummary(result.error)}`, packageId);
  return result.data;
}
export function mergeDataPackages(packages: readonly ModernDataset[]): ModernDataset {
  if (!packages.length) throw new DataPackageError('manifest', 'Nenhum pacote local disponível. Gere o manifesto de dados.');
  if (packages.length > DATA_LIMITS.packages) throw new DataPackageError('size', 'Há pacotes demais para carregar.');
  const seen = new Set<string>();
  const namespaces = new Set<string>();
  let playerCount = 0;
  for (const input of packages) {
    const pack = validateDataPackage(input);
    if (namespaces.has(pack.namespace)) throw new DataPackageError('collision', `Namespace repetido: ${pack.namespace}. Use um namespace próprio para cada origem.`);
    namespaces.add(pack.namespace);
    for (const entity of [...pack.competitions, ...pack.clubs, ...pack.clubs.flatMap(club => club.players)]) {
      if (seen.has(entity.id)) throw new DataPackageError('collision', `ID duplicado entre pacotes: ${entity.id}. Nenhum dado foi carregado.`);
      seen.add(entity.id);
    }
    playerCount += pack.source.selectedPlayerCount;
  }
  const clubs = packages.flatMap(pack => pack.clubs);
  const competitions = packages.flatMap(pack => pack.competitions);
  if (clubs.length > DATA_LIMITS.clubs || playerCount > DATA_LIMITS.players || competitions.length > DATA_LIMITS.competitions) throw new DataPackageError('size', 'O conjunto de pacotes excede o limite de clubes, jogadores ou competições.');
  if (packages.length === 1) return validateDataPackage(packages[0]);
  return {
    schemaVersion: 2, namespace: 'merged',
    source: { name: 'Pacotes locais', version: '1', importedAt: packages.map(pack => pack.source.importedAt).sort().at(-1)!, selectedClubCount: clubs.length, selectedPlayerCount: playerCount },
    provenance: packages.map(pack => ({ ...pack.source })), competitions: structuredClone(competitions), clubs: structuredClone(clubs),
  };
}
