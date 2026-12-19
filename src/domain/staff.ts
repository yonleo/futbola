import type { CalendarActor, CalendarCareer } from './calendarTypes';
import { appendCalendarTransition } from './calendar';
import { calendarCash, calendarEntry, calendarMoney } from './calendarEconomy';
import { contractWages, marketReservedCash } from './contracts';
import { playerSalary } from './management';
import { clamp, hash, random } from './random';
import { reputationTier } from './reputation';

export const STAFF_ROLES = ['assistant_manager', 'head_of_youth_scouting', 'head_doctor', 'fitness_coach'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export const STAFF_ATTRIBUTES: Readonly<Record<StaffRole, readonly string[]>> = {
  assistant_manager: ['leituraTatica', 'gestaoElenco', 'treinoTatico'],
  head_of_youth_scouting: ['avaliacaoPotencial', 'avaliacaoAtual', 'redeRecrutamento'],
  head_doctor: ['prevencao', 'recuperacao', 'diagnostico'],
  fitness_coach: ['condicionamento', 'recuperacaoFisica', 'controleCarga'],
};
export interface StaffMember {
  id: string; name: string; age: number; nationality: string; role: StaffRole;
  clubId: string | null; attributes: Record<string, number>; salaryMonthly: number;
  contractEndSeason: number; terminationFee: number;
}
export interface StaffTerms {
  salaryMonthly: number; contractEndSeason: number; terminationFee: number; signingBonus: number;
}
export interface StaffHistoryEntry {
  id: string; staffId: string; clubId: string; date: string; sequence: number;
  reason: 'initial' | 'hire' | 'renew' | 'dismiss' | 'expiry'; terms: StaffTerms;
}
export interface StaffState {
  model: 'staff-injuries-1'; members: Record<string, StaffMember>;
  clubs: Record<string, Partial<Record<StaffRole, string>>>; pool: string[];
  history: StaffHistoryEntry[]; lastSeason: number; lastDailyDate?: string;
}
function state(c: CalendarCareer): StaffState {
  if ((c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1') || !c.staff) throw new Error('Comissão técnica não está ativa.');
  return c.staff;
}
function actorClub(c: CalendarCareer, actor: CalendarActor): void {
  state(c);
  if (typeof actor?.clubId !== 'string' || !c.humanManagers.some(m => m.id === actor.managerId && m.clubId !== null && m.clubId === actor.clubId) || !c.staff!.clubs[actor.clubId]) throw new Error('Treinador não autorizado.');
}
function reputation(c: CalendarCareer, clubId: string): number {
  const value = c.living?.clubs[clubId]?.reputation.value ?? (c.management.economy.clubs[clubId]?.reputation ?? 0) * 10;
  reputationTier(value);
  return value;
}
function quality(member: StaffMember): number {
  return STAFF_ATTRIBUTES[member.role].reduce((sum, key) => sum + member.attributes[key], 0) / 3;
}
function proposedTerms(c: CalendarCareer, clubId: string, member: StaffMember): StaffTerms {
  const rep = reputation(c, clubId);
  const salaryMonthly = calendarMoney(Math.max(member.clubId ? member.salaryMonthly : 0,
    Math.round((1500 + rep * rep * 8) * (.55 + quality(member) / 100) / 100) * 100));
  return { salaryMonthly,
    contractEndSeason: Math.min(3000, c.seasonYear + 5, Math.max(c.seasonYear + 1, member.clubId ? member.contractEndSeason + 1 : 0)),
    terminationFee: calendarMoney(salaryMonthly * 3), signingBonus: salaryMonthly };
}
function signedTerms(member: StaffMember): StaffTerms {
  return { salaryMonthly: member.salaryMonthly, contractEndSeason: member.contractEndSeason, terminationFee: member.terminationFee, signingBonus: 0 };
}
function record(c: CalendarCareer, member: StaffMember, clubId: string, reason: StaffHistoryEntry['reason'], terms = signedTerms(member)): StaffHistoryEntry {
  const s = state(c);
  const entry: StaffHistoryEntry = { id: `staff-contract:${s.history.length}`, staffId: member.id, clubId, date: c.currentDate, sequence: c.transitions.length, reason, terms: structuredClone(terms) };
  s.history.push(entry);
  return entry;
}
/** Synthetic identities and isolated RNG never consume match or injury RNG. */
export function initializeStaff(c: CalendarCareer): void {
  if ((c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1') || c.staff) return;
  c.staff = { model: 'staff-injuries-1', members: {}, clubs: {}, pool: [], history: [], lastSeason: c.seasonYear };
  const first = ['Adriano', 'Breno', 'Caio', 'Davi', 'Eduardo', 'Fábio', 'Gabriel', 'Henrique'];
  const last = ['Alves', 'Barros', 'Campos', 'Duarte', 'Esteves', 'Freitas', 'Gomes', 'Leal'];
  function create(id: string, role: StaffRole, level: number, clubId: string | null): StaffMember {
    const rng = random(hash(`${c.origin.seed}:staff:${id}`));
    const member: StaffMember = { id, role, clubId,
      name: `${first[Math.floor(rng() * first.length)]} ${last[Math.floor(rng() * last.length)]}`,
      age: 32 + Math.floor(rng() * 29), nationality: 'Brasil',
      attributes: Object.fromEntries(STAFF_ATTRIBUTES[role].map(key => [key, Math.round(clamp(level + rng() * 16 - 8, 1, 99))])),
      salaryMonthly: 0, contractEndSeason: Math.min(3000, c.seasonYear + 1 + Math.floor(rng() * 2)), terminationFee: 0 };
    c.staff!.members[id] = member;
    return member;
  }
  for (const club of [...c.origin.clubs].sort((a, b) => a.id.localeCompare(b.id))) {
    c.staff.clubs[club.id] = {};
    const rep = reputation(c, club.id);
    for (const role of STAFF_ROLES) {
      const member = create(`staff:${club.id}:${role}`, role, 30 + rep * .6, club.id);
      const terms = proposedTerms(c, club.id, member);
      member.salaryMonthly = terms.salaryMonthly;
      member.terminationFee = terms.terminationFee;
      c.staff.clubs[club.id][role] = member.id;
      record(c, member, club.id, 'initial');
    }
  }
  for (const role of STAFF_ROLES) for (const [index, level] of [35, 60, 85].entries()) {
    const member = create(`staff:pool:${role}:${index}`, role, level, null);
    member.contractEndSeason = c.seasonYear;
    c.staff.pool.push(member.id);
  }
}
export function staffFor(c: CalendarCareer, clubId: string, role: StaffRole): StaffMember | undefined {
  const id = c.staff?.clubs[clubId]?.[role], member = id ? c.staff?.members[id] : undefined;
  return member?.clubId === clubId && member.role === role ? member : undefined;
}
/** Effects must be centered at 50 so an absent role has no bonus. */
export function staffAttribute(c: CalendarCareer, clubId: string, role: StaffRole, key: string): number {
  return staffFor(c, clubId, role)?.attributes[key] ?? 50;
}
export function staffWages(c: CalendarCareer, clubId: string): number {
  return STAFF_ROLES.reduce((sum, role) => calendarMoney(sum + (staffFor(c, clubId, role)?.salaryMonthly ?? 0)), 0);
}
export function staffOffer(c: CalendarCareer, actor: CalendarActor, staffId: string): StaffTerms {
  actorClub(c, actor);
  const member = state(c).members[staffId];
  if (!member || (member.clubId !== null && member.clubId !== actor.clubId) || (member.clubId === null && !state(c).pool.includes(staffId))) throw new Error('Profissional indisponível.');
  return proposedTerms(c, actor.clubId, member);
}
function validateTerms(c: CalendarCareer, terms: StaffTerms, quote: StaffTerms): void {
  if (!terms || ![terms.salaryMonthly, terms.terminationFee, terms.signingBonus].every(n => Number.isSafeInteger(n) && n >= 0) || terms.salaryMonthly < 100 || !Number.isSafeInteger(terms.contractEndSeason) || terms.contractEndSeason < c.seasonYear || terms.contractEndSeason > Math.min(3000, c.seasonYear + 5)) throw new Error('Termos de comissão técnica inválidos.');
  if ((Object.keys(quote) as (keyof StaffTerms)[]).some(key => terms[key] !== quote[key]) || Object.keys(terms).length !== 4) throw new Error('A oferta de comissão técnica mudou; confirme os termos atuais.');
}
function affordable(c: CalendarCareer, clubId: string, member: StaffMember, terms: StaffTerms): boolean {
  const athleteWages = c.market ? contractWages(c, clubId) : (c.origin.clubs.find(club => club.id === clubId)?.players ?? []).reduce((sum, p) => calendarMoney(sum + playerSalary(p)), 0);
  const coachWages = c.professional ? c.humanManagers.filter(m => m.clubId === clubId).reduce((sum, m) => calendarMoney(sum + (c.professional!.profiles[m.id]?.salaryMonthly ?? 0)), 0) : 0;
  const monthly = calendarMoney(athleteWages + coachWages + staffWages(c, clubId) - (member.clubId === clubId ? member.salaryMonthly : 0) + terms.salaryMonthly);
  const reserved = c.market ? marketReservedCash(c, clubId) : 0;
  return calendarCash(c, clubId) - reserved >= calendarMoney(terms.signingBonus + monthly);
}
function sign(c: CalendarCareer, clubId: string, member: StaffMember, terms: StaffTerms, reason: 'hire' | 'renew', managerId?: string): void {
  if (!affordable(c, clubId, member, terms)) throw new Error('Caixa insuficiente para luvas, compromissos e uma folha mensal.');
  const entry = record(c, member, clubId, reason, terms);
  if (terms.signingBonus) calendarEntry(c, { id: `staff-signing:${entry.id}`, clubId, ...(managerId ? { managerId } : {}), type: 'commercial', contractId: entry.id, amount: -terms.signingBonus });
  member.clubId = clubId;
  member.salaryMonthly = terms.salaryMonthly;
  member.contractEndSeason = terms.contractEndSeason;
  member.terminationFee = terms.terminationFee;
  state(c).clubs[clubId][member.role] = member.id;
  state(c).pool = state(c).pool.filter(id => id !== member.id);
}
export function hireStaff(c: CalendarCareer, actor: CalendarActor, staffId: string, terms: StaffTerms): CalendarCareer {
  actorClub(c, actor);
  const quote = staffOffer(c, actor, staffId), member = state(c).members[staffId];
  if (member.clubId !== null || !state(c).pool.includes(staffId) || state(c).clubs[actor.clubId][member.role] || Object.values(state(c).clubs).some(roles => Object.values(roles).includes(staffId))) throw new Error('Cargo ocupado ou profissional já contratado.');
  validateTerms(c, terms, quote);
  const next = structuredClone(c);
  sign(next, actor.clubId, state(next).members[staffId], terms, 'hire', actor.managerId);
  return appendCalendarTransition(next, { type: 'staffHire', actor, staffId, terms });
}
export function renewStaff(c: CalendarCareer, actor: CalendarActor, staffId: string, terms: StaffTerms): CalendarCareer {
  actorClub(c, actor);
  const member = state(c).members[staffId];
  if (!member || member.clubId !== actor.clubId || staffFor(c, actor.clubId, member.role)?.id !== staffId) throw new Error('Profissional não pertence à comissão do clube.');
  validateTerms(c, terms, staffOffer(c, actor, staffId));
  if (terms.contractEndSeason <= member.contractEndSeason) throw new Error('A renovação deve estender o contrato.');
  const next = structuredClone(c);
  sign(next, actor.clubId, state(next).members[staffId], terms, 'renew', actor.managerId);
  return appendCalendarTransition(next, { type: 'staffRenew', actor, staffId, terms });
}
function release(c: CalendarCareer, member: StaffMember, reason: 'dismiss' | 'expiry'): void {
  const clubId = member.clubId!;
  record(c, member, clubId, reason);
  delete state(c).clubs[clubId][member.role];
  member.clubId = null;
  member.salaryMonthly = 0;
  member.terminationFee = 0;
  if (!state(c).pool.includes(member.id)) state(c).pool.push(member.id);
}
export function dismissStaff(c: CalendarCareer, actor: CalendarActor, staffId: string): CalendarCareer {
  actorClub(c, actor);
  const member = state(c).members[staffId];
  if (!member || member.clubId !== actor.clubId || staffFor(c, actor.clubId, member.role)?.id !== staffId) throw new Error('Profissional não pertence à comissão do clube.');
  const reserved = c.market ? marketReservedCash(c, actor.clubId) : 0;
  if (calendarCash(c, actor.clubId) - reserved < member.terminationFee) throw new Error('Caixa insuficiente para a multa rescisória.');
  const next = structuredClone(c), target = state(next).members[staffId];
  const contractId = [...state(next).history].reverse().find(e => e.staffId === staffId && ['initial', 'hire', 'renew'].includes(e.reason))!.id;
  if (target.terminationFee) calendarEntry(next, { id: `staff-dismiss:${state(next).history.length}`, clubId: actor.clubId, managerId: actor.managerId, type: 'commercial', contractId, amount: -target.terminationFee });
  release(next, target, 'dismiss');
  return appendCalendarTransition(next, { type: 'staffDismiss', actor, staffId });
}
/** No monthly charges or simulated exposure in the annual gap. */
export function staffSeason(c: CalendarCareer): void {
  if (!c.staff || (c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1')) return;
  const s = state(c);
  if (s.lastSeason >= c.seasonYear) return;
  const elapsed = c.seasonYear - s.lastSeason;
  for (const member of Object.values(s.members)) {
    member.age += elapsed;
    if (member.clubId !== null && member.contractEndSeason < c.seasonYear) release(c, member, 'expiry');
  }
  s.lastSeason = c.seasonYear;
  staffDaily(c);
}
/** At most one affordable hire per AI club/date; human vacancies are never filled. */
export function staffDaily(c: CalendarCareer): void {
  if (!c.staff || (c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1')) return;
  const s = state(c);
  if (s.lastDailyDate === c.currentDate) return;
  s.lastDailyDate = c.currentDate;
  for (const clubId of Object.keys(s.clubs).sort()) {
    if (c.humanManagers.some(m => m.clubId === clubId)) continue;
    const role = STAFF_ROLES.find(r => !s.clubs[clubId][r]);
    if (!role) continue;
    const candidates = s.pool.map(id => s.members[id]).filter(m => m.clubId === null && m.role === role)
      .sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id));
    const candidate = candidates.find(m => affordable(c, clubId, m, proposedTerms(c, clubId, m)));
    if (candidate) sign(c, clubId, candidate, proposedTerms(c, clubId, candidate), 'hire');
  }
}
