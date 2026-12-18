import type { Player } from './types';
import { ATTRIBUTE_NAMES, getPlayerAttributes, type AttributeName, type PlayerAttributes } from './attributes';
import { clamp, hash } from './random';

// Coeficientes provisórios do modelo attributes-1. Este é o único redutor de
// atributos por energia: consumidores não devem reaplicar um fator de fadiga.
const FATIGUE_LOSS: Readonly<Record<AttributeName, number>> = {
  velocidade: .46, explosao: .50, forca: .30, folego: .35,
  finalizacao: .13, passe: .10, armacao: .05, visaoDeJogo: .03,
  drible: .18, desarme: .16, marcacao: .13, reflexo: .18,
  defesaDePenalti: .10, saidaDeBola: .12, cruzamento: .13, cabeceio: .16,
  cobrancaDePenalti: .07, cobrancaDeFalta: .09,
};
function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} deve ser finito`);
  return value;
}
function stamina(player: Player): number {
  return clamp(getPlayerAttributes(player).folego, 1, 99) / 99;
}
/** 22–28 é o auge; jovens têm oscilação leve estável por id, não novo sorteio. */
function ageLoad(player: Player): number {
  if (player.age < 22) return 1.03 + (hash(`energy-1:young:${player.id}`) % 61) / 1000;
  return 1 + Math.max(0, player.age - 28) * .018 + Math.max(0, player.age - 31) * .018;
}
function consumptionFactor(player: Player): number {
  return (1.42 - .78 * stamina(player)) * ageLoad(player) * (player.position === 'GK' ? .43 : 1);
}

export interface PhysicalCondition { sacrifice?: boolean }
const PHYSICAL_ATTRIBUTES = new Set<AttributeName>(['velocidade', 'explosao', 'forca', 'folego']);
/** Energia 0..100. Sacrifício físico é aplicado só aqui, uma vez, sem fator posicional .8. */
export function getEffectivePlayerAttributes(player: Player, energy: number, natural = true, condition?: PhysicalCondition): PlayerAttributes {
  const base = getPlayerAttributes(player);
  const fatigue = (1 - clamp(finite(energy, 'Energia'), 0, 100) / 100) ** 1.25;
  // Mantido no contrato para os slots do motor; sem penalidade global duplicada.
  void natural;
  return Object.fromEntries(ATTRIBUTE_NAMES.map(name => [
    name, clamp(base[name] * (1 - FATIGUE_LOSS[name] * fatigue) * (condition?.sacrifice && PHYSICAL_ATTRIBUTES.has(name) ? .88 : 1), 1, 99),
  ])) as PlayerAttributes;
}

/** Pontos por minuto; intensidade 1=normal, intervalo aceito/limitado 0..2.
 * O minuto é tempo jogado pelo atleta, e não o relógio de entrada do reserva. */
export function minuteEnergyCost(player: Player, intensity: number, minute = 0): number {
  const load = .65 + .35 * clamp(finite(intensity, 'Intensidade'), 0, 2);
  const duration = 1 + Math.max(0, clamp(finite(minute, 'Minuto'), 0, 180) - 60) / 180;
  return .34 * consumptionFactor(player) * load * duration;
}
export type EnergyAction = 'press' | 'sprint' | 'tackle';
export function actionEnergyCost(player: Player, action: EnergyAction): number {
  const costs: Record<EnergyAction, number> = { press: .30, sprint: .52, tackle: .22 };
  if (!Object.hasOwn(costs, action)) throw new RangeError('Ação de energia desconhecida');
  return costs[action] * consumptionFactor(player);
}
/** Recuperação pura; dias fracionários permitidos, negativos equivalem a zero. */
export function recoverPlayerEnergy(player: Player, energy: number, days: number, recoveryBonus = 0): number {
  const current = clamp(finite(energy, 'Energia'), 0, 100);
  const elapsed = Math.max(0, finite(days, 'Dias'));
  const ageFactor = player.age < 22 ? .98 : 1 / ageLoad(player);
  const daily = (7 + 7 * stamina(player)) * ageFactor * (player.position === 'GK' ? 1.08 : 1);
  return clamp(current + daily * elapsed * (1 + clamp(finite(recoveryBonus, 'Bônus de recuperação'), 0, .15)), 0, 100);
}
