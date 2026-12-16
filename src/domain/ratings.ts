import { RATING_BALANCE as R } from './matchBalance';
import type { Position } from './types';

export interface PlayerActions {
  minutes: number;
  goals: number;
  assists: number;
  shotsOnTarget: number;
  shotsOffTarget: number;
  bigChancesMissed: number;
  keyPasses: number;
  tackles: number;
  interceptions: number;
  saves: number;
  difficultSaves: number;
  errors: number;
  goalsConceded: number;
  yellowCards: number;
  redCards: number;
  passesAttempted: number;
  passesCompleted: number;
  cleanSheetMinutes: number;
  xgCreated?: number;
  xgConverted?: number;
}

/** Novo acumulador por atleta/partida; nunca compartilha estado entre chamadas. */
export function emptyPlayerActions(): PlayerActions {
  return {
    minutes: 0, goals: 0, assists: 0, shotsOnTarget: 0, shotsOffTarget: 0,
    bigChancesMissed: 0, keyPasses: 0, tackles: 0, interceptions: 0,
    saves: 0, difficultSaves: 0, errors: 0, goalsConceded: 0,
    yellowCards: 0, redCards: 0, passesAttempted: 0, passesCompleted: 0, cleanSheetMinutes: 0,
  };
}

/**
 * Fórmula original heurística, não uma nota oficial nem cópia do legado.
 * Baseline 6,2 para quem jogou (titular ou reserva); sem minutos retorna 6.
 * Ações são totais cumulativos da partida, NÃO taxas por 90 minutos: uma ação
 * de um reserva não é inflada pela participação curta. Gols/assistências pesam
 * mais que chutes e passes; erros e cartões têm custos próprios.
 *
 * Contagens positivas repetíveis têm teto por categoria, impedindo notas altas
 * só por passes ou volume de ações fáceis. Defesa/clean sheet favorecem GK/CB/FB;
 * clean sheet cresce linearmente até 90 min, no máximo +0,4 GK / +0,3 CB/FB,
 * apenas sem gol sofrido durante a participação. Não supõe 90 min para reservas.
 * Saves inclui difficultSaves: estes recebem só um adicional, não outra defesa.
 * Passes usam precisão centrada em 75%, confiança até 30 tentativas e faixa
 * [-0,45; +0,25]; mil passes perfeitos não rendem mais que trinta.
 * Limites das contagens negativas só protegem a aritmética de números extremos;
 * a nota final é limitada a 3..10 e arredondada uma única vez para uma decimal.
 */
export function ratePlayer(actions: PlayerActions, position: Position): number {
  for (const key of Object.keys(emptyPlayerActions()) as (keyof PlayerActions)[]) {
    if (!Number.isFinite(actions[key]) || actions[key]! < 0) throw new Error(`Ação de jogador inválida: ${key}.`);
  }
  if (actions.minutes === 0) return 6;
  const defender = position === 'CB' || position === 'FB';
  const keeper = position === 'GK';
  const cap = (value: number, maximum: number) => Math.min(value, maximum);
  let rating = R.baseline
    + cap(actions.goals, 5) * R.goal
    + cap(actions.assists, 4) * R.assist
    + cap(actions.shotsOnTarget, 8) * R.onTarget
    + cap(actions.keyPasses, 8) * R.keyPass
    + cap(actions.tackles, 10) * (defender ? R.tackleDefense : R.tackleOther)
    + cap(actions.interceptions, 10) * (defender ? R.interceptionDefense : R.interceptionOther)
    - cap(actions.shotsOffTarget, 100) * R.offTarget
    - cap(actions.bigChancesMissed, 100) * R.bigMiss
    - cap(actions.errors, 100) * R.error
    - cap(actions.yellowCards, 100) * R.yellow
    - cap(actions.redCards, 100) * R.red;
  if (actions.xgCreated !== undefined) {
    if (!Number.isFinite(actions.xgCreated) || actions.xgCreated < 0) throw new Error('xG criado inválido.');
    rating += Math.min(actions.xgCreated, 2) * R.xgCreated;
  }
  if (actions.xgConverted !== undefined) {
    if (!Number.isFinite(actions.xgConverted) || actions.xgConverted < 0) throw new Error('xG convertido inválido.');
    rating += Math.min(actions.xgConverted, 2) * R.xgConverted;
  }
  if (keeper) {
    rating += cap(actions.saves, 12) * R.save
      + Math.min(actions.difficultSaves, actions.saves, 6) * R.difficultSave;
  }
  if (keeper || defender) {
    rating -= cap(actions.goalsConceded, 100) * (keeper ? R.concededKeeper : R.concededDefense);
    if (actions.goalsConceded === 0) {
      rating += Math.min(actions.cleanSheetMinutes, actions.minutes, 90) / 90 * (keeper ? R.cleanKeeper : R.cleanDefense);
    }
  }
  if (actions.passesAttempted > 0) {
    const accuracy = Math.min(actions.passesCompleted / actions.passesAttempted, 1);
    rating += Math.max(-0.45, Math.min(0.25, accuracy - 0.75)) * Math.min(actions.passesAttempted / 30, 1);
  }
  return Math.round(Math.max(R.min, Math.min(R.max, rating)) * 10) / 10;
}

/** Empate pela nota exibida, depois pelo ID em ordem de código (sem locale/RNG). */
export function selectMvp(players: readonly { id: string; position: Position; actions: PlayerActions }[]): { playerId: string; rating: number } | null {
  let best: { playerId: string; rating: number } | null = null;
  for (const player of players) {
    if (player.actions.minutes <= 0) continue;
    const rating = ratePlayer(player.actions, player.position);
    if (!best || rating > best.rating || (rating === best.rating && player.id < best.playerId)) {
      best = { playerId: player.id, rating };
    }
  }
  return best;
}
