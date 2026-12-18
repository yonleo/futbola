/** Browser storage only. Domain codecs are supplied by the controller, never reimplemented here. */
export interface AutosaveRecord {
  version: 1;
  text: string;
  savedAt: string;
}
export interface AutosaveSlots { main?: AutosaveRecord; backup?: AutosaveRecord }
export interface AutosaveStorage {
  read(): Promise<AutosaveSlots>;
  /** Atomically commit both slots, or leave both unchanged. */
  write(slots: AutosaveSlots): Promise<void>;
  clear(): Promise<void>;
}
export type AutosaveResult<T> =
  | { status: 'saved'; record: AutosaveRecord }
  | { status: 'restored'; source: 'main' | 'backup'; record: AutosaveRecord; career: T }
  | { status: 'empty' | 'skipped' }
  | { status: 'unavailable'; message: string };
export interface AutosaveCodec<T> { encode(career: T): string; decode(text: string): T }
const MAX_BYTES = 32 * 1024 * 1024;
function record(value: unknown): AutosaveRecord | undefined {
  if (!value || typeof value !== 'object') return;
  const r = value as Partial<AutosaveRecord>;
  if (r.version !== 1 || typeof r.text !== 'string' || typeof r.savedAt !== 'string'
    || !Number.isFinite(Date.parse(r.savedAt)) || new TextEncoder().encode(r.text).length > MAX_BYTES) return;
  return { version: 1, text: r.text, savedAt: r.savedAt };
}
const unavailable = (): AutosaveResult<never> => ({ status: 'unavailable', message: 'Autosave indisponível. Salvar e carregar JSON manual continua disponível.' });

/** No implicit global access at import time; usable in Node and restricted browsers. */
export function indexedDbAutosaveStorage(factory?: IDBFactory, name = 'futbola-autosave'): AutosaveStorage {
  async function connect(): Promise<IDBDatabase> {
    const selected = factory ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB);
    if (!selected) throw new Error('IndexedDB indisponível.');
    return new Promise((resolve, reject) => {
      const request = selected.open(name, 1);
      let abandoned = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('slots')) request.result.createObjectStore('slots');
      };
      request.onerror = () => reject(request.error ?? new Error('Falha ao abrir autosave.'));
      request.onblocked = () => { abandoned = true; reject(new Error('Autosave bloqueado por outra aba.')); };
      request.onsuccess = () => {
        if (abandoned) { request.result.close(); return; }
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
  }
  async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, set: (value: T) => void) => void): Promise<T> {
    const db = await connect();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction('slots', mode);
        let value: T;
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(tx.error ?? new Error('Gravação do autosave interrompida.'));
        tx.onerror = () => reject(tx.error ?? new Error('Falha no autosave.'));
        try { work(tx.objectStore('slots'), result => { value = result; }); }
        catch (error) { tx.abort(); reject(error); }
      });
    } finally { db.close(); }
  }
  return {
    read: () => transaction<AutosaveSlots>('readonly', (store, set) => {
      const slots: AutosaveSlots = {};
      const main = store.get('main'), backup = store.get('backup');
      main.onsuccess = () => { slots.main = main.result; };
      backup.onsuccess = () => { slots.backup = backup.result; };
      set(slots);
    }),
    write: slots => transaction<void>('readwrite', store => {
      if (slots.main) store.put(slots.main, 'main'); else store.delete('main');
      if (slots.backup) store.put(slots.backup, 'backup'); else store.delete('backup');
    }),
    clear: () => transaction<void>('readwrite', store => { store.clear(); }),
  };
}

/**
 * Serializes operations within one tab. Commit uses one IndexedDB transaction,
 * so a crash cannot leave a half-rotated pair. Cross-tab writers are not locked.
 * Supply encodeCareerSave/decodeCareerSave for production career state.
 */
export function createAutosave<T>(storage: AutosaveStorage, codec: AutosaveCodec<T>, now = () => new Date()): {
  save(career: T, safety: { matchActive: boolean; matchPaused: boolean }): Promise<AutosaveResult<T>>;
  restore(): Promise<AutosaveResult<T>>;
  clear(): Promise<AutosaveResult<T>>;
} {
  let queue: Promise<unknown> = Promise.resolve();
  function serialized<R>(work: () => Promise<R>): Promise<R> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }
  function valid(value: unknown): { record: AutosaveRecord; career: T } | undefined {
    const parsed = record(value);
    if (!parsed) return;
    try { return { record: parsed, career: codec.decode(parsed.text) }; } catch { return; }
  }
  return {
    save(career, safety) {
      // Reject before encoding or touching storage, including a paused match.
      if (safety.matchActive || safety.matchPaused) return Promise.resolve({ status: 'skipped' });
      let next: AutosaveRecord;
      try {
        next = { version: 1, text: codec.encode(career), savedAt: now().toISOString() };
        if (!valid(next)) return Promise.resolve(unavailable());
      } catch { return Promise.resolve(unavailable()); }
      return serialized(async () => {
        try {
          const slots = await storage.read();
          const previous = valid(slots.main) ?? valid(slots.backup);
          await storage.write({ main: next, ...(previous ? { backup: previous.record } : {}) });
          return { status: 'saved', record: next } as const;
        } catch { return unavailable(); }
      });
    },
    restore: () => serialized(async () => {
      try {
        const slots = await storage.read();
        for (const source of ['main', 'backup'] as const) {
          const restored = valid(slots[source]);
          if (restored) return { status: 'restored', source, ...restored } as const;
        }
        return slots.main === undefined && slots.backup === undefined ? { status: 'empty' } as const : unavailable();
      } catch { return unavailable(); }
    }),
    clear: () => serialized(async () => {
      try { await storage.clear(); return { status: 'empty' } as const; } catch { return unavailable(); }
    }),
  };
}
