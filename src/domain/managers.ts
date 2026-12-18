import { GRID_FORMATIONS } from './formations';
import { ATTRIBUTE_NAMES, type PlayerAttributes } from './attributes';
import { clamp, hash, random } from './random';
import type { PlayStyle, TacticalMentality } from './tactics';
import type { Player } from './types';

export interface ManagerProfile {
  id: string;
  name: string;
  age: number;
  nationality: string;
  reputation: number;
  preferredFormation: string;
  preferredStyle: PlayStyle;
  preferredMentality: TacticalMentality;
  tacticalSkill: number;
  contractEndSeason: number;
  salaryMonthly: number;
}

const FORMATIONS = Object.keys(GRID_FORMATIONS);
const STYLES: readonly PlayStyle[] = ['possession', 'tikiTaka', 'counter', 'buildUp', 'longBall', 'highPress', 'lowBlock'];
const MENTALITIES: readonly TacticalMentality[] = ['ultraDefensive', 'defensive', 'balanced', 'attacking', 'ultraAttacking'];
// Synthetic syllables, not a database of real coaches or national stereotypes.
const GIVEN_STARTS = ['Al', 'Bel', 'Dar', 'El', 'Far', 'Ivo', 'Kel', 'Lor'];
const GIVEN_ENDS = ['dan', 'en', 'ian', 'or', 'van', 'iel', 'un', 'ar'];
const FAMILY_STARTS = ['Vel', 'Tal', 'Mer', 'Sol', 'Nor', 'Cal', 'Dor', 'Val'];
const FAMILY_ENDS = ['lor', 'ven', 'dar', 'rin', 'ton', 'mar', 'sen', 'del'];

function validateIdentity(seed: number, id: string, country: string, season: number): void {
  if (!Number.isSafeInteger(seed)) throw new RangeError('Semente do treinador inválida.');
  if (!id.trim() || !country.trim()) throw new RangeError('Identidade ou país do treinador inválido.');
  if (!Number.isSafeInteger(season) || season < 1 || season > Number.MAX_SAFE_INTEGER - 3) {
    throw new RangeError('Temporada do treinador inválida.');
  }
}

function identity(seed: number, id: string) {
  const rng = random(hash(`manager-profile-1:${seed}:${id}`));
  const pick = <T>(values: readonly T[]): T => values[Math.floor(rng() * values.length)];
  const name = `${pick(GIVEN_STARTS)}${pick(GIVEN_ENDS)} ${pick(FAMILY_STARTS)}${pick(FAMILY_ENDS)}`;
  return { name, age: 35 + Math.floor(rng() * 31), rng, pick };
}

/** Provisional contextual salaries; returned terms do not track later club reputation. */
export function generateManagerProfile(
  seed: number,
  id: string,
  club: { country: string; reputation: number },
  season: number,
): ManagerProfile {
  validateIdentity(seed, id, club.country, season);
  if (!Number.isFinite(club.reputation) || club.reputation < 0 || club.reputation > 100) {
    throw new RangeError('Reputação do clube deve estar entre 0 e 100.');
  }
  const { name, age, rng, pick } = identity(seed, id);
  const reputation = clamp(Math.round(club.reputation + (rng() - 0.5) * 24), 0, 100);
  const tacticalSkill = clamp(Math.round(35 + reputation * 0.5 + (rng() - 0.5) * 24), 1, 99);
  return {
    id, name, age, nationality: club.country, reputation,
    preferredFormation: pick(FORMATIONS),
    preferredStyle: pick(STYLES),
    preferredMentality: pick(MENTALITIES),
    tacticalSkill,
    contractEndSeason: season + 1 + Math.floor(rng() * 3),
    salaryMonthly: Math.round((2000 + club.reputation ** 2 * 60) * (0.8 + rng() * 0.4)),
  };
}

/** Entry-neutral human coach. Salary zero is unassigned, to be frozen by the hiring flow. */
export function neutralHumanProfile(seed: number, id: string, name: string, country: string, season: number): ManagerProfile {
  validateIdentity(seed, id, country, season);
  if (!name.trim()) throw new RangeError('Nome do treinador inválido.');
  return {
    id, name, age: identity(seed, id).age, nationality: country,
    reputation: 20, preferredFormation: '4-3-3', preferredStyle: 'buildUp',
    preferredMentality: 'balanced', tacticalSkill: 50,
    contractEndSeason: season + 1, salaryMonthly: 0,
  };
}

// Each row totals 100. All 18 attributes are explicit; set pieces and shot stopping
// are not style specialties. These are affinity weights, not match-engine bonuses.
const STYLE_WEIGHTS: Readonly<Record<PlayStyle, Readonly<PlayerAttributes>>> = {
  highPress: {
    finalizacao: 2, passe: 3, armacao: 1, visaoDeJogo: 4, drible: 1, velocidade: 7,
    desarme: 20, marcacao: 20, forca: 4, folego: 20, explosao: 16, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 1, cruzamento: 0, cabeceio: 1,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  possession: {
    finalizacao: 2, passe: 27, armacao: 20, visaoDeJogo: 24, drible: 7, velocidade: 1,
    desarme: 1, marcacao: 1, forca: 1, folego: 3, explosao: 1, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 10, cruzamento: 1, cabeceio: 1,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  tikiTaka: {
    finalizacao: 2, passe: 29, armacao: 22, visaoDeJogo: 23, drible: 8, velocidade: 1,
    desarme: 1, marcacao: 1, forca: 0, folego: 2, explosao: 1, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 10, cruzamento: 0, cabeceio: 0,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  counter: {
    finalizacao: 8, passe: 5, armacao: 2, visaoDeJogo: 5, drible: 4, velocidade: 26,
    desarme: 2, marcacao: 1, forca: 13, folego: 3, explosao: 23, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 1, cruzamento: 1, cabeceio: 6,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  longBall: {
    finalizacao: 5, passe: 9, armacao: 1, visaoDeJogo: 5, drible: 1, velocidade: 14,
    desarme: 2, marcacao: 2, forca: 22, folego: 3, explosao: 12, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 3, cruzamento: 3, cabeceio: 18,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  buildUp: {
    finalizacao: 3, passe: 24, armacao: 13, visaoDeJogo: 22, drible: 4, velocidade: 2,
    desarme: 5, marcacao: 5, forca: 3, folego: 4, explosao: 2, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 10, cruzamento: 1, cabeceio: 2,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  lowBlock: {
    finalizacao: 1, passe: 3, armacao: 1, visaoDeJogo: 14, drible: 0, velocidade: 2,
    desarme: 23, marcacao: 25, forca: 12, folego: 5, explosao: 2, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: 1, cruzamento: 0, cabeceio: 11,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
};

/** Only existing individual attributes count; absent profiles are neutral (50).
 * Do not generate fallback attributes here: that generator incorporates age.
 */
export function styleAffinity(player: Player, style: PlayStyle): number {
  const attributes = player.individualAttributes;
  if (!attributes) return 50;
  const weights = STYLE_WEIGHTS[style];
  const total = ATTRIBUTE_NAMES.reduce((sum, name) => {
    const value = attributes[name];
    if (!Number.isFinite(value)) throw new RangeError(`Atributo inválido: ${name}`);
    return sum + clamp(value, 0, 99) * weights[name];
  }, 0);
  return clamp(Math.round(total / 100), 0, 99);
}

/** Deliberately separate from legacy Tactics: future grid formations remain strings. */
export function profileTactics(profile: ManagerProfile): { mentality: TacticalMentality; style: PlayStyle; formation: string } {
  return { mentality: profile.preferredMentality, style: profile.preferredStyle, formation: profile.preferredFormation };
}
