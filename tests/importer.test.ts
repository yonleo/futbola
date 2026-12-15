import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { createCareer } from '../src/domain/game';
import { decodeSave, encodeSave } from '../src/domain/save';
import type { Dataset } from '../src/domain/types';
const require = createRequire(import.meta.url);
const { csv } = require('../scripts/import-data.cjs');
const TOML = require('toml');
const JSZip = require('jszip');
// Entrada privada/local opcional; não faz download nem publica o ZIP.
const sourceZip = process.env.BRASFOOT_SOURCE_ZIP || new URL('../referencias/brasfoot-next/database-main.zip', import.meta.url);
test('CSV aceita aspas, vírgulas, Unicode e CRLF; rejeita aspas abertas', () => {
  assert.deepEqual(csv('nome,valor\r\n"João, Silva","A ""B"""\r\n'), [['nome', 'valor'], ['João, Silva', 'A "B"']]);
  assert.throws(() => csv('nome\n"aberto'));
});
test('parser TOML atualizado lê a fonte real sem regenerar o banco', { skip: !fs.existsSync(sourceZip) ? 'ZIP externo ausente; defina BRASFOOT_SOURCE_ZIP para validar a fonte real.' : false }, async () => {
  const zip = await JSZip.loadAsync(fs.readFileSync(sourceZip));
  const read = async (path: string) => TOML.parse((await zip.file(`database-main/${path}`).async('string')).replace(/^﻿/, ''));
  const manifest = await read('manifest.toml');
  const data = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8')) as Dataset;
  assert.equal(manifest.version, data.source.version);
  const league = await read('leagues/bra.toml');
  assert(league.divisions.some((division: { teams: number; two_rounds: boolean }) => division.teams === 20 && division.two_rounds));
  for (const club of data.clubs) {
    const source = await read(`clubs/${club.id}/club.toml`);
    assert.equal(source.name, club.name);
    assert.equal(source.level, club.sourceLevel);
    assert.equal(source.stadium.capacity, club.capacity);
  }
});
test('dataset gerado é persistível e rejeita reputação inválida no contrato', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8')) as Dataset;
  const c = createCareer(data, data.clubs[0].id, 1);
  assert.deepEqual(decodeSave(encodeSave(c)), c);
  c.clubs[0].reputation = -1;
  assert.throws(() => encodeSave(c));
});
