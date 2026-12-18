import {
  calculatePositionalOverall, getPlayerAttributes, POSITION_ALIASES, type PositionAlias,
} from './attributes';
import { getEffectivePlayerAttributes } from './energy';
import type { Player, Position } from './types';

export interface GridAnchor {
  readonly anchorId: string;
  readonly label: string;
  readonly roleAlias: PositionAlias;
  readonly x: number;
  readonly y: number;
  readonly sector: 'goalkeeper' | 'defense' | 'midfield' | 'attack';
  readonly position: Position;
}

// Percentuais: esquerda/direita em x, gol próprio em y=0. Grade independente
// dos slots históricos de tactics.ts, cujas coordenadas permanecem congeladas.
export const GRID_ANCHORS: readonly GridAnchor[] = Object.freeze([
  { anchorId: 'gk', label: 'Goleiro', roleAlias: 'GOL', x: 50, y: 7, sector: 'goalkeeper', position: 'GK' },
  { anchorId: 'cb-l', label: 'Zagueiro esquerdo', roleAlias: 'ZAG', x: 32, y: 25, sector: 'defense', position: 'CB' },
  { anchorId: 'cb-c', label: 'Zagueiro central', roleAlias: 'ZAG', x: 50, y: 23, sector: 'defense', position: 'CB' },
  { anchorId: 'cb-r', label: 'Zagueiro direito', roleAlias: 'ZAG', x: 68, y: 25, sector: 'defense', position: 'CB' },
  { anchorId: 'fb-l', label: 'Lateral esquerdo', roleAlias: 'LAT', x: 12, y: 29, sector: 'defense', position: 'FB' },
  { anchorId: 'fb-r', label: 'Lateral direito', roleAlias: 'LAT', x: 88, y: 29, sector: 'defense', position: 'FB' },
  { anchorId: 'wb-l', label: 'Ala esquerdo', roleAlias: 'LAT', x: 10, y: 45, sector: 'defense', position: 'FB' },
  { anchorId: 'wb-r', label: 'Ala direito', roleAlias: 'LAT', x: 90, y: 45, sector: 'defense', position: 'FB' },
  { anchorId: 'dm-l', label: 'Volante esquerdo', roleAlias: 'VOL', x: 32, y: 42, sector: 'midfield', position: 'MF' },
  { anchorId: 'dm-c', label: 'Volante central', roleAlias: 'VOL', x: 50, y: 42, sector: 'midfield', position: 'MF' },
  { anchorId: 'dm-r', label: 'Volante direito', roleAlias: 'VOL', x: 68, y: 42, sector: 'midfield', position: 'MF' },
  { anchorId: 'cm-l', label: 'Meia central esquerdo', roleAlias: 'MEI', x: 32, y: 55, sector: 'midfield', position: 'MF' },
  { anchorId: 'cm-c', label: 'Meia central', roleAlias: 'MEI', x: 50, y: 55, sector: 'midfield', position: 'MF' },
  { anchorId: 'cm-r', label: 'Meia central direito', roleAlias: 'MEI', x: 68, y: 55, sector: 'midfield', position: 'MF' },
  { anchorId: 'wm-l', label: 'Meia aberto esquerdo', roleAlias: 'MEI', x: 14, y: 58, sector: 'midfield', position: 'MF' },
  { anchorId: 'wm-r', label: 'Meia aberto direito', roleAlias: 'MEI', x: 86, y: 58, sector: 'midfield', position: 'MF' },
  { anchorId: 'am-l', label: 'Meia ofensivo esquerdo', roleAlias: 'MEI', x: 32, y: 68, sector: 'midfield', position: 'MF' },
  { anchorId: 'am-c', label: 'Meia ofensivo central', roleAlias: 'MEI', x: 50, y: 68, sector: 'midfield', position: 'MF' },
  { anchorId: 'am-r', label: 'Meia ofensivo direito', roleAlias: 'MEI', x: 68, y: 68, sector: 'midfield', position: 'MF' },
  { anchorId: 'wg-l', label: 'Ponta esquerdo', roleAlias: 'PON', x: 18, y: 78, sector: 'attack', position: 'FW' },
  { anchorId: 'wg-r', label: 'Ponta direito', roleAlias: 'PON', x: 82, y: 78, sector: 'attack', position: 'FW' },
  { anchorId: 'ss-l', label: 'Segundo atacante esquerdo', roleAlias: 'ATA', x: 36, y: 76, sector: 'attack', position: 'FW' },
  { anchorId: 'ss-r', label: 'Segundo atacante direito', roleAlias: 'ATA', x: 64, y: 76, sector: 'attack', position: 'FW' },
  { anchorId: 'cf-l', label: 'Centroavante esquerdo', roleAlias: 'ATA', x: 36, y: 85, sector: 'attack', position: 'FW' },
  { anchorId: 'cf-c', label: 'Centroavante central', roleAlias: 'ATA', x: 50, y: 85, sector: 'attack', position: 'FW' },
  { anchorId: 'cf-r', label: 'Centroavante direito', roleAlias: 'ATA', x: 64, y: 85, sector: 'attack', position: 'FW' },
].map(anchor => Object.freeze(anchor as GridAnchor)));

export const GRID_FORMATIONS = {
  '4-4-2': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'wm-l', 'cm-l', 'cm-r', 'wm-r', 'cf-l', 'cf-r'],
  '4-3-3': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'cm-l', 'dm-c', 'cm-r', 'wg-l', 'cf-c', 'wg-r'],
  '4-2-3-1': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'dm-l', 'dm-r', 'am-l', 'am-c', 'am-r', 'cf-c'],
  '3-5-2': ['gk', 'cb-l', 'cb-c', 'cb-r', 'wb-l', 'cm-l', 'dm-c', 'cm-r', 'wb-r', 'cf-l', 'cf-r'],
  '5-3-2': ['gk', 'fb-l', 'cb-l', 'cb-c', 'cb-r', 'fb-r', 'cm-l', 'dm-c', 'cm-r', 'cf-l', 'cf-r'],
  '4-3-3-fechado': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'cm-l', 'dm-c', 'cm-r', 'cf-l', 'cf-c', 'cf-r'],
  '4-1-4-1': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'dm-c', 'wm-l', 'cm-l', 'cm-r', 'wm-r', 'cf-c'],
  '4-4-2-losango': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'dm-c', 'cm-l', 'cm-r', 'am-c', 'cf-l', 'cf-r'],
  '4-2-2-2': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'dm-l', 'dm-r', 'am-l', 'am-r', 'cf-l', 'cf-r'],
  '4-3-2-1': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'cm-l', 'dm-c', 'cm-r', 'am-l', 'am-r', 'cf-c'],
  '4-5-1': ['gk', 'fb-l', 'cb-l', 'cb-r', 'fb-r', 'wm-l', 'cm-l', 'cm-c', 'cm-r', 'wm-r', 'cf-c'],
  '3-4-3': ['gk', 'cb-l', 'cb-c', 'cb-r', 'wb-l', 'cm-l', 'cm-r', 'wb-r', 'wg-l', 'cf-c', 'wg-r'],
  '3-4-2-1': ['gk', 'cb-l', 'cb-c', 'cb-r', 'wb-l', 'cm-l', 'cm-r', 'wb-r', 'am-l', 'am-r', 'cf-c'],
  '3-4-1-2': ['gk', 'cb-l', 'cb-c', 'cb-r', 'wb-l', 'cm-l', 'cm-r', 'wb-r', 'am-c', 'cf-l', 'cf-r'],
  '5-4-1': ['gk', 'fb-l', 'cb-l', 'cb-c', 'cb-r', 'fb-r', 'wm-l', 'cm-l', 'cm-r', 'wm-r', 'cf-c'],
  '5-2-3': ['gk', 'fb-l', 'cb-l', 'cb-c', 'cb-r', 'fb-r', 'cm-l', 'cm-r', 'wg-l', 'cf-c', 'wg-r'],
} as const satisfies Record<string, readonly string[]>;
export type GridFormation = keyof typeof GRID_FORMATIONS;
// Runtime protection as well as readonly types: consumers receive their own copies.
for (const anchors of Object.values(GRID_FORMATIONS)) Object.freeze(anchors);
Object.freeze(GRID_FORMATIONS);

const ANCHOR_BY_ID = new Map(GRID_ANCHORS.map(anchor => [anchor.anchorId, anchor]));

/** Retorna uma cópia validada; nunca corrige ou completa uma grade silenciosamente. */
export function validateAnchors(value: unknown): string[] {
  if (!Array.isArray(value) || value.length !== 11) throw new RangeError('A grade deve ter exatamente 11 âncoras.');
  const seen = new Set<string>();
  const counts = { goalkeeper: 0, defense: 0, midfield: 0, attack: 0 };
  const result: string[] = [];
  for (const id of value) {
    const anchor = typeof id === 'string' ? ANCHOR_BY_ID.get(id) : undefined;
    if (!anchor) throw new RangeError('Âncora desconhecida.');
    if (seen.has(id)) throw new RangeError('Âncoras devem ser únicas.');
    seen.add(id);
    counts[anchor.sector]++;
    result.push(id);
  }
  if (counts.goalkeeper !== 1) throw new RangeError('A grade deve ter exatamente 1 goleiro.');
  if (counts.defense < 2) throw new RangeError('A grade deve ter pelo menos 2 defensores.');
  if (counts.midfield < 1) throw new RangeError('A grade deve ter pelo menos 1 jogador de meio-campo.');
  if (counts.attack > 5) throw new RangeError('A grade deve ter no máximo 5 atacantes.');
  return result;
}

export function formationAnchors(formation: string, anchors?: readonly string[]): string[] {
  if (!Object.hasOwn(GRID_FORMATIONS, formation)) throw new RangeError(`Formação desconhecida: ${formation}`);
  return validateAnchors(anchors ?? GRID_FORMATIONS[formation as GridFormation]);
}

export function gridSlots(formation: string, anchors?: readonly string[]): GridAnchor[] {
  return formationAnchors(formation, anchors).map(id => ({ ...ANCHOR_BY_ID.get(id)! }));
}

/** Move apenas para ponto livre; a ordem dos jogadores/slots não muda. */
export function moveAnchor(formation: string, anchors: readonly string[] | undefined, slot: number, anchorId: string): string[] {
  const result = formationAnchors(formation, anchors);
  if (!Number.isInteger(slot) || slot < 0 || slot >= result.length) throw new RangeError('Slot inválido.');
  if (!ANCHOR_BY_ID.has(anchorId)) throw new RangeError('Âncora desconhecida.');
  if (result[slot] === anchorId) return result;
  if (result.includes(anchorId)) throw new RangeError('Âncora já ocupada.');
  result[slot] = anchorId;
  return validateAnchors(result);
}

interface Assignment { score: number; ids: string[] }
function earlierIds(candidate: readonly string[], current: readonly string[]): boolean {
  for (let slot = 0; slot < candidate.length; slot++) {
    if (candidate[slot] !== current[slot]) return candidate[slot] < current[slot];
  }
  return false;
}

/** Ótimo global por DP de máscara dos 11 slots, O(jogadores * 11 * 2^11).
 * Empates: menor sequência lexicográfica de IDs na ordem dos slots, sem locale/RNG.
 * Goleiros só ocupam GOL; jogadores de linha podem improvisar por pesos, sem .8.
 */
export function autoLineupForFormation(
  players: readonly Player[], formationOrAnchors: string | readonly string[],
  unavailableIds: readonly string[] = [], energyMap?: Readonly<Record<string, number>>,
): string[] {
  const anchors = typeof formationOrAnchors === 'string'
    ? formationAnchors(formationOrAnchors) : validateAnchors(formationOrAnchors);
  const slots = anchors.map(id => ANCHOR_BY_ID.get(id)!);
  const seen = new Set<string>();
  for (const player of players) {
    if (typeof player.id !== 'string' || player.id.trim() === '' || seen.has(player.id)) {
      throw new RangeError('IDs de jogadores devem ser não vazios e únicos.');
    }
    seen.add(player.id);
  }
  const unavailable = new Set(unavailableIds);
  const eligible = players.filter(player => !unavailable.has(player.id))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (!eligible.some(player => player.position === 'GK') || eligible.filter(player => player.position !== 'GK').length < 10) {
    throw new RangeError('Elenco disponível insuficiente: é necessário 1 goleiro e 10 jogadores de linha.');
  }
  const stateCount = 1 << slots.length;
  const best: (Assignment | undefined)[] = new Array(stateCount);
  best[0] = { score: 0, ids: new Array<string>(slots.length).fill('') };
  for (const player of eligible) {
    // Uma única aplicação da energia por jogador, antes de avaliar todos os slots.
    const attributes = energyMap === undefined ? getPlayerAttributes(player)
      : getEffectivePlayerAttributes(player, Object.hasOwn(energyMap, player.id) ? energyMap[player.id] : 100);
    const scores = slots.map(slot => (slot.position === 'GK') !== (player.position === 'GK') ? undefined
      : calculatePositionalOverall(attributes, POSITION_ALIASES[slot.roleAlias]));
    // Máscaras decrescentes impedem reutilizar o mesmo jogador nesta iteração.
    for (let mask = stateCount - 1; mask >= 0; mask--) {
      const previous = best[mask];
      if (!previous) continue;
      for (let slot = 0; slot < slots.length; slot++) {
        if ((mask & (1 << slot)) !== 0 || scores[slot] === undefined) continue;
        const nextMask = mask | (1 << slot);
        const score = previous.score + scores[slot]!;
        const current = best[nextMask];
        if (current && score < current.score) continue;
        const ids = [...previous.ids];
        ids[slot] = player.id;
        if (!current || score > current.score || earlierIds(ids, current.ids)) best[nextMask] = { score, ids };
      }
    }
  }
  const result = best[stateCount - 1];
  if (!result) throw new RangeError('Não foi possível preencher todos os slots.');
  return result.ids;
}
