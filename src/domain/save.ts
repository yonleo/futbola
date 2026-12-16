import { decodeSave, encodeSave } from './classicSave';
import { decodeDetailedSave, encodeDetailedSave } from './detailedSave';
import type { Career } from './types';
import type { DetailedCareer } from './detailedTypes';
import type { CalendarCareer } from './calendarTypes';
import { decodeCalendarSave, encodeCalendarSave } from './calendarSave';
export { decodeSave, encodeSave };
// Entrada versionada; os codecs antigos continuam estritos e compatíveis.
export function decodeCareerSave(text: string): Career | DetailedCareer | CalendarCareer {
  if (new TextEncoder().encode(text).length > 32 * 1024 * 1024) throw new Error('Save excede 32 MB.');
  const raw: unknown = JSON.parse(text);
  if (raw && typeof raw === 'object' && 'schemaVersion' in raw && raw.schemaVersion === 4) return decodeCalendarSave(text);
  return raw && typeof raw === 'object' && 'schemaVersion' in raw && (raw.schemaVersion === 2 || raw.schemaVersion === 3)
    ? decodeDetailedSave(text) : decodeSave(text);
}
export function encodeCareerSave(career: Career | DetailedCareer | CalendarCareer): string {
  if (career.schemaVersion === 4) return encodeCalendarSave(career);
  return career.schemaVersion === 1 ? encodeSave(career) : encodeDetailedSave(career);
}
