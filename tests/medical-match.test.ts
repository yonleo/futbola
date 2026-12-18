import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { attributeClub } from '../scripts/experiment-attributes';
import { attributeDecision, startAttributeMatch, stepAttributeMinute } from '../src/domain/attributeMatchEngine';
import { injuryRisk, rollInjury, type InjuryRiskContext } from '../src/domain/injuries';
import { randomStep } from '../src/domain/random';
import { DEFAULT_TACTICS } from '../src/domain/tactics';
import type { DetailedMatch, MatchMedicalContext, MatchOptions } from '../src/domain/detailedTypes';

function context(): MatchMedicalContext {
  return { rules: 'staff-injuries-1', date: '2027-01-17', fixtureId: 'synthetic-medical',
    players: Object.fromEntries(['home', 'away'].flatMap(id => attributeClub(id).players.map(p => [p.id, { restDays: 0, recentInjuries: 5, sacrifice: true }]))),
    clubs: { home: { prevention: 0, recovery: 0, loadControl: 0 }, away: { prevention: 0, recovery: 0, loadControl: 0 } } };
}
function fixture(seed = 1, options: Partial<MatchOptions> = {}) {
  const home = attributeClub('home'), away = attributeClub('away');
  return startAttributeMatch(home, away, { seed, tacticalRules: 'manager-career-1', homeAI: false, awayAI: false,
    homeLineup: home.players.slice(0, 11).map(p => p.id), awayLineup: away.players.slice(0, 11).map(p => p.id),
    medicalContext: context(), ...options });
}
function finish(s: DetailedMatch) { while (s.status !== 'finished') s = stepAttributeMinute(s); return s; }
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
// Search real seeded exposures, not injected injuries or a fabricated successful RNG.
function witness(cause: 'contact' | 'effort', goalkeeper = false): DetailedMatch {
  for (let seed = 1; seed <= 120; seed++) {
    let s = fixture(seed, goalkeeper ? { initialEnergy: { 'home-0': 0 } } : {});
    for (let minute = 0; minute < 25; minute++) {
      s = stepAttributeMinute(s);
      if (s.result.events.some(e => e.minute === s.minute && e.injury?.cause === cause && e.teamId === 'home' && (!goalkeeper || e.playerId === 'home-0'))) return s;
    }
  }
  throw new Error(`No real ${cause} exposure witnessed`);
}
function injured(s: DetailedMatch, goalkeeper = false) {
  return Object.values(s.home.players).find(p => p.medical?.substitutionPending && (!goalkeeper || p.player.position === 'GK'))!;
}
function reserve(s: DetailedMatch, gk: boolean) {
  return Object.values(s.home.players).find(p => p.status === 'bench' && (p.player.position === 'GK') === gk)!;
}

test('medical: old unmarked and manager snapshot hashes remain exact', () => {
  const cases = [
    [1, false, '32cee5294e2db4d79322826719ddf61f46ff4b0dcf953cbff8c3ca18b61f19ec'],
    [17, false, 'd77a7ca0b8174e60d19b766a57133505110b04febec7fd33671c3190a9144c09'],
    [998, false, '23a4fa66fe592ef2a565f7324e3b438109390b904d470c360871a64458af1f10'],
    [1, true, '711e1039eb3c0d92969eaf877d7bff971846d102476179e2962ed268edce3bd3'],
    [17, true, '9643095635e4094357ce38dcc657444adb2e98ada2674351556c2def5fa18856'],
    [998, true, 'd956e013840a07dfcc5c655afc841e564716d1a8b2c488a265baf2803f3f0ad1'],
  ] as const;
  for (const [seed, manager, hash] of cases) {
    const s = finish(startAttributeMatch(attributeClub('home'), attributeClub('away'), { seed, ...(manager ? { tacticalRules: 'manager-career-1', homeAI: true, awayAI: true } as const : {}) }));
    assert.equal(createHash('sha256').update(JSON.stringify(s)).digest('hex'), hash);
    assert.equal(s.medicalContext, undefined);
    assert.equal(s.home.players['home-0'].medical, undefined);
  }
});

test('medical: context is copied and causal contact removes victim immediately without disciplinary fiction', () => {
  const c = context(), initial = fixture(1, { medicalContext: c });
  c.players['home-0'].sacrifice = false;
  assert.equal(initial.medicalContext!.players['home-0'].sacrifice, true);
  const s = witness('contact'), p = injured(s);
  assert(p);
  assert.equal(p.status, 'substituted'); assert.equal(p.slot, null);
  assert.equal(s.home.lineup[p.medical!.injuredSlot!], null);
  assert(!s.home.lineup.includes(p.player.id));
  assert.equal(p.actions.minutes, s.minute);
  const event = s.result.events.find(e => e.injury?.id === p.medical!.injury!.id)!;
  assert.equal(event.type, 'injury');
  assert(s.result.events.some(e => e.type === 'foul' && e.sequenceId === event.sequenceId && e.minute === event.minute));
  assert.equal(p.actions.redCards, 0);
  assert.equal(s.status, 'playing', 'medical UI pauses outside the engine');
  assert(!s.result.events.some(e => e.minute === event.minute && e.playerId === p.player.id && s.result.events.indexOf(e) > s.result.events.indexOf(event)));
});

test('medical: frozen snapshot replacement keeps earned minutes, energy and single-use vacancy', () => {
  const s = witness('contact'), p = injured(s), input = reserve(s, p.player.position === 'GK');
  input.energy = 43;
  const original = JSON.stringify(s);
  const next = attributeDecision(freeze(s), 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id });
  assert.equal(JSON.stringify(s), original);
  assert.notEqual(next.home.players[p.player.id].medical, p.medical);
  assert.notEqual(next.home.players[p.player.id].medical!.injury, p.medical!.injury);
  assert.equal(next.home.players[input.player.id].energy, 43);
  assert.equal(next.home.lineup[p.medical!.injuredSlot!], input.player.id);
  assert.equal(next.home.players[p.player.id].medical!.substitutionPending, false);
  assert.equal(next.home.substitutions, s.home.substitutions + 1);
  assert.equal(next.home.players[p.player.id].actions.minutes, p.actions.minutes);
  assert.throws(() => attributeDecision(next, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: reserve(next, false).player.id }), /inválida/);
  const stepped = stepAttributeMinute(next);
  assert.equal(stepped.home.players[p.player.id].actions.minutes, p.actions.minutes);
});

test('medical: true effort exposure can remove a goalkeeper and enforces goalkeeper replacement', () => {
  const s = witness('effort', true), p = injured(s, true);
  assert(p); assert.equal(p.medical!.injury!.cause, 'effort');
  const wrong = reserve(s, false);
  assert.throws(() => attributeDecision(s, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: wrong.player.id }), /goleiro/);
  const input = reserve(s, true);
  const next = attributeDecision(freeze(s), 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id });
  assert.equal(next.home.lineup[p.medical!.injuredSlot!], input.player.id);
  assert.equal(next.home.players[input.player.id].actions.minutes, 0);
});

test('medical: five changes, empty bench and exhausted or unavailable reserves cannot refill a medical vacancy', () => {
  const s = witness('contact'), p = injured(s), input = reserve(s, p.player.position === 'GK');
  s.home.substitutions = 5;
  assert.throws(() => attributeDecision(s, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id }), /cinco/);
  s.home.ai = true;
  const next = stepAttributeMinute(freeze(s));
  assert.equal(next.home.players[p.player.id].medical!.substitutionPending, false);
  assert.equal(next.home.lineup[p.medical!.injuredSlot!], null);
  assert.equal(next.home.substitutions, 5);
  const unavailable = structuredClone(s); unavailable.home.substitutions = 0; unavailable.home.ai = false;
  unavailable.home.players[input.player.id].energy = 0;
  assert.throws(() => attributeDecision(unavailable, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id }), /inválida/);
  for (const candidate of Object.values(unavailable.home.players)) if (candidate.status === 'bench') candidate.status = 'substituted';
  unavailable.home.ai = true;
  const empty = stepAttributeMinute(unavailable);
  assert.equal(empty.home.lineup[p.medical!.injuredSlot!], null);
  assert.equal(empty.home.players[p.player.id].medical!.substitutionPending, false);
});

test('medical: AI replaces real injuries deterministically in the same minute and reacts after removal', () => {
  let witnessed = false;
  for (let seed = 1; seed <= 80 && !witnessed; seed++) {
    const initial = fixture(seed, { homeAI: true });
    const next = stepAttributeMinute(freeze(initial));
    const event = next.result.events.find(e => e.injury && e.teamId === 'home');
    if (!event) continue;
    const p = next.home.players[event.playerId!];
    const sub = next.result.events.find(e => e.type === 'substitution' && e.playerId === p.player.id);
    assert(sub); assert.equal(sub.minute, event.minute);
    assert(next.result.events.indexOf(sub) > next.result.events.indexOf(event));
    assert.equal(p.medical!.substitutionPending, false);
    assert.equal(next.home.players[sub.otherPlayerId!].actions.minutes, 0);
    assert.equal(next.home.aiReaction!.lastMinute, next.minute);
    assert.deepEqual(stepAttributeMinute(initial), next);
    witnessed = true;
  }
  assert(witnessed);
});

test('medical: real no-replacement injury leaves ten players without inventing a suspension', () => {
  let witnessed = false;
  for (let seed = 1; seed <= 100 && !witnessed; seed++) {
    const s = fixture(seed, { homeAI: true }); s.home.substitutions = 5;
    const next = stepAttributeMinute(s);
    const injuries = next.result.events.filter(e => e.injury && e.teamId === 'home');
    if (injuries.length !== 1 || next.result.homeStats.redCards) continue;
    assert.equal(next.home.lineup.filter(Boolean).length, 10);
    assert.equal(next.home.players[injuries[0].playerId!].actions.redCards, 0);
    assert.equal(next.home.players[injuries[0].playerId!].medical!.substitutionPending, false);
    witnessed = true;
  }
  assert(witnessed);
});

test('medical: match continuation is reproducible and minute accounting never resurrects injuries', () => {
  const initial = fixture(17, { homeAI: true, awayAI: true });
  const quick = finish(freeze(initial));
  assert.deepEqual(finish(JSON.parse(JSON.stringify(initial))), quick);
  let live = initial; while (live.minute < 23) live = stepAttributeMinute(live);
  assert.deepEqual(finish(freeze(live)), finish(JSON.parse(JSON.stringify(live))));
  for (const team of [quick.home, quick.away]) for (const p of Object.values(team.players)) {
    assert(p.actions.minutes <= quick.minute);
    if (p.medical?.injury) { assert(!team.lineup.includes(p.player.id)); assert.equal(p.actions.minutes, p.leftAt! - (p.enteredAt ?? 0)); }
  }
});

test('medical: load control trims only intense minute load and cannot heal reserves', () => {
  const options = { homeTactics: { ...DEFAULT_TACTICS, style: 'highPress' as const, mentality: 'ultraAttacking' as const } };
  const low = fixture(999, options), high = fixture(999, options);
  high.medicalContext!.clubs.home.loadControl = 99;
  const a = stepAttributeMinute(low), b = stepAttributeMinute(high);
  assert(b.home.players['home-0'].energy > a.home.players['home-0'].energy);
  assert(b.home.players['home-0'].energy - a.home.players['home-0'].energy < .01);
  assert.equal(b.home.players['home-11'].energy, 100);
});

test('medical: delayed human substitution preserves injury departure minute and rejects occupied or invalid slots', () => {
  const s = witness('contact'), p = injured(s), departure = p.leftAt;
  const later = stepAttributeMinute(s), input = reserve(later, p.player.position === 'GK');
  const next = attributeDecision(freeze(later), 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id });
  assert.equal(next.home.players[p.player.id].leftAt, departure);
  assert.equal(next.home.players[p.player.id].actions.minutes, p.actions.minutes);
  const corrupt = structuredClone(later);
  corrupt.home.lineup[p.medical!.injuredSlot!] = 'home-11';
  assert.throws(() => attributeDecision(corrupt, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id }), /inválida/);
  corrupt.home.lineup[p.medical!.injuredSlot!] = null;
  corrupt.home.players[p.player.id].medical!.injuredSlot = -1;
  assert.throws(() => attributeDecision(corrupt, 'home', { type: 'substitute', outgoingId: p.player.id, incomingId: input.player.id }), /inválida/);
});

test('medical: final-minute injury finishes atomically and does not request engine pause', () => {
  let witnessed = false;
  for (let seed = 1; seed <= 100 && !witnessed; seed++) {
    const s = fixture(seed); s.endMinute = 1;
    const next = stepAttributeMinute(s);
    if (!next.result.events.some(e => e.injury && e.teamId === 'home')) continue;
    assert.equal(next.status, 'finished');
    assert.equal(next.minute, 1);
    assert.throws(() => stepAttributeMinute(next), /terminou/);
    witnessed = true;
  }
  assert(witnessed);
});

test('medical: paired explicit risk rolls show fatigue/sacrifice and staff effects without quotas', () => {
  const safe: InjuryRiskContext = { energy: 100, age: 24, restDays: 4, intensity: 1, prevention: 99, recovery: 99, loadControl: 99, sacrifice: false, recentInjuries: 0, cause: 'effort' };
  const exposed = { ...safe, energy: 5, age: 38, restDays: 0, intensity: 2, prevention: 0, recovery: 0, loadControl: 0, sacrifice: true, recentInjuries: 3 };
  assert(injuryRisk(exposed) > injuryRisk(safe) * 10);
  let safeCount = 0, exposedCount = 0;
  for (let seed = 1; seed <= 10000; seed++) {
    const roll = randomStep(Math.imul(seed, 0x9e3779b1) >>> 0).value;
    const rng = () => roll;
    safeCount += Number(Boolean(rollInjury('p', 'c', '2027-01-17', safe, rng, `safe-${seed}`)));
    exposedCount += Number(Boolean(rollInjury('p', 'c', '2027-01-17', exposed, rng, `exposed-${seed}`)));
  }
  assert(exposedCount > safeCount * 5 + 10);
  assert(exposedCount < 1000, 'risk is low per actual effort-minute, never a quota');
});
