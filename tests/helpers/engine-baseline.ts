// Referência de regressão: capturar antes de alterar o motor mvp-1.
import { createHash } from 'node:crypto';
import data from '../../src/data/brazil-mvp.json';
import { autoLineup, simulateMatch, createCareer, advanceRound } from '../../src/domain/game';
import { encodeSave } from '../../src/domain/save';
import type { Dataset, Mentality } from '../../src/domain/types';
const dataset = data as Dataset;
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function baseline() {
  const results = [];
  const mentalities: Mentality[] = ['defensive', 'balanced', 'attacking'];
  for (const seed of [0, 1, 12345, 2147483648, 4294967295]) {
    for (const homeMentality of mentalities) for (const awayMentality of mentalities) {
      for (const neutral of [false, true]) {
        const home = dataset.clubs[seed % 20], away = dataset.clubs[(seed % 20 + 7) % 20];
        results.push(simulateMatch(home, away, autoLineup(home), autoLineup(away), homeMentality, awayMentality, seed, neutral));
      }
    }
  }
  const first = advanceRound(createCareer(dataset, dataset.clubs[0].id, 12345));
  return { matches: digest(JSON.stringify(results)), firstRoundSave: digest(encodeSave(first)), secondRoundSave: digest(encodeSave(advanceRound(first))) };
}
