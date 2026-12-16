import { DATA_LIMITS, DataPackageError, mergeDataPackages, validateDataPackage, validatePackageManifest } from '../domain/dataset';
import type { ModernDataset } from '../domain/types';
export { DataPackageError } from '../domain/dataset';
export interface LoadDataPackagesOptions {
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
  /** Local manifest only; default follows the app's relative Vite base. */
  manifestUrl?: string;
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
async function readJson(url: string, limit: number, fetcher: typeof globalThis.fetch, signal?: AbortSignal, packageId?: string): Promise<{ value: unknown; bytes: number }> {
  aborted(signal);
  let response: Response;
  try { response = await fetcher(url, { signal, redirect: 'error', credentials: 'same-origin' }); }
  catch { aborted(signal); throw new DataPackageError('network', `Não foi possível ler ${packageId ? `o pacote ${packageId}` : 'o manifesto local'}. Confira os arquivos em public/dados e tente novamente.`, packageId, url); }
  if (!response.ok) throw new DataPackageError('network', `Arquivo de dados indisponível (HTTP ${response.status}): ${packageId || 'manifesto'}. Gere os dados locais e tente novamente.`, packageId, url);
  const declared = response.headers.get('content-length');
  if (declared && Number(declared) > limit) { await response.body?.cancel(); throw new DataPackageError('size', 'Arquivo de dados excede o limite permitido.', packageId, url); }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (!response.body) throw new DataPackageError('json', 'Arquivo de dados vazio.', packageId, url);
    const reader = response.body.getReader();
    try {
      while (true) {
        aborted(signal);
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > limit) { await reader.cancel(); throw new DataPackageError('size', 'Arquivo de dados excede o limite permitido.', packageId, url); }
        chunks.push(chunk.value);
      }
    } finally { reader.releaseLock(); }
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
/** All-or-nothing: a rejected package never silently disappears from the database. */
export async function loadDataPackages(options: LoadDataPackagesOptions = {}): Promise<ModernDataset> {
  const fetcher = options.fetch ?? globalThis.fetch;
  if (!fetcher) throw new DataPackageError('network', 'Este ambiente não permite carregar os arquivos de dados.');
  const manifestUrl = localManifestUrl(options.manifestUrl ?? './dados/manifest.json');
  const manifestInput = await readJson(manifestUrl, DATA_LIMITS.manifestBytes, fetcher, options.signal);
  const manifest = validatePackageManifest(manifestInput.value);
  const base = manifestUrl.slice(0, -'manifest.json'.length);
  let total = manifestInput.bytes;
  const packages: ModernDataset[] = [];
  for (const entry of manifest.packages) {
    const input = await readJson(base + entry.path, Math.min(DATA_LIMITS.packageBytes, DATA_LIMITS.totalBytes - total), fetcher, options.signal, entry.id);
    total += input.bytes;
    const pack = validateDataPackage(input.value, entry.id);
    if (pack.namespace !== entry.namespace) throw new DataPackageError('package', `Namespace do pacote ${entry.id} não corresponde ao manifesto.`, entry.id, entry.path);
    packages.push(pack);
  }
  aborted(options.signal);
  return mergeDataPackages(packages);
}
