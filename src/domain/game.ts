// Fachada compatível mvp-1; detailed-1 é opt-in por migração explícita.
export { startDetailedMatch, applyMatchDecision, finishDetailedMatch, pitchPlayers } from './matchEngine';
export { migrateCareer, startRound as startDetailedRound, commitRound as commitDetailedRound } from './roundSimulator';
import { clamp, hash, randomStep } from './random';
import { SLOTS, type Career, type Club, type Dataset, type Fixture, type MatchResult, type MatchState, type MatchTeamState, type Mentality, type Player, type Standing } from './types';

export function autoLineup(club: Club): string[] {
  const selected: string[] = [];
  for (const pos of SLOTS) {
    const candidates = club.players.filter(p => !selected.includes(p.id) && (pos === 'GK' ? p.position === 'GK' : p.position !== 'GK'));
    candidates.sort((a, b) => ((b.position === pos ? 1000 : 0) + b.overall) - ((a.position === pos ? 1000 : 0) + a.overall) || a.id.localeCompare(b.id));
    if (!candidates[0]) throw new Error(`Elenco insuficiente: ${club.name}.`);
    selected.push(candidates[0].id);
  }
  return selected;
}
export function validateLineup(club: Club, ids: string[]): string | null {
  if (ids.length !== 11 || new Set(ids).size !== 11) return 'Escale onze jogadores diferentes.';
  const list = ids.map(id => club.players.find(p => p.id === id));
  if (list.some(p => !p)) return 'A escalação contém jogador de outro clube.';
  if (list[0]!.position !== 'GK' || list.slice(1).some(p => p!.position === 'GK')) return 'Use um goleiro no gol e dez jogadores de linha.';
  return null;
}
export function clubStrength(club: Club): number {
  const ids = autoLineup(club);
  return Math.round(ids.reduce((n, id) => n + club.players.find(p => p.id === id)!.overall, 0) / 11);
}
export function createSchedule(ids: string[], doubleRound = true): Fixture[] {
  if (ids.length < 2 || new Set(ids).size !== ids.length) throw new Error('Participantes inválidos.');
  const rotation: (string | null)[] = [...ids];
  if (rotation.length % 2) rotation.push(null);
  const fixtures: Fixture[] = [];
  const turns = rotation.length - 1;
  for (let r = 0; r < turns; r++) {
    for (let i = 0; i < rotation.length / 2; i++) {
      let home = rotation[i], away = rotation[rotation.length - 1 - i];
      if (home === null || away === null) continue;
      if ((i === 0 ? r : i) % 2) [home, away] = [away, home];
      fixtures.push({ id: `r${r + 1}:${home}:${away}`, round: r + 1, homeId: home, awayId: away, result: null });
    }
    rotation.splice(1, 0, rotation.pop()!);
  }
  if (doubleRound) {
    fixtures.push(...fixtures.map(f => ({ id: `r${f.round + turns}:${f.awayId}:${f.homeId}`, round: f.round + turns, homeId: f.awayId, awayId: f.homeId, result: null })));
  }
  return fixtures;
}
export function createCareer(data: Dataset, clubId: string, seed: number): Career {
  if (!data.clubs.some(c => c.id === clubId)) throw new Error('Clube não encontrado.');
  const clubs = structuredClone(data.clubs);
  return { schemaVersion: 1, engineVersion: 'mvp-1', seed: seed >>> 0, source: structuredClone(data.source), competition: structuredClone(data.competition), managedClubId: clubId, clubs, lineup: autoLineup(clubs.find(c => c.id === clubId)!), mentality: 'balanced', round: 1, fixtures: createSchedule(clubs.map(c => c.id), data.competition.doubleRound) };
}
function profile(club: Club, ids: string[], mentality: Mentality): MatchTeamState {
  const error = validateLineup(club, ids); if (error) throw new Error(error);
  const list = ids.map(id => club.players.find(p => p.id === id)!);
  const effective = (p: Player, i: number, attribute: keyof Player['attributes']) => p.attributes[attribute] * (p.position === SLOTS[i] ? 1 : .78);
  const avg = (indices: number[], attr: keyof Player['attributes']) => indices.reduce((s, i) => s + effective(list[i], i, attr), 0) / indices.length;
  return { id: club.id, defense: avg([1, 2, 3, 4], 'defending'), midfield: avg([5, 6, 7], 'passing'), attack: avg([8, 9, 10], 'finishing'), keeper: list[0].attributes.goalkeeping, shooters: list.filter((_, i) => i >= 5).map(p => ({ id: p.id, finishing: p.attributes.finishing })), mentality };
}
export function startMatch(home: Club, away: Club, homeLineup: string[], awayLineup: string[], homeMentality: Mentality, awayMentality: Mentality, seed: number, neutral = false): MatchState {
  return {
    stateVersion: 1, engineVersion: 'mvp-1', minute: 0, rngState: seed >>> 0, neutral,
    home: profile(home, homeLineup, homeMentality), away: profile(away, awayLineup, awayMentality),
    result: { homeGoals: 0, awayGoals: 0, homeStats: { shots: 0, onTarget: 0, xg: 0 }, awayStats: { shots: 0, onTarget: 0, xg: 0 }, events: [], seed: seed >>> 0 },
  };
}
// Snapshot interno confiável, não um importador de arquivos de usuário.
// Copia somente os dados mutáveis; entrada e eventos anteriores não são alterados.
export function advanceMatchMinute(state: MatchState): MatchState {
  if (state.stateVersion !== 1 || state.engineVersion !== 'mvp-1') throw new Error('Versão de estado de partida incompatível.');
  if (!Number.isInteger(state.minute) || state.minute < 0 || state.minute >= 90) throw new Error('A partida não pode avançar além de 90 minutos.');
  if (!Number.isInteger(state.rngState) || state.rngState < 0 || state.rngState > 4294967295) throw new Error('Estado aleatório inválido.');
  let rngState = state.rngState;
  const rng = () => { const next = randomStep(rngState); rngState = next.state; return next.value; };
  const minute = state.minute + 1;
  const result: MatchResult = { ...state.result, homeStats: { ...state.result.homeStats }, awayStats: { ...state.result.awayStats }, events: [...state.result.events] };
  const risk = (t: Mentality) => t === 'attacking' ? .16 : t === 'defensive' ? -.13 : 0;
  for (const side of ['home', 'away'] as const) {
    const p = side === 'home' ? state.home : state.away, q = side === 'home' ? state.away : state.home;
    const stats = side === 'home' ? result.homeStats : result.awayStats;
    // Mesmas fórmulas, ordem de sorteios e ordem mandante/visitante do mvp-1.
    const creation = clamp(.13 * Math.exp((p.midfield - q.midfield) / 90) * (1 + risk(p.mentality) + risk(q.mentality) * .35) * (side === 'home' && !state.neutral ? 1.12 : 1), .035, .28);
    if (rng() >= creation) continue;
    const shooter = p.shooters[Math.min(p.shooters.length - 1, Math.floor(rng() * p.shooters.length))];
    const chanceQuality = clamp(.04 + rng() * .14 + (p.attack - q.defense) / 900 + risk(q.mentality) * .07, .015, .35);
    const probability = clamp(chanceQuality * Math.exp((shooter.finishing - q.keeper) / 160), .01, .5);
    stats.shots++; stats.xg += probability;
    const roll = rng(); const goal = roll < probability;
    if (roll < Math.max(.32, probability)) stats.onTarget++;
    if (goal) side === 'home' ? result.homeGoals++ : result.awayGoals++;
    result.events.push({ minute, teamId: p.id, playerId: shooter.id, type: goal ? 'goal' : 'shot', quality: probability });
  }
  // Arredondar apenas ao encerrar: arredondamento a cada minuto alteraria os saves.
  if (minute === 90) {
    result.homeStats.xg = Math.round(result.homeStats.xg * 100) / 100;
    result.awayStats.xg = Math.round(result.awayStats.xg * 100) / 100;
  }
  return { ...state, minute, rngState, result };
}
export function simulateMatch(home: Club, away: Club, homeLineup: string[], awayLineup: string[], homeMentality: Mentality, awayMentality: Mentality, seed: number, neutral = false): MatchResult {
  let state = startMatch(home, away, homeLineup, awayLineup, homeMentality, awayMentality, seed, neutral);
  while (state.minute < 90) state = advanceMatchMinute(state);
  return state.result;
}
export function advanceRound(career: Career): Career {
  const fixtures = career.fixtures.filter(f => f.round === career.round);
  if (!fixtures.length) throw new Error('A temporada já terminou.');
  if (fixtures.some(f => f.result)) throw new Error('Rodada já processada.');
  const own = career.clubs.find(c => c.id === career.managedClubId)!;
  const error = validateLineup(own, career.lineup); if (error) throw new Error(error);
  const next = structuredClone(career);
  for (const f of next.fixtures.filter(f => f.round === next.round)) {
    const home = next.clubs.find(c => c.id === f.homeId)!, away = next.clubs.find(c => c.id === f.awayId)!;
    const homeOwn = home.id === next.managedClubId, awayOwn = away.id === next.managedClubId;
    f.result = simulateMatch(home, away, homeOwn ? next.lineup : autoLineup(home), awayOwn ? next.lineup : autoLineup(away), homeOwn ? next.mentality : 'balanced', awayOwn ? next.mentality : 'balanced', hash(`${next.seed}:${f.id}`));
  }
  next.round++;
  return next;
}
export function standings(career: Career, competitionId?: string): Standing[] {
  if (career.competitions?.length) {
    const competition = career.competitions.find(c => c.id === (competitionId ?? career.competition.id));
    if (!competition) throw new Error('Competição não encontrada.');
    return standings({ ...career, competitions: undefined, clubs: career.clubs.filter(c=>competition.clubIds.includes(c.id)), fixtures: career.fixtures.filter(f=>f.competitionId===competition.id) });
  }
  const map = new Map(career.clubs.map(c => [c.id, { clubId: c.id, name: c.name, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] } as Standing]));
  for (const f of career.fixtures) {
    if (!f.result) continue;
    const h = map.get(f.homeId)!, a = map.get(f.awayId)!, r = f.result;
    h.played++; a.played++; h.goalsFor += r.homeGoals; h.goalsAgainst += r.awayGoals; a.goalsFor += r.awayGoals; a.goalsAgainst += r.homeGoals;
    if (r.homeGoals === r.awayGoals) { h.draws++; a.draws++; h.points++; a.points++; h.form.push('E'); a.form.push('E'); }
    else { const winner = r.homeGoals > r.awayGoals ? h : a, loser = winner === h ? a : h; winner.wins++; winner.points += 3; loser.losses++; winner.form.push('V'); loser.form.push('D'); }
  }
  return [...map.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.clubId.localeCompare(b.clubId));
}
