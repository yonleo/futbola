import { playerOverall } from '../domain/attributes';
import IndividualAttributes from '../components/detailed/IndividualAttributes';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Career, Club, DetailedCareer, Player, Position } from '../domain/types';
import { POSITIONS } from '../domain/types';
import { marketPlayers, transferPreview, clubFinance } from '../domain/management';
import type { TransferPreview } from '../domain/management';
import { ClubName } from '../components/ClubName';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable, { type RetroColumn } from '../components/layout/RetroTable';
import { stadiumCapacityLimit, stadiumExpansionOptions, type StadiumExpansionSize } from '../domain/calendarEconomy';
import { daysBetween } from '../domain/dates';
import '../styles/market.css';
import type { CalendarCareer } from '../domain/calendarTypes';
import { calendarTransferPreview, calendarClubFinance, calendarMarketPlayers } from '../domain/calendar';
import { commercialOffers, recommendedTicket, type CommercialKind, type CommercialProfile, type MembershipPlan } from '../domain/commercial';
import PlayerStar from '../components/detailed/PlayerStar';
import MarketContractsPanel from '../components/MarketContractsPanel';
import type { DealKind, MarketTerms } from '../domain/contracts';
const commercialKinds: CommercialKind[] = ['master', 'supplier', 'tv'];
const kindLabels = { master: 'Patrocínio master', supplier: 'Fornecedor esportivo', tv: 'TV / transmissão' };
const profileLabels = { conservative: 'Conservador', balanced: 'Equilibrado', aggressive: 'Agressivo' };
const membershipLabels = { popular: 'Popular', balanced: 'Equilibrada', premium: 'Premium' };


type MarketRow = {
  player: Player;
  club: Club;
  value: number | null;
  salary: number | null;
  status: 'Titular' | 'Reserva';
  watched: boolean;
};
type MarketStatus = '' | 'Titular' | 'Reserva' | 'Livre' | 'Observados';
type MarketScreenProps = {
  calendar?: CalendarCareer | null;
  onMarketOffer?: (id:string,kind:DealKind,terms:MarketTerms)=>void;
  onMarketRespond?: (id:string,response:'accept'|'reject'|'counter',terms?:MarketTerms)=>void;
  onMarketOption?: (id:string)=>void;
  career: Career;
  detailed?: DetailedCareer | null;
  active?: boolean;
  commercialLocked?: boolean;
  onSignCommercial?: (kind: CommercialKind, profile: CommercialProfile) => void;
  onTicketPrice?: (price: number) => void;
  onStadiumExpansion?: (size: StadiumExpansionSize) => void;
  onMembershipPlan?: (plan: MembershipPlan) => void;
  onActivate: () => void;
  onWatchlist: (id: string) => void;
  onTransfer: (id: string, amount: number) => void;
};

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
const formatMoney = (value: number | null) => value === null ? '—' : money.format(value);
const ageRanges = [
  { id: '', label: 'Todas as idades', min: 0, max: Infinity },
  { id: 'under21', label: 'Até 20 anos', min: 0, max: 20 },
  { id: '21-25', label: '21 a 25 anos', min: 21, max: 25 },
  { id: '26-30', label: '26 a 30 anos', min: 26, max: 30 },
  { id: '31plus', label: '31 anos ou mais', min: 31, max: Infinity },
];
const overallRanges = [
  { id: '', label: 'Todos os níveis', min: 0, max: Infinity },
  { id: 'under60', label: 'Abaixo de 60', min: 0, max: 60 },
  { id: '60-69', label: '60 a menos de 70', min: 60, max: 70 },
  { id: '70-79', label: '70 a menos de 80', min: 70, max: 80 },
  { id: '80plus', label: '80 ou mais', min: 80, max: Infinity },
];

function transferBlock(preview: TransferPreview, ownPlayer: boolean, active: boolean, amount: number): string | null {
  if (ownPlayer) return 'Este atleta já pertence ao seu clube. Não é possível negociá-lo aqui.';
  if (active) return 'Aguarde o apito final da rodada para finalizar. Filtros, ofertas e observações continuam disponíveis, inclusive na pausa.';
  if (!preview.playerInterest || !preview.clubInterest) return preview.reason || 'Jogador ou clube sem interesse na transferência.';
  if (preview.reason) return preview.reason;
  if (!Number.isSafeInteger(amount) || amount <= 0) return 'Informe uma oferta válida em reais inteiros.';
  if (amount < preview.askingPrice) return 'A oferta deve cobrir o preço pedido pelo clube.';
  if (amount > preview.cash) return 'A oferta supera o caixa disponível.';
  if (preview.wageBill + preview.salary > preview.wageLimit) return 'A contratação ultrapassa o limite da folha salarial.';
  return null;
}

export default function MarketScreen({ calendar, career, detailed, active = false, commercialLocked = false, onSignCommercial, onTicketPrice, onStadiumExpansion, onMembershipPlan, onActivate, onWatchlist, onTransfer, onMarketOffer, onMarketRespond, onMarketOption, financeOnly = false }: MarketScreenProps & { financeOnly?: boolean }) {
  const overallValue = (player: Player) => detailed?.simulationModel === 'attributes-1' ? playerOverall(player) : player.overall;
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position | ''>('');
  const [ageRange, setAgeRange] = useState('');
  const [overallRange, setOverallRange] = useState('');
  const [status, setStatus] = useState<MarketStatus>('');
  const [clubId, setClubId] = useState('');
  const [maxValue, setMaxValue] = useState('');
  const [maxSalary, setMaxSalary] = useState('');
  const [sort, setSort] = useState({ key: 'name', direction: 'asc' as 'asc' | 'desc' });
  const [pagination, setPagination] = useState({ key: '', page: 0 });
  const [stadiumError, setStadiumError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [offer, setOffer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sheetHeading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const managed = Boolean(calendar || detailed?.management);
  const managedClubId = career.managedClubId;
  const living = calendar?.living?.clubs[managedClubId];
  const [ticketInput, setTicketInput] = useState(() => living ? String(living.commercial.ticketPrice) : '');
  const [commercialError, setCommercialError] = useState('');
  const ticketPrice = Number(ticketInput);
  const ticketValid = ticketInput.trim() !== '' && Number.isSafeInteger(ticketPrice) && ticketPrice >= 0;
  const commercialBlocked = active || commercialLocked;
  useEffect(() => { setTicketInput(living ? String(living.commercial.ticketPrice) : ''); }, [managedClubId, living?.commercial.ticketPrice]);
  const manager = (calendar?.humanManagers ?? detailed?.humanManagers)?.find(item => item.clubId === managedClubId);
  const actor = manager && manager.clubId !== null ? { managerId: manager.id, clubId: manager.clubId } : undefined;
  const finance = calendar ? calendarClubFinance(calendar, managedClubId) : managed && detailed ? clubFinance(detailed, managedClubId) : null;
  const economy = calendar?.management.economy ?? detailed?.management?.economy;
  const ledger = economy?.ledger.filter(entry => entry.clubId === managedClubId) ?? [];
  const dynamicClub = economy?.clubs[managedClubId];
  const entryLabel = { transfer: 'Transferência', ticket: 'Bilheteria', wages: 'Folha salarial', prize: 'Premiação', reputation: 'Reputação', capacity: 'Capacidade do estádio', commercial: 'Contrato comercial', membership: 'Sócio-torcedor', stadium: 'Ampliação do estádio' } as const;
  const contractMarket = Boolean(calendar?.market && actor && onMarketOffer && onMarketRespond && onMarketOption);
  const stadiumEnabled = calendar?.origin.rulesVersion === 'ux-stadium-setpieces-1';
  const stadiumOptions = stadiumEnabled && financeOnly ? stadiumExpansionOptions(calendar, managedClubId) : [];
  const stadiumProjects = stadiumEnabled ? calendar.stadiumProjects?.filter(project => project.clubId === managedClubId) ?? [] : [];
  const activeProject = stadiumProjects.find(project => project.status === 'active');
  const completedProject = [...stadiumProjects].reverse().find(project => project.status === 'completed');
  const allPlayers: MarketRow[] = financeOnly || contractMarket ? [] : calendar ? calendarMarketPlayers(calendar) : managed && detailed ? marketPlayers(detailed) : career.clubs.flatMap(club =>
    club.players.map(player => ({ club, player, value: null, salary: null,
      status: player.sourceStarter ? 'Titular' as const : 'Reserva' as const, watched: false })));
  const query = normalize(search.trim());
  const age = ageRanges.find(range => range.id === ageRange) ?? ageRanges[0];
  const overall = overallRanges.find(range => range.id === overallRange) ?? overallRanges[0];
  const rows = allPlayers.filter(row => {
    const { player, club } = row;
    return (!position || player.position === position)
      && (!clubId || club.id === clubId)
      && (!query || normalize(player.name).includes(query))
      && player.age >= age.min && player.age <= age.max
      && overallValue(player) >= overall.min && overallValue(player) < overall.max
      && (status === '' || (status === 'Observados' ? row.watched : status !== 'Livre' && row.status === status))
      && (!managed || maxValue === '' || (row.value !== null && row.value <= Number(maxValue)))
      && (!managed || maxSalary === '' || (row.salary !== null && row.salary <= Number(maxSalary)));
  });
  const clubs = [...career.clubs].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const previewFor = (id: string) => calendar ? calendarTransferPreview(calendar, id, actor!) : transferPreview(detailed!, id, actor);
  const selected = allPlayers.find(row => row.player.id === selectedId);
  const preview = managed && detailed && selected ? previewFor(selected.player.id) : null;
  const ownPlayer = selected?.club.id === managedClubId;
  const blocked = preview ? transferBlock(preview, ownPlayer, active, Number(offer)) : null;

  const marketColumns: RetroColumn<MarketRow>[] = [
            { key: 'name', label: 'Nome', value: row => row.player.name, render: row => <button type="button" className="market-player-name" onClick={event => openPlayer(row, event.currentTarget)} aria-controls="market-player-sheet" aria-expanded={selectedId === row.player.id}>{row.player.name}<PlayerStar level={calendar?.living?.stars[row.player.id]?.level} /></button> },
            { key: 'position', label: 'Posição', value: row => POSITIONS[row.player.position] },
            { key: 'age', label: 'Idade', numeric: true, value: row => row.player.age },
            { key: 'club', label: 'Clube', value: row => row.club.name, render: row => <ClubName club={row.club} /> },
            { key: 'overall', label: 'Overall', numeric: true, value: row => overallValue(row.player), render: row => <span title="Força gerada para a simulação, não uma avaliação real.">{number.format(overallValue(row.player))}</span> },
            { key: 'value', label: 'Valor', numeric: true, value: row => row.value ?? -1, render: row => formatMoney(row.value) },
            { key: 'salary', label: 'Salário', numeric: true, value: row => row.salary ?? -1, render: row => formatMoney(row.salary) },
            { key: 'status', label: 'Status', value: row => row.status },
            { key: 'watched', label: 'Observação', value: row => row.watched ? 1 : 0, render: row => managed ? <button type="button" className="market-watch" aria-pressed={row.watched} aria-label={`${row.watched ? 'Deixar de observar' : 'Observar'} ${row.player.name}`} onClick={() => observe(row.player.id)}>{row.watched ? 'Observado' : 'Observar'}</button> : '—' },
          ];
  const sortColumn = marketColumns.find(column => column.key === sort.key)!;
  const sortedRows = [...rows].sort((a, b) => {
    const x = sortColumn.value(a), y = sortColumn.value(b);
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
    return (sort.direction === 'asc' ? order : -order) || a.player.id.localeCompare(b.player.id);
  });
  const pageKey = JSON.stringify([search, position, ageRange, overallRange, status, clubId, maxValue, maxSalary, sort.key, sort.direction, financeOnly, managedClubId]);
  const page = Math.min(pagination.key === pageKey ? pagination.page : 0, Math.max(0, Math.ceil(rows.length / 50) - 1));
  useEffect(() => { setPagination({ key: pageKey, page: 0 }); }, [pageKey]);
  const pageStart = page * 50;
  const pageRows = sortedRows.slice(pageStart, pageStart + 50);

  useEffect(() => {
    if (selectedId) sheetHeading.current?.focus();
  }, [selectedId]);

  function openPlayer(row: MarketRow, button: HTMLButtonElement) {
    opener.current = button;
    setSelectedId(row.player.id);
    setOffer(managed && detailed ? String(previewFor(row.player.id).askingPrice) : '');
    setError(null);
  }

  function closePlayer() {
    setSelectedId(null);
    setError(null);
    opener.current?.focus();
  }

  function observe(id: string) {
    setError(null);
    try { onWatchlist(id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar as observações.'); }
  }

  function finalize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!detailed || !managed || !selected) return;
    const amount = Number(offer);
    const currentPreview = previewFor(selected.player.id);
    const reason = transferBlock(currentPreview, selected.club.id === managedClubId, active, amount);
    if (reason) { setError(reason); return; }
    if (!window.confirm(`Finalizar a contratação de ${selected.player.name} por ${money.format(amount)}?\nSalário simulado: ${money.format(currentPreview.salary)}.\nA operação altera o elenco e as finanças da carreira.`)) return;
    try { onTransfer(selected.player.id, amount); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível finalizar a transferência.'); }
  }

  if (calendar?.market && !financeOnly && actor && onMarketOffer && onMarketRespond && onMarketOption) return <MarketContractsPanel career={calendar} actor={actor} locked={commercialBlocked} onOffer={onMarketOffer} onRespond={onMarketRespond} onOption={onMarketOption} onWatchlist={onWatchlist} />;
  return <RetroPanel title={financeOnly ? 'Finanças' : 'Mercado'} className="market-screen">
    <div className="market-notice">
      <p><strong>Economia simulada provisória.</strong> A fonte não informa valores de mercado, salários ou agentes livres. As finanças da gestão são simulações, não dados reais.</p>
      {!managed && <button type="button" onClick={onActivate}>Ativar gestão</button>}
    </div>
    {!managed && <p className="market-help">Modo consulta: valores e salários indisponíveis. Titular e reserva seguem a indicação da fonte. Ative a gestão para observar e negociar.</p>}
    {finance && <section aria-labelledby="finance-heading" className="management-finances">
      <h3 id="finance-heading">Gestão e extrato financeiro</h3>
      <dl className="club-facts"><div><dt>Saldo disponível</dt><dd>{money.format(finance.cash)}</dd></div>
        <div><dt>Folha mensal de referência</dt><dd>{money.format(finance.wageBill)}</dd></div>
        {living && <div><dt>Reputação do clube</dt><dd>{number.format(living.reputation.value)} / 100</dd></div>}
        {dynamicClub && <>{!living && <div><dt>Reputação dinâmica</dt><dd>{number.format(dynamicClub.reputation)} / 10</dd></div>}
          <div><dt>Capacidade atual do estádio</dt><dd>{number.format(dynamicClub.stadiumCapacity)}</dd></div></>}
      </dl>
      {economy ? <>
        <p className="table-help">{calendar ? 'Folha mensal única por clube; bilheteria e prêmios por partida/competição.' : 'Receitas e despesas são registradas no fechamento da rodada.'} Variações de reputação/capacidade não movimentam caixa. Valores de simulação, não dados financeiros reais.</p>
        <RetroTable caption="Extrato auditável do clube; entradas positivas e saídas negativas em reais" rows={ledger} rowKey={entry => entry.id}
          className="finance-ledger" columns={[
            { key: 'round', label: calendar ? 'Data' : 'Rodada', value: entry => 'date' in entry ? entry.date.split('-').reverse().join('/') : entry.round },
            { key: 'type', label: 'Lançamento', value: entry => entryLabel[entry.type] },
            { key: 'competition', label: 'Competição', value: entry => (calendar?.origin.competitions ?? detailed?.competitions)?.find(item => item.id === entry.competitionId)?.name ?? '—' },
            { key: 'amount', label: 'Receita / despesa', numeric: true, value: entry => entry.amount, render: entry => money.format(entry.amount) },
            { key: 'change', label: 'Alteração de estado', value: entry => entry.previous === undefined ? '—' : `${number.format(entry.previous)} → ${number.format(entry.next!)}` },
          ]} />
        {!ledger.length && <p>Ainda não há lançamentos. O saldo inicial vem do patrimônio-base do elenco.</p>}
      </> : <p className="table-help">Carreira anterior: economia histórica de transferências preservada, sem cobranças retroativas por rodada.</p>}
    </section>}
    {financeOnly && calendar && living && <section className="management-finances" aria-labelledby="commercial-heading">
      <h3 id="commercial-heading">Comercial, ingresso e sócio-torcedor</h3>
      {commercialBlocked && <p role="status">Aguarde a conclusão da sessão ou pause o avanço do calendário para alterar a gestão comercial.</p>}
      {commercialKinds.map(kind => {
        const offers = commercialOffers(calendar, managedClubId, kind);
        const contract = living.commercial.contracts.find(item => item.kind === kind && item.startYear <= calendar.seasonYear && item.endYear >= calendar.seasonYear);
        return <section key={kind} aria-label={kindLabels[kind]}>
          <h4>{kindLabels[kind]}</h4>
          {kind === 'tv' && <p className="table-help">Escolha do perfil financeiro de TV/transmissão. Direitos coletivos são preservados: uma cota coletiva não representa uma emissora exclusiva.</p>}
          {contract && <p>Contrato vigente: {profileLabels[contract.profile]} · {contract.startYear}–{contract.endYear} · fixo anual {money.format(contract.fixedAnnual)} · bônus por título {money.format(contract.bonusTitle)}, G4 {money.format(contract.bonusTop4)}, acesso {money.format(contract.bonusPromotion)} · meta assinada {contract.targetPosition}º lugar · multa por meta não atingida {money.format(contract.failurePenalty)}.</p>}
          {offers.length ? <RetroTable caption={`Três perfis comerciais de ${kindLabels[kind]}; valores simulados em reais`} rows={offers} rowKey={item => item.id} columns={[
            { key: 'profile', label: 'Perfil', value: item => profileLabels[item.profile] },
            { key: 'duration', label: 'Duração', value: item => `${item.endYear - item.startYear + 1} ano(s) · ${item.startYear}–${item.endYear}` },
            { key: 'fixed', label: 'Fixo anual', numeric: true, value: item => item.fixedAnnual, render: item => money.format(item.fixedAnnual) },
            { key: 'title', label: 'Bônus título', numeric: true, value: item => item.bonusTitle, render: item => money.format(item.bonusTitle) },
            { key: 'top4', label: 'Bônus G4', numeric: true, value: item => item.bonusTop4, render: item => money.format(item.bonusTop4) },
            { key: 'promotion', label: 'Bônus acesso', numeric: true, value: item => item.bonusPromotion, render: item => money.format(item.bonusPromotion) },
            { key: 'target', label: 'Meta assinada', value: item => `${item.targetPosition}º lugar` },
            { key: 'penalty', label: 'Multa por meta', numeric: true, value: item => item.failurePenalty, render: item => money.format(item.failurePenalty) },
            { key: 'sign', label: 'Contrato', value: item => item.profile, render: item => <button type="button" disabled={commercialBlocked || !onSignCommercial || !!contract} onClick={() => {
              if (window.confirm(`Assinar ${kindLabels[kind]} — perfil ${profileLabels[item.profile]} por ${item.endYear - item.startYear + 1} ano(s)? Fixo anual ${money.format(item.fixedAnnual)}; bônus título ${money.format(item.bonusTitle)}, G4 ${money.format(item.bonusTop4)}, acesso ${money.format(item.bonusPromotion)}; meta ${item.targetPosition}º lugar, multa por meta ${money.format(item.failurePenalty)}. Os termos assinados ficam preservados.`)) onSignCommercial?.(kind, item.profile);
            }} aria-label={`Assinar ${kindLabels[kind]}, perfil ${profileLabels[item.profile]}`}>{contract ? 'Contrato vigente' : 'Assinar'}</button> },
          ]} /> : !contract && <p className="muted">Nenhuma oferta disponível no momento.</p>}
        </section>;
      })}
      <div className="ux-finance-grid">
      <section className="ux-ticket-card" aria-label="Controle de ingresso">
      <h4>Ingresso</h4>
      <form className="market-offer" onSubmit={event => {
        event.preventDefault();
        if (commercialBlocked || !onTicketPrice) return;
        if (!ticketValid) { setCommercialError('Informe um ingresso em reais inteiros, maior ou igual a zero.'); return; }
        setCommercialError(''); onTicketPrice(ticketPrice);
      }}>
        <label htmlFor="commercial-ticket">Ingresso (R$)</label>
        <input id="commercial-ticket" type="number" min="0" step="1" required disabled={commercialBlocked || !onTicketPrice} value={ticketInput} onChange={event => { setTicketInput(event.target.value); setCommercialError(''); }} aria-describedby="commercial-ticket-note" />
        <p id="commercial-ticket-note" className="table-help">Valor atual: {money.format(living.commercial.ticketPrice)}. Recomendado: {money.format(recommendedTicket(calendar, managedClubId))}. O preço é livre; não há previsão de público nesta tela.</p>
        <button type="submit" disabled={commercialBlocked || !onTicketPrice || !ticketValid}>Aplicar ingresso</button>
      </form>
      </section>
      {stadiumEnabled && dynamicClub && <section className="ux-stadium-card" aria-labelledby="stadium-expansion-heading">
        <h4 id="stadium-expansion-heading">Estádio &amp; Ampliação</h4>
        <p>{career.clubs.find(club => club.id === managedClubId)?.stadium}</p>
        <dl className="club-facts">
          <div><dt>Capacidade atual</dt><dd>{dynamicClub.stadiumCapacity.toLocaleString('pt-BR')} lugares</dd></div>
          <div><dt>Teto pelo porte atual</dt><dd>{stadiumCapacityLimit(calendar, managedClubId).toLocaleString('pt-BR')} lugares</dd></div>
          <div><dt>Teto global de ampliação</dt><dd>80.000 lugares</dd></div>
        </dl>
        {calendar.origin.clubs.find(club => club.id === managedClubId)!.capacity > 80000 && <p className="table-help">Capacidade de origem acima de 80.000 preservada, sem novas ampliações.</p>}
        <p className="table-help">Capacidade permanece integral durante a obra. Custo debitado no início; compromissos e uma folha mensal ficam protegidos.</p>
        {activeProject && <section className="ux-stadium-progress" aria-label="Obra de estádio em andamento">
          <p role="status">Obra em andamento: +{activeProject.seatsAdded.toLocaleString('pt-BR')} lugares, capacidade final {activeProject.targetCapacity.toLocaleString('pt-BR')}.</p>
          <p>Início: <time dateTime={activeProject.startDate}>{activeProject.startDate.split('-').reverse().join('/')}</time>. Conclusão prevista: <time dateTime={activeProject.completionDate}>{activeProject.completionDate.split('-').reverse().join('/')}</time>.</p>
          <progress aria-label="Progresso da obra em dias civis" max={daysBetween(activeProject.startDate, activeProject.completionDate)} value={Math.max(0, Math.min(daysBetween(activeProject.startDate, calendar.currentDate), daysBetween(activeProject.startDate, activeProject.completionDate)))} />
          <p>{Math.max(0, Math.min(daysBetween(activeProject.startDate, calendar.currentDate), daysBetween(activeProject.startDate, activeProject.completionDate)))} de {daysBetween(activeProject.startDate, activeProject.completionDate)} dias civis; {Math.max(0, daysBetween(calendar.currentDate, activeProject.completionDate))} restantes.</p>
        </section>}
        {completedProject && <p className="ux-stadium-completed" role="status">Ampliação concluída em {(completedProject.completedDate ?? completedProject.completionDate).split('-').reverse().join('/')}: +{completedProject.seatsAdded.toLocaleString('pt-BR')} lugares, capacidade entregue {completedProject.targetCapacity.toLocaleString('pt-BR')}.</p>}
        <div className="ux-stadium-options">{stadiumOptions.map(option => <section key={option.size} className="ux-stadium-option" data-size={option.size}>
          <h5>Ampliação {({ small: 'pequena', medium: 'média', large: 'grande' } as const)[option.size]}</h5>
          <p>+{option.seatsAdded.toLocaleString('pt-BR')} lugares · capacidade final {option.targetCapacity.toLocaleString('pt-BR')}</p>
          <p>{money.format(option.cost)} · {option.days} dias civis</p>
          <p className="table-help">Quantidade ajustada ao teto vigente.</p>
          {option.reason && <p className="table-help">{option.reason}</p>}
          <button type="button" disabled={commercialBlocked || !!activeProject || !option.allowed || !onStadiumExpansion} onClick={() => {
            if (commercialBlocked || activeProject || !option.allowed || !onStadiumExpansion) return;
            setStadiumError('');
            if (!window.confirm(`Iniciar ampliação ${({ small: 'pequena', medium: 'média', large: 'grande' } as const)[option.size]} por ${money.format(option.cost)}? +${option.seatsAdded.toLocaleString('pt-BR')} lugares; capacidade final ${option.targetCapacity.toLocaleString('pt-BR')}. Prazo: ${option.days} dias civis. O débito é integral agora; a capacidade só muda na conclusão.`)) return;
            try { onStadiumExpansion(option.size); }
            catch (cause) { setStadiumError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a ampliação.'); }
          }}>Iniciar ampliação {({ small: 'pequena', medium: 'média', large: 'grande' } as const)[option.size]}</button>
        </section>)}</div>
        {stadiumError && <p className="error" role="alert">{stadiumError}</p>}
      </section>}
      </div>
      <fieldset disabled={commercialBlocked || !onMembershipPlan}>
        <legend>Estratégia de sócio-torcedor</legend>
        <p className="table-help">Planos do clube, não patrocinadores. Atual: {membershipLabels[living.commercial.membership]}.</p>
        {(['popular', 'balanced', 'premium'] as const).map(plan => <button key={plan} type="button" aria-pressed={living.commercial.membership === plan} onClick={() => onMembershipPlan?.(plan)}>{membershipLabels[plan]}</button>)}
      </fieldset>
      {commercialError && <p className="market-error" role="alert">{commercialError}</p>}
    </section>}
    {!financeOnly && <>
    <div className="market-quick-filters">
      <div className="market-field market-search-field"><label htmlFor="market-search">Pesquisar jogador</label>
        <input id="market-search" type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" placeholder="Pesquisar jogador" />
      </div>
      <div className="market-field"><label htmlFor="market-position">Posição</label>
        <select id="market-position" value={position} onChange={event => setPosition(event.target.value as Position | '')}>
          <option value="">Todas as posições</option>
          {(Object.keys(POSITIONS) as Position[]).map(value => <option value={value} key={value}>{POSITIONS[value]}</option>)}
        </select>
      </div>
      <div className="market-field"><label htmlFor="market-age">Idade</label>
        <select id="market-age" value={ageRange} onChange={event => setAgeRange(event.target.value)}>
          {ageRanges.map(range => <option key={range.id} value={range.id}>{range.label}</option>)}
        </select>
      </div>
      <div className="market-field"><label htmlFor="market-overall">Overall simulado</label>
        <select id="market-overall" value={overallRange} onChange={event => setOverallRange(event.target.value)}>
          {overallRanges.map(range => <option key={range.id} value={range.id}>{range.label}</option>)}
        </select>
      </div>
      <div className="market-field"><label htmlFor="market-status">Status</label>
        <select id="market-status" value={status} onChange={event => setStatus(event.target.value as MarketStatus)}>
          <option value="">Todos</option><option>Titular</option><option>Reserva</option><option>Livre</option><option>Observados</option>
        </select>
      </div>
    </div>
    <details className="market-advanced">
      <summary>Mais filtros</summary>
      <div className="market-advanced-fields">
        <div className="market-field"><label htmlFor="market-club">Clube</label>
          <select id="market-club" value={clubId} onChange={event => setClubId(event.target.value)}>
            <option value="">Todos os clubes</option>
            {clubs.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
          </select>
        </div>
        <div className="market-field"><label htmlFor="market-max-value">Valor máximo (R$)</label>
          <input id="market-max-value" type="number" min="0" step="1" disabled={!managed} value={maxValue} onChange={event => setMaxValue(event.target.value)} placeholder={managed ? 'Sem limite' : 'Indisponível na consulta'} />
        </div>
        <div className="market-field"><label htmlFor="market-max-salary">Salário máximo (R$)</label>
          <input id="market-max-salary" type="number" min="0" step="1" disabled={!managed} value={maxSalary} onChange={event => setMaxSalary(event.target.value)} placeholder={managed ? 'Sem limite' : 'Indisponível na consulta'} />
        </div>
      </div>
    </details>
    <div className="market-results-bar">
      <p className="filter-count">{rows.length} de {allPlayers.length} jogadores</p>
      <button type="button" onClick={() => { setSearch(''); setPosition(''); setAgeRange(''); setOverallRange(''); setStatus(''); setClubId(''); setMaxValue(''); setMaxSalary(''); }}>Limpar filtros</button>
    </div>
    <nav className="ux-market-pagination" aria-label="Páginas do mercado">
      <p role="status">Exibindo {rows.length ? pageStart + 1 : 0}–{Math.min(pageStart + 50, rows.length)} de {rows.length}</p>
      <button type="button" disabled={page === 0} onClick={() => setPagination({ key: pageKey, page: page - 1 })}>Anterior</button>
      <span>Página {page + 1} de {Math.max(1, Math.ceil(rows.length / 50))}</span>
      <button type="button" disabled={pageStart + 50 >= rows.length} onClick={() => setPagination({ key: pageKey, page: page + 1 })}>Próxima</button>
    </nav>
    <div className={`market-workspace${selected ? ' market-has-sheet' : ''}`}>
      <div className="market-results">
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Jogadores da liga; ordenação global e páginas de 50 atletas">
          <table className="retro-table market-table">
            <caption className="sr-only">Jogadores da liga. Ordene pelos cabeçalhos e abra a ficha pelo nome. Overall e economia simulados.</caption>
            <thead><tr>{marketColumns.map(column => <th scope="col" key={column.key} className={column.numeric ? 'numeric' : undefined}
              aria-sort={sort.key === column.key ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
              <button type="button" className="sort-button" onClick={() => setSort(current => ({ key: column.key, direction: current.key === column.key && current.direction === 'asc' ? 'desc' : 'asc' }))}>
                {column.label}<span className="sort-mark" aria-hidden="true">{sort.key === column.key ? sort.direction === 'asc' ? '▴' : '▾' : '↕'}</span>
              </button>
            </th>)}</tr></thead>
            <tbody>{pageRows.map(row => <tr key={row.player.id} className={row.player.id === selectedId ? 'market-selected-row' : ''}>
              {marketColumns.map(column => <td key={column.key} className={column.numeric ? 'numeric' : undefined}>{column.render ? column.render(row) : column.value(row)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.length && <p className="market-empty">{status === 'Livre'
          ? 'Não há agentes livres nesta base. Nenhum jogador sem clube foi inventado.'
          : status === 'Observados' && !managed
            ? 'Ative a gestão para manter uma lista de jogadores observados.'
            : status === 'Observados'
              ? 'Nenhum observado corresponde aos filtros. Observe jogadores na tabela ou ajuste a pesquisa.'
              : 'Nenhum jogador encontrado. Altere a pesquisa ou os filtros.'}</p>}
      </div>
      {selected && <aside id="market-player-sheet" className="market-sheet" aria-labelledby="market-player-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closePlayer(); } }}>
        <div className="market-sheet-heading">
          <h3 id="market-player-title" ref={sheetHeading} tabIndex={-1}>{selected.player.name}<PlayerStar level={calendar?.living?.stars[selected.player.id]?.level} /></h3>
          <button type="button" onClick={closePlayer} aria-label="Fechar ficha do jogador">Fechar</button>
        </div>
        <div className="market-sheet-body">
          <p className="market-player-club"><ClubName club={selected.club} /></p>
          <dl className="market-facts">
            <dt>Posição</dt><dd>{POSITIONS[selected.player.position]}</dd>
            <dt>Idade</dt><dd>{selected.player.age} anos</dd>
            <dt>Overall simulado</dt><dd>{number.format(overallValue(selected.player))}</dd>
            <dt>Potencial da fonte</dt><dd>{number.format(selected.player.potential)}</dd>
            <dt>Status</dt><dd>{selected.status}</dd>
            <dt>Valor simulado</dt><dd>{formatMoney(selected.value)}</dd>
            <dt>Salário simulado</dt><dd>{formatMoney(selected.salary)}</dd>
          </dl>
          {detailed?.simulationModel === 'attributes-1' && <IndividualAttributes player={selected.player} detailed={detailed} />}
          {managed && <button type="button" className="market-sheet-watch" aria-pressed={selected.watched} onClick={() => observe(selected.player.id)} aria-label={`${selected.watched ? 'Deixar de observar' : 'Observar'} ${selected.player.name}`}>{selected.watched ? 'Deixar de observar' : 'Observar jogador'}</button>}
          {ownPlayer && <p className="market-help">Atleta do seu clube. Não é possível negociá-lo aqui.</p>}
          {preview && <>
            <h4>Condições da transferência</h4>
            <dl className="market-facts">
              <dt>Interesse do jogador</dt><dd>{preview.playerInterest ? 'Sim' : 'Não'}</dd>
              <dt>Interesse do clube</dt><dd>{preview.clubInterest ? 'Sim' : 'Não'}</dd>
              <dt>Preço pedido</dt><dd>{money.format(preview.askingPrice)}</dd>
              <dt>Seu caixa</dt><dd>{money.format(preview.cash)}</dd>
              <dt>Folha atual</dt><dd>{money.format(preview.wageBill)}</dd>
              <dt>Limite da folha</dt><dd>{money.format(preview.wageLimit)}</dd>
              <dt>Salário proposto</dt><dd>{money.format(preview.salary)}</dd>
            </dl>
            {!ownPlayer && <form className="market-offer" onSubmit={finalize}>
              <label htmlFor="market-offer">Oferta de compra (R$)</label>
              <input id="market-offer" type="number" min={Math.max(1, Math.ceil(preview.askingPrice))} max={Math.floor(preview.cash)} step="1" required value={offer} onChange={event => { setOffer(event.target.value); setError(null); }} aria-describedby="market-transfer-note" />
              <p id="market-transfer-note" className="market-help">{blocked || 'A contratação será confirmada antes de alterar a carreira.'}</p>
              <button type="submit" className="market-finalize" disabled={Boolean(blocked)} aria-describedby="market-transfer-note">Finalizar contratação</button>
            </form>}
          </>}
          {!managed && <p className="market-help">Finanças e interesses indisponíveis. Use Ativar gestão para habilitar a negociação.</p>}
        </div>
      </aside>}
    </div>
    {error && <p className="market-error" role="alert">{error}</p>}
    <p className="market-help market-footnote">Overall e atributos gerados para teste, não uma avaliação real. O potencial da fonte não equivale à força atual.</p>
    </>}
  </RetroPanel>;
}
