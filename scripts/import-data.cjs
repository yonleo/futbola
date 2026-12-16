// Executado a partir do código próprio; o ZIP é somente entrada, nunca contém módulos executados.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const TOML = require('toml');
const JSZip = require('jszip');
const root = path.resolve(__dirname, '..');
function hash(s) { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function csv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else if (quoted || cell.length === 0) quoted = !quoted; else throw Error('Aspas inválidas no CSV'); }
    else if (!quoted && (c === ',' || c === '\n')) { row.push(cell.replace(/\r$/, '')); cell = ''; if (c === '\n') { rows.push(row); row = []; } }
    else cell += c;
  }
  if (quoted) throw Error('Aspas não fechadas no CSV');
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function slug(value) {
  const normalized = value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  return normalized && !['constructor', 'prototype', 'merged'].includes(normalized) ? normalized : `item-${hash(value).toString(16)}`;
}
function assertNamespace(namespace) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(namespace) || namespace.length > 100 || ['constructor', 'prototype', 'merged'].includes(namespace)) throw Error('Namespace inválido: use uma origem própria, como custom-owner; bra é reservado ao recorte brasileiro da fonte.');
}
// Explicit, non-destructive adapter; keeps legacy strengths and original data untouched.
function toDataPackage(data, { namespace = 'bra', importedAt = new Date().toISOString() } = {}) {
  assertNamespace(namespace);
  if (data.schemaVersion !== 1 || !Array.isArray(data.clubs) || !data.competition) throw Error('Conversão exige dataset clássico schemaVersion 1.');
  const clubMap = new Map(), seenPlayers = new Set(), newIds = new Set();
  const clubs = data.clubs.map(club => {
    if (clubMap.has(club.id)) throw Error('ID de clube duplicado na origem: ' + club.id);
    const clubId = `${namespace}:${slug(club.id.split('/').at(-1))}`;
    if (newIds.has(clubId)) throw Error('Colisão de clubes normalizados: ' + clubId);
    newIds.add(clubId); clubMap.set(club.id, clubId);
    const counts = new Map();
    for (const player of club.players) counts.set(slug(player.name), (counts.get(slug(player.name)) || 0) + 1);
    const players = club.players.map(player => {
      if (seenPlayers.has(player.id) || player.clubId !== club.id) throw Error('ID ou vínculo de jogador inválido na origem: ' + player.id);
      seenPlayers.add(player.id);
      const nameSlug = slug(player.name);
      const suffix = counts.get(nameSlug) > 1 ? '-' + crypto.createHash('sha256').update(`${player.id}:${player.name.normalize('NFC')}:${player.position}:${player.country}`).digest('hex').slice(0, 12) : '';
      const id = `${clubId}:${nameSlug}${suffix}`;
      if (newIds.has(id)) throw Error('Colisão de IDs de jogadores: ' + id);
      newIds.add(id);
      return { ...player, id, clubId, attributes: { ...player.attributes }, traits: [...player.traits] };
    });
    return { ...club, id: clubId, players };
  });
  const competition = data.competition;
  const competitionId = `${namespace}:${slug(competition.id)}`;
  if (newIds.has(competitionId)) throw Error('Colisão de ID da competição: ' + competitionId);
  return {
    schemaVersion: 2, namespace,
    source: { name: data.source.name, version: data.source.version, importedAt, selectedClubCount: clubs.length, selectedPlayerCount: clubs.reduce((sum, club) => sum + club.players.length, 0), sha256: data.source.sha256, license: data.source.license },
    competitions: [{ ...competition, id: competitionId, tier: 1, promotionSlots: 0, relegationSlots: 0, clubIds: [...clubMap.values()] }], clubs,
  };
}
async function writeDataPackage(data, outputDirectory = path.join(root, 'public/dados')) {
  const { tsImport } = require('tsx/esm/api');
  const contracts = await tsImport('../src/domain/dataset.ts', { parentURL: require('node:url').pathToFileURL(__filename).href });
  const validated = contracts.validateDataPackage(data);
  const manifestPath = path.join(outputDirectory, 'manifest.json');
  const previous = fs.existsSync(manifestPath) ? contracts.validatePackageManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))) : { version: 1, packages: [] };
  const entry = { id: validated.namespace, namespace: validated.namespace, path: `${validated.namespace}.json`, name: validated.source.name };
  if (previous.packages.some(pack => (pack.namespace === entry.namespace || pack.path === entry.path) && pack.id !== entry.id)) throw Error('Colisão com pacote já listado no manifesto.');
  const manifest = contracts.validatePackageManifest({ version: 1, packages: [...previous.packages.filter(pack => pack.id !== entry.id), entry] });
  fs.mkdirSync(outputDirectory, { recursive: true });
  fs.writeFileSync(path.join(outputDirectory, entry.path), JSON.stringify(validated));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Pacote ${entry.id}: ${validated.source.selectedClubCount} clubes e ${validated.source.selectedPlayerCount} jogadores; manifesto atualizado. Base histórica preservada.`);
}
async function main() {
  const args = process.argv.slice(2);
  const namespaceIndex = args.indexOf('--namespace');
  const namespace = namespaceIndex >= 0 ? args[namespaceIndex + 1] : 'bra';
  assertNamespace(namespace);
  if (args[0] === '--from-local') {
    if (!args[1]) throw Error('Informe explicitamente o caminho do dataset clássico após --from-local.');
    return writeDataPackage(toDataPackage(JSON.parse(fs.readFileSync(path.resolve(args[1]), 'utf8')), { namespace }));
  }
  const input = args[0] && !args[0].startsWith('--') ? path.resolve(args[0]) : path.join(root, 'referencias/brasfoot-next/database-main.zip');
  const bytes = fs.readFileSync(input); const zip = await JSZip.loadAsync(bytes);
  const base = 'database-main/';
  async function text(n) { const entry = zip.file(base + n); if (!entry) throw Error('Arquivo obrigatório ausente: ' + n); return (await entry.async('string')).replace(/^﻿/, ''); }
  const manifest = TOML.parse(await text('manifest.toml'));
  if (manifest.format !== 1) throw Error('Formato do manifest não suportado');
  const league = TOML.parse(await text('leagues/bra.toml'));
  if (!league.divisions.some(d => d.teams === 20 && d.two_rounds && !d.groups && !d.knockout_teams)) throw Error('Configuração brasileira incompatível com o recorte MVP');
  const files = Object.keys(zip.files).filter(n => /^database-main\/clubs\/bra\/[^/]+\/club\.toml$/.test(n)).sort();
  const clubs = [], warnings = [];
  const allowed = new Set(['GK', 'CB', 'FB', 'MF', 'FW']);
  for (const file of files) {
    const folder = file.slice(base.length, -'club.toml'.length);
    const meta = TOML.parse(await text(folder + 'club.toml')); const slug = folder.split('/')[2], clubId = 'bra/' + slug;
    if (!meta.name || meta.country !== 'BRA' || !Number.isInteger(meta.level) || meta.level < 1 || meta.level > 30 || (!Number.isInteger(meta.reputation) || meta.reputation < 0 || meta.reputation > 10)) throw Error('Metadados inválidos: ' + file);
    const rows = csv(await text(folder + 'squad.csv')); const header = rows.shift();
    const fields = ['name', 'position', 'side', 'age', 'country', 'potential', 'starter', 'star', 'world_class', 'trait1', 'trait2'];
    if (!header || fields.some(k => !header.includes(k))) throw Error('Cabeçalho CSV inválido: ' + folder);
    const duplicates = new Map();
    const players = rows.map((row, i) => {
      if (row.length !== header.length) throw Error(`${folder}squad.csv:${i + 2}: colunas inválidas`);
      const p = Object.fromEntries(header.map((k, j) => [k, row[j].trim()]));
      if (!p.name) { p.name = `Atleta ${i + 1} (${meta.name})`; warnings.push(`${folder}squad.csv:${i + 2}: nome ausente, identificação provisória`); }
      if (!allowed.has(p.position) || !['L', 'R', 'B'].includes(p.side) || !/^[A-Z]{3}$/.test(p.country)) throw Error(`${folder}squad.csv:${i + 2}: identidade inválida`);
      for (const k of ['starter', 'star', 'world_class']) if (!['true', 'false'].includes(p[k])) throw Error(`${folder}squad.csv:${i + 2}: booleano inválido`);
      const potential = Number(p.potential), sourceAge = Number(p.age);
      if (!Number.isInteger(potential) || potential < 1 || potential > 10 || !Number.isInteger(sourceAge)) throw Error(`${folder}squad.csv:${i + 2}: valores inválidos`);
      const age = clamp(sourceAge, 16, 45); if (age !== sourceAge) warnings.push(`${clubId}/${p.name}: idade ${sourceAge} normalizada para ${age}`);
      // A fonte não fornece força atual nem atributos detalhados. Modelo de TESTE, independente do potencial.
      const key = `${clubId}:${p.name.normalize('NFC')}:${p.position}:${p.country}`, occurrence = (duplicates.get(key) || 0) + 1;
      duplicates.set(key, occurrence); const id = `${clubId}/p-${hash(key).toString(16)}-${occurrence}`;
      const overall = clamp(Math.round(42 + meta.level * 1.65 + (hash(key + ':force') % 9) - 4 + (p.starter === 'true' ? 2 : -1) + (p.star === 'true' ? 4 : 0) + (p.world_class === 'true' ? 4 : 0)), 35, 92);
      const traits = [p.trait1, p.trait2].filter(Boolean);
      const attr = (kind, natural, positive) => clamp(overall + (natural ? 5 : -8) + (traits.some(t => positive.includes(t)) ? 5 : 0) + (hash(key + kind) % 7) - 3, 20, 98);
      const attributes = {
        passing: attr('pass', p.position === 'MF', ['passing', 'playmaking']),
        finishing: attr('finish', p.position === 'FW', ['finishing', 'heading']),
        defending: attr('defend', ['CB', 'FB'].includes(p.position), ['tackling', 'marking']),
        goalkeeping: p.position === 'GK' ? attr('keeper', true, ['reflexes', 'positioning']) : 10,
        stamina: clamp(overall + (traits.includes('stamina') ? 8 : 0), 30, 95)
      };
      return { id, clubId, name: p.name, position: p.position, side: p.side, age, country: p.country, potential, sourceStarter: p.starter === 'true', traits, overall, attributes };
    });
    if (players.length < 11 || !players.some(p => p.position === 'GK') || players.filter(p => p.position !== 'GK').length < 10) throw Error('Elenco insuficiente: ' + clubId);
    const crest = zip.file(base + folder + 'crest.png');
    if (!crest) warnings.push(clubId + ': sem escudo, usar iniciais');
    clubs.push({ id: clubId, name: meta.name, country: meta.country, state: meta.state || '', sourceLevel: meta.level, reputation: meta.reputation, stadium: meta.stadium?.name || 'Estádio', capacity: meta.stadium?.capacity || 0, crest: crest ? `data:image/png;base64,${await crest.async('base64')}` : undefined, players });
  }
  // O arquivo de liga não referencia os clubes por ID. Não inferir composição oficial da Série A.
  const selected = clubs.sort((a, b) => b.sourceLevel - a.sourceLevel || a.id.localeCompare(b.id)).slice(0, 20).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (selected.length !== 20) throw Error('Recorte exige 20 clubes');
  const data = { schemaVersion: 1, source: { name: manifest.name, version: manifest.version, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), license: 'CC BY-SA 4.0' }, competition: { id: 'bra-mvp', name: 'Liga de teste', season: 2027, selection: '20 clubes brasileiros de maior level na fonte; desempate por ID. Não representa a composição oficial da Série A.', doubleRound: true }, clubs: selected };
  // Only the external runtime package is generated. Never rewrite historical hash fixtures.
  await writeDataPackage(toDataPackage(data, { namespace }));
  const licensePath = path.join(root, 'public/dados/LICENSE.txt');
  if (!fs.existsSync(licensePath)) fs.writeFileSync(licensePath, await text('LICENSE'));
  else if (fs.readFileSync(licensePath, 'utf8') !== await text('LICENSE')) warnings.push('Licença da fonte difere de LICENSE.txt; revisar atribuição manualmente, arquivo existente preservado.');
  const report = { sourceVersion: manifest.version, sourceSha256: data.source.sha256, brazilClubsValidated: clubs.length, selected: selected.map(c => ({ id: c.id, players: c.players.length })), selection: data.competition.selection, warnings, attributes: 'Gerados deterministicamente para teste. Potencial não define força atual.' };
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true }); fs.writeFileSync(path.join(root, 'docs/importacao-mvp.json'), JSON.stringify(report, null, 2));
  console.log(`Importados ${selected.length} clubes e ${selected.reduce((s, c) => s + c.players.length, 0)} jogadores; ${clubs.length} clubes brasileiros validados; ${warnings.length} avisos.`);
}
module.exports = { csv, slug, toDataPackage, writeDataPackage };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
