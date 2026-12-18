import type { CalendarCareer, CalendarMatchday, CalendarPauseReason } from './calendarTypes';
import type { HumanManager } from './types';
import type { ManagerProfile } from './managers';
import { generateManagerProfile, neutralHumanProfile } from './managers';
import { autoLineupForFormation } from './formations';
import { appendCalendarTransition, calendarCompetitions, calendarCurrentClubs } from './calendar';
import { calendarCash, calendarEntry } from './calendarEconomy';
import { contractWages, contractWageLimit, registerMarketPlayer } from './contracts';
import { competitionPrestige } from './reputation';
import { addDays, daysBetween } from './dates';
import { clamp, hash } from './random';
import { validateGridTactics, type PlayStyle } from './tactics';

export interface ManagerTotals {
  matches: number; wins: number; draws: number; losses: number;
  goalsFor: number; goalsAgainst: number; minutes: number; youngMinutes: number;
  styleMinutes: Partial<Record<PlayStyle, number>>;
}
export interface ManagerTitle {
  id: string; year: number; competitionId: string; clubId: string; prestige: number;
}
export interface PassageFinances {
  net: number; automaticIncome: number; inheritedDeals: number; months: number;
  withinWageLimit: boolean; healthyCash: boolean; index: number;
}
export interface ManagerPassage {
  id: string; managerId: string; clubId: string; startDate: string; startSeason: number; startSequence: number;
  endDate?: string; endSeason?: number; endSequence?: number; exitReason?: 'resigned' | 'dismissed' | 'expired' | 'accepted-job';
  totals: ManagerTotals; titles: ManagerTitle[]; competitionMatches: Record<string, number>;
  finances: PassageFinances;
  ledgerStartIndex: number; ledgerIndex: number; cashBaseline: number;
  inheritedContractIds: string[]; financialMonths: string[];
}
export interface ManagerCareerRecord {
  managerId: string; passages: ManagerPassage[]; titles: ManagerTitle[];
  lastInvitationDate?: string;
}
export interface Vacancy {
  id: string; clubId: string; openedDate: string; expiresDate: string;
  reason: 'initial' | 'resigned' | 'dismissed' | 'expired' | 'accepted-job';
  interimManagerId: string; status: 'open' | 'filled'; filledDate?: string;
}
export interface Application {
  id: string; managerId: string; vacancyId: string; date: string; responseDate: string;
  status: 'pending' | 'accepted' | 'rejected' | 'closed'; reason?: string;
}
export interface JobOffer {
  id: string; managerId: string; vacancyId: string; clubId: string; date: string;
  expiresDate: string; salaryMonthly: number; contractEndSeason: number;
  source: 'application' | 'invitation'; status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'closed';
}
export interface ProfessionalNotice {
  id: string; managerId: string; date: string; label: string;
  kind: 'ultimatum' | 'dismissed' | 'resigned' | 'expired' | 'application' | 'hired';
  acknowledged: boolean; clubId?: string;
}
export interface ProfessionalState {
  model: 'manager-career-1'; profiles: Record<string, ManagerProfile>;
  clubManagers: Record<string, string>; humanCareers: Record<string, ManagerCareerRecord>;
  vacancies: Vacancy[]; applications: Application[]; offers: JobOffer[]; notices: ProfessionalNotice[];
  ultimata: Record<string, { matches: number; managerId: string }>;
  totals: Record<string, ManagerTotals>;
  history: { managerId: string; clubId: string; startDate: string; endDate: string; reason: NonNullable<ManagerPassage['exitReason']> }[];
  processedMatches: Record<string, string[]>; lastSeasonYear: number; lastProcessedDate?: string;
}

const emptyTotals = (): ManagerTotals => ({ matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, minutes: 0, youngMinutes: 0, styleMinutes: {} });
const precise = (n: number) => Math.round(n * 1e6) / 1e6;
const createPlayerCareer = () => ({ energy: 100, goals: 0, assists: 0, yellowCards: 0, redCards: 0, suspendedGames: 0, yellowCycle: 0 });
function proposedSalary(c: CalendarCareer, managerId: string, clubId: string): number {
  const rep = clubReputation(c, clubId), reputation = state(c).profiles[managerId].reputation;
  return Math.max(1000, Math.round((1500 + rep ** 2 * 18) * (1 + reputation / 200) / 100) * 100);
}
function state(c: CalendarCareer): ProfessionalState {
  if (!c.professional || c.professional.model !== 'manager-career-1') throw new Error('Carreira profissional não está ativa.');
  return c.professional;
}
function actor(c: CalendarCareer, managerId: string) {
  const s = state(c), human = c.humanManagers.find(m => m.id === managerId);
  if (!human || !Object.hasOwn(s.humanCareers, managerId) || !Object.hasOwn(s.profiles, managerId)) throw new Error('Treinador profissional não autorizado.');
  return human;
}
function clubReputation(c: CalendarCareer, clubId: string): number {
  return clamp(c.living?.clubs[clubId]?.reputation.value ?? (c.management.economy.clubs[clubId]?.reputation ?? 0) * 10, 0, 100);
}
function currentPassage(c: CalendarCareer, managerId: string): ManagerPassage | undefined {
  return state(c).humanCareers[managerId]?.passages.slice().reverse().find(p => p.endDate === undefined);
}
function notice(c: CalendarCareer, managerId: string, kind: ProfessionalNotice['kind'], label: string, clubId?: string): void {
  const s = state(c);
  if (!s.humanCareers[managerId]) return;
  s.notices.push({ id: `professional-notice:${s.notices.length}`, managerId, date: c.currentDate, kind, label, acknowledged: false, ...(clubId ? { clubId } : {}) });
}
function openPassage(c: CalendarCareer, managerId: string, clubId: string): void {
  const record = state(c).humanCareers[managerId];
  if (!record || currentPassage(c, managerId)) return;
  const inherited = [
    ...(c.living?.clubs[clubId]?.commercial.contracts.map(d => d.id) ?? []),
    ...(c.market?.signedDeals.filter(d => d.fromClubId === clubId || d.toClubId === clubId).map(d => d.id) ?? [])
  ];
  record.passages.push({
    id: `passage:${managerId}:${record.passages.length}`, managerId, clubId, startDate: c.currentDate, startSeason: c.seasonYear, startSequence: c.transitions.length,
    totals: emptyTotals(), titles: [], competitionMatches: {},
    finances: { net: 0, automaticIncome: 0, inheritedDeals: 0, months: 0, withinWageLimit: true, healthyCash: calendarCash(c, clubId) >= 0, index: 50 },
    ledgerStartIndex: c.management.economy.ledger.length, ledgerIndex: c.management.economy.ledger.length,
    cashBaseline: calendarCash(c, clubId), inheritedContractIds: [...new Set(inherited)], financialMonths: []
  });
}
function makeAI(c: CalendarCareer, id: string, clubId: string): ManagerProfile {
  const s = state(c), club = c.origin.clubs.find(x => x.id === clubId)!;
  while (c.humanManagers.some(m => m.id === id) || Object.hasOwn(s.profiles, id)) id += ':ai';
  const profile = generateManagerProfile(c.origin.seed, id, { country: club.country, reputation: clubReputation(c, clubId) }, c.seasonYear);
  s.profiles[id] = profile;
  s.totals[id] = emptyTotals();
  return profile;
}
function openVacancy(c: CalendarCareer, clubId: string, reason: Vacancy['reason']): void {
  const s = state(c);
  if (c.humanManagers.some(m => m.clubId === clubId) || s.vacancies.some(v => v.clubId === clubId && v.status === 'open')) return;
  const id = `vacancy:${s.vacancies.length}`, interimId = `coach:interim:${s.vacancies.length}:${clubId}`;
  const interim = makeAI(c, interimId, clubId);
  s.clubManagers[clubId] = interim.id;
  s.vacancies.push({ id, clubId, openedDate: c.currentDate, expiresDate: addDays(c.currentDate, 28), reason, interimManagerId: interim.id, status: 'open' });
}

/** Opt-in initialization: calling twice never regenerates profiles, contracts or vacancies. */
export function initializeProfessional(c: CalendarCareer): void {
  if (c.professional) return;
  c.professional = { model: 'manager-career-1', profiles: {}, clubManagers: {}, humanCareers: {}, vacancies: [], applications: [], offers: [], notices: [], ultimata: {}, totals: {}, history: [], processedMatches: {}, lastSeasonYear: c.seasonYear };
  const s = state(c);
  for (const club of c.origin.clubs) {
    const id = `coach:club:${club.id}`;
    s.clubManagers[club.id] = makeAI(c, id, club.id).id;
  }
  for (const m of c.humanManagers) if (m.clubId !== null) addProfessionalHuman(c, { ...m, clubId: m.clubId });
  const first = c.origin.clubs[0];
  if (first) for (let i = 0; i < Math.max(4, Math.ceil(c.origin.clubs.length / 3)); i++) makeAI(c, `coach:pool:${i}`, first.id);
  const available = c.origin.clubs.filter(club => !c.humanManagers.some(m => m.clubId === club.id));
  // Deterministic minority of initial clubs employ an interim, including the smallest
  // available club so a neutral unemployed coach has an actual local application path.
  const ranked = [...available].sort((a, b) => clubReputation(c, a.id) - clubReputation(c, b.id) || a.id.localeCompare(b.id));
  const count = Math.max(available.length ? 1 : 0, Math.floor(available.length / 4));
  const selected = ranked.length ? [ranked[0], ...ranked.slice(1).sort((a, b) => hash(`${c.origin.seed}:vacancy:${a.id}`) - hash(`${c.origin.seed}:vacancy:${b.id}`))].slice(0, count) : [];
  for (const club of selected) openVacancy(c, club.id, 'initial');
}
export function addProfessionalHuman(c: CalendarCareer, human: HumanManager): void {
  const s = state(c);
  if (Object.hasOwn(s.humanCareers, human.id)) return;
  if (!c.humanManagers.some(m => m.id === human.id && m.clubId === human.clubId)) throw new Error('Treinador humano não cadastrado.');
  const club = c.origin.clubs.find(x => x.id === human.clubId);
  if (!club) throw new Error('Clube inexistente.');
  const profile = neutralHumanProfile(c.origin.seed, human.id, human.name, club.country, c.seasonYear);
  profile.reputation = 20;
  s.profiles[human.id] = profile;
  profile.salaryMonthly = proposedSalary(c, human.id, human.clubId);
  s.totals[human.id] = emptyTotals();
  s.humanCareers[human.id] = { managerId: human.id, passages: [], titles: [] };
  s.clubManagers[human.clubId] = human.id;
  for (const v of s.vacancies) if (v.clubId === human.clubId && v.status === 'open') closeVacancy(c, v);
  const currentClub = calendarCurrentClubs(c).find(x => x.id === human.clubId)!;
  const managerState = c.managerStates[human.id];
  managerState.tactics = validateGridTactics(managerState.tactics);
  const energy = Object.fromEntries(Object.entries(c.players).map(([id, p]) => [id, p.energy]));
  managerState.lineup = autoLineupForFormation(currentClub.players, managerState.tactics.anchors ?? managerState.tactics.gridFormation!, [], energy);
  openPassage(c, human.id, human.clubId);
}

/** Only entries appended during this tenure count; inherited cash is never performance. */
export function financialRefresh(c: CalendarCareer): void {
  if (!c.professional) return;
  const ledger = c.management.economy.ledger;
  for (const m of c.humanManagers) {
    const p = currentPassage(c, m.id);
    if (!p || m.clubId !== p.clubId) continue;
    for (let i = p.ledgerIndex; i < ledger.length; i++) {
      const e = ledger[i];
      if (e.clubId !== p.clubId) continue;
      p.finances.net += e.amount;
      if (e.contractId && p.inheritedContractIds.includes(e.contractId)) p.finances.inheritedDeals += e.amount;
      else if (e.amount > 0 && ['ticket', 'prize', 'commercial', 'membership'].includes(e.type)) p.finances.automaticIncome += e.amount;
      if (e.type === 'wages' && !p.financialMonths.includes(e.date.slice(0, 7))) p.financialMonths.push(e.date.slice(0, 7));
    }
    p.ledgerIndex = ledger.length;
    p.finances.months = p.financialMonths.length;
    const salary = state(c).profiles[m.id].salaryMonthly;
    const wageLimit = c.market ? contractWageLimit(c, p.clubId) : Math.max(1, salary * 20);
    const wages = c.market ? contractWages(c, p.clubId) + salary : salary;
    p.finances.withinWageLimit = wages <= wageLimit;
    p.finances.healthyCash = calendarCash(c, p.clubId) >= 0;
    // Recurring income and already signed transactions cannot grant a new manager
    // windfall credit. Months gate financial credentials used by the job market.
    const discretionary = p.finances.net - p.finances.automaticIncome - p.finances.inheritedDeals;
    const scale = Math.max(100000, Math.abs(p.cashBaseline), wageLimit * 3);
    p.finances.index = precise(clamp(50 + discretionary / scale * 20 + (p.finances.months ? (p.finances.withinWageLimit ? 8 : -15) + (p.finances.healthyCash ? 5 : -15) : 0), 0, 100));
  }
}
function addStats(target: ManagerTotals, goalsFor: number, goalsAgainst: number, minutes: number, young: number, styles: Partial<Record<PlayStyle, number>>): void {
  target.matches++; target.goalsFor += goalsFor; target.goalsAgainst += goalsAgainst;
  if (goalsFor > goalsAgainst) target.wins++; else if (goalsFor === goalsAgainst) target.draws++; else target.losses++;
  target.minutes += minutes; target.youngMinutes += young;
  for (const [style, count] of Object.entries(styles)) target.styleMinutes[style as PlayStyle] = (target.styleMinutes[style as PlayStyle] ?? 0) + count!;
}
function recordTitles(c: CalendarCareer): void {
  const s = state(c), reputations = Object.fromEntries(c.origin.clubs.map(club => [club.id, { value: clubReputation(c, club.id) }]));
  for (const compState of c.competitionStates) {
    if (!compState.completed || !compState.championId) continue;
    const comp = calendarCompetitions(c).find(x => x.id === compState.competitionId)!;
    const key = `${c.seasonYear}:${comp.id}`;
    for (const record of Object.values(s.humanCareers)) {
      if (record.titles.some(t => t.id === key)) continue;
      const passages = record.passages.filter(p => p.clubId === compState.championId && (p.competitionMatches[key] ?? 0) > 0);
      if (!passages.length) continue;
      const title: ManagerTitle = { id: key, year: c.seasonYear, competitionId: comp.id, clubId: compState.championId, prestige: competitionPrestige(comp, reputations) };
      record.titles.push(title);
      // A returning manager earns one career title, not a second title per passage.
      passages.at(-1)!.titles.push(structuredClone(title));
      const profile = s.profiles[record.managerId];
      profile.reputation = precise(clamp(profile.reputation + 1 + title.prestige / 200, 0, 100));
    }
  }
}
export function professionalMatch(c: CalendarCareer, before: CalendarCareer, round: CalendarMatchday): void {
  if (!c.professional) return;
  if (round.status !== 'finished') throw new Error('Rodada profissional incompleta.');
  const s = state(c), coached = new Set<string>();
  for (const match of round.matches) {
    const f = c.fixtures.find(x => x.id === match.fixtureId);
    if (!f || !c.results[f.id] || before.results[f.id]) continue;
    const done = s.processedMatches[f.id] ??= [];
    for (const [team, home] of [[match.state.home, true], [match.state.away, false]] as const) {
      const id = before.professional?.clubManagers[team.id];
      if (!id || done.includes(id) || !s.profiles[id]) continue;
      done.push(id); coached.add(team.id);
      const r = c.results[f.id], gf = home ? r.homeGoals : r.awayGoals, ga = home ? r.awayGoals : r.homeGoals;
      const minutes = Object.values(team.players).reduce((sum, p) => sum + p.actions.minutes, 0);
      const young = Object.values(team.players).filter(p => p.player.age <= 21).reduce((sum, p) => sum + p.actions.minutes, 0);
      // Reconstruct coached style intervals from actual in-game tactical commands.
      const initial = before.managerStates[id]?.tactics.style;
      let style = initial ?? s.profiles[id].preferredStyle, cursor = 0;
      const styles: Partial<Record<PlayStyle, number>> = {};
      for (const event of match.state.result.events.filter(e => e.teamId === team.id && e.type === 'tactics' && e.tactics).sort((a, b) => a.minute - b.minute)) {
        const minute = clamp(event.minute, cursor, match.state.endMinute);
        styles[style] = (styles[style] ?? 0) + minute - cursor;
        style = event.tactics!.style;
        cursor = minute;
      }
      styles[style] = (styles[style] ?? 0) + match.state.endMinute - cursor;
      addStats(s.totals[id] ??= emptyTotals(), gf, ga, minutes, young, styles);
      const p = currentPassage(c, id);
      if (p && p.clubId === team.id) {
        addStats(p.totals, gf, ga, minutes, young, styles);
        const key = `${c.seasonYear}:${f.competitionId}`;
        p.competitionMatches[key] = (p.competitionMatches[key] ?? 0) + 1;
      }
      const opponent = clubReputation(before, home ? f.awayId : f.homeId);
      const expected = clamp((s.profiles[id].reputation - opponent) / 100, -.7, .7);
      s.profiles[id].reputation = precise(clamp(s.profiles[id].reputation + (Math.sign(gf - ga) - expected) * .18, 0, 100));
    }
  }
  recordTitles(c);
  financialRefresh(c);
  evaluateDismissals(c, coached);
}

function promoteDepartingYouth(c: CalendarCareer, clubId: string): void {
  if (!c.seasonState) return;
  const club = c.seasonState.baseClubs.find(x => x.id === clubId);
  for (const y of c.seasonState.youth.filter(y => y.clubId === clubId && y.status === 'pending')) {
    y.status = 'ai';
    if (club && !club.players.some(p => p.id === y.player.id)) club.players.push(structuredClone(y.player));
    if (c.market && !c.market.registry[y.player.id]) registerMarketPlayer(c, y.player, clubId);
    c.players[y.player.id] ??= createPlayerCareer();
    for (const d of Object.values(c.disciplineByCompetition)) d[y.player.id] ??= { suspendedGames: 0, yellowCycle: 0 };
  }
}
function leave(c: CalendarCareer, managerId: string, reason: NonNullable<ManagerPassage['exitReason']>): void {
  const s = state(c), human = c.humanManagers.find(m => m.id === managerId);
  const clubId = human?.clubId ?? Object.keys(s.clubManagers).find(id => s.clubManagers[id] === managerId);
  if (!clubId) return;
  financialRefresh(c);
  const p = currentPassage(c, managerId);
  if (p) {
    p.endDate = c.currentDate; p.endSeason = c.seasonYear; p.endSequence = c.transitions.length; p.exitReason = reason;
    s.history.push({ managerId, clubId, startDate: p.startDate, endDate: c.currentDate, reason });
  }
  if (human) {
    promoteDepartingYouth(c, clubId);
    // Private unsigned proposals belong to the departed human, not their successor.
    for (const n of c.market?.negotiations ?? []) if (n.buyerClubId === clubId && n.stage !== 'signed' && n.stage !== 'rejected') { n.stage = 'rejected'; n.reason = 'Proposta encerrada após saída do treinador.'; }
    // Incoming human-seller decisions become AI club decisions; signed terms stay intact.
    for (const n of c.market?.negotiations ?? []) if (n.sellerClubId === clubId && n.stage === 'human_seller') { n.stage = 'club'; n.responseDate = addDays(c.currentDate, 1); }
    for (const n of c.market?.notices ?? []) if (n.clubId === clubId && !c.acknowledgedEvents.includes(n.id)) c.acknowledgedEvents.push(n.id);
    human.clubId = null;
    if(c.medical)for(const r of Object.values(c.medical.players))if(r.sacrifice?.managerId===managerId)delete r.sacrifice;
    c.managerStates[managerId].lineup = [];
    if (reason !== 'accepted-job') notice(c, managerId, reason, reason === 'dismissed' ? 'A diretoria encerrou seu vínculo.' : reason === 'expired' ? 'Seu contrato de treinador terminou.' : 'Você deixou o clube.', clubId);
  }
  delete s.ultimata[clubId];
  delete s.clubManagers[clubId];
  openVacancy(c, clubId, reason);
}
/** An ultimatum starts at zero; only three subsequent own matches can dismiss. */
export function evaluateDismissals(c: CalendarCareer, coachedClubIds: ReadonlySet<string> = new Set()): void {
  if (!c.professional) return;
  const s = state(c);
  for (const clubId of coachedClubIds) {
    const id = s.clubManagers[clubId], approval = c.living?.clubs[clubId]?.board.boardApproval;
    if (!id || approval === undefined) continue;
    if (approval >= 20) { delete s.ultimata[clubId]; continue; }
    const existing = s.ultimata[clubId];
    if (!existing || existing.managerId !== id) {
      s.ultimata[clubId] = { matches: 0, managerId: id };
      notice(c, id, 'ultimatum', 'Ultimato da diretoria: recupere a aprovação nas próximas três partidas do clube.', clubId);
    } else if (++existing.matches >= 3) leave(c, id, 'dismissed');
  }
}
function closeVacancy(c: CalendarCareer, vacancy: Vacancy): void {
  vacancy.status = 'filled'; vacancy.filledDate = c.currentDate;
  const s = state(c);
  for (const offer of s.offers) if (offer.vacancyId === vacancy.id && offer.status === 'pending') offer.status = 'closed';
  for (const app of s.applications) if (app.vacancyId === vacancy.id && app.status === 'pending') app.status = 'closed';
}
function employmentScore(c: CalendarCareer, managerId: string): number {
  const s = state(c), record = s.humanCareers[managerId], passages = record?.passages ?? [];
  const finance = passages.filter(p => p.finances.months > 0).at(-1)?.finances;
  return s.profiles[managerId].reputation + Math.min(12, (record?.titles ?? []).reduce((sum, t) => sum + t.prestige / 250, 0)) + (finance ? (finance.index - 50) * .12 : 0);
}
function eligible(c: CalendarCareer, managerId: string, clubId: string): boolean {
  const score = employmentScore(c, managerId), reputation = clubReputation(c, clubId);
  const localMinimum = Math.min(...c.origin.clubs.map(club => clubReputation(c, club.id)));
  // At least the world's genuinely lowest tier can consider a neutral newcomer.
  const threshold = reputation <= localMinimum + 3 && reputation < 65 ? 16 : Math.max(16, reputation - 15);
  return score >= threshold;
}
function offerJob(c: CalendarCareer, managerId: string, vacancy: Vacancy, source: JobOffer['source']): JobOffer {
  const s = state(c), existing = s.offers.find(o => o.managerId === managerId && o.vacancyId === vacancy.id && o.status === 'pending');
  if (existing) return existing;
  const salaryMonthly = proposedSalary(c, managerId, vacancy.clubId);
  const offer: JobOffer = { id: `job-offer:${s.offers.length}`, managerId, vacancyId: vacancy.id, clubId: vacancy.clubId, date: c.currentDate, expiresDate: addDays(c.currentDate, 7), salaryMonthly, contractEndSeason: c.seasonYear + (hash(`${c.origin.seed}:${vacancy.id}:${managerId}`) % 2), source, status: 'pending' };
  s.offers.push(offer);
  return offer;
}
export function professionalDay(c: CalendarCareer): void {
  if (!c.professional) return;
  const s = state(c);
  financialRefresh(c);
  for (const clubId of Object.keys(s.ultimata)) if ((c.living?.clubs[clubId]?.board.boardApproval ?? 100) >= 20) delete s.ultimata[clubId];
  if (s.lastProcessedDate === c.currentDate) return;
  s.lastProcessedDate = c.currentDate;
  for (const o of s.offers) if (o.status === 'pending' && (o.expiresDate < c.currentDate || !s.vacancies.some(v => v.id === o.vacancyId && v.status === 'open') || c.humanManagers.some(m => m.clubId === o.clubId))) o.status = o.expiresDate < c.currentDate ? 'expired' : 'closed';
  for (const a of s.applications) {
    if (a.status !== 'pending' || a.responseDate > c.currentDate) continue;
    const vacancy = s.vacancies.find(v => v.id === a.vacancyId && v.status === 'open');
    if (!vacancy || c.humanManagers.some(m => m.clubId === vacancy.clubId)) { a.status = 'closed'; continue; }
    if (eligible(c, a.managerId, vacancy.clubId)) {
      a.status = 'accepted'; offerJob(c, a.managerId, vacancy, 'application');
    } else {
      a.status = 'rejected'; a.reason = 'A diretoria busca experiência e reputação superiores.';
      notice(c, a.managerId, 'application', a.reason, vacancy.clubId);
    }
  }
  for (const vacancy of s.vacancies.filter(v => v.status === 'open')) {
    if (c.humanManagers.some(m => m.clubId === vacancy.clubId)) { closeVacancy(c, vacancy); continue; }
    if (vacancy.expiresDate > c.currentDate) continue;
    // Every interim has a real profile and remains in charge until a permanent
    // hire, never an empty manager slot. Expired vacancies are filled by the pool.
    const employed = new Set(Object.values(s.clubManagers));
    const candidates = Object.values(s.profiles).filter(p => !s.humanCareers[p.id] && !employed.has(p.id));
    candidates.sort((a, b) => Math.abs(a.reputation - clubReputation(c, vacancy.clubId)) - Math.abs(b.reputation - clubReputation(c, vacancy.clubId)) || a.id.localeCompare(b.id));
    const hired = candidates[0] ?? makeAI(c, `coach:hire:${s.vacancies.length}:${vacancy.id}`, vacancy.clubId);
    hired.contractEndSeason = c.seasonYear + 1;
    s.clubManagers[vacancy.clubId] = hired.id;
    delete s.ultimata[vacancy.clubId];
    closeVacancy(c, vacancy);
  }
  for (const human of c.humanManagers) {
    const record = s.humanCareers[human.id];
    if (!record || record.lastInvitationDate && daysBetween(record.lastInvitationDate, c.currentDate) < 14 || s.offers.some(o => o.managerId === human.id && o.status === 'pending')) continue;
    if (hash(`${c.origin.seed}:invitation:${human.id}:${c.currentDate}`) % 7 !== 0) continue;
    const vacancy = s.vacancies.filter(v => v.status === 'open' && v.expiresDate > c.currentDate && v.clubId !== human.clubId && eligible(c, human.id, v.clubId) && !s.offers.some(o => o.managerId === human.id && o.vacancyId === v.id)).sort((a, b) => clubReputation(c, b.clubId) - clubReputation(c, a.clubId) || a.id.localeCompare(b.id))[0];
    if (vacancy) { offerJob(c, human.id, vacancy, 'invitation'); record.lastInvitationDate = c.currentDate; }
  }
}
/** Called after the new season and date are installed. One age/expiry pass per year. */
export function professionalSeason(c: CalendarCareer): void {
  if (!c.professional) return;
  const s = state(c);
  if (s.lastSeasonYear >= c.seasonYear) return;
  const elapsed = c.seasonYear - s.lastSeasonYear;
  s.lastSeasonYear = c.seasonYear;
  for (const profile of Object.values(s.profiles)) profile.age += elapsed;
  for (const [clubId, id] of Object.entries(s.clubManagers)) {
    const p = s.profiles[id];
    if (p.contractEndSeason >= c.seasonYear) continue;
    // Do not generate duplicate vacancies or replace an interim waiting for hire.
    if (s.vacancies.some(v => v.clubId === clubId && v.status === 'open')) continue;
    leave(c, id, 'expired');
  }
  s.ultimata = {};
  s.processedMatches = {};
  professionalDay(c);
}
export function professionalPayroll(c: CalendarCareer): void {
  if (!c.professional) return;
  const s = state(c), month = c.currentDate.slice(0, 7);
  for (const [clubId, managerId] of Object.entries(s.clubManagers)) {
    const id = `coach-wages:${month}:${clubId}`;
    if (c.management.economy.ledger.some(e => e.id === id)) continue;
    calendarEntry(c, { id, clubId, managerId, contractId: managerId, type: 'wages', amount: -s.profiles[managerId].salaryMonthly });
  }
  financialRefresh(c);
}
export function professionalPause(c: CalendarCareer): CalendarPauseReason | null {
  if (!c.professional) return null;
  const s = state(c);
  const n = s.notices.find(n => !n.acknowledged && c.humanManagers.some(m => m.id === n.managerId));
  if (n) return { type: 'decision', date: c.currentDate, label: n.label, eventId: n.id, managerId: n.managerId, decisionKind: 'notice' };
  const o = s.offers.find(o => o.status === 'pending' && o.expiresDate >= c.currentDate && s.vacancies.some(v => v.id === o.vacancyId && v.status === 'open') && c.humanManagers.some(m => m.id === o.managerId));
  return o ? { type: 'decision', date: c.currentDate, label: 'Proposta de trabalho aguardando resposta.', eventId: o.id, managerId: o.managerId, decisionKind: 'employment' } : null;
}
export function resignManager(c: CalendarCareer, managerId: string): CalendarCareer {
  if (actor(c, managerId).clubId === null) throw new Error('Treinador já está sem clube.');
  const next = structuredClone(c);
  leave(next, managerId, 'resigned');
  return appendCalendarTransition(next, { type: 'managerResign', managerId });
}
export function applyManager(c: CalendarCareer, managerId: string, vacancyId: string): CalendarCareer {
  actor(c, managerId);
  const s = state(c), vacancy = s.vacancies.find(v => v.id === vacancyId && v.status === 'open' && v.expiresDate > c.currentDate);
  if (!vacancy || c.humanManagers.some(m => m.clubId === vacancy.clubId)) throw new Error('Vaga indisponível.');
  if (s.applications.some(a => a.managerId === managerId && a.vacancyId === vacancyId) || s.offers.some(o => o.managerId === managerId && o.vacancyId === vacancyId && o.status === 'pending')) throw new Error('Candidatura já registrada para esta vaga.');
  const next = structuredClone(c), ns = state(next);
  const id = `application:${ns.applications.length}`;
  ns.applications.push({ id, managerId, vacancyId, date: c.currentDate, responseDate: addDays(c.currentDate, 1 + hash(`${c.origin.seed}:${id}:${managerId}:${vacancyId}`) % 3), status: 'pending' });
  return appendCalendarTransition(next, { type: 'managerApply', managerId, vacancyId });
}
export function respondJobOffer(c: CalendarCareer, managerId: string, offerId: string, accept: boolean): CalendarCareer {
  actor(c, managerId);
  const original = state(c).offers.find(o => o.id === offerId && o.managerId === managerId && o.status === 'pending');
  if (!original || original.expiresDate < c.currentDate || typeof accept !== 'boolean') throw new Error('Proposta profissional inválida ou expirada.');
  const next = structuredClone(c), s = state(next), offer = s.offers.find(o => o.id === offerId)!;
  const vacancy = s.vacancies.find(v => v.id === offer.vacancyId && v.status === 'open');
  if (!vacancy || next.humanManagers.some(m => m.clubId === offer.clubId)) throw new Error('A vaga já foi preenchida.');
  if (!accept) offer.status = 'rejected';
  else {
    const human = actor(next, managerId);
    if (human.clubId !== null) throw new Error('Deixe seu clube atual antes de aceitar outro emprego.');
    const profile = s.profiles[managerId];
    profile.salaryMonthly = offer.salaryMonthly;
    profile.contractEndSeason = offer.contractEndSeason;
    human.clubId = offer.clubId;
    s.clubManagers[offer.clubId] = managerId;
    delete s.ultimata[offer.clubId];
    closeVacancy(next, vacancy);
    offer.status = 'accepted';
    for (const other of s.offers) if (other.managerId === managerId && other.status === 'pending') other.status = 'closed';
    for (const app of s.applications) if (app.managerId === managerId && app.status === 'pending') app.status = 'closed';
    const club = calendarCurrentClubs(next).find(x => x.id === offer.clubId)!;
    const tactics = validateGridTactics(next.managerStates[managerId].tactics);
    next.managerStates[managerId].tactics = tactics;
    const energy = Object.fromEntries(Object.entries(next.players).map(([id, p]) => [id, p.energy]));
    next.managerStates[managerId].lineup = autoLineupForFormation(club.players, tactics.anchors ?? tactics.gridFormation!, [], energy);
    openPassage(next, managerId, offer.clubId);
    notice(next, managerId, 'hired', 'Contrato de treinador assinado.', offer.clubId);
  }
  return appendCalendarTransition(next, { type: 'managerOffer', managerId, offerId, accept });
}
export function acknowledgeProfessional(c: CalendarCareer, managerId: string, noticeId: string): CalendarCareer {
  actor(c, managerId);
  const original = state(c).notices.find(n => n.id === noticeId && n.managerId === managerId && !n.acknowledged);
  if (!original) throw new Error('Aviso profissional indisponível para este treinador.');
  const next = structuredClone(c);
  state(next).notices.find(n => n.id === noticeId)!.acknowledged = true;
  return appendCalendarTransition(next, { type: 'managerAck', managerId, noticeId });
}
export interface ManagerSpecialties {
  styles: PlayStyle[];
  youthDevelopment: boolean;
  financialManagement: boolean;
}
/** Informative credentials only: no extra match, training or economy multiplier. */
export function managerSpecialties(c: CalendarCareer, managerId: string): ManagerSpecialties {
  const s = state(c);
  if (!Object.hasOwn(s.profiles, managerId)) throw new Error('Treinador inexistente.');
  const totals = s.totals[managerId], passages = s.humanCareers[managerId]?.passages ?? [];
  const styles = totals && totals.matches >= 6
    ? (Object.entries(totals.styleMinutes) as [PlayStyle, number][]).filter(([, minutes]) => minutes >= 540).map(([style]) => style).sort()
    : [];
  return {
    styles,
    youthDevelopment: !!totals && totals.matches >= 6 && totals.youngMinutes >= 1800 && totals.youngMinutes / Math.max(1, totals.minutes) >= .2,
    financialManagement: passages.some(p => p.finances.months >= 3 && p.finances.index >= 60 && p.finances.withinWageLimit && p.finances.healthyCash)
  };
}
export function managerCareerView(c: CalendarCareer, managerId: string) {
  const human = actor(c, managerId), s = state(c);
  return structuredClone({ manager: human, profile: s.profiles[managerId], career: s.humanCareers[managerId], totals: s.totals[managerId], specialties: managerSpecialties(c, managerId), currentPassage: currentPassage(c, managerId) ?? null,
    vacancies: s.vacancies.filter(v => v.status === 'open' && !c.humanManagers.some(m => m.clubId === v.clubId)),
    applications: s.applications.filter(a => a.managerId === managerId), offers: s.offers.filter(o => o.managerId === managerId), notices: s.notices.filter(n => n.managerId === managerId),
    ultimatum: human.clubId ? s.ultimata[human.clubId] ?? null : null });
}
