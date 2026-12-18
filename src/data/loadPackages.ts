import { DATA_LIMITS, DataPackageError, mergeDataPackages, validateDataPackage, validatePackageManifest } from '../domain/dataset';
import type { PackageManifest } from '../domain/dataset';
import type { ModernDataset } from '../domain/types';
export { DataPackageError } from '../domain/dataset';
export interface LoadDataPackagesOptions {
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
  /** Local manifest only; default follows the app's relative Vite base. */
  manifestUrl?: string;
  /** Reuse a catalog without fetching the manifest again; still revalidated. */
  catalog?: PackageManifest;
}
type LoadOptions = LoadDataPackagesOptions | AbortSignal;
const catalogContexts = new WeakMap<PackageManifest, { manifestUrl: string; bytes: number }>();
function optionsOf(options: LoadOptions): LoadDataPackagesOptions {
  return 'aborted' in options ? { signal: options } : options;
}
function aborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DataPackageError('aborted', 'Carregamento de dados cancelado.');
}
function localManifestUrl(input: string): string {
  // No origins, protocol-relative paths, encoding, query, hash, backslash or traversal.
  if (!/^(?:\.\/|\/)?(?:[a-zA-Z0-9_-]+\/)*manifest\.json$/.test(input)) {
    throw new DataPackageError('manifest', 'O manifesto deve ser um arquivo manifest.json local, sem endereço externo ou navegação de pastas.');
  }
  return input;
}
function fetchOf(options: LoadDataPackagesOptions): typeof globalThis.fetch {
  const fetcher = options.fetch ?? globalThis.fetch;
  if (!fetcher) throw new DataPackageError('network', 'Este ambiente não permite carregar os arquivos de dados.');
  return fetcher;
}
async function readJson(url: string, limit: number, fetcher: typeof globalThis.fetch, signal?: AbortSignal, packageId?: string): Promise<{ value: unknown; bytes: number }> {
  aborted(signal);
  let response: Response;
  try { response = await fetcher(url, { signal, redirect: 'error', credentials: 'same-origin' }); }
  catch { aborted(signal); throw new DataPackageError('network', `Não foi possível ler ${packageId ? `o pacote ${packageId}` : 'o manifesto local'}. Confira os arquivos em public/dados e tente novamente.`, packageId, url); }
  if (signal?.aborted) { await response.body?.cancel(); aborted(signal); }
  if (response.redirected) { await response.body?.cancel(); throw new DataPackageError('network', 'Redirecionamentos de arquivos de dados não são permitidos.', packageId, url); }
  if (!response.ok) throw new DataPackageError('network', `Arquivo de dados indisponível (HTTP ${response.status}): ${packageId || 'manifesto'}. Gere os dados locais e tente novamente.`, packageId, url);
  const declared = response.headers.get('content-length');
  if (declared && Number(declared) > limit) { await response.body?.cancel(); throw new DataPackageError('size', 'Arquivo de dados excede o limite permitido.', packageId, url); }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (!response.body) throw new DataPackageError('json', 'Arquivo de dados vazio.', packageId, url);
    const reader = response.body.getReader();
    const cancel = () => { void reader.cancel().catch(() => undefined); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      while (true) {
        aborted(signal);
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > limit) { await reader.cancel(); throw new DataPackageError('size', 'Arquivo de dados excede o limite permitido.', packageId, url); }
        chunks.push(chunk.value);
      }
    } finally { signal?.removeEventListener('abort', cancel); reader.releaseLock(); }
  } catch (error) {
    aborted(signal);
    if (error instanceof DataPackageError) throw error;
    throw new DataPackageError('network', 'A leitura dos dados foi interrompida. Tente novamente.', packageId, url);
  }
  aborted(signal);
  const buffer = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
  try { return { value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer)), bytes }; }
  catch { throw new DataPackageError('json', 'Arquivo de dados não contém JSON UTF-8 válido.', packageId, url); }
}
/** Catalog only: never fetches a club/player package or creates a career. */
export async function loadPackageCatalog(input: LoadOptions = {}): Promise<PackageManifest> {
  const options = optionsOf(input);
  aborted(options.signal);
  const context = options.catalog && catalogContexts.get(options.catalog);
  const manifestUrl = localManifestUrl(options.manifestUrl ?? context?.manifestUrl ?? './dados/manifest.json');
  if (options.catalog) {
    const catalog = validatePackageManifest(options.catalog);
    const bytes = Math.max(context?.bytes ?? 0, new TextEncoder().encode(JSON.stringify(catalog)).byteLength);
    catalogContexts.set(catalog, { manifestUrl, bytes });
    return catalog;
  }
  const manifestInput = await readJson(manifestUrl, DATA_LIMITS.manifestBytes, fetchOf(options), options.signal);
  const catalog = validatePackageManifest(manifestInput.value);
  aborted(options.signal);
  catalogContexts.set(catalog, { manifestUrl, bytes: manifestInput.bytes });
  return catalog;
}
/** Selected packages only, with atomic failure/cancellation and no persistent partial cache. */
export async function loadSelectedPackages(packageIds: readonly string[], input: LoadOptions = {}): Promise<ModernDataset> {
  const options = optionsOf(input);
  aborted(options.signal);
  if (!Array.isArray(packageIds) || !packageIds.length || packageIds.length > DATA_LIMITS.packages ||
      packageIds.some(id => typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 100) ||
      new Set(packageIds).size !== packageIds.length) {
    throw new DataPackageError('manifest', 'Selecione pacotes válidos, sem IDs repetidos.');
  }
  const catalog = await loadPackageCatalog(options);
  const entries = packageIds.map(id => {
    const entry = catalog.packages.find(candidate => candidate.id === id);
    if (!entry) throw new DataPackageError('manifest', `Pacote selecionado não encontrado no catálogo: ${id}.`, id);
    return entry;
  });
  const context = catalogContexts.get(catalog)!;
  const base = context.manifestUrl.slice(0, -'manifest.json'.length);
  const fetcher = fetchOf(options);
  let total = context.bytes;
  const packages: ModernDataset[] = [];
  for (const entry of entries) {
    const result = await readJson(base + entry.path, Math.min(DATA_LIMITS.packageBytes, DATA_LIMITS.totalBytes - total), fetcher, options.signal, entry.id);
    total += result.bytes;
    const pack = validateDataPackage(result.value, entry.id);
    if (pack.namespace !== entry.namespace) throw new DataPackageError('package', `Namespace do pacote ${entry.id} não corresponde ao manifesto.`, entry.id, entry.path);
    if ((entry.clubCount !== undefined && entry.clubCount !== pack.clubs.length) ||
        (entry.playerCount !== undefined && entry.playerCount !== pack.source.selectedPlayerCount) ||
        (entry.competitionCount !== undefined && entry.competitionCount !== pack.competitions.length)) {
      throw new DataPackageError('package', `Contagens do pacote ${entry.id} não correspondem ao catálogo.`, entry.id, entry.path);
    }
    packages.push(pack);
  }
  aborted(options.signal);
  const merged = mergeDataPackages(packages);
  aborted(options.signal);
  return merged;
}
/** Compatibility wrapper: explicitly loads every package in the local catalog. */
export async function loadDataPackages(input: LoadOptions = {}): Promise<ModernDataset> {
  const options = optionsOf(input);
  const catalog = await loadPackageCatalog(options);
  return loadSelectedPackages(catalog.packages.map(entry => entry.id), { ...options, catalog });
}
export const loadLocalPackages = loadDataPackages;
