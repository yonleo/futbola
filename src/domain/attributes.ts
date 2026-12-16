import type { Player } from './types';
import { clamp, hash, random } from './random';

/** Modelo gerado, não avaliações oficiais nem atributos fornecidos pela fonte. */
export const ATTRIBUTE_MODEL_VERSION = 'attributes-1' as const;
export const ATTRIBUTE_NAMES = [
  'finalizacao', 'passe', 'armacao', 'visaoDeJogo', 'drible', 'velocidade',
  'desarme', 'marcacao', 'forca', 'folego', 'explosao', 'reflexo',
  'defesaDePenalti', 'saidaDeBola', 'cruzamento', 'cabeceio',
  'cobrancaDePenalti', 'cobrancaDeFalta',
] as const;
export type AttributeName = typeof ATTRIBUTE_NAMES[number];
export type PlayerAttributes = Record<AttributeName, number>;
export const ATTRIBUTE_LABELS: Readonly<Record<AttributeName, string>> = {
  finalizacao: 'Finalização', passe: 'Passe', armacao: 'Armação', visaoDeJogo: 'Visão de jogo',
  drible: 'Drible', velocidade: 'Velocidade', desarme: 'Desarme', marcacao: 'Marcação',
  forca: 'Força', folego: 'Fôlego', explosao: 'Explosão', reflexo: 'Reflexo',
  defesaDePenalti: 'Defesa de pênalti', saidaDeBola: 'Saída de bola', cruzamento: 'Cruzamento',
  cabeceio: 'Cabeceio', cobrancaDePenalti: 'Cobrança de pênalti', cobrancaDeFalta: 'Cobrança de falta',
};
export type AttributePosition = 'GK' | 'CB' | 'FB' | 'DM' | 'MF' | 'WG' | 'FW';
export type PositionAlias = 'GOL' | 'ZAG' | 'LAT' | 'VOL' | 'MEI' | 'PON' | 'EXT' | 'ATA';
export const POSITION_ALIASES: Readonly<Record<PositionAlias, AttributePosition>> = {
  GOL: 'GK', ZAG: 'CB', LAT: 'FB', VOL: 'DM', MEI: 'MF', PON: 'WG', EXT: 'WG', ATA: 'FW',
};
/** Pesos explícitos: cada linha soma 1. Não há multiplicador por posição natural. */
export const POSITION_WEIGHTS: Readonly<Record<AttributePosition, Readonly<PlayerAttributes>>> = {
  GK: {
    finalizacao: 0, passe: .04, armacao: .01, visaoDeJogo: .08, drible: 0, velocidade: .02,
    desarme: .01, marcacao: .04, forca: .07, folego: .03, explosao: .10, reflexo: .28,
    defesaDePenalti: .15, saidaDeBola: .15, cruzamento: 0, cabeceio: .02,
    cobrancaDePenalti: 0, cobrancaDeFalta: 0,
  },
  CB: {
    finalizacao: .01, passe: .06, armacao: .02, visaoDeJogo: .07, drible: .01, velocidade: .06,
    desarme: .20, marcacao: .20, forca: .12, folego: .06, explosao: .04, reflexo: .01,
    defesaDePenalti: 0, saidaDeBola: .02, cruzamento: .01, cabeceio: .10,
    cobrancaDePenalti: 0, cobrancaDeFalta: .01,
  },
  FB: {
    finalizacao: .02, passe: .10, armacao: .03, visaoDeJogo: .06, drible: .06, velocidade: .14,
    desarme: .12, marcacao: .10, forca: .04, folego: .13, explosao: .07, reflexo: .01,
    defesaDePenalti: 0, saidaDeBola: .02, cruzamento: .08, cabeceio: .01,
    cobrancaDePenalti: 0, cobrancaDeFalta: .01,
  },
  DM: {
    finalizacao: .02, passe: .15, armacao: .07, visaoDeJogo: .10, drible: .03, velocidade: .04,
    desarme: .18, marcacao: .14, forca: .08, folego: .09, explosao: .03, reflexo: .01,
    defesaDePenalti: 0, saidaDeBola: .02, cruzamento: .01, cabeceio: .02,
    cobrancaDePenalti: 0, cobrancaDeFalta: .01,
  },
  MF: {
    finalizacao: .07, passe: .19, armacao: .16, visaoDeJogo: .15, drible: .10, velocidade: .05,
    desarme: .03, marcacao: .02, forca: .02, folego: .06, explosao: .04, reflexo: .01,
    defesaDePenalti: 0, saidaDeBola: .02, cruzamento: .03, cabeceio: .01,
    cobrancaDePenalti: .01, cobrancaDeFalta: .03,
  },
  WG: {
    finalizacao: .12, passe: .08, armacao: .06, visaoDeJogo: .07, drible: .19, velocidade: .18,
    desarme: .01, marcacao: .01, forca: .02, folego: .06, explosao: .10, reflexo: .01,
    defesaDePenalti: 0, saidaDeBola: .01, cruzamento: .05, cabeceio: .01,
    cobrancaDePenalti: .01, cobrancaDeFalta: .01,
  },
  FW: {
    finalizacao: .30, passe: .04, armacao: .02, visaoDeJogo: .07, drible: .10, velocidade: .10,
    desarme: .01, marcacao: .01, forca: .07, folego: .04, explosao: .08, reflexo: 0,
    defesaDePenalti: 0, saidaDeBola: .01, cruzamento: .01, cabeceio: .10,
    cobrancaDePenalti: .03, cobrancaDeFalta: .01,
  },
};

export function normalizeAttributePosition(position: AttributePosition | PositionAlias | string): AttributePosition {
  const key = position.trim().toUpperCase();
  if (Object.hasOwn(POSITION_WEIGHTS, key)) return key as AttributePosition;
  if (Object.hasOwn(POSITION_ALIASES, key)) return POSITION_ALIASES[key as PositionAlias];
  throw new RangeError(`Posição de atributos desconhecida: ${position}`);
}
function weightedOverall(attrs: PlayerAttributes, position: AttributePosition): number {
  return ATTRIBUTE_NAMES.reduce((sum, name) => sum + attrs[name] * POSITION_WEIGHTS[position][name], 0);
}
export function calculateOverall(attrs: PlayerAttributes, position: AttributePosition | PositionAlias | string): number {
  return clamp(Math.round(weightedOverall(attrs, normalizeAttributePosition(position))), 1, 99);
}
export function calculatePositionalOverall(attrs: PlayerAttributes, position: AttributePosition | PositionAlias | string): number {
  return calculateOverall(attrs, position);
}

// Somente os 14 traits inspecionados no dataset local. Traits desconhecidos são neutros.
const TRAIT_BOOSTS: Readonly<Record<string, Partial<PlayerAttributes>>> = {
  positioning: { visaoDeJogo: 7, marcacao: 5, reflexo: 3 },
  'rushing-out': { saidaDeBola: 10, explosao: 4 },
  reflexes: { reflexo: 11 }, 'penalty-saving': { defesaDePenalti: 12 },
  marking: { marcacao: 11 }, tackling: { desarme: 11 }, heading: { cabeceio: 11 },
  stamina: { folego: 12 }, passing: { passe: 10, saidaDeBola: 3 },
  pace: { velocidade: 10, explosao: 5 }, dribbling: { drible: 11 },
  playmaking: { armacao: 9, visaoDeJogo: 7, passe: 3 }, finishing: { finalizacao: 11 },
  crossing: { cruzamento: 11 },
};
const PHYSICAL = new Set<AttributeName>(['velocidade', 'forca', 'folego', 'explosao']);
const KEEPING = new Set<AttributeName>(['reflexo', 'defesaDePenalti', 'saidaDeBola']);
const ARCHETYPES: Readonly<Record<AttributePosition, readonly (Partial<PlayerAttributes>)[]>> = {
  GK: [{ reflexo: 8, explosao: 4 }, { saidaDeBola: 8, passe: 4 }, { defesaDePenalti: 8, visaoDeJogo: 4 }],
  CB: [{ forca: 7, cabeceio: 7 }, { marcacao: 7, visaoDeJogo: 5 }, { passe: 7, velocidade: 5 }],
  FB: [{ velocidade: 7, cruzamento: 6 }, { desarme: 7, marcacao: 6 }, { passe: 7, folego: 6 }],
  DM: [{ desarme: 8, forca: 5 }, { passe: 8, visaoDeJogo: 5 }, { folego: 8, marcacao: 5 }],
  MF: [{ armacao: 7, visaoDeJogo: 7 }, { passe: 7, folego: 7 }, { drible: 7, finalizacao: 7 }],
  WG: [{ velocidade: 8, explosao: 5 }, { drible: 8, cruzamento: 5 }, { finalizacao: 8, visaoDeJogo: 5 }],
  FW: [
    // Área, móvel/pressionador e técnico/cadenciado: perfis relativos, não rótulos reais.
    { finalizacao: 8, cabeceio: 9, forca: 7 },
    { marcacao: 8, desarme: 8, folego: 9, explosao: 8, velocidade: 5 },
    { armacao: 8, visaoDeJogo: 8, drible: 8, passe: 8, velocidade: -6, explosao: -6, forca: -4 },
  ],
};

/** Determinístico por id+semente; potencial, clube e nome não definem força atual. */
export function generatePlayerAttributes(basePlayer: Player, seed: number | string): PlayerAttributes {
  const rng = random(hash(`${ATTRIBUTE_MODEL_VERSION}:${String(seed)}:${basePlayer.id}`));
  const position = normalizeAttributePosition(basePlayer.position);
  const target = clamp(basePlayer.overall, 1, 99);
  const archetype = ARCHETYPES[position][Math.floor(rng() * ARCHETYPES[position].length)];
  const raw = {} as PlayerAttributes;
  for (const name of ATTRIBUTE_NAMES) {
    const weight = POSITION_WEIGHTS[position][name];
    let offset = weight * 65 - 6 + (rng() - .5) * 12 + (archetype[name] ?? 0);
    if (position === 'GK' && !KEEPING.has(name) && !PHYSICAL.has(name) && name !== 'visaoDeJogo') offset -= 23;
    if (position !== 'GK' && (name === 'reflexo' || name === 'defesaDePenalti')) offset -= 35;
    if (PHYSICAL.has(name)) offset += basePlayer.age < 22 ? 2 : -Math.max(0, basePlayer.age - 29) * .75;
    else if (['passe', 'armacao', 'visaoDeJogo', 'marcacao'].includes(name)) offset += clamp(basePlayer.age - 23, -5, 10) * .35;
    for (const trait of new Set(basePlayer.traits)) {
      if (Object.hasOwn(TRAIT_BOOSTS, trait)) offset += TRAIT_BOOSTS[trait][name] ?? 0;
    }
    raw[name] = target + offset;
  }
  // Recentrar o perfil, não achatar diferenças: o overall fica a <=1 do legado.
  // Busca monotônica também lida com os limites 1/99 e perfis extremos.
  let low = -200, high = 200;
  for (let iteration = 0; iteration < 45; iteration++) {
    const shift = (low + high) / 2;
    const mean = ATTRIBUTE_NAMES.reduce((sum, name) => sum + clamp(raw[name] + shift, 1, 99) * POSITION_WEIGHTS[position][name], 0);
    if (mean < target) low = shift; else high = shift;
  }
  const shift = (low + high) / 2;
  return Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, clamp(Math.round(raw[name] + shift), 1, 99)])) as PlayerAttributes;
}

/** Não anexa atributos ao jogador de origem, nem mantém cache mutável compartilhado. */
export function getPlayerAttributes(player: Player): PlayerAttributes {
  return player.individualAttributes ?? generatePlayerAttributes(player, ATTRIBUTE_MODEL_VERSION);
}
export function playerOverall(player: Player): number {
  return calculateOverall(getPlayerAttributes(player), player.position);
}
