import { autoLineup, createSchedule, validateLineup } from './game';
import { DEFAULT_TACTICS, validateTactics, type Tactics } from './tactics';
import type { Career, Competition, Dataset, HumanManager, ModernDataset } from './types';
import type { DetailedCareer, ManagerState, ModernCareer } from './detailedTypes';
import type { TrainingFocus } from './development';
import { TRAINING_FOCI } from './development';

export interface ManagerActor { managerId: string; clubId: string }
export function isModernCareer(career: DetailedCareer): career is ModernCareer { return career.architectureVersion === 'multi-club-1'; }
export function requireManager(career: DetailedCareer, actor?: ManagerActor): HumanManager {
  if (!isModernCareer(career)) return { id: 'legacy', name: 'Treinador', clubId: career.origin.managedClubId };
  const manager = career.humanManagers.find(item => item.id === actor?.managerId && item.clubId === actor.clubId);
  if (!manager) throw new Error('Informe managerId e clubId de um treinador humano autorizado.');
  return manager;
}
export function validateCompetitions(competitions: Competition[], clubIds: string[]): void {
  if (!competitions.length || competitions.length > 32 || new Set(competitions.map(c => c.id)).size !== competitions.length) throw new Error('Competições inválidas.');
  const memberships = competitions.flatMap(c => c.clubIds);
  if (new Set(memberships).size !== memberships.length) throw new Error('Calendário sobreposto: clube em múltiplas competições ativas não suportado.');
  for (const c of competitions) {
    if (!c.id || !c.name || !Number.isSafeInteger(c.season) || c.season < 1900 || c.season > 3000 || typeof c.selection !== 'string' || typeof c.doubleRound !== 'boolean' ||
      !Number.isSafeInteger(c.tier) || c.tier < 1 || !Number.isSafeInteger(c.promotionSlots) || c.promotionSlots < 0 || !Number.isSafeInteger(c.relegationSlots) || c.relegationSlots < 0 ||
      c.promotionSlots + c.relegationSlots > c.clubIds.length || c.clubIds.length < 2 || c.clubIds.length > 32 || new Set(c.clubIds).size !== c.clubIds.length || c.clubIds.some(id => !clubIds.includes(id))) throw new Error('Participantes ou metadados de competição inválidos.');
  }
}
export function competitionSchedule(competitions: Competition[]): Career['fixtures'] {
  const fixtures = competitions.flatMap(c => createSchedule(c.clubIds, c.doubleRound).map(f => ({ ...f, id: `${c.id}/${f.id}`, competitionId: c.id })));
  assertNoOverlaps(fixtures);
  return fixtures.sort((a, b) => a.round - b.round || a.competitionId!.localeCompare(b.competitionId!) || a.id.localeCompare(b.id));
}
export function assertNoOverlaps(fixtures: Career['fixtures']): void {
  const occupied = new Set<string>();
  for (const f of fixtures) for (const club of [f.homeId, f.awayId]) {
    const key = `${f.round}:${club}`;
    if (occupied.has(key)) throw new Error('Clube com dois jogos na mesma rodada: calendário sobreposto não suportado.');
    occupied.add(key);
  }
}
export function normalizedCompetitions(dataset: Dataset | ModernDataset): Competition[] {
  if (dataset.competitions?.length) return structuredClone(dataset.competitions);
  if (dataset.schemaVersion !== 1) throw new Error('Dataset sem competições.');
  return [{ ...dataset.competition, tier: 1, promotionSlots: 0, relegationSlots: 0, clubIds: dataset.clubs.map(c => c.id) }];
}
export function addHumanManager(career: DetailedCareer, manager: HumanManager): ModernCareer {
  if (!isModernCareer(career)) throw new Error('Multijogador exige uma carreira da arquitetura atual.');
  if (career.round !== 1 || Object.keys(career.results).length || career.management.transfers.length || career.management.economy.ledger.length) throw new Error('Defina os treinadores antes da primeira operação da carreira.');
  if (!manager.id.trim() || ['__proto__', 'prototype', 'constructor'].includes(manager.id) || manager.id.length > 200 || !manager.name.trim() || manager.name.length > 200 || career.humanManagers.length >= 4 || career.humanManagers.some(m => m.id === manager.id || m.clubId === manager.clubId)) throw new Error('Use de um a quatro treinadores com IDs e clubes distintos.');
  const club = career.origin.clubs.find(c => c.id === manager.clubId);
  if (!club || !career.competitions.some(c => c.clubIds.includes(club.id))) throw new Error('Clube participante não encontrado.');
  const next = structuredClone(career);
  next.humanManagers.push(structuredClone(manager));
  next.origin.humanManagers = structuredClone(next.humanManagers);
  next.managerStates[manager.id] = { lineup: autoLineup(club), tactics: { ...DEFAULT_TACTICS }, trainingFocus: 'balanced' };
  return next;
}
export function setManagerLineup(career: DetailedCareer, actor: ManagerActor, lineup: string[]): DetailedCareer {
  const manager = requireManager(career, actor);
  // Ownership is supplied by the caller-facing management adapter to avoid a module cycle.
  const club = career.origin.clubs.find(c => c.id === manager.clubId)!;
  const ownership = new Map(career.origin.clubs.flatMap(c => c.players.map(p => [p.id, c.id])));
  for (const transfer of career.management?.transfers ?? []) ownership.set(transfer.playerId, transfer.to);
  const players = career.origin.clubs.flatMap(c => c.players).filter(p => ownership.get(p.id) === club.id).map(p => ({ ...p, clubId: club.id }));
  const error = validateLineup({ ...club, players }, lineup); if (error) throw new Error(error);
  if (!isModernCareer(career)) return { ...career, lineup: [...lineup] };
  return { ...career, managerStates: { ...career.managerStates, [manager.id]: { ...career.managerStates[manager.id], lineup: [...lineup] } } };
}
export function setManagerTactics(career: DetailedCareer, actor: ManagerActor, tactics: Tactics): DetailedCareer {
  const manager = requireManager(career, actor), valid = validateTactics(tactics);
  if (!isModernCareer(career)) return { ...career, tactics: valid };
  return { ...career, managerStates: { ...career.managerStates, [manager.id]: { ...career.managerStates[manager.id], tactics: valid } } };
}
export function setManagerTrainingFocus(career: DetailedCareer, actor: ManagerActor, focus: TrainingFocus): DetailedCareer {
  const manager = requireManager(career, actor);
  if (!Object.hasOwn(TRAINING_FOCI, focus) || !career.attributeDevelopment) throw new Error('Foco de treino inválido.');
  if (!isModernCareer(career)) return { ...career, attributeDevelopment: { ...career.attributeDevelopment, focus } };
  return { ...career, managerStates: { ...career.managerStates, [manager.id]: { ...career.managerStates[manager.id], trainingFocus: focus } } };
}
export function managerState(career: ModernCareer, manager: HumanManager): ManagerState {
  const state = career.managerStates[manager.id]; if (!state) throw new Error('Estado de treinador ausente.'); return state;
}
