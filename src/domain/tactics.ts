import { MENTALITY_MODIFIERS, STYLE_MODIFIERS, FORMATION_MODIFIERS, MATCH_BALANCE } from './matchBalance';
import type { Attributes, Player } from './types';
import type { Position } from './types';
import { gridSlots, formationAnchors } from './formations';

export type TacticalMentality = 'ultraDefensive' | 'defensive' | 'balanced' | 'attacking' | 'ultraAttacking';
export type PlayStyle = 'possession' | 'tikiTaka' | 'counter' | 'buildUp' | 'longBall' | 'highPress' | 'lowBlock';
export type Formation = '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2' | '5-3-2';
export interface Tactics { mentality: TacticalMentality; style: PlayStyle; formation: Formation; gridFormation?: string; anchors?: string[] }
export function hasGridTactics(tactics: Tactics): boolean { return tactics.gridFormation !== undefined || tactics.anchors !== undefined; }
export interface FormationSlot { position: Position; x: number; y: number }

export const TACTICAL_MENTALITIES: Record<TacticalMentality, string> = {
  ultraDefensive: 'Ultradefensiva', defensive: 'Defensiva', balanced: 'Equilibrada',
  attacking: 'Ofensiva', ultraAttacking: 'Ultraofensiva',
};
export const PLAY_STYLES: Record<PlayStyle, string> = {
  possession: 'Posse de bola', tikiTaka: 'Tiki-taka', counter: 'Contra-ataque',
  buildUp: 'Construção apoiada', longBall: 'Bolas longas', highPress: 'Pressão alta', lowBlock: 'Bloco baixo',
};

// Coordenadas percentuais: x da esquerda à direita; ataque de y=0 (gol próprio)
// para y=100 (gol adversário). No 3-5-2, os dois FB são alas na linha do meio.
// A ordem é estável para associar cada titular à sua função, nunca ao seu nome.
export const FORMATIONS: Record<Formation, readonly FormationSlot[]> = {
  '4-4-2': [
    { position: 'GK', x: 50, y: 7 },
    { position: 'FB', x: 12, y: 29 }, { position: 'CB', x: 38, y: 25 },
    { position: 'CB', x: 62, y: 25 }, { position: 'FB', x: 88, y: 29 },
    { position: 'MF', x: 14, y: 55 }, { position: 'MF', x: 38, y: 51 },
    { position: 'MF', x: 62, y: 51 }, { position: 'MF', x: 86, y: 55 },
    { position: 'FW', x: 36, y: 82 }, { position: 'FW', x: 64, y: 82 },
  ],
  '4-3-3': [
    { position: 'GK', x: 50, y: 7 },
    { position: 'FB', x: 12, y: 29 }, { position: 'CB', x: 38, y: 25 },
    { position: 'CB', x: 62, y: 25 }, { position: 'FB', x: 88, y: 29 },
    { position: 'MF', x: 30, y: 55 }, { position: 'MF', x: 50, y: 46 },
    { position: 'MF', x: 70, y: 55 },
    { position: 'FW', x: 18, y: 77 }, { position: 'FW', x: 50, y: 85 },
    { position: 'FW', x: 82, y: 77 },
  ],
  '4-2-3-1': [
    { position: 'GK', x: 50, y: 7 },
    { position: 'FB', x: 12, y: 29 }, { position: 'CB', x: 38, y: 25 },
    { position: 'CB', x: 62, y: 25 }, { position: 'FB', x: 88, y: 29 },
    { position: 'MF', x: 36, y: 46 }, { position: 'MF', x: 64, y: 46 },
    { position: 'MF', x: 18, y: 68 }, { position: 'MF', x: 50, y: 65 },
    { position: 'MF', x: 82, y: 68 }, { position: 'FW', x: 50, y: 85 },
  ],
  '3-5-2': [
    { position: 'GK', x: 50, y: 7 },
    { position: 'CB', x: 28, y: 26 }, { position: 'CB', x: 50, y: 23 },
    { position: 'CB', x: 72, y: 26 },
    { position: 'FB', x: 10, y: 54 }, { position: 'MF', x: 32, y: 57 },
    { position: 'MF', x: 50, y: 46 }, { position: 'MF', x: 68, y: 57 },
    { position: 'FB', x: 90, y: 54 },
    { position: 'FW', x: 36, y: 82 }, { position: 'FW', x: 64, y: 82 },
  ],
  '5-3-2': [
    { position: 'GK', x: 50, y: 7 },
    { position: 'FB', x: 10, y: 30 }, { position: 'CB', x: 28, y: 25 },
    { position: 'CB', x: 50, y: 23 }, { position: 'CB', x: 72, y: 25 },
    { position: 'FB', x: 90, y: 30 },
    { position: 'MF', x: 28, y: 53 }, { position: 'MF', x: 50, y: 49 },
    { position: 'MF', x: 72, y: 53 },
    { position: 'FW', x: 36, y: 80 }, { position: 'FW', x: 64, y: 80 },
  ],
};

export const DEFAULT_TACTICS: Tactics = Object.freeze({ mentality: 'balanced', style: 'buildUp', formation: '4-3-3' });

/** Valida o contrato novo sem converter silenciosamente os valores do motor mvp-1. */
export function validateTactics(value: unknown): Tactics {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Tática inválida.');
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.mentality !== 'string' || !Object.hasOwn(TACTICAL_MENTALITIES, candidate.mentality)) {
    throw new Error('Mentalidade tática inválida.');
  }
  if (typeof candidate.style !== 'string' || !Object.hasOwn(PLAY_STYLES, candidate.style)) {
    throw new Error('Estilo de jogo inválido.');
  }
  if (typeof candidate.formation !== 'string' || !Object.hasOwn(FORMATIONS, candidate.formation)) {
    throw new Error('Formação inválida.');
  }
  // Retorna cópia apenas dos campos do contrato; não mantém referências externas.
  return { mentality: candidate.mentality as TacticalMentality, style: candidate.style as PlayStyle, formation: candidate.formation as Formation };
}

export function validateGridTactics(value: unknown): Tactics {
  const base = validateTactics(value), candidate = value as Tactics;
  if (candidate.gridFormation === undefined && candidate.anchors === undefined) return {...base,gridFormation:base.formation};
  const name = candidate.gridFormation ?? base.formation;
  const anchors = formationAnchors(name,candidate.anchors);
  return {...base,gridFormation:name,...(candidate.anchors ? {anchors} : {})};
}
export function tacticalSlots(tactics: Tactics): readonly FormationSlot[] {
  return hasGridTactics(tactics) ? gridSlots(tactics.gridFormation ?? tactics.formation,tactics.anchors) : FORMATIONS[tactics.formation];
}

export interface TacticalModifiers {
  possession: number; volume: number; quality: number; exposure: number; passes: number;
  accuracy: number; fouls: number; stamina: number; pressure: number;
}

// Heurística original, provisória e não calibrada: 1 é neutro. Exposure é espaço
// concedido AO ADVERSÁRIO; stamina é CONSUMO de energia, não atributo/energia.
// Cada fator pertence à sua etapa (posse, criação, qualidade, passes, disciplina,
// consumo ou pressão). Não aplicar todos como bônus globais de força/conversão.
// Mais volume/pressão custa exposição e energia; posse/tiki-taka troca volume por
// circulação; jogo direto troca precisão por volume; bloco baixo abdica da bola.

/** Combina escolhas sem RNG; teto/piso limitam a acumulação das três camadas. */
export function tacticalModifiers(tactics: Tactics): TacticalModifiers {
  const { mentality, style, formation } = validateTactics(tactics);
  const mental = MENTALITY_MODIFIERS[mentality], plan = STYLE_MODIFIERS[style], shape = hasGridTactics(tactics) ? {} : FORMATION_MODIFIERS[formation];
  const result = {} as TacticalModifiers;
  for (const key of Object.keys(mental) as (keyof TacticalModifiers)[]) {
    result[key] = Math.max(MATCH_BALANCE.modifierMin, Math.min(MATCH_BALANCE.modifierMax, mental[key] * plan[key] * (shape[key] ?? 1)));
  }
  return result;
}

/**
 * Energia em 0..100 (valores finitos externos são limitados à faixa). Aos 100,
 * preserva o atributo; aos 0, retém 65%. Fora da função natural aplica 0,8.
 * Este é o ÚNICO desconto de cansaço no atributo: o consumidor não deve repetir
 * energia em força setorial/conversão. O consumo tático só atualiza a energia.
 * A curva é heurística provisória; não altera atributos persistidos nem arredonda.
 */
export function effectiveAttribute(base: number, energy: number, natural: boolean): number {
  if (!Number.isFinite(base) || base < 0 || !Number.isFinite(energy)) throw new Error('Atributo ou energia inválidos.');
  const condition = Math.max(0, Math.min(100, energy)) / 100;
  return base * (MATCH_BALANCE.legacyFatigueFloor + MATCH_BALANCE.legacyFatigueSpan * condition) * (natural ? 1 : MATCH_BALANCE.positionalFactor);
}

// O perfil causal passa todos os atributos pelo mesmo ponto de fadiga/posição.
// A API effectiveAttribute acima permanece congelada para snapshots legacy.
export function getEffectivePlayerAttributes(player: Player, energy: number, natural = true): Attributes {
  if (!Number.isFinite(energy)) throw new Error('Energia inválida.');
  const factor = (MATCH_BALANCE.fatigueFloor + MATCH_BALANCE.fatigueSpan * Math.max(0, Math.min(100, energy)) / 100) * (natural ? 1 : MATCH_BALANCE.positionalFactor);
  return Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => {
    if (!Number.isFinite(value) || value < 0) throw new Error('Atributo inválido.');
    return [key, value * factor];
  })) as unknown as Attributes;
}
export const MENTALITY_TRADEOFFS: Record<TacticalMentality, string> = {
  ultraDefensive: 'Protege a área; entrega território e quase não cria.',
  defensive: 'Compactação e segurança; menor volume ofensivo.',
  balanced: 'Referência neutra; não maximiza ataque nem proteção.',
  attacking: 'Mais presença e criação; espaço nas costas e maior consumo.',
  ultraAttacking: 'Máximo risco e volume; alta exposição e desgaste.',
};
export const STYLE_TRADEOFFS: Record<PlayStyle, string> = {
  possession: 'Mais controle e circulação; chances travadas contra bloco baixo.',
  tikiTaka: 'Progressão curta e criação; exige passe e expõe transições quando erra.',
  counter: 'Poucas chegadas, de qualidade quando há espaço; entrega posse.',
  buildUp: 'Saída estável e gradual; não acelera tanto as transições.',
  longBall: 'Pula pressão no meio; menos precisão e mais segundas bolas.',
  highPress: 'Recupera no ataque; desgasta e deixa espaço se superado.',
  lowBlock: 'Protege a área e poupa energia; cede território e criação.',
};
