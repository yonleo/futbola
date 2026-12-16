import { assertNoOverlaps, competitionSchedule, isModernCareer, normalizedCompetitions, validateCompetitions } from './architecture';
import { createEconomy, applyRoundEconomy } from './economy';
import { createCareer } from './game';
import type { Dataset, ModernDataset } from './types';
import type { ModernCareer } from './detailedTypes';
export { isModernCareer, requireManager, addHumanManager, setManagerLineup, setManagerTactics, setManagerTrainingFocus } from './architecture';
export type { ManagerActor } from './architecture';
export { updateStadiumCapacity } from './economy';
import { currentClubs, ratingTotals, simulationFingerprint } from './management';
import { autoLineup, standings } from './game';
import { hash } from './random';
import { getPlayerAttributes } from './attributes';
import { recoverPlayerEnergy } from './energy';
import { developPlayer, TRAINING_FOCI, type TrainingFocus } from './development';
import { DEFAULT_TACTICS } from './tactics';
import { startDetailedMatch, stepMinute as stepMatchMinute, applyMatchDecision, pauseMatch, resumeMatch } from './matchEngine';
import type { Career, Club, Standing } from './types';
import type { DetailedCareer, DetailedRound, PlayerCareerRecord, RoundDecision } from './detailedTypes';
export type { DetailedCareer, DetailedRound, RoundDecision } from './detailedTypes';

// Todas as entradas vêm do contrato de carreira validado; snapshots transitórios não são arquivos públicos.
export function migrateCareer(career: Career): DetailedCareer {
  const players: Record<string, PlayerCareerRecord> = {};
  for (const club of career.clubs) for (const player of club.players) players[player.id] = { energy: 100, goals: 0, assists: 0, yellowCards: 0, redCards: 0, suspendedGames: 0, yellowCycle: 0 };
  for (const fixture of career.fixtures) for (const event of fixture.result?.events ?? []) if (event.type === 'goal') players[event.playerId].goals++;
  return { schemaVersion: 2, engineVersion: 'detailed-1', simulationModel: 'events-1', origin: structuredClone(career), round: career.round, results: {}, players, tactics: { ...DEFAULT_TACTICS, mentality: career.mentality } };
}
// The classic constructor stays untouched: only this API starts the new architecture.
export function createModernCareer(dataset: Dataset | ModernDataset, clubId: string, seed: number, name = 'Treinador'): ModernCareer {
  const competitions = normalizedCompetitions(dataset);
  validateCompetitions(competitions, dataset.clubs.map(c => c.id));
  if (!competitions.some(c => c.clubIds.includes(clubId))) throw new Error('Clube não participante.');
  if (!name.trim() || name.length > 200) throw new Error('Nome de treinador inválido.');
  const compatibility: Dataset = dataset.schemaVersion === 1 ? dataset : {
    schemaVersion: 1, source: { name: dataset.source.name.slice(0,100), version: dataset.source.version.slice(0,40), sha256: '0'.repeat(64), license: 'local-package' },
    competition: competitions[0], clubs: dataset.clubs,
  };
  const origin = createCareer(compatibility, clubId, seed);
  const humanManagers = [{ id: 'manager-1', name: name.trim(), clubId }];
  origin.competition = { id: origin.competition.id, name: origin.competition.name, season: origin.competition.season, selection: origin.competition.selection, doubleRound: origin.competition.doubleRound };
  origin.competitions = structuredClone(competitions); origin.humanManagers = structuredClone(humanManagers);
  origin.fixtures = competitionSchedule(competitions);
  const base = activateIndividualAttributes(migrateCareer(origin));
  return { ...base, architectureVersion: 'multi-club-1', schemaVersion: 3, competitions, humanManagers,
    ...(dataset.schemaVersion === 2 ? { datasetSource: structuredClone(dataset.source), datasetNamespace: dataset.namespace, ...(dataset.provenance ? { datasetProvenance: structuredClone(dataset.provenance) } : {}) } : {}),
    managerStates: { 'manager-1': { lineup: [...origin.lineup], tactics: { ...base.tactics }, trainingFocus: 'balanced' } },
    management: { startedRound: 1, watchlist: [], transfers: [], ratingTotals: {}, economy: createEconomy(origin.clubs) } };
}
// Explicit opt-in; importing or resuming an old career never activates this model.
export function activateIndividualAttributes(career: DetailedCareer): DetailedCareer {
  if (career.simulationModel === 'attributes-1' && career.attributeDevelopment) return career;
  const players = Object.fromEntries(currentClubs(career).flatMap(club => club.players.map(player =>
    [player.id, { attributes: { ...getPlayerAttributes(player) }, lastDelta: {}, overallDelta: 0 }])));
  return { ...structuredClone(career), simulationModel: 'attributes-1', attributeDevelopment: { model: 'attributes-1', players, focus: 'balanced' } };
}
export function setTrainingFocus(career: DetailedCareer, focus: TrainingFocus): DetailedCareer {
  if (isModernCareer(career)) throw new Error('Use setManagerTrainingFocus com treinador e clube explícitos.');
  if (career.simulationModel !== 'attributes-1' || !career.attributeDevelopment || !Object.hasOwn(TRAINING_FOCI, focus)) throw new Error('Foco de treino inválido ou atributos não ativados.');
  return { ...career, attributeDevelopment: { ...career.attributeDevelopment, focus } };
}
function eligibleClub(club: Club, career: DetailedCareer): Club {
  return { ...club, players: club.players.filter(player => career.players[player.id].suspendedGames === 0) };
}
export function startRound(career: DetailedCareer): DetailedRound {
  const fixtures = career.origin.fixtures.filter(fixture => fixture.round === career.round);
  if (isModernCareer(career)) assertNoOverlaps(career.origin.fixtures);
  if (!fixtures.length) throw new Error('A temporada já terminou.');
  if (fixtures.some(fixture => fixture.result || career.results[fixture.id])) throw new Error('Rodada já processada.');
  const energy = Object.fromEntries(Object.entries(career.players).map(([id, record]) => [id, record.energy]));
  return { stateVersion: 2, engineVersion: 'detailed-1', round: career.round, minute: 0, status: 'playing', managedClubId: career.origin.managedClubId,
    ...(isModernCareer(career) ? { humanManagers: structuredClone(career.humanManagers) } : {}),
    careerFingerprint: simulationFingerprint(career), matches: fixtures.map(fixture => {
      const home = eligibleClub(currentClubs(career).find(club => club.id === fixture.homeId)!, career);
      const away = eligibleClub(currentClubs(career).find(club => club.id === fixture.awayId)!, career);
      const homeManager = isModernCareer(career) ? career.humanManagers.find(m => m.clubId === home.id) : undefined;
      const awayManager = isModernCareer(career) ? career.humanManagers.find(m => m.clubId === away.id) : undefined;
      const ownHome = isModernCareer(career) ? !!homeManager : home.id === career.origin.managedClubId, ownAway = isModernCareer(career) ? !!awayManager : away.id === career.origin.managedClubId;
      const selection = (club: Club, manager: typeof homeManager) => {
        const selected = isModernCareer(career) && manager ? career.managerStates[manager.id].lineup : career.lineup ?? career.origin.lineup;
        return selected.every(id => club.players.some(p => p.id === id)) ? [...selected] : autoLineup(club);
      };
      return { fixtureId: fixture.id, state: startDetailedMatch(home, away, {
        seed: hash(`${career.origin.seed}:${fixture.id}`), initialEnergy: energy, simulationModel: career.simulationModel ?? 'legacy', competitionId: fixture.competitionId ?? career.origin.competition.id,
        homeLineup: ownHome ? selection(home, homeManager) : autoLineup(home), awayLineup: ownAway ? selection(away, awayManager) : autoLineup(away),
        homeTactics: homeManager && isModernCareer(career) ? career.managerStates[homeManager.id].tactics : ownHome ? career.tactics : DEFAULT_TACTICS, awayTactics: awayManager && isModernCareer(career) ? career.managerStates[awayManager.id].tactics : ownAway ? career.tactics : DEFAULT_TACTICS,
        homeAI: !ownHome, awayAI: !ownAway,
      }) };
    }) };
}
export function pauseRound(round: DetailedRound): DetailedRound {
  return round.status === 'finished' ? round : { ...round, status: 'paused', matches: round.matches.map(match => ({ ...match, state: pauseMatch(match.state) })) };
}
export function resumeRound(round: DetailedRound): DetailedRound {
  return round.status === 'finished' ? round : { ...round, status: 'playing', matches: round.matches.map(match => ({ ...match, state: resumeMatch(match.state) })) };
}
export function decideRound(round: DetailedRound, decision: RoundDecision): DetailedRound {
  if (round.status === 'finished') throw new Error('A rodada já terminou.');
  const match = round.matches.find(match => match.fixtureId === decision.fixtureId);
  if (!match) throw new Error('Partida não encontrada.');
  const manager = round.humanManagers?.find(m => m.id === decision.managerId && m.clubId === decision.clubId);
  if (round.humanManagers && !manager) throw new Error('Treinador não autorizado para este clube.');
  const clubId = manager?.clubId ?? round.managedClubId;
  const side = match.state.home.id === clubId ? 'home' : match.state.away.id === clubId ? 'away' : null;
  if (!side) throw new Error('Só é possível controlar o próprio clube.');
  const state = applyMatchDecision(match.state, side, decision.command);
  return { ...round, matches: round.matches.map(item => item === match ? { ...item, state } : item) };
}
export function stepMinute(round: DetailedRound): DetailedRound {
  if (round.status === 'paused') return round;
  if (round.status === 'finished') throw new Error('A rodada já terminou.');
  const matches = round.matches.map(match => ({ ...match, state: match.state.status === 'finished' ? match.state : stepMatchMinute(match.state) }));
  return { ...round, minute: round.minute + 1, status: matches.every(match => match.state.status === 'finished') ? 'finished' : 'playing', matches };
}
export function finishRound(round: DetailedRound): DetailedRound {
  round = resumeRound(round);
  while (round.status !== 'finished') round = stepMinute(round);
  return round;
}
export function commitRound(career: DetailedCareer, round: DetailedRound): DetailedCareer {
  if (round.status !== 'finished' || career.round !== round.round || round.careerFingerprint !== simulationFingerprint(career)) throw new Error('Rodada incompleta, carreira alterada ou fechamento repetido.');
  const expected = career.origin.fixtures.filter(fixture => fixture.round === career.round);
  if (expected.length !== round.matches.length || new Set(round.matches.map(match => match.fixtureId)).size !== expected.length) throw new Error('Partidas da rodada inconsistentes.');
  let next = structuredClone(career);
  for (const fixture of expected) {
    const match = round.matches.find(match => match.fixtureId === fixture.id)?.state;
    if (!match || match.status !== 'finished' || match.home.id !== fixture.homeId || match.away.id !== fixture.awayId || match.result.seed !== hash(`${career.origin.seed}:${fixture.id}`) || next.results[fixture.id]) throw new Error('Partida inconsistente ou já registrada.');
    next.results[fixture.id] = structuredClone(match.result);
    for (const team of [match.home, match.away]) {
      for (const clubPlayer of currentClubs(career).find(club => club.id === team.id)!.players) {
        const record = next.players[clubPlayer.id];
        // Suspensão cumprida apenas se o clube disputou esta rodada.
        if (record.suspendedGames > 0) record.suspendedGames--;
      }
      for (const player of Object.values(team.players)) {
        const record = next.players[player.player.id], actions = player.actions;
        record.energy = player.energy; record.goals += actions.goals; record.assists += actions.assists;
        record.yellowCards += actions.yellowCards; record.redCards += actions.redCards;
        record.yellowCycle += actions.yellowCards;
        record.suspendedGames += actions.redCards + Math.floor(record.yellowCycle / 3);
        record.yellowCycle %= 3;
      }
      if (isModernCareer(next)) {
        const manager = next.humanManagers.find(m => m.clubId === team.id);
        if (manager) next.managerStates[manager.id].tactics = structuredClone(team.tactics);
      } else if (team.id === career.origin.managedClubId) next.tactics = structuredClone(team.tactics);
    }
  }
  if (next.simulationModel === 'attributes-1' && next.attributeDevelopment) {
    const participation = new Map(round.matches.flatMap(({ state }) => [state.home, state.away].flatMap(team =>
      Object.values(team.players).map(player => [player.player.id, { minutes: player.actions.minutes, rating: player.rating }] as const))));
    // One deterministic development per roster member and committed round, including
    // unused substitutes/suspended players with zero real minutes (training only).
    for (const club of currentClubs(career)) for (const player of club.players) {
      const played = participation.get(player.id) ?? { minutes: 0, rating: 6 };
      const evolved = developPlayer(player, { seed: hash(`${career.origin.seed}:development:${career.round}:${player.id}`), ...played,
        focus: isModernCareer(next) ? (next.humanManagers.find(m => m.clubId === club.id) ? next.managerStates[next.humanManagers.find(m => m.clubId === club.id)!.id].trainingFocus : 'balanced') : club.id === career.origin.managedClubId ? next.attributeDevelopment.focus : 'balanced', phase: 'round', round: career.round });
      next.attributeDevelopment.players[player.id] = { attributes: { ...getPlayerAttributes(evolved.player) }, lastDelta: { ...evolved.development.deltas }, overallDelta: evolved.development.overallDelta };
    }
  }
  // Recuperação entre rodadas não acontece aqui: o fechamento preserva o cansaço real.
  // Descanso é uma decisão explícita de calendário, para não recuperar duas vezes.
  if (next.management) next.management.ratingTotals = ratingTotals(next);
  if (isModernCareer(next)) next = applyRoundEconomy(next, career.round, currentClubs(career));
  next.round++;
  return next;
}
export function recoverPlayers(career: DetailedCareer, days: number): DetailedCareer {
  if (!Number.isInteger(days) || days < 0 || days > 30) throw new Error('Dias de recuperação devem estar entre 0 e 30.');
  const next = structuredClone(career);
  if (career.simulationModel === 'attributes-1') {
    for (const club of currentClubs(career)) for (const player of club.players) {
      next.players[player.id].energy = recoverPlayerEnergy(player, next.players[player.id].energy, days);
    }
  } else for (const record of Object.values(next.players)) record.energy = Math.min(100, record.energy + days * 8);
  return next;
}
// Agenda provisória explícita: uma recuperação de três dias por rodada, inclusive folga.
export function prepareNextRound(career: DetailedCareer): DetailedCareer {
  if (career.restedRound === career.round) return career;
  return { ...recoverPlayers(career, 3), restedRound: career.round };
}
export function detailedStandings(career: DetailedCareer, competitionId?: string): Standing[] {
  if (isModernCareer(career)) {
    const competition = career.competitions.find(c => c.id === (competitionId ?? career.competitions[0].id));
    if (!competition) throw new Error('Competição não encontrada.');
    const projected = { ...career, architectureVersion: undefined, origin: { ...career.origin,
      competition, competitions: undefined, clubs: career.origin.clubs.filter(c => competition.clubIds.includes(c.id)),
      fixtures: career.origin.fixtures.filter(f => f.competitionId === competition.id) } };
    return detailedStandings(projected);
  }
  const table = new Map(standings(career.origin).map(row => [row.clubId, structuredClone(row)]));
  for (const fixture of career.origin.fixtures) {
    const result = career.results[fixture.id]; if (!result) continue;
    const home = table.get(fixture.homeId)!, away = table.get(fixture.awayId)!;
    home.played++; away.played++;
    home.goalsFor += result.homeGoals; home.goalsAgainst += result.awayGoals;
    away.goalsFor += result.awayGoals; away.goalsAgainst += result.homeGoals;
    if (result.homeGoals === result.awayGoals) { home.points++; away.points++; home.draws++; away.draws++; home.form.push('E'); away.form.push('E'); }
    else { const winner = result.homeGoals > result.awayGoals ? home : away, loser = winner === home ? away : home; winner.wins++; winner.points += 3; loser.losses++; winner.form.push('V'); loser.form.push('D'); }
  }
  return [...table.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.clubId.localeCompare(b.clubId));
}
export function topScorers(career: DetailedCareer) {
  return career.origin.clubs.flatMap(club => club.players.map(player => ({ playerId: player.id, clubId: club.id, name: player.name, goals: career.players[player.id].goals, assists: career.players[player.id].assists })))
    .filter(player => player.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.playerId.localeCompare(b.playerId));
}
