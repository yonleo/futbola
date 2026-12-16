import { pathToFileURL } from 'node:url';
import { ATTRIBUTE_NAMES, calculateOverall, type PlayerAttributes, type AttributeName } from '../src/domain/attributes';
import { actionEnergyCost, minuteEnergyCost, getEffectivePlayerAttributes } from '../src/domain/energy';
import { startDetailedMatch, stepMinute } from '../src/domain/matchEngine';
import { shotConversionProbability } from '../src/domain/attributeMatchEngine';
import { DEFAULT_TACTICS, FORMATIONS, tacticalModifiers, type Tactics } from '../src/domain/tactics';
import type { Club, Player } from '../src/domain/types';
import type { DetailedMatch, DetailedEvent, MatchOptions } from '../src/domain/detailedTypes';

// Standalone synthetic fixtures: no dataset, personal save or actual player rating.
export const ATTRIBUTE_SEEDS = Array.from({ length: 200 }, (_, i) => (0xa771b + Math.imul(i + 1, 0x9e3779b1)) >>> 0);
export const flatAttributes = (level = 65): PlayerAttributes => Object.fromEntries(ATTRIBUTE_NAMES.map(key => [key, level])) as PlayerAttributes;
export const HIGH_PRESS: Tactics = { ...DEFAULT_TACTICS, style: 'highPress', mentality: 'attacking' };
export function attributeClub(id: string, level = 65): Club {
  const positions = FORMATIONS['4-3-3'].map(slot => slot.position);
  return {
    id, name: `Synthetic ${id}`, country: 'Synthetic', state: '', sourceLevel: 1,
    reputation: 50, stadium: 'Synthetic', capacity: 10000,
    players: [...positions, ...positions].map((position, index): Player => ({
      id: `${id}-${index}`, clubId: id, name: `Synthetic ${position} ${index}`,
      position, side: 'B', age: 26, country: 'Synthetic', potential: 80,
      sourceStarter: index < 11, traits: [], overall: level,
      attributes: { passing: level, finishing: level, defending: level, goalkeeping: level, stamina: level },
      individualAttributes: flatAttributes(level),
    })),
  };
}
export function editAttributes(club: Club, predicate: (player: Player, index: number) => boolean, patch: Partial<PlayerAttributes>): Club {
  const next = structuredClone(club);
  next.players.forEach((p, index) => {
    if (predicate(p, index)) {
      Object.assign(p.individualAttributes!, patch);
      p.overall = calculateOverall(p.individualAttributes!, p.position);
    }
  });
  return next;
}
export function startAttributeFixture(seed: number, home = attributeClub('home'), away = attributeClub('away'), options: Partial<MatchOptions> = {}): DetailedMatch {
  const state = startDetailedMatch(home, away, {
    seed, simulationModel: 'attributes-1', neutral: true, homeAI: false, awayAI: false,
    homeLineup: home.players.slice(0, 11).map(p => p.id),
    awayLineup: away.players.slice(0, 11).map(p => p.id), ...options,
  });
  state.endMinute = 95;
  return state;
}
export const shotEvents = (state: DetailedMatch, teamId = state.home.id) => state.result.events.filter(e => e.teamId === teamId && (e.type === 'shot' || e.type === 'goal'));
export function advanceTo(state: DetailedMatch, minute: number): DetailedMatch {
  while (state.minute < minute) state = stepMinute(state);
  return state;
}

// Only peripheral attributes vary during equal-overall calibration. The named
// pressing/technical strengths, weaknesses and ages never get flattened.
export function syntheticProfiles(): { pressing: PlayerAttributes; technical: PlayerAttributes; overall: number } {
  const pressing = { ...flatAttributes(70), marcacao: 94, desarme: 94, folego: 95, explosao: 92, finalizacao: 76, drible: 62, visaoDeJogo: 64, armacao: 62, passe: 68 };
  const technical = { ...flatAttributes(60), marcacao: 20, desarme: 20, folego: 30, explosao: 55, finalizacao: 96, drible: 96, visaoDeJogo: 96, armacao: 95, passe: 94 };
  const adjustable: AttributeName[] = ['velocidade', 'forca', 'cabeceio', 'cobrancaDePenalti', 'saidaDeBola', 'cruzamento', 'cobrancaDeFalta'];
  const tune = (base: PlayerAttributes, target: number): PlayerAttributes | undefined => {
    for (let shift = -35; shift <= 30; shift += .25) {
      const candidate = { ...base };
      for (const key of adjustable) candidate[key] = Math.max(30, Math.min(90, Math.round(base[key] + shift)));
      if (calculateOverall(candidate, 'FW') === target) return candidate;
    }
    return undefined;
  };
  // Prefer 76, then the nearest feasible overlap, not an engine-result fit.
  const targets = Array.from({ length: 99 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - 76) - Math.abs(b - 76) || a - b);
  for (const overall of targets) {
    const p = tune(pressing, overall), t = tune(technical, overall);
    if (p && t) return { pressing: p, technical: t, overall };
  }
  throw new Error('No common synthetic FW overall within peripheral bounds.');
}
export function profileClub(attributes: PlayerAttributes, age: number): Club {
  const club = attributeClub('home');
  for (const p of club.players.filter(p => p.position === 'FW')) {
    p.individualAttributes = { ...attributes }; p.age = age;
    p.overall = calculateOverall(attributes, 'FW');
  }
  return club;
}

interface IsolatedTotals { shots: number; goals: number; keyPasses: number; xgCreated: number; saves: number }
// Paired, one-minute receiving situations eliminate prior pressing/volume and
// accumulated fatigue. This is a controlled assay, NOT a full-match win forecast.
export function receivingAssay(club: Club, restart?: 'penalty' | 'freeKick' | 'corner', seeds = ATTRIBUTE_SEEDS): IsolatedTotals {
  const totals: IsolatedTotals = { shots: 0, goals: 0, keyPasses: 0, xgCreated: 0, saves: 0 };
  for (const seed of seeds) {
    let state = startAttributeFixture(seed, club);
    state.possession = { side: 'home', zone: 'attacking', transition: false, ...(restart ? { restart } : {}) };
    state = stepMinute(state);
    // Only the first possession is the controlled treatment.
    const first = state.result.events.find(e => e.type === 'recovery')?.sequenceId;
    const events = state.result.events.filter(e => e.sequenceId === first && e.teamId === state.home.id);
    const fws = new Set(club.players.slice(0, 11).filter(p => p.position === 'FW').map(p => p.id));
    const shots = events.filter(e => (e.type === 'goal' || e.type === 'shot') && fws.has(e.playerId!));
    totals.shots += shots.length; totals.goals += shots.filter(e => e.type === 'goal').length;
    totals.saves += shots.filter(e => e.outcome === 'save').length;
    for (const pass of events.filter(e => e.type === 'pass' && e.phase === 'creation' && fws.has(e.playerId!))) {
      totals.keyPasses++;
      totals.xgCreated += events.find(e => (e.type === 'goal' || e.type === 'shot') && e.sequenceId === pass.sequenceId)?.quality ?? 0;
    }
  }
  return totals;
}

export function sameChanceProbabilities(pressing: Club, technical: Club) {
  const keeper = flatAttributes(65), quality = .18;
  const probability = (club: Club, delivery: 'openPlay' | 'header') => shotConversionProbability(
    getEffectivePlayerAttributes(club.players.find(p => p.position === 'FW')!, 100), keeper, delivery, quality,
  );
  return {
    protocol: 'Helper puro REAL usado pelo motor: mesmo goleiro65, qualidade0.18, energia100; sem RNG e sem multiplicador de resultado. Chance aberta e cabeceio separados.',
    quality, keeperReflex: keeper.reflexo,
    openPlay: { pressing: probability(pressing, 'openPlay'), technical: probability(technical, 'openPlay') },
    header: { pressing: probability(pressing, 'header'), technical: probability(technical, 'header') },
  };
}
const round = (n: number) => Math.round(n * 10000) / 10000;
const ENERGY_MINUTES = [0, 15, 30, 45, 60, 75, 90];
function profileBatch(label: string, club: Club) {
  const fws = club.players.slice(0, 11).filter(p => p.position === 'FW');
  const ids = new Set(fws.map(p => p.id));
  const totals = { tackles: 0, interceptions: 0, offensiveRecoveries: 0, fwShots: 0, fwGoals: 0, keyPasses: 0, xgCreated: 0, passiveEnergy: 0, injuryEnergyProxy: 0, actionEnergyResidual: 0, exhaustedPlayerMinutes: 0 };
  const energyByMinute: Record<number, number> = Object.fromEntries(ENERGY_MINUTES.map(m => [m, 0]));
  for (const seed of ATTRIBUTE_SEEDS) {
    let state = startAttributeFixture(seed, club, attributeClub('away'), { homeTactics: HIGH_PRESS });
    energyByMinute[0] += 100;
    // Energy accounting only through 90, exactly the requested curve horizon.
    while (state.minute < 90) {
      const previous = state; state = stepMinute(state);
      for (const id of ids) {
        const before = previous.home.players[id], after = state.home.players[id];
        if (after.actions.minutes === before.actions.minutes) continue;
        const passive = minuteEnergyCost(before.player, tacticalModifiers(previous.home.tactics).stamina, after.actions.minutes);
        totals.passiveEnergy += passive;
        // Known current knock rule:8 points. Exact if the floor is not hit;
        // otherwise this is only an upper-bound proxy (reported explicitly).
        const knocks = state.result.events.slice(previous.result.events.length).filter(e => e.type === 'injury' && e.playerId === id).length;
        const injuryProxy = Math.min(before.energy, knocks * 8);
        totals.injuryEnergyProxy += injuryProxy;
        totals.actionEnergyResidual += before.energy - after.energy - passive - injuryProxy;
        if (after.energy === 0) totals.exhaustedPlayerMinutes++;
      }
      if (ENERGY_MINUTES.includes(state.minute)) energyByMinute[state.minute] += fws.reduce((sum, p) => sum + state.home.players[p.id].energy, 0) / fws.length;
    }
    // Finish the actual match, including the fixed common stoppage horizon;
    // the requested energy curves/accounting remain strictly 0..90 above.
    state = advanceTo(state, state.endMinute);
    for (const p of fws.map(p => state.home.players[p.id])) {
      totals.tackles += p.actions.tackles; totals.interceptions += p.actions.interceptions;
      totals.keyPasses += p.actions.keyPasses; totals.xgCreated += p.actions.xgCreated ?? 0;
    }
    const fwEvents = state.result.events.filter(e => ids.has(e.playerId!));
    totals.offensiveRecoveries += fwEvents.filter(e => e.type === 'interception' && e.description === 'Interceptação alta força contra-ataque curto.').length;
    const shots = fwEvents.filter(e => e.type === 'shot' || e.type === 'goal');
    totals.fwShots += shots.length; totals.fwGoals += shots.filter(e => e.type === 'goal').length;
  }
  const sample = fws[0], n = ATTRIBUTE_SEEDS.length;
  return {
    label, games: n, matchHorizon: '0..95 (completed)', energyHorizon: '0..90', naturalPosition: 'FW', overall: sample.overall, age: sample.age,
    attributes: sample.individualAttributes,
    fwPerGame: Object.fromEntries(Object.entries(totals).filter(([key]) => !key.includes('Energy') && key !== 'exhaustedPlayerMinutes').map(([key, value]) => [key, round(value / n)])),
    fwGoalsPerShot: totals.fwShots ? round(totals.fwGoals / totals.fwShots) : null,
    meanEnergyStartingFws: Object.fromEntries(Object.entries(energyByMinute).map(([m, value]) => [m, round(value / n)])),
    meanEnergyCostPerStartingFw: { passive: round(totals.passiveEnergy / n / fws.length), injuryProxy: round(totals.injuryEnergyProxy / n / fws.length), actionsResidualExcludingKnocks: round(totals.actionEnergyResidual / n / fws.length) },
    exhaustedPlayerMinutes: totals.exhaustedPlayerMinutes,
    costPerIndividualAction: Object.fromEntries((['press', 'sprint', 'tackle'] as const).map(action => [action, round(actionEnergyCost(sample, action))])),
  };
}
export function runAttributeExperiment() {
  const profiles = syntheticProfiles(), pressing = profileClub(profiles.pressing, 24), technical = profileClub(profiles.technical, 34);
  const p = receivingAssay(pressing), t = receivingAssay(technical);
  // Ability-only version of the same receiving assay uses identical age/energy.
  const technicalSameAge = profileClub(profiles.technical, 24);
  const technicalControlled = receivingAssay(technicalSameAge);
  const rate = (row: IsolatedTotals) => row.shots ? round(row.goals / row.shots) : null;
  return {
    title: 'Yuri Alberto vs Messi na Pressão Alta — RÓTULOS SINTÉTICOS',
    disclaimer: 'Perfis inventados, não avaliações reais dos jogadores. Coeficientes provisórios, sem validação empírica.',
    protocol: '200 jogos completos por perfil; seeds uint32 fixos pareados; campo neutro; IA desligada; 3 FW titulares alterados; mesmo rival; fim aos95; curvas/custos de energia até90; sem trocas manuais.',
    seeds: ATTRIBUTE_SEEDS,
    profiles: [profileBatch('Yuri Alberto — pressionador sintético, 24 anos', pressing), profileBatch('Messi — técnico sintético, 34 anos', technical)],
    sameReceivedChance: sameChanceProbabilities(pressing, technicalSameAge),
    isolatedReceiving: { protocol: '200 primeiros episódios na zona ofensiva, energia100, sem disputa de saída/pressão anterior; sem IA; tática buildUp/balanced; leitura apenas da primeira sequência.', pressing: { ...p, goalsPerShot: rate(p) }, technical: { ...t, goalsPerShot: rate(t) }, technicalSameAge24: { ...technicalControlled, goalsPerShot: rate(technicalControlled) } },
    limitations: [
      'O jogo não expõe contagem de tentativas press/sprint/tackle: custo unitário é calculado diretamente; custo agregado das ações é residual de energia observada menos custo passivo conhecido e proxy de pancadas(8 por evento injury), não uma contagem de eventos bem-sucedidos.',
      'Se energia chega a zero, residual é truncado e proxy de pancadas pode superestimar perda: não permite reconstruir demanda física; expulsões interrompem minutos jogados. A curva acompanha todos os 3 FW titulares, inclusive quem sair.',
      'Idade24 versus34 e fôlego95 versus30 variam juntos na pressão; ensaio separado iguala idade/energia para não atribuir conversão ao volume ou à idade.',
      'Mesmo overall arredondado não significa mesmo vetor de atributos; apenas atributos periféricos são ajustados, listados integralmente no relatório.',
      'Chutes são contados por eventos shot/goal, incluindo bloqueados; não por shotsOnTarget+shotsOffTarget.',
      'Maior finalização não implica maior conversão observada na mistura de chances: técnico tem cabeceio/força57 versus76 e explosão55 versus92. Relatar as taxas observadas inclusive quando contrariam a expectativa; probabilidade na mesma chance aberta não garante vantagem na amostra.',
    ],
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(runAttributeExperiment(), null, 2));
}
