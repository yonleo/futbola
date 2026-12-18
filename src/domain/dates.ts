import type { Competition } from './types';

const DAY = 86_400_000;
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function timestamp(value: string): number {
  if (!isValidDate(value)) throw new Error(`Data inválida: ${value}.`);
  return Date.parse(`${value}T00:00:00.000Z`);
}
export function addDays(date: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new Error('Intervalo de dias inválido.');
  const result = new Date(timestamp(date) + days * DAY);
  if (!Number.isFinite(result.getTime())) throw new Error('Data fora do intervalo permitido.');
  return result.toISOString().slice(0, 10);
}
export function dateOrdinal(date: string): number { return timestamp(date) / DAY; }
export function lastDayOfMonth(date: string): string {
  const value = new Date(timestamp(date));
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number { return (timestamp(to) - timestamp(from)) / DAY; }
export function validateSeasonWindow(startDate: string, endDate: string): void {
  if (timestamp(startDate) > timestamp(endDate)) throw new Error('Janela de temporada invertida.');
}
/** Provisional recurring civil windows; opt-in global calendars only. */
export function isInternationalWindow(date: string): boolean {
  timestamp(date);
  const md = date.slice(5);
  return [['03-20','03-31'],['06-01','06-15'],['09-01','09-14'],['10-01','10-14'],['11-08','11-21']].some(([from,to]) => md >= from && md <= to);
}
export function internationalWindowDates(year: number): string[] {
  if (!Number.isSafeInteger(year) || year < 1900 || year > 3000) throw new Error('Ano internacional inválido.');
  const dates: string[] = [];
  for (let date = `${year}-01-01`; date <= `${year}-12-31`; date = addDays(date, 1)) if (isInternationalWindow(date)) dates.push(date);
  return dates;
}
export function competitionDates(competition: Competition, seasonYear: number, startDate: string, endDate: string, count: number): string[] {
  validateSeasonWindow(startDate, endDate);
  if (!Number.isSafeInteger(seasonYear) || seasonYear < 1900 || seasonYear > 3000 || !Number.isSafeInteger(count) || count < 1) throw new Error('Temporada ou quantidade de datas inválida.');
  const config = competition.schedule;
  if (config?.dates && (config.startDate !== undefined || config.intervalDays !== undefined)) throw new Error('Use datas explícitas ou início/intervalo, não ambos.');
  let dates: string[];
  if (config?.dates) {
    if (config.dates.length !== count) throw new Error('Quantidade de datas incompatível com a competição.');
    dates = [...config.dates];
  } else {
    const interval = config?.intervalDays ?? (competition.format === 'cup' ? 14 : 7);
    if (!Number.isSafeInteger(interval) || interval < 1 || interval > 366) throw new Error('Intervalo de calendário inválido.');
    let first = config?.startDate ?? `${seasonYear}-01-14`;
    timestamp(first);
    if (!config?.startDate) {
      if (first < startDate) first = startDate;
      const target = competition.format === 'cup' ? 3 : 0;
      first = addDays(first, (target - new Date(timestamp(first)).getUTCDay() + 7) % 7);
    }
    dates = Array.from({ length: count }, (_, index) => addDays(first, index * interval));
  }
  dates.forEach((date, index) => {
    timestamp(date);
    if (date < startDate || date > endDate) throw new Error('Data da competição fora da temporada.');
    if (index && date <= dates[index - 1]) throw new Error('Datas da competição devem ser estritamente crescentes.');
  });
  return dates;
}
