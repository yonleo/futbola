import { clamp } from './random';

export type BoardPhilosophy = 'patient' | 'balanced' | 'ambitious';
export interface BoardWarning { type: 'warning' | 'ultimatum'; message: string }
export interface BoardState {
  boardApproval: number;
  fanApproval: number;
  targetPosition: number;
  warnings: BoardWarning[];
  philosophy: BoardPhilosophy;
}
export interface BoardContext {
  position: number;
  clubCount: number;
  pointsRate: number;
  ticketApprovalDelta?: number;
  seasonEnd?: boolean;
}

function bounded(value: number, min: number, max: number, label: string): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} deve estar entre ${min} e ${max}.`);
  }
  return value;
}

function validClubCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Número de clubes inválido.');
}

function validPhilosophy(philosophy: BoardPhilosophy): void {
  if (!['patient', 'balanced', 'ambitious'].includes(philosophy)) throw new RangeError('Filosofia da diretoria inválida.');
}

/** A fresh derived warning set; recovered approval clears stale ultimatums. */
function warningsFor(boardApproval: number, fanApproval: number): BoardWarning[] {
  const warnings: BoardWarning[] = [];
  for (const [label, approval] of [['diretoria', boardApproval], ['torcida', fanApproval]] as const) {
    if (approval < 20) warnings.push({ type: 'ultimatum', message: `Ultimato da ${label}: aprovação crítica.` });
    else if (approval < 35) warnings.push({ type: 'warning', message: `Alerta da ${label}: aprovação baixa.` });
  }
  return warnings;
}

/** Strength is a 0..100 squad rating; division adjusts the reference, not club identity. */
export function createBoard(
  reputation: number,
  strength: number,
  division: number,
  clubCount: number,
  philosophy: BoardPhilosophy = 'balanced',
): BoardState {
  bounded(reputation, 0, 100, 'Reputação');
  bounded(strength, 0, 100, 'Força');
  if (!Number.isSafeInteger(division) || division < 1) throw new RangeError('Divisão inválida.');
  validClubCount(clubCount);
  validPhilosophy(philosophy);
  // The same club is expected to place higher against a lower-division reference.
  const reference = Math.max(25, 72 - (division - 1) * 12);
  const capacity = strength * 0.65 + reputation * 0.35;
  const ambition = philosophy === 'ambitious' ? 0.12 : philosophy === 'patient' ? -0.10 : 0;
  const percentile = clamp(0.5 + (capacity - reference) / 80 + ambition, 0, 1);
  const targetPosition = clamp(Math.round(1 + (1 - percentile) * (clubCount - 1)), 1, clubCount);
  return { boardApproval: 65, fanApproval: 65, targetPosition, warnings: [], philosophy };
}

/** pointsRate is points won / available points (0..1), not points per match. */
export function updateBoard(board: BoardState, context: BoardContext): BoardState {
  validClubCount(context.clubCount);
  validPhilosophy(board.philosophy);
  bounded(board.boardApproval, 0, 100, 'Aprovação da diretoria');
  bounded(board.fanApproval, 0, 100, 'Aprovação da torcida');
  if (!Number.isSafeInteger(board.targetPosition) || board.targetPosition < 1) throw new RangeError('Meta de posição inválida.');
  if (!Number.isSafeInteger(context.position)) throw new RangeError('Posição inválida.');
  bounded(context.position, 1, context.clubCount, 'Posição');
  bounded(context.pointsRate, 0, 1, 'Aproveitamento');
  const ticketDelta = context.ticketApprovalDelta ?? 0;
  bounded(ticketDelta, -100, 100, 'Variação da aprovação por ingresso');

  const targetPosition = Math.min(board.targetPosition, context.clubCount);
  const span = Math.max(1, context.clubCount - 1);
  const positionalPerformance = (targetPosition - context.position) / span;
  const expectedRate = 0.25 + 0.5 * (context.clubCount - targetPosition) / span;
  const performance = clamp(positionalPerformance * 0.7 + (context.pointsRate - expectedRate) * 0.3, -1, 1);
  const patience = board.philosophy === 'patient' ? 0.65 : board.philosophy === 'ambitious' ? 1.35 : 1;
  const periodWeight = context.seasonEnd ? 18 : 4;
  const boardDelta = performance * periodWeight * (performance < 0 ? patience : 1);
  const fanDelta = performance * (context.seasonEnd ? 14 : 5) + ticketDelta;
  const boardApproval = clamp(board.boardApproval + boardDelta, 0, 100);
  const fanApproval = clamp(board.fanApproval + fanDelta, 0, 100);
  return {
    boardApproval, fanApproval, targetPosition, philosophy: board.philosophy,
    warnings: warningsFor(boardApproval, fanApproval),
  };
}

/** Use for fan-only effects so warnings cannot remain stale between matches. */
export function changeFanApproval(board: BoardState, delta: number): BoardState {
  bounded(board.boardApproval, 0, 100, 'Aprovação da diretoria');
  bounded(board.fanApproval, 0, 100, 'Aprovação da torcida');
  bounded(delta, -100, 100, 'Variação da aprovação da torcida');
  const fanApproval = clamp(board.fanApproval + delta, 0, 100);
  return { ...board, fanApproval, warnings: warningsFor(board.boardApproval, fanApproval) };
}
