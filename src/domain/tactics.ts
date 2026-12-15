import type { Position } from './types';

export type TacticalMentality = 'ultraDefensive' | 'defensive' | 'balanced' | 'attacking' | 'ultraAttacking';
export type PlayStyle = 'possession' | 'tikiTaka' | 'counter' | 'buildUp' | 'longBall' | 'highPress' | 'lowBlock';
export type Formation = '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2' | '5-3-2';
export interface Tactics { mentality: TacticalMentality; style: PlayStyle; formation: Formation }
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
const MENTALITY_MODIFIERS: Record<TacticalMentality, TacticalModifiers> = {
  ultraDefensive: { possession: 0.94, volume: 0.86, quality: 0.97, exposure: 0.83, passes: 0.94, accuracy: 1, fouls: 1.04, stamina: 0.94, pressure: 0.84 },
  defensive: { possession: 0.98, volume: 0.94, quality: 1, exposure: 0.92, passes: 0.98, accuracy: 1, fouls: 1.02, stamina: 0.97, pressure: 0.93 },
  balanced: { possession: 1, volume: 1, quality: 1, exposure: 1, passes: 1, accuracy: 1, fouls: 1, stamina: 1, pressure: 1 },
  attacking: { possession: 1.02, volume: 1.08, quality: 1.02, exposure: 1.10, passes: 1.02, accuracy: 0.99, fouls: 1.02, stamina: 1.06, pressure: 1.07 },
  ultraAttacking: { possession: 1.02, volume: 1.14, quality: 1.01, exposure: 1.20, passes: 1.03, accuracy: 0.97, fouls: 1.05, stamina: 1.12, pressure: 1.12 },
};
const STYLE_MODIFIERS: Record<PlayStyle, TacticalModifiers> = {
  possession: { possession: 1.10, volume: 0.96, quality: 1.02, exposure: 0.98, passes: 1.12, accuracy: 1.04, fouls: 0.96, stamina: 1.03, pressure: 0.97 },
  tikiTaka: { possession: 1.13, volume: 0.91, quality: 1.06, exposure: 1.03, passes: 1.16, accuracy: 1.06, fouls: 0.95, stamina: 1.08, pressure: 1.02 },
  counter: { possession: 0.90, volume: 0.97, quality: 1.10, exposure: 1.02, passes: 0.86, accuracy: 0.95, fouls: 1.02, stamina: 1.06, pressure: 0.91 },
  buildUp: { possession: 1.02, volume: 0.98, quality: 1.02, exposure: 1, passes: 1.03, accuracy: 1.02, fouls: 0.98, stamina: 1, pressure: 0.98 },
  longBall: { possession: 0.90, volume: 1.08, quality: 0.94, exposure: 1.05, passes: 0.84, accuracy: 0.90, fouls: 1.06, stamina: 0.98, pressure: 0.96 },
  highPress: { possession: 1.05, volume: 1.09, quality: 1.01, exposure: 1.10, passes: 1.02, accuracy: 0.98, fouls: 1.10, stamina: 1.14, pressure: 1.18 },
  lowBlock: { possession: 0.88, volume: 0.88, quality: 1.03, exposure: 0.87, passes: 0.89, accuracy: 0.97, fouls: 1.05, stamina: 0.93, pressure: 0.82 },
};
// Formação é efeito secundário pequeno, além das funções da escalação. Não deve
// substituir a força dos atletas nem voltar a contar a adequação posicional.
const FORMATION_MODIFIERS: Record<Formation, Partial<TacticalModifiers>> = {
  '4-4-2': {},
  '4-3-3': { possession: 0.98, volume: 1.03, quality: 1.02, exposure: 1.04, passes: 0.98, accuracy: 0.99 },
  '4-2-3-1': { possession: 1.03, volume: 0.98, quality: 1.02, exposure: 0.98, passes: 1.03, accuracy: 1.01, stamina: 1.02, pressure: 1.02 },
  '3-5-2': { possession: 1.04, volume: 1.02, quality: 0.99, exposure: 1.05, passes: 1.03, accuracy: 0.99, stamina: 1.04, pressure: 1.02 },
  '5-3-2': { possession: 0.95, volume: 0.94, quality: 1.02, exposure: 0.91, passes: 0.94, accuracy: 0.98, fouls: 1.02, stamina: 0.98, pressure: 0.94 },
};

/** Combina escolhas sem RNG; teto/piso limitam a acumulação das três camadas. */
export function tacticalModifiers(tactics: Tactics): TacticalModifiers {
  const { mentality, style, formation } = validateTactics(tactics);
  const mental = MENTALITY_MODIFIERS[mentality], plan = STYLE_MODIFIERS[style], shape = FORMATION_MODIFIERS[formation];
  const result = {} as TacticalModifiers;
  for (const key of Object.keys(mental) as (keyof TacticalModifiers)[]) {
    result[key] = Math.max(0.75, Math.min(1.30, mental[key] * plan[key] * (shape[key] ?? 1)));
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
  return base * (0.65 + 0.35 * condition) * (natural ? 1 : 0.8);
}
