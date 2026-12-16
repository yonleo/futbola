import { decodeSave, encodeSave } from './classicSave';
import { decodeDetailedSave, encodeDetailedSave } from './detailedSave';
import type { Career } from './types';
import type { DetailedCareer } from './detailedTypes';
export { decodeSave, encodeSave };
// Entrada versionada; os codecs antigos continuam estritos e compatíveis.
export function decodeCareerSave(text: string): Career | DetailedCareer {
  if (new TextEncoder().encode(text).length > 32 * 1024 * 1024) throw new Error('Save excede 32 MB.');
  const raw: unknown = JSON.parse(text);
  return raw && typeof raw === 'object' && 'schemaVersion' in raw && (raw.schemaVersion === 2 || raw.schemaVersion === 3)
    ? decodeDetailedSave(text) : decodeSave(text);
}
export function encodeCareerSave(career: Career | DetailedCareer): string {
  return career.schemaVersion === 1 ? encodeSave(career) : encodeDetailedSave(career);
}
