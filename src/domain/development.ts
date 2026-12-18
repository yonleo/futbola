import type { Player } from './types';
import { ATTRIBUTE_NAMES, calculateOverall, getPlayerAttributes, type AttributeName, type PlayerAttributes } from './attributes';
import { clamp, hash, random } from './random';

export const TRAINING_FOCI = {
  balanced: 'Equilibrado', finishing: 'Ofensivo/Finalização', passing: 'Armação/Passe',
  defending: 'Defesa/Pressão', physical: 'Físico/Fôlego', goalkeeping: 'Goleiros',
} as const;
export type TrainingFocus = keyof typeof TRAINING_FOCI;
export interface DevelopmentContext {
  seed: number;
  /** Minutos da rodada ou, em phase=season, soma da temporada (referência 38×90). */
  minutes: number;
  /** Nota média 0..10; sem minutos a nota não concede bônus. */
  rating: number;
  focus: TrainingFocus;
  phase?: 'round' | 'season';
  round?: number;
  /** Opt-in coaching applies to training contribution only, never match exposure. */
  staffTraining?: { tacticalBonus: number; physicalBonus: number };
}
export interface PlayerDevelopment {
  modelVersion: 'development-1';
  phase: 'round' | 'season';
  deltas: Partial<PlayerAttributes>;
  overallDelta: number;
  previousOverall: number;
  nextOverall: number;
  /** Limite de crescimento provisório: não rebaixa atletas já acima dele. */
  growthCeiling: number;
  minutes: number;
  focus: TrainingFocus;
}
const FOCUS_ATTRIBUTES: Record<TrainingFocus, readonly AttributeName[]> = {
  balanced: ATTRIBUTE_NAMES,
  finishing: ['finalizacao', 'drible', 'cabeceio'],
  passing: ['passe', 'armacao', 'visaoDeJogo', 'cruzamento', 'saidaDeBola'],
  defending: ['desarme', 'marcacao', 'cabeceio'],
  physical: ['velocidade', 'forca', 'folego', 'explosao'],
  goalkeeping: ['reflexo', 'defesaDePenalti', 'saidaDeBola'],
};
const PHYSICAL = new Set<AttributeName>(['velocidade', 'forca', 'folego', 'explosao']);
const KEEPER_SKILLS = new Set<AttributeName>(['reflexo', 'defesaDePenalti', 'saidaDeBola']);
function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} deve ser finito`);
  return value;
}
function ageGrowth(player: Player, name: AttributeName): number {
  const age = player.age;
  if (PHYSICAL.has(name)) return age < 22 ? 1.15 : age < 26 ? .65 : age < 30 ? .20 : 0;
  const keeper = player.position === 'GK' && KEEPER_SKILLS.has(name);
  if (age < 22) return 1;
  if (age < 26) return .72;
  if (age < 30) return .38;
  if (age <= (keeper ? 35 : 33)) return .16;
  return 0;
}
function ageDecline(player: Player, name: AttributeName): number {
  if (PHYSICAL.has(name)) {
    const years = Math.max(0, player.age - 29);
    // Perda física começa aos 30, também em goleiros, porém mais lenta neles.
    return years * .013 * (player.position === 'GK' ? .65 : 1);
  }
  const threshold = player.position === 'GK' && KEEPER_SKILLS.has(name) ? 35 : 34;
  return Math.max(0, player.age - threshold) * .007;
}
const precise = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

/** Retorna uma cópia de carreira, nunca modifica origem/atributos legados.
 * Deltas fracionários são intencionais para acumular progresso por rodada sem
 * sorteios binários ou metadata oculta. O chamador aplica UMA vez por período,
 * persiste individualAttributes e controla o aniversário/idade separadamente.
 * season é alternativa agregada, não deve ser somada às 38 rodadas já aplicadas.
 */
export function developPlayer(player: Player, context: DevelopmentContext): { player: Player; development: PlayerDevelopment } {
  finite(context.seed, 'Semente');
  if (!Object.hasOwn(TRAINING_FOCI, context.focus)) throw new RangeError('Foco de treino desconhecido');
  const phase = context.phase ?? 'round';
  if (phase !== 'round' && phase !== 'season') throw new RangeError('Fase de desenvolvimento desconhecida');
  const periods = phase === 'season' ? 38 : 1;
  const minutes = clamp(finite(context.minutes, 'Minutos'), 0, periods * 90);
  const exposure = minutes / (periods * 90);
  const performance = .60 + clamp(finite(context.rating, 'Nota'), 0, 10) / 10 * .80;
  const potential = clamp(finite(player.potential, 'Potencial'), 1, 10);
  const rng = random(hash(`development-1:${context.seed}:${player.id}:${phase}:${context.round ?? 0}`));
  const ceiling = clamp(54 + potential * 4 + (hash(`development-1:ceiling:${player.id}`) % 9) - 4, 1, 99);
  const base = getPlayerAttributes(player);
  const next = { ...base };
  const deltas: Partial<PlayerAttributes> = {};
  for (const name of ATTRIBUTE_NAMES) {
    const trained = FOCUS_ATTRIBUTES[context.focus].includes(name);
    const focusWeight = context.focus === 'balanced' ? 1 : trained ? 1.8 : .55;
    // Reserva pode treinar, mas minutos e desempenho têm contribuição dominante.
    const bonus = context.staffTraining ? clamp(finite(PHYSICAL.has(name) ? context.staffTraining.physicalBonus : context.staffTraining.tacticalBonus, 'Bônus de treino'), 0, .15) : 0;
    const practice = .12 * (1 + bonus) + exposure * performance;
    const room = clamp((ceiling - base[name]) / 16, 0, 1);
    const growth = .095 * ageGrowth(player, name) * (.35 + potential / 10 * .65)
      * practice * room * focusWeight * (.85 + rng() * .30);
    const maintenance = PHYSICAL.has(name) ? 1 - bonus : 1;
    const decline = ageDecline(player, name) * (.90 + rng() * .20) * maintenance;
    // Nunca baixar um atributo só porque já ultrapassou o teto de potencial.
    const grown = Math.min(Math.max(base[name], ceiling), base[name] + growth * periods);
    next[name] = precise(clamp(grown - decline * periods, 1, 99));
    const delta = precise(next[name] - base[name]);
    if (delta !== 0) deltas[name] = delta;
  }
  const previousOverall = calculateOverall(base, player.position);
  const nextOverall = calculateOverall(next, player.position);
  return {
    player: { ...player, individualAttributes: next, overall: nextOverall },
    development: {
      modelVersion: 'development-1', phase, deltas, overallDelta: nextOverall - previousOverall,
      previousOverall, nextOverall, growthCeiling: ceiling, minutes, focus: context.focus,
    },
  };
}
