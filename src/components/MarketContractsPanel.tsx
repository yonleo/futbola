import { useEffect, useId, useRef, useState } from 'react';
import type { CalendarActor, CalendarCareer } from '../domain/calendarTypes';
import {
  contractWageLimit, contractWages, marketPlayer, marketReservedCash, marketState, marketValue, precontractEligible,
  type DealKind, type MarketTerms, type Negotiation,
} from '../domain/contracts';
import { marketNegotiations } from '../domain/negotiation';
import { calendarCash } from '../domain/calendarEconomy';
import { playerOverall } from '../domain/attributes';
import { POSITIONS, type Position } from '../domain/types';
import RetroPanel from './layout/RetroPanel';
import PlayerStar from './detailed/PlayerStar';
import {
  ContractTermsForm, contractMoney, contractRoleLabels, dealKindLabels, initialContractTerms,
  type ContractOffer,
} from './PlayerContractDrawer';

type MarketContractsPanelProps = {
  career: CalendarCareer; actor: CalendarActor; locked: boolean; onOffer: ContractOffer;
  onRespond: (id: string, response: 'accept' | 'reject' | 'counter', terms?: MarketTerms) => void;
  onOption: (playerId: string) => void;
  onWatchlist?: (playerId: string) => void;
};
const tabs = ['Mercado', 'Agentes Livres', 'Empréstimos', 'Negociações Pendentes'] as const;
type MarketTab = typeof tabs[number];
const stageLabels: Record<Negotiation['stage'], string> = {
  club: 'Aguardando clube', player: 'Aguardando atleta', counter: 'Contraproposta recebida',
  human_seller: 'Decisão do vendedor', ready: 'Atleta aceitou; aguardando encerramento',
  auction: 'Prazo para melhorar proposta', signed: 'Acordo assinado', rejected: 'Recusada',
};
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
const activeNegotiation = (n: Negotiation) => n.stage !== 'signed' && n.stage !== 'rejected';
const formatDate = (date: string) => date.split('-').reverse().join('/');

function NegotiationTerms({ terms, kind }: { terms: MarketTerms; kind: DealKind }) {
  return <dl className="club-facts">
    <div><dt>Modalidade</dt><dd>{dealKindLabels[kind]}</dd></div>
    <div><dt>Taxa</dt><dd>{contractMoney.format(terms.fee)}</dd></div>
    <div><dt>Salário mensal proposto</dt><dd>{contractMoney.format(terms.salaryMonthly)}</dd></div>
    <div><dt>Luvas</dt><dd>{contractMoney.format(terms.signingBonus)}</dd></div>
    <div><dt>Duração</dt><dd>{terms.seasons} temporada(s)</dd></div>
    <div><dt>Papel prometido</dt><dd>{contractRoleLabels[terms.promisedRole]}</dd></div>
    <div><dt>Multa rescisória</dt><dd>{terms.releaseClause === undefined ? 'Não definida' : contractMoney.format(terms.releaseClause)}</dd></div>
    <div><dt>Participação em venda futura</dt><dd>{terms.sellOnPct ?? 0}%</dd></div>
    {kind === 'loan' && <>
      <div><dt>Parcela salarial do tomador</dt><dd>{terms.wageSharePct ?? 100}%</dd></div>
      <div><dt>Fim do empréstimo</dt><dd>{terms.loanEndDate ? formatDate(terms.loanEndDate) : 'Não definido'}</dd></div>
      <div><dt>Opção de compra</dt><dd>{terms.buyOptionFee === undefined ? 'Sem opção' : contractMoney.format(terms.buyOptionFee)}</dd></div>
    </>}
  </dl>;
}

function PendingNegotiation({ career, actor, negotiation: n, locked, onRespond }: {
  career: CalendarCareer; actor: CalendarActor; negotiation: Negotiation; locked: boolean;
  onRespond: MarketContractsPanelProps['onRespond'];
}) {
  const id = useId();
  const [counterOpen, setCounterOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const state = marketState(career);
  const retired = state.retiredIds.includes(n.playerId);
  const player = retired ? state.registry[n.playerId] : marketPlayer(career, n.playerId);
  const playerName = player?.name ?? n.playerId;
  const clubName = (clubId: string | null) => clubId === null ? 'Sem clube' : career.origin.clubs.find(club => club.id === clubId)?.name ?? clubId;
  const buyer = n.buyerClubId === actor.clubId;
  const sellerTurn = n.stage === 'human_seller' && n.sellerClubId === actor.clubId;
  const buyerTurn = buyer && n.stage === 'counter';
  const auctionTurn = buyer && n.stage === 'auction' && n.auctionCanImprove === true && !n.improved && !!n.warningDeadline && career.currentDate < n.warningDeadline;
  const canAccept = sellerTurn || buyerTurn;
  const canCounter = (sellerTurn || buyerTurn) && n.round < 2 || auctionTurn;
  const canReject = activeNegotiation(n) && (buyer || sellerTurn);
  function respond(response: 'accept' | 'reject' | 'counter', terms?: MarketTerms) {
    if (locked) return;
    setError(''); setNotice('');
    try {
      onRespond(n.id, response, terms);
      setCounterOpen(false);
      setNotice(response === 'reject' ? 'Proposta recusada.' : 'Resposta enviada. Acompanhe a próxima etapa no calendário.');
    } catch (cause) {
      if (response === 'counter') throw cause;
      setError(cause instanceof Error ? cause.message : 'Não foi possível responder à proposta.');
    }
  }
  return <section aria-labelledby={`${id}-title`} className="market-player-sheet">
    <h3 id={`${id}-title`}>{playerName}<PlayerStar level={career.living?.stars[n.playerId]?.level} /> — {n.id}{retired ? ' (aposentado)' : ''}</h3>
    <p>{clubName(n.buyerClubId)} ← {clubName(n.sellerClubId)}</p>
    <p><strong>{stageLabels[n.stage]}</strong> · {n.reason}</p>
    <dl className="club-facts">
      <div><dt>Proposta enviada</dt><dd>{formatDate(n.createdDate)}</dd></div>
      <div><dt>Data de resposta prevista</dt><dd>{formatDate(n.responseDate)}</dd></div>
      <div><dt>Rodada de negociação</dt><dd>{n.round}</dd></div>
      {n.auctionDate && <div><dt>Encerramento previsto</dt><dd>{formatDate(n.auctionDate)}</dd></div>}
      {n.warningDeadline && <div><dt>Prazo de melhoria</dt><dd>{formatDate(n.warningDeadline)}{n.improved ? ' — melhoria enviada' : ''}</dd></div>}
    </dl>
    <NegotiationTerms terms={n.terms} kind={n.kind} />
    <fieldset disabled={locked}>
      <legend>Resposta à negociação {n.id} de {playerName}</legend>
      {canAccept && <button type="button" onClick={() => respond('accept')}>Aceitar termos de {playerName} ({n.id})</button>}
      {canReject && <button type="button" onClick={() => respond('reject')}>Recusar proposta de {playerName} ({n.id})</button>}
      {canCounter && <button type="button" aria-expanded={counterOpen} aria-controls={`${id}-counter`} onClick={() => setCounterOpen(current => !current)}>
        {auctionTurn ? 'Melhorar proposta' : 'Fazer contraproposta'} de {playerName} ({n.id})
      </button>}
      {!canAccept && !canCounter && <p className="table-help">{n.stage === 'signed' ? 'Acordo assinado; a chegada respeita o calendário e a janela.' : n.stage === 'rejected' ? 'Negociação encerrada sem acordo.' : 'Aguarde a próxima resposta no calendário.'}</p>}
    </fieldset>
    {canCounter && counterOpen && <div id={`${id}-counter`}>
      <ContractTermsForm key={`${n.id}:${n.round}:${JSON.stringify(n.terms)}`} career={career} initialTerms={n.terms}
        initialKind={n.kind} allowedKinds={[n.kind]} feeLocked={n.sellerClubId === null} locked={locked}
        label={`Contraproposta para ${playerName} (${n.id})`} submitLabel={auctionTurn ? 'Enviar melhoria' : 'Enviar contraproposta'}
        onSubmit={(_kind, terms) => respond('counter', terms)} />
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export default function MarketContractsPanel(props: MarketContractsPanelProps) {
  if ((props.career.origin.rulesVersion !== 'market-contracts-1' && props.career.origin.rulesVersion !== 'manager-career-1' && props.career.origin.rulesVersion !== 'staff-injuries-1' && props.career.origin.rulesVersion !== 'global-competitions-1' && props.career.origin.rulesVersion !== 'ux-stadium-setpieces-1') || !props.career.market) {
    return <RetroPanel title="Mercado contratual"><p>Mercado contratual indisponível nesta carreira.</p></RetroPanel>;
  }
  if (!props.career.humanManagers.some(manager => manager.id === props.actor.managerId && manager.clubId === props.actor.clubId)) {
    return <p className="error" role="alert">Treinador não autorizado a consultar este mercado.</p>;
  }
  return <MarketContractsContent key={`${props.actor.managerId}:${props.actor.clubId}`} {...props} />;
}

function MarketContractsContent({ career, actor, locked, onOffer, onRespond, onOption, onWatchlist }: MarketContractsPanelProps) {
  const id = useId();
  const [tab, setTab] = useState<MarketTab>('Mercado');
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position | ''>('');
  const [sort, setSort] = useState('name-asc');
  const [pagination, setPagination] = useState({ key: '', page: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [optionError, setOptionError] = useState('');
  const [optionNotice, setOptionNotice] = useState('');
  const [watchError, setWatchError] = useState('');
  const sheet = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const state = marketState(career);
  // This domain query is the only source of negotiations shown in the UI.
  const negotiations = marketNegotiations(career, actor);
  const pending = negotiations.filter(n => activeNegotiation(n) || n.stage === 'signed' && state.pendingTransfers.some(deal => deal.playerId === n.playerId && deal.toClubId === n.buyerClubId));
  const history = negotiations.filter(n => !pending.includes(n));
  const reservedCash = marketReservedCash(career, actor.clubId);
  const clubName = (clubId: string | null) => clubId === null ? 'Sem clube' : career.origin.clubs.find(club => club.id === clubId)?.name ?? clubId;
  const query = normalize(search.trim());
  const retiredIds = new Set(state.retiredIds);
  // Filter and sort the registry first; only the current page needs evolved player objects.
  const filteredIds = Object.keys(state.registry).filter(playerId => {
    const contract = state.contracts[playerId], player = state.registry[playerId];
    return contract && !retiredIds.has(playerId) && contract.ownerClubId !== actor.clubId && contract.loanClubId !== actor.clubId
      && (tab === 'Agentes Livres' ? contract.ownerClubId === null : tab === 'Empréstimos' ? state.listings[playerId] === 'loan' && !contract.loanClubId : true)
      && (!position || player.position === position) && (!query || normalize(player.name).includes(query));
  }).sort((a, b) => {
    const order = sort.startsWith('age') ? state.registry[a].age - state.registry[b].age
      : sort.startsWith('salary') ? state.contracts[a].salaryMonthly - state.contracts[b].salaryMonthly
      : state.registry[a].name.localeCompare(state.registry[b].name, 'pt-BR');
    return (sort.endsWith('desc') ? -order : order) || a.localeCompare(b);
  });
  const pageKey = JSON.stringify([tab, search, position, sort]);
  const page = Math.min(pagination.key === pageKey ? pagination.page : 0, Math.max(0, Math.ceil(filteredIds.length / 50) - 1));
  useEffect(() => { setPagination({ key: pageKey, page: 0 }); }, [pageKey]);
  const pageStart = page * 50;
  const visiblePlayers = filteredIds.slice(pageStart, pageStart + 50).map(playerId => marketPlayer(career, playerId));
  const selected = selectedId && !state.retiredIds.includes(selectedId) && state.contracts[selectedId]
    && state.contracts[selectedId].ownerClubId !== actor.clubId && state.contracts[selectedId].loanClubId !== actor.clubId
    ? marketPlayer(career, selectedId) : null;
  const selectedContract = selected ? state.contracts[selected.id] : null;
  const selectedBlocked = selected && (selectedContract?.loanClubId || state.pendingTransfers.some(deal => deal.playerId === selected.id)
    || negotiations.some(n => n.playerId === selected.id && n.buyerClubId === actor.clubId && activeNegotiation(n)));
  const allowedKinds: DealKind[] = selected && selectedContract?.ownerClubId !== null
    ? ['buy', 'loan', ...(precontractEligible(career, selected.id) ? ['precontract' as const] : [])] : ['buy'];
  const currentLoans = Object.values(state.loans).filter(loan => loan.loanClubId === actor.clubId && !state.retiredIds.includes(loan.playerId));
  function closePlayer() { setSelectedId(null); opener.current?.focus(); }
  function exerciseOption(playerId: string) {
    if (locked) return;
    setOptionError(''); setOptionNotice('');
    try { onOption(playerId); setOptionNotice('Opção exercida. A chegada respeita a janela de transferências.'); }
    catch (cause) { setOptionError(cause instanceof Error ? cause.message : 'Não foi possível exercer a opção.'); }
  }
  return <RetroPanel title="Mercado contratual" className="market-screen"><div style={{color:'var(--text)'}}>
    <p className="table-help">Contratos e valores simulados. Propostas recebem respostas pelo calendário; não são contratações imediatas.</p>
    <dl className="club-facts">
      <div><dt>Caixa antes de reservas</dt><dd>{contractMoney.format(calendarCash(career, actor.clubId))}</dd></div>
      <div><dt>Reservado para acordos de chegada</dt><dd>{contractMoney.format(reservedCash)}</dd></div>
      <div><dt>Caixa após reservas</dt><dd>{contractMoney.format(calendarCash(career, actor.clubId) - reservedCash)}</dd></div>
      <div><dt>Folha mensal atual / limite</dt><dd>{contractMoney.format(contractWages(career, actor.clubId))} / {contractMoney.format(contractWageLimit(career, actor.clubId))}</dd></div>
    </dl>
    <p className="table-help">Acordos pendentes também comprometem a folha futura; o domínio valida caixa e folha ao negociar e efetivar chegadas.</p>
    {locked && <p role="status">Aguarde o fim da sessão ou pause o avanço do calendário para negociar.</p>}
    <nav className="sub-nav" aria-label="Áreas do mercado contratual">
      {tabs.map(value => <button type="button" key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setSelectedId(null); setPagination({ key: '', page: 0 }); }}>
        {value}{value === 'Negociações Pendentes' ? ` (${pending.length})` : ''}
      </button>)}
    </nav>
    {tab === 'Negociações Pendentes' ? <section aria-label="Negociações Pendentes">
      {!pending.length && <p>Nenhuma negociação pendente do seu clube.</p>}
      {pending.map(n => <PendingNegotiation key={`${actor.clubId}:${n.id}`} career={career} actor={actor} negotiation={n} locked={locked} onRespond={onRespond} />)}
      <details>
        <summary>Histórico de negociações ({history.length})</summary>
        {!history.length && <p>Nenhuma negociação encerrada do seu clube.</p>}
        {history.map(n => <PendingNegotiation key={`${actor.clubId}:${n.id}`} career={career} actor={actor} negotiation={n} locked={locked} onRespond={onRespond} />)}
      </details>
    </section> : <>
      <div className="market-advanced-fields">
        <div className="market-field"><label htmlFor={`${id}-search`}>Pesquisar jogador no mercado contratual</label>
          <input id={`${id}-search`} type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </div>
        <div className="market-field"><label htmlFor={`${id}-position`}>Posição no mercado contratual</label>
          <select id={`${id}-position`} value={position} onChange={event => setPosition(event.target.value as Position | '')}>
            <option value="">Todas as posições</option>
            {(Object.keys(POSITIONS) as Position[]).map(value => <option value={value} key={value}>{POSITIONS[value]}</option>)}
          </select>
        </div>
        <div className="market-field"><label htmlFor={`${id}-sort`}>Ordenar mercado contratual</label>
          <select id={`${id}-sort`} value={sort} onChange={event => setSort(event.target.value)}>
            <option value="name-asc">Nome: A–Z</option><option value="name-desc">Nome: Z–A</option>
            <option value="age-asc">Idade: menor primeiro</option><option value="age-desc">Idade: maior primeiro</option>
            <option value="salary-asc">Salário: menor primeiro</option><option value="salary-desc">Salário: maior primeiro</option>
          </select>
        </div>
      </div>
      <p className="table-help">{filteredIds.length} jogador(es) encontrado(s). Atletas próprios não aparecem nesta lista.</p>
      <nav className="ux-market-pagination" aria-label="Páginas do mercado contratual">
        <p role="status">Exibindo {filteredIds.length ? pageStart + 1 : 0}–{Math.min(pageStart + 50, filteredIds.length)} de {filteredIds.length}</p>
        <button type="button" disabled={page === 0} onClick={() => setPagination({ key: pageKey, page: page - 1 })}>Anterior</button>
        <span>Página {page + 1} de {Math.max(1, Math.ceil(filteredIds.length / 50))}</span>
        <button type="button" disabled={pageStart + 50 >= filteredIds.length} onClick={() => setPagination({ key: pageKey, page: page + 1 })}>Próxima</button>
      </nav>
      <div className={`market-workspace${selected ? ' market-has-sheet' : ''}`}>
        <div className="market-results">
          <div className="table-scroll" role="region" tabIndex={0} aria-label={`Jogadores — ${tab}`}>
            <table className="retro-table">
              <caption className="sr-only">{tab}: atletas do registro contratual atual, sem jogadores próprios.</caption>
              <thead><tr><th scope="col">Jogador</th><th scope="col">Posição</th><th scope="col">Idade</th><th scope="col">Overall</th><th scope="col">Proprietário</th><th scope="col">Valor</th><th scope="col">Salário mensal</th><th scope="col">Disponibilidade</th>{onWatchlist && <th scope="col">Observação</th>}</tr></thead>
              <tbody>{visiblePlayers.map(player => {
                const contract = state.contracts[player.id];
                return <tr key={player.id} className={selectedId === player.id ? 'market-selected-row' : ''}>
                  <td><button type="button" className="market-player-name" aria-label={`Propor contrato a ${player.name}`}
                    aria-controls={`${id}-sheet`} aria-expanded={selectedId === player.id} onClick={event => {
                      opener.current = event.currentTarget; setSelectedId(player.id);
                      // Focus follows the explicit selection, without moving focus on calendar updates.
                      requestAnimationFrame(() => sheet.current?.focus());
                    }}>{player.name}<PlayerStar level={career.living?.stars[player.id]?.level} /></button></td>
                  <td>{POSITIONS[player.position]}</td><td className="numeric">{player.age}</td><td className="numeric">{Math.round(playerOverall(player))}</td>
                  <td>{clubName(contract.ownerClubId)}{contract.loanClubId && `; emprestado a ${clubName(contract.loanClubId)}`}</td>
                  <td className="numeric">{contractMoney.format(marketValue(career, player.id))}</td><td className="numeric">{contractMoney.format(contract.salaryMonthly)}</td>
                  <td>{contract.loanClubId ? 'Em empréstimo' : contract.ownerClubId === null ? 'Agente livre' : state.listings[player.id] === 'loan' ? 'Listado para empréstimo' : state.listings[player.id] === 'sale' ? 'Listado para venda' : 'Sob contrato'}</td>
                  {onWatchlist && <td><button type="button" disabled={locked} aria-pressed={career.management.watchlist.includes(player.id)}
                    aria-label={`${career.management.watchlist.includes(player.id) ? 'Deixar de observar' : 'Observar'} ${player.name}`} onClick={() => {
                      if (locked) return;
                      setWatchError('');
                      try { onWatchlist(player.id); }
                      catch (cause) { setWatchError(cause instanceof Error ? cause.message : 'Não foi possível atualizar as observações.'); }
                    }}>{career.management.watchlist.includes(player.id) ? 'Observado' : 'Observar'}</button></td>}
                </tr>;
              })}</tbody>
            </table>
          </div>
          {watchError && <p className="error" role="alert">{watchError}</p>}
          {!visiblePlayers.length && <p className="empty-message">{tab === 'Agentes Livres' ? 'Nenhum agente livre corresponde aos filtros no registro atual.' : 'Nenhum jogador corresponde aos filtros.'}</p>}
        </div>
        {selected && selectedContract && <aside id={`${id}-sheet`} ref={sheet} tabIndex={-1} aria-labelledby={`${id}-selected-title`} className="market-player-sheet"
          onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closePlayer(); } }}>
          <div className="market-sheet-heading"><h3 id={`${id}-selected-title`}>{selected.name}<PlayerStar level={career.living?.stars[selected.id]?.level} /></h3>
            <button type="button" onClick={closePlayer} aria-label={`Fechar proposta para ${selected.name}`}>Fechar</button>
          </div>
          <p>Proprietário: {clubName(selectedContract.ownerClubId)} · Contrato: {selectedContract.ownerClubId === null ? 'Sem vínculo' : `até 31/12/${selectedContract.endSeason}`}.</p>
          {selectedBlocked ? <p className="table-help">Atleta em empréstimo ou com negociação/acordo pendente. Acompanhe o calendário e as negociações do seu clube.</p> : <ContractTermsForm
            key={`${actor.clubId}:${selected.id}:${tab}:${allowedKinds.join(':')}`} career={career}
            initialTerms={{ ...initialContractTerms(career, selected.id), ...(tab === 'Empréstimos' ? { fee: Math.round(marketValue(career, selected.id) * 0.08) } : {}) }}
            initialKind={tab === 'Empréstimos' ? 'loan' : 'buy'} allowedKinds={allowedKinds} feeLocked={selectedContract.ownerClubId === null}
            locked={locked} label={`Proposta para ${selected.name}`} submitLabel="Enviar proposta"
            onSubmit={(kind, terms) => onOffer(selected.id, kind, terms)} />}
        </aside>}
      </div>
      {tab === 'Empréstimos' && <section aria-label="Empréstimos recebidos pelo seu clube">
        <h3>Empréstimos recebidos</h3>
        {!currentLoans.length && <p>Seu clube não tem atletas recebidos por empréstimo.</p>}
        {currentLoans.map(loan => {
          const player = marketPlayer(career, loan.playerId);
          const hasOption = loan.buyOptionFee !== undefined && career.currentDate <= loan.endDate && !state.pendingTransfers.some(deal => deal.playerId === loan.playerId);
          return <section key={loan.id} aria-label={`Empréstimo de ${player.name}`}>
            <h4>{player.name}<PlayerStar level={career.living?.stars[player.id]?.level} /></h4>
            <p>Proprietário: {clubName(loan.ownerClubId)} · Tomador: {clubName(loan.loanClubId)} · Fim: {formatDate(loan.endDate)}.</p>
            <p>Parcela salarial: {loan.wageSharePct}% · Papel: {contractRoleLabels[loan.promisedRole]} · Opção: {loan.buyOptionFee === undefined ? 'sem opção' : contractMoney.format(loan.buyOptionFee)}.</p>
            {hasOption && <fieldset disabled={locked}><legend>Opção de compra de {player.name}</legend>
              <button type="button" onClick={() => exerciseOption(player.id)}>Exercer opção de compra de {player.name}</button>
            </fieldset>}
          </section>;
        })}
        {optionError && <p className="error" role="alert">{optionError}</p>}
        {optionNotice && <p role="status">{optionNotice}</p>}
      </section>}
    </>}
  </div></RetroPanel>;
}
