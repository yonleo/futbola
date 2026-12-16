import type { Formation, PlayStyle, TacticalMentality, TacticalModifiers } from './tactics';

// Coeficientes originais provisórios; o perfil legacy permanece congelado.
// Faixas calibráveis, não estatísticas oficiais nem probabilidades universais de vitória.
export const MATCH_BALANCE = Object.freeze({
  sequencesPerMinute: 2, stoppageMin: 3, stoppageRange: 5,
  homeControl: .018, controlScale: 260, playerCountControl: .10, numericalProgression: .04, numericalCreationExponent: 2,
  controlMin: .12, controlMax: .88, possessionStyleWeight: .9,
  highRecoveryBase: .08, highRecoveryPressure: .85,
  progressionBase: .79, progressionScale: 400, pressureCost: .22,
  passBase: .80, passScale: 300, passPressureCost: .12,
  passesPerStage: 2, possessionExtraPasses: 2, directPasses: 1,
  chanceBase: .20, creationScale: 420, setPieceVolume: .36, passDuration: .45,
  qualityBase: .055, qualityRange: .13, qualityDefenseScale: 1800,
  counterSpaceBonus: .40, counterQuality: .09, specialistCounterBonus: .045, setPieceQuality: .035,
  minXg: .04, maxXg: .65, conversionScale: 170,
  blockBase: .17, blockDefenseScale: 700, targetBase: .40,
  cornerFromBlock: .36, cornerFromSave: .22, reboundFromSave: .10,
  foulBase: .045, yellowGivenFoul: .20, directRedGivenFoul: .006,
  injuryGivenFoul: .002, injuryEnergyLoss: 8, criticalEnergy: 20,
  staminaBase: .29, staminaAttributeCost: .003, keeperUsage: .4,
  fatigueFloor: .50, fatigueSpan: .50, positionalFactor: .8,
  aiInterval: 5, aiRiskMinute: 70, aiAllInMinute: 85,
  aiSubMinute: 55, aiSubEnergy: 77, aiYellowRisk: 65,
  maxSubs: 5, bigChanceXg: .23,
  modifierMin: .75, modifierMax: 1.30,
  passAccuracyWeight: .5, passMin: .4, passMax: .97,
  progressionMin: .30, progressionMax: .96, highRecoveryMin: .01, highRecoveryMax: .5,
  creationMin: .45, creationMax: 1.7, counterVolume: .70, ultraDefensiveVolume: .58,
  counterExposureThreshold: 1.08, lowBlockQuality: .8,
  conversionMin: .005, conversionMax: .80, blockMin: .05, blockMax: .32,
  difficultSaveXg: .18, attributeReference: 65, missingKeeper: 10,
  legacyFatigueFloor: .65, legacyFatigueSpan: .35,
  momentumRecovery: 2, momentumProgression: 5, momentumShot: 10, momentumXg: 75,
});
// Pesos de nota são originais e saturados por categoria; sem bônus por reputação/força.
export const ATTRIBUTE_BALANCE = Object.freeze({
  sequences: 2, pressAttempt: .48, pressWin: .16, pressScale: 180,
  pass: .83, progression: .82, creation: .21, foul: .038,
  penaltyFromAttackingFoul: .055, quality: .055, qualityRange: .13, conversionScale: 170,
});
export const RATING_BALANCE = Object.freeze({
  xgCreated: .08, xgConverted: .05, baseline: 6.2, goal: .9, assist: .6, onTarget: .05, keyPass: .10,
  tackleDefense: .08, tackleOther: .05, interceptionDefense: .07, interceptionOther: .04,
  offTarget: .03, bigMiss: .18, error: .6, yellow: .2, red: 1.6,
  save: .11, difficultSave: .14, concededKeeper: .18, concededDefense: .10,
  cleanKeeper: .4, cleanDefense: .3, min: 3, max: 10,
});
export const MENTALITY_MODIFIERS: Record<TacticalMentality, TacticalModifiers> = {
  ultraDefensive: { possession: 0.94, volume: 0.86, quality: 0.97, exposure: 0.83, passes: 0.94, accuracy: 1, fouls: 1.04, stamina: 0.94, pressure: 0.84 },
  defensive: { possession: 0.98, volume: 0.94, quality: 1, exposure: 0.92, passes: 0.98, accuracy: 1, fouls: 1.02, stamina: 0.97, pressure: 0.93 },
  balanced: { possession: 1, volume: 1, quality: 1, exposure: 1, passes: 1, accuracy: 1, fouls: 1, stamina: 1, pressure: 1 },
  attacking: { possession: 1.02, volume: 1.08, quality: 1.02, exposure: 1.10, passes: 1.02, accuracy: 0.99, fouls: 1.02, stamina: 1.06, pressure: 1.07 },
  ultraAttacking: { possession: 1.02, volume: 1.14, quality: 1.01, exposure: 1.20, passes: 1.03, accuracy: 0.97, fouls: 1.05, stamina: 1.12, pressure: 1.12 },
};
export const STYLE_MODIFIERS: Record<PlayStyle, TacticalModifiers> = {
  possession: { possession: 1.10, volume: 0.96, quality: 1.02, exposure: 0.98, passes: 1.12, accuracy: 1.04, fouls: 0.96, stamina: 1.03, pressure: 0.97 },
  tikiTaka: { possession: 1.13, volume: 0.91, quality: 1.06, exposure: 1.03, passes: 1.16, accuracy: 1.06, fouls: 0.95, stamina: 1.08, pressure: 1.02 },
  counter: { possession: 0.90, volume: 0.97, quality: 1.10, exposure: 1.02, passes: 0.86, accuracy: 0.95, fouls: 1.02, stamina: 1.06, pressure: 0.91 },
  buildUp: { possession: 1.02, volume: 0.98, quality: 1.02, exposure: 1, passes: 1.03, accuracy: 1.02, fouls: 0.98, stamina: 1, pressure: 0.98 },
  longBall: { possession: 0.90, volume: 1.08, quality: 0.94, exposure: 1.05, passes: 0.84, accuracy: 0.90, fouls: 1.06, stamina: 0.98, pressure: 0.96 },
  highPress: { possession: 1.05, volume: 1.09, quality: 1.01, exposure: 1.10, passes: 1.02, accuracy: 0.98, fouls: 1.10, stamina: 1.14, pressure: 1.18 },
  lowBlock: { possession: 0.88, volume: 0.88, quality: 1.03, exposure: 0.87, passes: 0.89, accuracy: 0.97, fouls: 1.05, stamina: 0.93, pressure: 0.82 },
};
// Formação é efeito secundário pequeno, além das funções da escalação. Não deve
// substituir a força dos atletas nem voltar a contar a adequação posicional.
export const FORMATION_MODIFIERS: Record<Formation, Partial<TacticalModifiers>> = {
  '4-4-2': {},
  '4-3-3': { possession: 0.98, volume: 1.03, quality: 1.02, exposure: 1.04, passes: 0.98, accuracy: 0.99 },
  '4-2-3-1': { possession: 1.03, volume: 0.98, quality: 1.02, exposure: 0.98, passes: 1.03, accuracy: 1.01, stamina: 1.02, pressure: 1.02 },
  '3-5-2': { possession: 1.04, volume: 1.02, quality: 0.99, exposure: 1.05, passes: 1.03, accuracy: 0.99, stamina: 1.04, pressure: 1.02 },
  '5-3-2': { possession: 0.95, volume: 0.94, quality: 1.02, exposure: 0.91, passes: 0.94, accuracy: 0.98, fouls: 1.02, stamina: 0.98, pressure: 0.94 },
};
