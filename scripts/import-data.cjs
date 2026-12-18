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
// Global import reads data in memory: never extracts or executes archive content.
const GLOBAL_LIMITS = Object.freeze({ zipBytes: 128 * 1024 * 1024, entries: 30_000, expandedBytes: 256 * 1024 * 1024, tomlBytes: 64 * 1024, csvBytes: 2 * 1024 * 1024, crestBytes: 112_000 });
const REGIONS = Object.fromEntries(Object.entries({
  CONMEBOL: 'ARG BOL BRA CHI COL ECU PAR PER URU VEN',
  UEFA: 'ALB AND ARM AUT AZE BEL BIH BLR BUL CRO CYP CZE DEN ENG ESP EST FIN FRA FRO GEO GER GIB GRE HUN IRL ISL ISR ITA KVX KAZ LIE LTU LUX LVA MDA MKD MLT MNE NED NIR NOR POL POR ROU RUS SCO SMR SRB SUI SVK SVN SWE TUR UKR WAL',
  AFC: 'AUS CHN HKG IDN IND IRN IRQ JOR JPN KOR KSA KUW LBN MAS MYA OMA PHI PRK QAT SGP SYR THA TJK UAE UZB VIE',
  CAF: 'ALG ANG CGO CIV CMR COD EGY ETH GHA GUI LBY MAR MLI MOZ NGA RSA SDN SEN TAN TUN UGA ZAM ZIM',
  CONCACAF: 'BLZ CAN CRC CUB DOM GUA HAI HON JAM MEX NCA PAN SLV TRI USA', OFC: 'FIJ NCL NZL PNG SOL TAH VAN',
}).flatMap(([region, countries]) => countries.split(' ').map(country => [country, region])));
const compareIds = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function safeZipPath(name) {
  return typeof name === 'string' && name.length <= 400 && !/[\\\\\x00-\x1f:]/.test(name) && !name.startsWith('/') && name.replace(/\/$/, '').split('/').every(part => part && part !== '.' && part !== '..');
}
async function openGlobalZip(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > GLOBAL_LIMITS.zipBytes) throw Error('ZIP ausente ou excede o limite de 128 MiB.');
  const zip = await JSZip.loadAsync(bytes), entries = Object.values(zip.files);
  if (entries.length > GLOBAL_LIMITS.entries) throw Error('ZIP excede o limite de entradas.');
  let expanded = 0;
  for (const entry of entries) {
    if (!safeZipPath(entry.name) || (entry.unsafeOriginalName && !safeZipPath(entry.unsafeOriginalName))) throw Error('Caminho inseguro no ZIP: ' + entry.name);
    if (entry.unixPermissions != null && (Number(entry.unixPermissions) & 0o170000) === 0o120000) throw Error('Link simbólico não permitido no ZIP: ' + entry.name);
    const size = entry._data?.uncompressedSize || 0;
    if (!Number.isSafeInteger(size) || size < 0) throw Error('Tamanho inválido no ZIP.');
    expanded += size;
    if (expanded > GLOBAL_LIMITS.expandedBytes) throw Error('ZIP excede o limite descompactado.');
  }
  const roots = entries.filter(entry => !entry.dir && /^(?:[^/]+\/)?manifest\.toml$/.test(entry.name));
  if (roots.length !== 1) throw Error('ZIP exige um único manifest.toml na raiz ou pasta raiz.');
  const base = roots[0].name.slice(0, -'manifest.toml'.length);
  async function read(relative, limit, required = true) {
    if (!safeZipPath(relative)) throw Error('Caminho inseguro solicitado: ' + relative);
    const entry = zip.file(base + relative);
    if (!entry) { if (!required) return undefined; throw Error('Arquivo obrigatório ausente: ' + relative); }
    if (entry._data.uncompressedSize > limit) throw Error('Arquivo excede limite: ' + relative);
    const value = await entry.async('nodebuffer');
    if (value.length > limit) throw Error('Arquivo excede limite: ' + relative);
    return value;
  }
  async function text(relative, limit = GLOBAL_LIMITS.tomlBytes) {
    return new TextDecoder('utf-8', { fatal: true }).decode(await read(relative, limit)).replace(/^\uFEFF/, '');
  }
  return { zip, base, read, text };
}
function nonemptyText(value, max = 200) { return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max; }
function intRange(value, min, max) { return Number.isInteger(value) && value >= min && value <= max; }
async function readGlobalClub(source, file, country, warnings) {
  const folder = file.slice(0, -'club.toml'.length), meta = TOML.parse(await source.text(file));
  if (!nonemptyText(meta.name) || meta.country !== country || !intRange(meta.level, 1, 30) || !intRange(meta.reputation, 0, 10) || (meta.state !== undefined && (typeof meta.state !== 'string' || meta.state.length > 8)) || (meta.stadium !== undefined && (!meta.stadium || typeof meta.stadium !== 'object' || !nonemptyText(meta.stadium.name) || !intRange(meta.stadium.capacity, 0, 300_000)))) throw Error('Metadados inválidos: ' + file);
  const clubId = country.toLowerCase() + ':' + slug(folder.split('/')[2]);
  const rows = csv(await source.text(folder + 'squad.csv', GLOBAL_LIMITS.csvBytes)), header = rows.shift();
  const required = ['name', 'position', 'side', 'age', 'country', 'potential', 'starter', 'trait1', 'trait2'];
  if (!header || new Set(header).size !== header.length || required.some(key => !header.includes(key))) throw Error('Cabeçalho CSV inválido: ' + folder);
  if (rows.length > 100) throw Error('Elenco excede 100 jogadores: ' + clubId);
  const duplicates = new Map(), ids = new Set();
  const players = rows.map((row, i) => {
    const location = `${folder}squad.csv:${i + 2}`;
    if (row.length !== header.length) throw Error(location + ': colunas inválidas');
    const p = Object.fromEntries(header.map((key, j) => [key, row[j].trim()]));
    if (!p.name) { p.name = `Atleta ${i + 1} (${meta.name})`; warnings.push(location + ': nome ausente, identificação provisória'); }
    if (!nonemptyText(p.name) || !['GK', 'CB', 'FB', 'MF', 'FW'].includes(p.position) || !['L', 'R', 'B'].includes(p.side) || !/^[A-Z]{3}$/.test(p.country)) throw Error(location + ': identidade inválida');
    for (const key of ['starter', 'star', 'world_class']) if (header.includes(key) && !['true', 'false'].includes(p[key])) throw Error(location + ': booleano inválido ' + key);
    if (!/^\d+$/.test(p.age) || !/^\d+$/.test(p.potential) || !intRange(Number(p.potential), 1, 10)) throw Error(location + ': idade/potencial inválido');
    const sourceAge = Number(p.age), age = clamp(sourceAge, 16, 45);
    if (!Number.isSafeInteger(sourceAge)) throw Error(location + ': idade inválida');
    if (age !== sourceAge) warnings.push(location + `: idade ${sourceAge} normalizada para ${age}`);
    const key = `${clubId}:${p.name.normalize('NFC')}:${p.position}:${p.country}`, occurrence = (duplicates.get(key) || 0) + 1;
    duplicates.set(key, occurrence);
    const id = `${clubId}:p-${crypto.createHash('sha256').update(key).digest('hex').slice(0, 16)}-${occurrence}`;
    if (ids.has(id)) throw Error(location + ': colisão de jogador');
    ids.add(id);
    const traits = [p.trait1, p.trait2].filter(Boolean);
    if (traits.some(trait => trait.length > 80)) throw Error(location + ': característica inválida');
    const overall = clamp(Math.round(42 + meta.level * 1.65 + (hash(key + ':force') % 9) - 4 + (p.starter === 'true' ? 2 : -1) + (p.star === 'true' ? 4 : 0) + (p.world_class === 'true' ? 4 : 0)), 35, 92);
    const attr = (kind, natural, positive) => clamp(overall + (natural ? 5 : -8) + (traits.some(trait => positive.includes(trait)) ? 5 : 0) + (hash(key + kind) % 7) - 3, 20, 98);
    return { id, clubId, name: p.name, position: p.position, side: p.side, age, country: p.country, potential: Number(p.potential), sourceStarter: p.starter === 'true', ...(header.includes('star') ? { star: p.star === 'true' } : {}), ...(header.includes('world_class') ? { world_class: p.world_class === 'true' } : {}), traits, overall, attributes: { passing: attr('pass', p.position === 'MF', ['passing', 'playmaking']), finishing: attr('finish', p.position === 'FW', ['finishing', 'heading']), defending: attr('defend', ['CB', 'FB'].includes(p.position), ['tackling', 'marking']), goalkeeping: p.position === 'GK' ? attr('keeper', true, ['reflexes', 'positioning']) : 10, stamina: clamp(overall + (traits.includes('stamina') ? 8 : 0), 30, 95) } };
  });
  if (players.length < 11 || !players.some(player => player.position === 'GK') || players.filter(player => player.position !== 'GK').length < 10) throw Error('Elenco insuficiente: ' + clubId);
  let crest;
  try {
    const png = await source.read(folder + 'crest.png', GLOBAL_LIMITS.crestBytes, false);
    if (png) {
      if (png.length < 33 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || png.toString('ascii', 12, 16) !== 'IHDR' || !intRange(png.readUInt32BE(16), 1, 2048) || !intRange(png.readUInt32BE(20), 1, 2048)) throw Error('PNG inválido ou dimensões excessivas');
      crest = 'data:image/png;base64,' + png.toString('base64');
    } else warnings.push(clubId + ': sem escudo, usar iniciais');
  } catch (error) { warnings.push(clubId + ': escudo omitido: ' + error.message); }
  return { id: clubId, name: meta.name.trim(), country, state: meta.state || '', sourceLevel: meta.level, reputation: meta.reputation, stadium: meta.stadium?.name || 'Estádio', capacity: meta.stadium?.capacity || 0, ...(crest ? { crest } : {}), players };
}
async function buildGlobalPackages(bytes, { only, importedAt = new Date().toISOString(), season = 2027 } = {}) {
  const source = await openGlobalZip(bytes), original = TOML.parse(await source.text('manifest.toml'));
  if (original.format !== 1 || !nonemptyText(original.name, 100) || !nonemptyText(original.version, 40)) throw Error('Manifest da fonte inválido ou formato não suportado.');
  if (!intRange(season, 1900, 3000) || !Number.isFinite(Date.parse(importedAt))) throw Error('Temporada/data de importação inválida.');
  const selectedCountries = only === undefined ? undefined : new Set((Array.isArray(only) ? only : String(only).split(',')).map(value => value.toLowerCase()));
  if (selectedCountries && (!selectedCountries.size || [...selectedCountries].some(value => !/^[a-z]{3}$/.test(value)))) throw Error('--only exige códigos de país com três letras.');
  const relativeFiles = Object.keys(source.zip.files).filter(name => name.startsWith(source.base)).map(name => name.slice(source.base.length));
  const leagueFiles = relativeFiles.filter(name => /^leagues\/[a-z]{3}\.toml$/.test(name)).sort(compareIds);
  if (selectedCountries && [...selectedCountries].some(country => !leagueFiles.includes(`leagues/${country}.toml`))) throw Error('País solicitado não possui liga nacional configurada.');
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const report = { sourceVersion: original.version, sourceSha256: sha256, sourceLeagueCount: leagueFiles.length, sourceClubCount: relativeFiles.filter(name => /^clubs\/[a-z]{3}\/[a-z0-9-]+\/club\.toml$/.test(name)).length, selection: 'Clubes válidos ordenados por sourceLevel decrescente e ID; alocação por nível em ligas de teste, não composição oficial. Formatos complexos adaptados, não reproduzidos.', countries: [], warnings: [], omittedCountries: [] };
  const packages = [], entries = [];
  for (const file of leagueFiles) {
    const namespace = file.slice('leagues/'.length, -'.toml'.length);
    if (selectedCountries && !selectedCountries.has(namespace)) continue;
    const league = TOML.parse(await source.text(file)), country = namespace.toUpperCase();
    if (league.country !== country || !Array.isArray(league.divisions) || !league.divisions.length) throw Error('Liga/país inválido: ' + file);
    const tiers = new Set();
    const divisions = league.divisions.map(division => {
      if (!intRange(division.division, 1, 100) || tiers.has(division.division) || !intRange(division.teams, 2, 64) || typeof division.two_rounds !== 'boolean') throw Error('Divisão inválida: ' + file);
      for (const field of ['groups', 'knockout_teams', 'round_count', 'relegated', 'relegated_directly', 'promotion_places', 'relegation_playoff']) if (division[field] !== undefined && !intRange(division[field], 0, 128)) throw Error('Campo de divisão inválido: ' + file + '/' + field);
      tiers.add(division.division); return division;
    }).sort((a, b) => a.division - b.division);
    const countryWarnings = [], omittedClubs = [], validClubs = [], clubIds = new Set();
    const files = relativeFiles.filter(name => new RegExp(`^clubs/${namespace}/[a-z0-9]+(?:-[a-z0-9]+)*/club\\.toml$`).test(name)).sort(compareIds);
    for (const clubFile of files) {
      try {
        const club = await readGlobalClub(source, clubFile, country, countryWarnings);
        if (clubIds.has(club.id)) throw Error('Colisão de clubes normalizados: ' + club.id);
        clubIds.add(club.id); validClubs.push(club);
      } catch (error) { omittedClubs.push({ path: clubFile, reason: error.message }); }
    }
    validClubs.sort((a, b) => b.sourceLevel - a.sourceLevel || compareIds(a.id, b.id));
    const competitions = [], allocations = [];
    let cursor = 0;
    for (const definition of divisions) {
      const available = Math.min(definition.teams, validClubs.length - cursor);
      if (available < 2) { allocations.push({ tier: definition.division, source: definition, omitted: 'Menos de dois clubes válidos disponíveis.' }); continue; }
      const clubs = validClubs.slice(cursor, cursor + available); cursor += available;
      const adapted = Boolean(definition.groups || definition.knockout_teams || definition.round_count || definition.relegation_playoff || available !== definition.teams);
      const name = `${definition.name || divisions[0].name || country} — ${definition.division_name || `Divisão ${definition.division}`} (teste)`.slice(0, 100);
      competitions.push({ id: `${namespace}:division-${definition.division}`, name, season, selection: `Alocação por nível da fonte decrescente e ID; ${available}/${definition.teams} vagas. Liga de teste${adapted ? ', formato original adaptado' : ''}, não composição nem regulamento oficiais.`, doubleRound: definition.two_rounds, tier: definition.division, promotionSlots: 0, relegationSlots: 0, clubIds: clubs.map(club => club.id), format: 'league', scope: 'club', country, pyramidId: `${namespace}-national`, schedule: { startDate: `${season}-01-14`, intervalDays: Math.max(1, Math.min(7, Math.floor(330 / ((available % 2 ? available : available - 1) * (definition.two_rounds ? 2 : 1))))) } });
      allocations.push({ tier: definition.division, source: definition, clubCount: available, adapted, adaptation: adapted ? 'Grupos, mata-mata, repetições e playoffs não implementados; liga simples turno/returno conforme two_rounds, vagas limitadas aos clubes válidos.' : 'Liga simples com alocação não oficial.' });
    }
    if (!competitions.length) { report.omittedCountries.push({ country, reason: 'Nenhuma divisão viável.', omittedClubs }); continue; }
    // Match both sides, exclude unavailable external tiers, keep table zones disjoint.
    for (let i = 0; i < competitions.length - 1; i++) {
      const upper = competitions[i], lower = competitions[i + 1];
      if (lower.tier !== upper.tier + 1) continue;
      const upSource = divisions.find(division => division.division === upper.tier), lowSource = divisions.find(division => division.division === lower.tier);
      const relegations = upSource.relegated_directly ?? upSource.relegated ?? 0, promotions = lowSource.promotion_places || relegations;
      const slots = Math.min(relegations, promotions, upper.clubIds.length - upper.promotionSlots, Math.floor(lower.clubIds.length / 2));
      upper.relegationSlots = slots; lower.promotionSlots = slots;
      if (slots !== relegations || slots !== (lowSource.promotion_places || 0)) countryWarnings.push(`${country} divisões ${upper.tier}/${lower.tier}: acesso/rebaixamento conciliado em ${slots} vagas, sem playoffs.`);
    }
    const clubs = validClubs.slice(0, cursor);
    const pack = { schemaVersion: 2, namespace, source: { name: `${original.name} — ${country}`.slice(0, 100), version: original.version, importedAt, selectedClubCount: clubs.length, selectedPlayerCount: clubs.reduce((sum, club) => sum + club.players.length, 0), sha256, license: 'CC BY-SA 4.0' }, competitions, clubs };
    const sizeBytes = Buffer.byteLength(JSON.stringify(pack));
    entries.push({ id: namespace, namespace, path: `${namespace}.json`, name: pack.source.name, country, ...(REGIONS[country] ? { region: REGIONS[country] } : {}), clubCount: clubs.length, playerCount: pack.source.selectedPlayerCount, competitionCount: competitions.length, sizeBytes, divisions: competitions.map(competition => ({ id: competition.id.split(':')[1], name: competition.name, tier: competition.tier, clubCount: competition.clubIds.length })) });
    packages.push(pack);
    report.countries.push({ country, sourceClubCount: files.length, validClubCount: validClubs.length, clubCount: clubs.length, playerCount: pack.source.selectedPlayerCount, sizeBytes, divisions: allocations, omittedClubs, unallocatedClubIds: validClubs.slice(cursor).map(club => club.id), warnings: countryWarnings });
  }
  if (!packages.length) throw Error('Nenhum país com divisões viáveis.');
  report.totals = { countries: packages.length, clubs: packages.reduce((sum, pack) => sum + pack.clubs.length, 0), players: packages.reduce((sum, pack) => sum + pack.source.selectedPlayerCount, 0), competitions: packages.reduce((sum, pack) => sum + pack.competitions.length, 0), sizeBytes: entries.reduce((sum, entry) => sum + entry.sizeBytes, 0) };
  return { packages, manifest: { version: 1, packages: entries }, report, license: await source.text('LICENSE') };
}
async function writeGlobalPackages(result, outputDirectory = path.join(root, 'public/dados')) {
  const { tsImport } = require('tsx/esm/api');
  const contracts = await tsImport('../src/domain/dataset.ts', { parentURL: require('node:url').pathToFileURL(__filename).href });
  const packages = result.packages.map(pack => contracts.validateDataPackage(pack));
  contracts.mergeDataPackages(packages);
  const manifestPath = path.join(outputDirectory, 'manifest.json');
  const previous = fs.existsSync(manifestPath) ? contracts.validatePackageManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))) : { version: 1, packages: [] };
  const ids = new Set(packages.map(pack => pack.namespace));
  for (const entry of result.manifest.packages) if (previous.packages.some(old => (old.namespace === entry.namespace || old.path === entry.path) && old.id !== entry.id)) throw Error('Colisão com pacote já listado no manifesto.');
  const manifest = contracts.validatePackageManifest({ version: 1, packages: [...previous.packages.filter(entry => !ids.has(entry.id)), ...result.manifest.packages] });
  const serialized = packages.map(pack => JSON.stringify(pack));
  packages.forEach((pack, i) => {
    const entry = manifest.packages.find(candidate => candidate.namespace === pack.namespace);
    if (!entry || entry.sizeBytes !== Buffer.byteLength(serialized[i])) throw Error('Contagem de bytes diverge do pacote: ' + pack.namespace);
  });
  const licensePath = path.join(outputDirectory, 'LICENSE.txt');
  if (fs.existsSync(licensePath) && fs.readFileSync(licensePath, 'utf8') !== result.license) throw Error('Licença existente difere da fonte; preservar e revisar manualmente.');
  fs.mkdirSync(outputDirectory, { recursive: true });
  packages.forEach((pack, i) => fs.writeFileSync(path.join(outputDirectory, `${pack.namespace}.json`), serialized[i]));
  if (!fs.existsSync(licensePath)) fs.writeFileSync(licensePath, result.license);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Importação global: ${result.report.totals.countries} países, ${result.report.totals.clubs} clubes, ${result.report.totals.players} jogadores e ${result.report.totals.competitions} ligas de teste. Dados gerados somente locais.`);
  return manifest;
}
async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--global')) {
    if (args.includes('--namespace')) throw Error('--global usa o namespace de cada país; não aceita --namespace.');
    const inputIndex = args.indexOf('--from-local'), onlyIndex = args.indexOf('--only'), known = new Set(['--global', '--from-local', '--only']);
    for (let i = 0; i < args.length; i++) { if (!known.has(args[i])) throw Error('Argumento global desconhecido: ' + args[i]); if (args[i] !== '--global') { if (!args[i + 1] || args[i + 1].startsWith('--')) throw Error('Valor de argumento ausente: ' + args[i]); i++; } }
    if (inputIndex < 0) throw Error('--global exige --from-local com o ZIP fornecido localmente.');
    const input = path.resolve(args[inputIndex + 1]);
    if (fs.statSync(input).size > GLOBAL_LIMITS.zipBytes) throw Error('ZIP excede o limite de 128 MiB.');
    return writeGlobalPackages(await buildGlobalPackages(fs.readFileSync(input), { only: onlyIndex >= 0 ? args[onlyIndex + 1] : undefined }));
  }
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
module.exports = { csv, slug, toDataPackage, writeDataPackage, buildGlobalPackages, writeGlobalPackages, GLOBAL_LIMITS };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
