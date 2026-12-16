import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import {
  startDetailedMatch, stepMinute, finishDetailedMatch, applyMatchDecision,
  pauseMatch, resumeMatch, teamStrength,
} from '../src/domain/matchEngine';
import { DEFAULT_TACTICS, FORMATIONS } from '../src/domain/tactics';
import type { Tactics } from '../src/domain/tactics';
import type { Club, Dataset, Player, Position } from '../src/domain/types';
import type { DetailedEvent, DetailedMatch, DetailedStats, MatchOptions, Side } from '../src/domain/detailedTypes';

// Calibration tests, NOT golden scores or fitted coefficients. Every aggregate
// uses the same 200 uint32 seeds, neutral ground and explicitly disabled AI.
// IDs/metadata originate in the local public dataset; no personal save is read.
const RUNS = 200;
const SEEDS = Array.from({ length: RUNS }, (_, i) => (0x51f15e + Math.imul(i + 1, 0x9e3779b1)) >>> 0);
const SIDES = ['home', 'away'] as const;
const publicPlayers = (data as Dataset).clubs.flatMap(club => club.players);
const attributes: (keyof Player['attributes'])[] = ['passing', 'finishing', 'defending', 'goalkeeping', 'stamina'];
const slots = FORMATIONS['4-3-3'].map(slot => slot.position);

function syntheticClub(id: string, level = 65): Club {
  const base = (data as Dataset).clubs[0];
  // Two complete, position-matched elevens guarantee a real bench, including GK.
  const players = [...slots, ...slots].map((position, index): Player => {
    const source = publicPlayers.find(player => player.position === position);
    assert(source, `base pública sem posição ${position}`);
    return {
      ...structuredClone(source), id: `${id}-p${String(index).padStart(2, '0')}`,
      clubId: id, name: `Synthetic ${position} ${index}`, position,
      age: 26, potential: level, overall: level, sourceStarter: index < 11,
      traits: [], attributes: { passing: level, finishing: level, defending: level, goalkeeping: level, stamina: 70 },
    };
  });
  return { ...structuredClone(base), id, name: `Synthetic ${id}`, reputation: 50, sourceLevel: 1, players };
}
const equalHome = syntheticClub('causal-home');
const equalAway = syntheticClub('causal-away');
const lineup = (club: Club) => club.players.slice(0, 11).map(player => player.id);
function changedAttribute(club: Club, positions: Position[], key: keyof Player['attributes'], value: number): Club {
  const next = structuredClone(club);
  for (const player of next.players) if (positions.includes(player.position)) player.attributes[key] = value;
  return next;
}
function start(seed: number, home = equalHome, away = equalAway, options: Partial<MatchOptions> = {}): DetailedMatch {
  const state = startDetailedMatch(home, away, {
    ...options, seed, neutral: true, homeAI: false, awayAI: false,
    homeLineup: lineup(home), awayLineup: lineup(away),
  });
  // A fixed legal stoppage horizon isolates contrasts and makes every last-30
  // comparison exactly minute 60 -> 95 (not a different duration per seed).
  state.endMinute = 95;
  return state;
}
function until(state: DetailedMatch, minute: number): DetailedMatch {
  while (state.minute < minute) state = stepMinute(state);
  return state;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function statsOf(state: DetailedMatch, side: Side): DetailedStats {
  return side === 'home' ? state.result.homeStats : state.result.awayStats;
}
const goalsOf = (state: DetailedMatch, side: Side) => side === 'home' ? state.result.homeGoals : state.result.awayGoals;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const rounded = (value: number) => Math.round(value * 10000) / 10000;
function playingEnergy(state: DetailedMatch, side: Side): number {
  return mean(Object.values(state[side].players).filter(player => player.status === 'playing').map(player => player.energy));
}
function range(value: number, low: number, high: number, label: string) {
  assert(Number.isFinite(value) && value >= low && value <= high, `${label}: ${value}; esperado [${low}, ${high}]`);
}
function more(value: number, reference: number, factor: number, label: string) {
  assert(value > reference * factor, `${label}: ${value} versus ${reference}; razão deve superar ${factor}`);
}

interface SideMetrics {
  goals: number; shots: number; onTarget: number; blockedShots: number; xg: number;
  possession: number; passes: number; completedPasses: number; offensiveRecoveries: number;
  energy: number; rating: number;
}
interface Report {
  scenario: string; games: number; window: string; meanGoals: number; nilNil: number;
  blowoutsMarginAtLeast4: number; meanShots: number; meanXg: number;
  homeWin: number; draw: number; awayWin: number;
  home: SideMetrics; away: SideMetrics;
  ratings: { min: number; max: number; at3: number; at10: number };
}
interface Observation { final: DetailedMatch; checkpoint?: DetailedMatch }

// Return diagnostic strings instead of throwing inside the batch: the complete
// summary is printed even when the new implementation needs calibration.
function violations(state: DetailedMatch): string[] {
  const errors: string[] = [];
  const check = (condition: boolean, message: string) => { if (!condition) errors.push(message); };
  check(state.simulationModel === 'events-1' && state.result.simulationModel === 'events-1', 'marcadores events-1 ausentes');
  check(state.status === 'finished' && state.minute === state.endMinute, 'finalização inconsistente');
  check(Math.abs(state.result.homeStats.possession + state.result.awayStats.possession - 100) < 1e-6, 'posse não soma 100');
  const events = state.result.events;
  check(new Set(events.map(event => event.id)).size === events.length, 'IDs de evento duplicados');
  check(events.every((event, index) => event.minute >= 0 && event.minute <= state.minute && (!index || event.minute >= events[index - 1].minute)), 'ordem/minuto de evento inválido');
  check(state.result.momentumByMinute.length === state.minute, 'momentum não cobre todos os minutos');
  for (const side of SIDES) {
    const stats = statsOf(state, side), opposite = side === 'home' ? 'away' : 'home';
    const ownEvents = events.filter(event => event.teamId === state[side].id);
    // A goal is itself the successful shot event, never a second attempt.
    const shots = ownEvents.filter(event => event.type === 'shot' || event.type === 'goal');
    const goals = ownEvents.filter(event => event.type === 'goal');
    check(Number.isInteger(stats.blockedShots) && stats.blockedShots! >= 0, `${side}: blockedShots ausente/inválido`);
    check(Number.isInteger(stats.offensiveRecoveries) && stats.offensiveRecoveries! >= 0, `${side}: offensiveRecoveries ausente/inválido`);
    check(shots.length === stats.shots, `${side}: tiros não conciliam com eventos shot`);
    check(shots.every(event => ['goal', 'save', 'offTarget', 'blocked'].includes(event.outcome ?? '')), `${side}: shot sem outcome`);
    check(shots.filter(event => event.outcome === 'blocked').length === stats.blockedShots, `${side}: bloqueios não conciliam`);
    check(shots.filter(event => event.outcome === 'offTarget').length === stats.offTarget, `${side}: tiros fora não conciliam`);
    check(shots.filter(event => event.outcome === 'save' || event.outcome === 'goal').length === stats.onTarget, `${side}: tiros no alvo não conciliam`);
    check(stats.shots === stats.onTarget + stats.offTarget + (stats.blockedShots ?? 0), `${side}: partição dos tiros inválida`);
    check(goals.length === goalsOf(state, side) && shots.filter(event => event.outcome === 'goal').length === goals.length, `${side}: gols sem chute causal`);
    check(goals.every(goal => goal.outcome === 'goal'), `${side}: gol sem outcome goal`);
    check(shots.every(shot => !!shot.sequenceId && ownEvents.some(event => event.type === 'recovery' && event.sequenceId === shot.sequenceId && events.indexOf(event) < events.indexOf(shot))), `${side}: finalização sem recuperação causal na sequência`);
    check(stats.saves === statsOf(state, opposite).onTarget - goalsOf(state, opposite), `${side}: defesas não conciliam`);
    check(stats.passesCompleted <= stats.passesAttempted && stats.passesCompleted >= 0, `${side}: passes inválidos`);
    check(Number.isFinite(stats.xg) && stats.xg >= 0, `${side}: xG inválido`);
    check(shots.every(event => typeof event.quality === 'number' && event.quality >= 0 && event.quality <= 1), `${side}: qualidade inválida`);
    check(Math.abs(stats.xg - shots.reduce((sum, event) => sum + (event.quality ?? 0), 0)) <= .001, `${side}: xG não concilia com chutes`);
    check(ownEvents.filter(event => event.type === 'yellow').length === stats.yellowCards && ownEvents.filter(event => event.type === 'red').length === stats.redCards, `${side}: cartões não conciliam`);
    for (const card of ownEvents.filter(event => event.type === 'yellow' || event.type === 'red')) {
      check(ownEvents.some(event => event.type === 'foul' && event.minute === card.minute && event.playerId === card.playerId && events.indexOf(event) < events.indexOf(card)), `${side}: cartão sem falta causal`);
    }
    const players = Object.values(state[side].players);
    check(players.every(player => Number.isFinite(player.energy) && player.energy >= 0 && player.energy <= 100), `${side}: energia fora de 0..100`);
    check(players.reduce((sum, player) => sum + player.actions.goals, 0) === goalsOf(state, side), `${side}: gols individuais inconsistentes`);
    check(players.reduce((sum, player) => sum + player.actions.passesAttempted, 0) === stats.passesAttempted, `${side}: passes individuais inconsistentes`);
    check(players.reduce((sum, player) => sum + player.actions.passesCompleted, 0) === stats.passesCompleted, `${side}: passes completos individuais inconsistentes`);
    check(players.reduce((sum, player) => sum + player.actions.saves, 0) === stats.saves, `${side}: defesas individuais inconsistentes`);
    check(players.filter(player => player.status === 'sentOff').every(player => !state[side].lineup.includes(player.player.id)), `${side}: expulso em campo`);
  }
  check(events.every(event => SIDES.some(side => state[side].id === event.teamId)), 'evento de equipe desconhecida');
  check(events.every(event => !event.zone || ['defensive', 'midfield', 'attacking'].includes(event.zone)), 'zona inválida');
  check(events.every(event => !event.phase || ['recovery', 'progression', 'creation', 'finish', 'restart'].includes(event.phase)), 'fase inválida');
  const ratings = Object.values(state.result.ratings);
  const participants = SIDES.flatMap(side => Object.values(state[side].players)).filter(player => player.actions.minutes > 0);
  check(participants.every(player => typeof state.result.ratings[player.player.id] === 'number') && ratings.every(rating => Number.isFinite(rating) && rating >= 3 && rating <= 10 && Math.abs(rating * 10 - Math.round(rating * 10)) < 1e-8), 'notas ausentes ou fora de 3..10/uma decimal');
  check(!!state.result.mvp && state.result.ratings[state.result.mvp.playerId] === state.result.mvp.rating, 'MVP inconsistente');
  return errors;
}

function sideMetrics({ final, checkpoint }: Observation, side: Side): SideMetrics {
  const stats = statsOf(final, side), before = checkpoint ? statsOf(checkpoint, side) : undefined;
  const difference = (key: 'shots' | 'onTarget' | 'xg' | 'passesAttempted' | 'passesCompleted' | 'blockedShots' | 'offensiveRecoveries') => (stats[key] ?? NaN) - (before ? before[key] ?? NaN : 0);
  const players = Object.values(final[side].players).filter(player => player.actions.minutes > 0);
  return {
    goals: goalsOf(final, side) - (checkpoint ? goalsOf(checkpoint, side) : 0),
    shots: difference('shots'), onTarget: difference('onTarget'), blockedShots: difference('blockedShots'), xg: difference('xg'),
    // Possession is a rate, so subtract accumulated units, never percentages.
    possession: checkpoint ? (stats.possessionUnits - before!.possessionUnits) / (final.minute - checkpoint.minute) * 100 : stats.possession,
    passes: difference('passesAttempted'), completedPasses: difference('passesCompleted'),
    offensiveRecoveries: difference('offensiveRecoveries'), energy: playingEnergy(final, side),
    rating: mean(players.map(player => final.result.ratings[player.player.id])),
  };
}
const batchInvariantFailures: { scenario: string; failures: string[] }[] = [];
function batch(scenario: string, run: (seed: number) => Observation, window = '0->95'): Report {
  // Retain numeric summaries only: hundreds of complete event histories would
  // turn a calibration run into a memory benchmark instead of a football test.
  const home: SideMetrics[] = [], away: SideMetrics[] = [], allRatings: number[] = [];
  const problems = new Set<string>();
  for (const seed of SEEDS) {
    const observation = run(seed);
    for (const error of violations(observation.final)) problems.add(error);
    home.push(sideMetrics(observation, 'home'));
    away.push(sideMetrics(observation, 'away'));
    allRatings.push(...Object.values(observation.final.result.ratings));
  }
  const averageSide = (rows: SideMetrics[]): SideMetrics => Object.fromEntries(
    (Object.keys(rows[0]) as (keyof SideMetrics)[]).map(key => [key, mean(rows.map(row => row[key]))]),
  ) as unknown as SideMetrics;
  const report: Report = {
    scenario, games: RUNS, window,
    meanGoals: mean(home.map((row, i) => row.goals + away[i].goals)),
    nilNil: home.filter((row, i) => row.goals + away[i].goals === 0).length / RUNS,
    blowoutsMarginAtLeast4: home.filter((row, i) => Math.abs(row.goals - away[i].goals) >= 4).length / RUNS,
    meanShots: mean(home.map((row, i) => row.shots + away[i].shots)),
    meanXg: mean(home.map((row, i) => row.xg + away[i].xg)),
    homeWin: home.filter((row, i) => row.goals > away[i].goals).length / RUNS,
    draw: home.filter((row, i) => row.goals === away[i].goals).length / RUNS,
    awayWin: home.filter((row, i) => row.goals < away[i].goals).length / RUNS,
    home: averageSide(home), away: averageSide(away),
    ratings: { min: Math.min(...allRatings), max: Math.max(...allRatings), at3: allRatings.filter(value => value === 3).length / allRatings.length, at10: allRatings.filter(value => value === 10).length / allRatings.length },
  };
  // Exactly one JSON diagnostic per scenario (node:test prefixes diagnostics #).
  // Energy/ratings are final snapshots, never claimed to be window differences.
  console.log(JSON.stringify({ ...report, invariantFailures: [...problems] }, (_key, value: unknown) => typeof value === 'number' ? rounded(value) : value));
  if (problems.size) batchInvariantFailures.push({ scenario, failures: [...problems] });
  return report;
}
const complete = (state: DetailedMatch): Observation => ({ final: finishDetailedMatch(state) });
const tactics = (change: Partial<Tactics>): Tactics => ({ ...DEFAULT_TACTICS, ...change });

// Keep contracts independent from the statistical thresholds below.
test('events-1: padrão, opt-in explícito e modo legacy isolado/determinístico', () => {
  const options = { seed: SEEDS[0], neutral: true, homeAI: false, awayAI: false };
  const implicit = startDetailedMatch(equalHome, equalAway, options);
  const explicit = startDetailedMatch(equalHome, equalAway, { ...options, simulationModel: 'events-1' });
  assert.equal(implicit.simulationModel, 'events-1');
  assert.equal(implicit.result.simulationModel, 'events-1');
  assert.deepEqual(implicit, explicit);
  const legacy = startDetailedMatch(equalHome, equalAway, { ...options, simulationModel: 'legacy' });
  // Absence is the backward-compatible legacy marker in old snapshots.
  assert.equal(legacy.simulationModel ?? 'legacy', 'legacy');
  assert.equal(legacy.result.simulationModel ?? 'legacy', 'legacy');
  assert.deepEqual(finishDetailedMatch(legacy), finishDetailedMatch(JSON.parse(JSON.stringify(legacy))));
  assert.equal(JSON.stringify(legacy), JSON.stringify(startDetailedMatch(equalHome, equalAway, { ...options, simulationModel: 'legacy' })));
});

test('events-1: instantâneo = ao vivo = JSON retomado; pausa/decisões não mutam entrada nem RNG', () => {
  for (const seed of [0, 1, 42, SEEDS[17], 4294967295]) {
    const home = freeze(structuredClone(equalHome)), away = freeze(structuredClone(equalAway));
    const options = freeze({ seed, homeAI: false, awayAI: false, neutral: true });
    const original = freeze(startDetailedMatch(home, away, options));
    const originalJson = JSON.stringify(original);
    const instant = finishDetailedMatch(original);
    let live = original;
    while (live.status !== 'finished') live = stepMinute(freeze(live));
    assert.deepEqual(live, instant);
    assert.equal(JSON.stringify(original), originalJson);
    const checkpoint = freeze(until(original, 60));
    const before = JSON.stringify(checkpoint);
    const paused = freeze(pauseMatch(checkpoint));
    for (let i = 0; i < 10; i++) assert.strictEqual(stepMinute(paused), paused);
    assert.equal(paused.rngState, checkpoint.rngState);
    const changed = applyMatchDecision(paused, 'home', { type: 'tactics', tactics: tactics({ style: 'highPress', mentality: 'attacking' }) });
    assert.equal(changed.minute, 60);
    assert.equal(changed.rngState, paused.rngState);
    assert.equal(JSON.stringify(checkpoint), before);
    const decisionJson = JSON.stringify(changed);
    const resumed = resumeMatch(changed);
    assert.equal(resumed.rngState, changed.rngState);
    assert.deepEqual(finishDetailedMatch(JSON.parse(decisionJson)), finishDetailedMatch(resumed));
    assert.equal(JSON.stringify(changed), decisionJson);
    assert.deepEqual(finishDetailedMatch(JSON.parse(before)), instant);
    const activeId = checkpoint.home.lineup.find((id, i) => i > 0 && id)!;
    assert.throws(() => applyMatchDecision(checkpoint, 'home', { type: 'substitute', outgoingId: activeId, incomingId: activeId }));
    assert.equal(JSON.stringify(checkpoint), before);
  }
});

test('events-1: gol/fora/defesa reiniciam com o rival; escanteio e rebote preservam ataque', () => {
  const observed = new Set<string>();
  for (const seed of SEEDS.slice(0, 20)) {
    const result = finishDetailedMatch(start(seed)).result;
    for (const [i, shot] of result.events.entries()) {
      if (shot.type !== 'goal' && shot.type !== 'shot') continue;
      const following = result.events.slice(i + 1);
      const next = following.find(e => e.type === 'recovery');
      if (!next) continue;
      const corner = following.find(e => e.sequenceId === shot.sequenceId && e.type === 'corner');
      if (shot.outcome === 'goal' || shot.outcome === 'offTarget' || (shot.outcome === 'save' && next.teamId !== shot.teamId)) {
        assert.notEqual(next.teamId, shot.teamId);
        assert.equal(next.phase, 'restart');
        assert.equal(next.zone, shot.outcome === 'goal' ? 'midfield' : 'defensive');
        observed.add(shot.outcome!);
      } else if (corner || (shot.outcome === 'save' && next.teamId === shot.teamId)) {
        assert.equal(next.teamId, shot.teamId);
        assert.equal(next.phase, 'restart');
        assert.equal(next.zone, 'attacking');
        observed.add(corner ? 'corner' : 'rebound');
      }
    }
  }
  for (const outcome of ['goal', 'offTarget', 'save', 'corner', 'rebound']) assert(observed.has(outcome), `sem cobertura de ${outcome}`);
});

test('events-1: reputação/porte/nome/overall não substituem atributos no campo', () => {
  const seed = SEEDS[0];
  const changedHome = structuredClone(equalHome), changedAway = structuredClone(equalAway);
  changedHome.reputation = 1; changedHome.sourceLevel = 9; changedHome.name = 'Sem prestígio';
  changedAway.reputation = 100; changedAway.sourceLevel = 1; changedAway.name = 'Muito prestígio';
  for (const player of changedHome.players) player.overall = 1;
  for (const player of changedAway.players) player.overall = 100;
  const baseline = start(seed), changed = start(seed, changedHome, changedAway);
  assert.deepEqual(teamStrength(baseline.home), teamStrength(changed.home));
  assert.deepEqual(teamStrength(baseline.away), teamStrength(changed.away));
  assert.deepEqual(finishDetailedMatch(changed).result, finishDetailedMatch(baseline).result);
});

test('events-1: 200 jogos parelhos, distribuição ampla e simetria em campo neutro', () => {
  const report = batch('parity-65-v-65', seed => complete(start(seed)));
  range(report.meanGoals, 1.2, 4.5, 'média de gols');
  range(report.nilNil, .01, .35, 'frequência 0x0');
  range(report.blowoutsMarginAtLeast4, 0, .18, 'goleadas com margem >=4');
  range(report.meanShots, 14, 38, 'chutes totais');
  range(report.meanXg, 1.2, 4.5, 'xG total');
  range(report.home.possession, 45, 55, 'posse parelha');
  range(report.home.shots / report.away.shots, .8, 1.25, 'simetria de chutes');
  range(report.home.goals - report.away.goals, -.45, .45, 'saldo médio parelho');
  range(report.homeWin - report.awayWin, -.16, .16, 'simetria de vitórias');
  assert(report.ratings.at10 < .15, `notas 10 saturadas: ${report.ratings.at10}`);
});

test('events-1: 200 por mando, superioridade de atributos vence hierarquia nominal', () => {
  const strong = syntheticClub('strong', 85), weak = syntheticClub('weak', 45);
  strong.reputation = 1; weak.reputation = 100;
  const first = batch('hierarchy-85-v-45', seed => complete(start(seed, strong, weak)));
  const reverse = batch('hierarchy-45-v-85', seed => complete(start(seed, weak, strong)));
  range(first.homeWin, .60, .98, 'vitórias forte em casa neutra');
  range(reverse.awayWin, .60, .98, 'vitórias forte visitante neutro');
  more(first.home.shots, first.away.shots, 1.35, 'forte cria mais');
  more(reverse.away.shots, reverse.home.shots, 1.35, 'forte cria mais com lados trocados');
  assert(first.home.goals - first.away.goals > .9, `saldo forte insuficiente: ${first.home.goals - first.away.goals}`);
  assert(reverse.away.goals - reverse.home.goals > .9, `saldo forte invertido insuficiente: ${reverse.away.goals - reverse.home.goals}`);
});

test('events-1: passe de meio-campistas muda progressão/posse/criação (200 por cenário)', () => {
  const low = changedAttribute(equalHome, ['MF'], 'passing', 30);
  const high = changedAttribute(equalHome, ['MF'], 'passing', 95);
  const a = batch('midfield-passing-30', seed => complete(start(seed, low)));
  const b = batch('midfield-passing-95', seed => complete(start(seed, high)));
  assert(b.home.possession > a.home.possession + 4, `ganho de posse: ${b.home.possession - a.home.possession}pp`);
  more(b.home.completedPasses, a.home.completedPasses, 1.12, 'passe melhora circulação concluída');
  more(b.home.shots, a.home.shots, 1.10, 'passe melhora criação, não só cosmética');
});

test('events-1: finishing dos atacantes muda conversão, não infla volume automaticamente (200 por cenário)', () => {
  const low = changedAttribute(equalHome, ['FW'], 'finishing', 30);
  const high = changedAttribute(equalHome, ['FW'], 'finishing', 95);
  // A converted goal can change later RNG consumption. Compare whole batteries,
  // never demand equal shot counts for each individual common-seed pair.
  const a = batch('forward-finishing-30', seed => complete(start(seed, low)));
  const b = batch('forward-finishing-95', seed => complete(start(seed, high)));
  more(b.home.goals / b.home.shots, a.home.goals / a.home.shots, 1.20, 'conversão melhora');
  range(b.home.shots / a.home.shots, .85, 1.15, 'volume separado da finalização');
});

test('events-1: goleiro e defesa atuam na cadeia, não no prestígio (200 por cenário)', () => {
  const keeperLow = changedAttribute(equalHome, ['GK'], 'goalkeeping', 30);
  const keeperHigh = changedAttribute(equalHome, ['GK'], 'goalkeeping', 95);
  const ka = batch('goalkeeping-30', seed => complete(start(seed, keeperLow)));
  const kb = batch('goalkeeping-95', seed => complete(start(seed, keeperHigh)));
  assert(kb.away.goals < ka.away.goals * .85, `gols sofridos goleiro forte/fraco: ${kb.away.goals}/${ka.away.goals}`);
  range(kb.away.shots / ka.away.shots, .85, 1.15, 'goleiro não cria/remove ataques por multiplicador global');
});

test('events-1: defesa forte reduz ameaça adversária (200 por cenário)', () => {
  const defenseLow = changedAttribute(equalHome, ['CB', 'FB'], 'defending', 30);
  const defenseHigh = changedAttribute(equalHome, ['CB', 'FB'], 'defending', 95);
  const da = batch('defending-30', seed => complete(start(seed, defenseLow)));
  const db = batch('defending-95', seed => complete(start(seed, defenseHigh)));
  assert(db.away.xg < da.away.xg * .85, `xG sofrido defesa forte/fraca: ${db.away.xg}/${da.away.xg}`);
});

test('events-1: posse versus direto e pressão versus bloco baixo têm custos/benefícios (200 por cenário)', () => {
  const possession = batch('style-possession', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'possession' }) })));
  const direct = batch('style-longBall', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'longBall' }) })));
  more(possession.home.passes, direct.home.passes, 1.20, 'posse circula mais que jogo direto');
  assert(possession.home.possession > direct.home.possession + 5, `contraste de posse: ${possession.home.possession - direct.home.possession}pp`);
});

test('events-1: Posse/TikiTaka circulam e retêm mais bola que Contra (200 por cenário)', () => {
  const counter = batch('style-counter-circulation', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'counter' }) })));
  const possession = batch('style-possession-v-counter-baseline', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'possession' }) })));
  const tiki = batch('style-tikiTaka-v-counter-baseline', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'tikiTaka' }) })));
  for (const [label, report] of [['Posse', possession], ['TikiTaka', tiki]] as const) {
    more(report.home.passes, counter.home.passes, 1.20, `${label} circula mais que Contra`);
    assert(report.home.possession > counter.home.possession + 5, `${label} versus Contra: ${report.home.possession - counter.home.possession}pp de posse`);
  }
});

test('events-1: Contra versus linha ofensiva tem menos tiros e maior xG por chute (200 por cenário)', () => {
  const rival = tactics({ mentality: 'attacking', style: 'highPress' });
  const baseline = batch('buildUp-v-attacking-highPress', seed => complete(start(seed, equalHome, equalAway, { awayTactics: rival })));
  const counter = batch('counter-v-attacking-highPress', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'counter' }), awayTactics: rival })));
  assert(counter.home.shots < baseline.home.shots * .90, `Contra deve trocar volume por qualidade: ${counter.home.shots}/${baseline.home.shots} tiros`);
  more(counter.home.xg / counter.home.shots, baseline.home.xg / baseline.home.shots, 1.10, 'Contra explora espaços com maior xG por chute');
});

test('events-1: pressão recupera à frente mas gasta mais que bloco baixo (200 por cenário)', () => {
  const press = batch('style-highPress', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'highPress' }) })));
  const block = batch('style-lowBlock', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ style: 'lowBlock' }) })));
  more(press.home.offensiveRecoveries, block.home.offensiveRecoveries, 1.15, 'pressão recupera mais no ataque');
  assert(press.home.energy < block.home.energy - 3, `custo energético pressão/bloco: ${press.home.energy}/${block.home.energy}`);
});

test('events-1: mentalidade ofensiva oferece volume e exposição (200 por cenário)', () => {
  const attack = batch('mentality-ultraAttacking', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ mentality: 'ultraAttacking' }) })));
  const defend = batch('mentality-ultraDefensive', seed => complete(start(seed, equalHome, equalAway, { homeTactics: tactics({ mentality: 'ultraDefensive' }) })));
  more(attack.home.shots, defend.home.shots, 1.12, 'mentalidade ofensiva cria mais');
  more(attack.away.xg, defend.away.xg, 1.10, 'mentalidade ofensiva concede espaços');
});

function injectEarlyRed(state: DetailedMatch): DetailedMatch {
  assert.equal(state.minute, 0);
  const next = structuredClone(state), slot = 6;
  const id = next.home.lineup[slot];
  assert(id, 'expulsão controlada exige meio-campista em campo no início');
  const player = next.home.players[id];
  next.home.lineup[slot] = null;
  player.status = 'sentOff'; player.slot = null; player.leftAt = next.minute;
  player.actions.redCards++;
  next.result.homeStats.fouls++; next.result.homeStats.redCards++;
  const foul: DetailedEvent = { id: 'controlled-red-foul', minute: 0, teamId: next.home.id, type: 'foul', playerId: id };
  const red: DetailedEvent = { id: 'controlled-red-card', minute: 0, teamId: next.home.id, type: 'red', playerId: id, reason: 'directRed' };
  next.result.events.push(foul, red);
  // Internal experimental snapshot only: never encoded as a public save.
  return next;
}

test('events-1: expulsão cedo perde setor/criação e faz sofrer mais (200 por cenário)', () => {
  // Intervention before the first tick prevents rare natural reds in minutes
  // 1..5 from changing the intended eleven-versus-ten experimental baseline.
  const eleven = batch('eleven-from-kickoff', seed => complete(start(seed)));
  const ten = batch('ten-after-controlled-red-minute0', seed => {
    const checkpoint = start(seed), before = JSON.stringify(checkpoint);
    const reduced = injectEarlyRed(checkpoint);
    assert.equal(JSON.stringify(checkpoint), before);
    assert.equal(teamStrength(reduced.home).count, 10);
    assert(teamStrength(reduced.home).midfield < teamStrength(checkpoint.home).midfield);
    return complete(reduced);
  });
  assert(ten.home.shots < eleven.home.shots * .90, `chutes dez/onze: ${ten.home.shots}/${eleven.home.shots}`);
  more(ten.away.xg, eleven.away.xg, 1.10, 'rival aproveita jogador extra');
  assert(ten.homeWin < eleven.homeWin - .05, `expulsão deve reduzir vitórias em mais de 5pp: ${ten.homeWin}/${eleven.homeWin}`);
  assert(ten.home.possession < eleven.home.possession - 3, `expulsão deve reduzir posse em mais de 3pp: ${ten.home.possession}/${eleven.home.possession}`);
  assert(ten.home.goals - ten.away.goals < eleven.home.goals - eleven.away.goals - .25, 'expulsão precisa piorar saldo agregado claramente');
});

function lowEnergyOptions(): Partial<MatchOptions> {
  return { initialEnergy: Object.fromEntries(lineup(equalHome).map(id => [id, 30])) };
}
function fiveChanges(state: DetailedMatch): DetailedMatch {
  const before = JSON.stringify(state);
  let next = state;
  // Same five slots every seed; no outcome-aware choice or statistical cherry-pick.
  for (const slot of [5, 6, 8, 9, 10]) {
    const outgoingId = next.home.lineup[slot];
    if (!outgoingId) continue; // A red/injury must not illegally refill a vacancy.
    const incomingId = equalHome.players[slot + 11].id;
    const prior = next;
    next = applyMatchDecision(prior, 'home', { type: 'substitute', outgoingId, incomingId });
    assert.equal(next.home.players[incomingId].energy, 100);
    assert.equal(next.home.players[outgoingId].status, 'substituted');
    assert.equal(next.rngState, prior.rngState);
    assert.equal(next.minute, 60);
  }
  // If a chosen starter was dismissed, use another valid outfield pair so the
  // intervention still consists of exactly five legal changes, not four or six.
  for (let slot = 1; slot < 11 && next.home.substitutions < 5; slot++) {
    const outgoingId = next.home.lineup[slot], incomingId = equalHome.players[slot + 11].id;
    if (!outgoingId || next.home.players[incomingId].status !== 'bench') continue;
    next = applyMatchDecision(next, 'home', { type: 'substitute', outgoingId, incomingId });
    assert.equal(next.home.players[incomingId].energy, 100);
  }
  assert.equal(next.home.substitutions, 5);
  assert.equal(JSON.stringify(state), before);
  return next;
}

test('events-1: energia 30 versus 100 afeta criação (200 por cenário)', () => {
  const tired = batch('initial-energy-30', seed => complete(start(seed, equalHome, equalAway, lowEnergyOptions())));
  const fresh = batch('initial-energy-100', seed => complete(start(seed)));
  more(fresh.home.shots, tired.home.shots, 1.10, 'energia melhora criação');
  more(fresh.home.xg, tired.home.xg, 1.12, 'energia melhora ameaça');
  assert(fresh.home.energy > tired.home.energy + 30, 'energia final deve preservar diferença clara');
});

test('events-1: cinco trocas aos 60 recuperam últimos 30; métricas são deltas 60->95 (200 por cenário)', () => {
  const checkpoints = new Map<number, DetailedMatch>();
  const noChanges = batch('last30-energy30-no-subs', seed => {
    const reached60 = until(start(seed), 60), before = JSON.stringify(reached60);
    const checkpoint = structuredClone(reached60);
    // Shared minute-60 intervention: both counterfactual branches start with
    // the same history/RNG and all currently playing home starters at 30.
    for (const id of checkpoint.home.lineup) if (id) checkpoint.home.players[id].energy = 30;
    assert.equal(JSON.stringify(reached60), before);
    assert(Object.values(checkpoint.home.players).filter(player => player.status === 'playing').every(player => player.energy === 30));
    checkpoints.set(seed, checkpoint);
    return { checkpoint, final: finishDetailedMatch(checkpoint) };
  }, '60->95; counts/possession=delta, energy/ratings=final');
  const changed = batch('last30-energy30-five-subs-at60', seed => {
    const checkpoint = checkpoints.get(seed)!;
    const before = JSON.stringify(checkpoint), intervention = fiveChanges(checkpoint);
    const final = finishDetailedMatch(intervention);
    assert.equal(JSON.stringify(checkpoint), before);
    assert.equal(final.minute, 95);
    assert.equal(final.home.substitutions, 5);
    return { checkpoint, final };
  }, '60->95; counts/possession=delta, energy/ratings=final');
  more(changed.home.shots, noChanges.home.shots, 1.10, 'trocas aumentam volume só na janela final');
  more(changed.home.xg, noChanges.home.xg, 1.10, 'trocas aumentam ameaça só na janela final');
  assert(changed.home.energy > noChanges.home.energy + 15, `ganho energia final: ${changed.home.energy - noChanges.home.energy}`);
});

// A separate accounting verdict lets all contrast scenarios print their metrics
// even if one shared invariant is broken; no failure is silently ignored.
test('events-1: todas as baterias conciliam eventos/estatísticas/energia/notas', () => {
  // Detailed failures already accompany each one-line scenario report. Avoid a
  // giant assert diff that repeats hundreds of identical diagnostic lines.
  assert.equal(batchInvariantFailures.length, 0, `falhas causais/contábeis em: ${batchInvariantFailures.map(row => row.scenario).join(', ')}`);
});

// Fixture sanity is cheap and independent of implementation-specific RNG draws.
test('events-1: fixtures independentes, atributos controlados e banco por posição', () => {
  const ids = [...equalHome.players, ...equalAway.players].map(player => player.id);
  assert.equal(new Set(ids).size, 44);
  for (const club of [equalHome, equalAway]) {
    assert.equal(club.players.length, 22);
    for (let index = 0; index < 11; index++) {
      assert.equal(club.players[index].position, slots[index]);
      assert.equal(club.players[index + 11].position, slots[index]);
      assert.notStrictEqual(club.players[index].attributes, club.players[index + 11].attributes);
    }
    assert(club.players.every(player => attributes.every(key => player.attributes[key] === (key === 'stamina' ? 70 : 65))));
  }
});
