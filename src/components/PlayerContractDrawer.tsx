import { useId, useState, type FormEvent } from 'react';
import type { CalendarActor, CalendarCareer } from '../domain/calendarTypes';
import {
  marketPlayer, marketState, marketValue, SQUAD_ROLES, validateMarketTerms,
  type DealKind, type MarketTerms, type SquadRole,
} from '../domain/contracts';
import { addDays, isValidDate } from '../domain/dates';
import { marketNegotiations } from '../domain/negotiation';
import { renewalAllowed, type SatisfactionStage } from '../domain/satisfaction';
import PlayerStar from './detailed/PlayerStar';

export const contractMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const contractRoleLabels: Record<SquadRole, string> = {
  pillar: 'Pilar do elenco', important: 'Importante', rotation: 'Rotação', prospect: 'Promessa', surplus: 'Dispensável',
};
export const dealKindLabels: Record<DealKind, string> = {
  buy: 'Compra', loan: 'Empréstimo', renew: 'Renovação', precontract: 'Pré-contrato',
};
const satisfactionLabels: Record<SatisfactionStage, string> = {
  satisfied: 'Satisfeito', unsettled: 'Inquieto', dissatisfied: 'Insatisfeito', transfer_requested: 'Pediu transferência',
};
export type ContractOffer = (playerId: string, kind: DealKind, terms: MarketTerms) => void;

export function initialContractTerms(career: CalendarCareer, playerId: string): MarketTerms {
  const contract = marketState(career).contracts[playerId];
  return {
    fee: marketValue(career, playerId), salaryMonthly: Math.max(1000, contract.salaryMonthly),
    signingBonus: 0, seasons: 2, promisedRole: contract.promisedRole,
    wageSharePct: 100, loanEndDate: career.currentDate < `${career.seasonYear}-12-31`
      ? `${career.seasonYear}-12-31` : addDays(career.currentDate, 180),
  };
}

/** Each mounted form owns its draft; offers, renewals and counters never share edits. */
export function ContractTermsForm({ career, initialTerms, initialKind, allowedKinds, locked, feeLocked = false, label, submitLabel, onSubmit }: {
  career: CalendarCareer; initialTerms: MarketTerms; initialKind: DealKind; allowedKinds: DealKind[];
  locked: boolean; feeLocked?: boolean; label: string; submitLabel: string; onSubmit: (kind: DealKind, terms: MarketTerms) => void;
}) {
  const id = useId();
  const [kind, setKind] = useState(initialKind);
  const [draft, setDraft] = useState(() => ({
    fee: String(initialTerms.fee), salaryMonthly: String(initialTerms.salaryMonthly),
    signingBonus: String(initialTerms.signingBonus), seasons: String(initialTerms.seasons),
    promisedRole: initialTerms.promisedRole, releaseClause: initialTerms.releaseClause === undefined ? '' : String(initialTerms.releaseClause),
    sellOnPct: initialTerms.sellOnPct === undefined ? '' : String(initialTerms.sellOnPct),
    wageSharePct: String(initialTerms.wageSharePct ?? 100),
    buyOptionFee: initialTerms.buyOptionFee === undefined ? '' : String(initialTerms.buyOptionFee),
    loanEndDate: initialTerms.loanEndDate ?? '',
  }));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const noFee = feeLocked || kind === 'renew' || kind === 'precontract';
  function update(field: keyof typeof draft, value: string) {
    setDraft(current => ({ ...current, [field]: value })); setError(''); setNotice('');
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !allowedKinds.includes(kind)) return;
    setError(''); setNotice('');
    try {
      const terms: MarketTerms = {
        fee: noFee ? 0 : Number(draft.fee), salaryMonthly: Number(draft.salaryMonthly),
        signingBonus: Number(draft.signingBonus), seasons: Number(draft.seasons), promisedRole: draft.promisedRole,
        ...(draft.releaseClause !== '' ? { releaseClause: Number(draft.releaseClause) } : {}),
        ...(draft.sellOnPct !== '' ? { sellOnPct: Number(draft.sellOnPct) } : {}),
        ...(kind === 'loan' ? {
          wageSharePct: Number(draft.wageSharePct), loanEndDate: draft.loanEndDate,
          ...(draft.buyOptionFee !== '' ? { buyOptionFee: Number(draft.buyOptionFee) } : {}),
        } : {}),
      };
      validateMarketTerms(career, terms, kind);
      if (kind === 'loan' && !isValidDate(terms.loanEndDate!)) throw new Error('Informe uma data de empréstimo válida.');
      onSubmit(kind, terms);
      setNotice('Proposta enviada. Acompanhe a resposta nas negociações pendentes.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a proposta.'); }
  }
  function numberField(field: Exclude<keyof typeof draft, 'promisedRole' | 'loanEndDate'>, title: string, options: { min?: number; max?: number; optional?: boolean; step?: number; disabled?: boolean } = {}) {
    return <div className="market-field">
      <label htmlFor={`${id}-${field}`}>{title}</label>
      <input id={`${id}-${field}`} type="number" min={options.min ?? 0} max={options.max} step={options.step ?? 1}
        required={!options.optional} disabled={options.disabled} value={options.disabled ? '0' : draft[field]}
        onChange={event => update(field, event.target.value)} />
    </div>;
  }
  return <form className="market-offer" aria-label={label} onSubmit={submit}>
    <fieldset disabled={locked} className="lineup-fields">
      <legend>{label}</legend>
      <div className="market-field"><label htmlFor={`${id}-kind`}>Tipo de proposta</label>
        <select id={`${id}-kind`} value={kind} onChange={event => { setKind(event.target.value as DealKind); setError(''); setNotice(''); }}>
          {allowedKinds.map(value => <option key={value} value={value}>{dealKindLabels[value]}</option>)}
        </select>
      </div>
      {numberField('fee', kind === 'loan' ? 'Taxa de empréstimo (R$)' : 'Taxa de compra (R$)', { disabled: noFee })}
      {numberField('salaryMonthly', 'Salário mensal (R$)', { min: 1000 })}
      {numberField('signingBonus', 'Luvas (R$)')}
      {numberField('seasons', 'Duração (temporadas)', { min: 1, max: 5 })}
      <div className="market-field"><label htmlFor={`${id}-role`}>Papel prometido</label>
        <select id={`${id}-role`} value={draft.promisedRole} onChange={event => update('promisedRole', event.target.value)}>
          {SQUAD_ROLES.map(role => <option key={role} value={role}>{contractRoleLabels[role]}</option>)}
        </select>
      </div>
      {numberField('releaseClause', 'Multa rescisória (R$; opcional)', { optional: true })}
      {numberField('sellOnPct', 'Participação em venda futura (%; opcional)', { max: 100, optional: true, step: 0.1 })}
      {kind === 'loan' && <>
        {numberField('wageSharePct', 'Salário pago pelo tomador (%)', { max: 100, step: 0.1 })}
        <div className="market-field"><label htmlFor={`${id}-end`}>Fim do empréstimo</label>
          <input id={`${id}-end`} type="date" required min={addDays(career.currentDate, 1)} max={`${career.seasonYear + 1}-12-31`}
            value={draft.loanEndDate} onChange={event => update('loanEndDate', event.target.value)} />
        </div>
        {numberField('buyOptionFee', 'Opção de compra (R$; opcional)', { optional: true })}
        <p className="table-help">A parcela salarial divide o salário vigente. Qualquer aumento proposto é pago integralmente pelo tomador. A opção mantém os termos permanentes acordados.</p>
      </>}
      <p className="table-help">Enviar uma proposta não contrata imediatamente. Clube e atleta respondem conforme o calendário.</p>
      <button type="submit" className="primary">{submitLabel}</button>
    </fieldset>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </form>;
}

export default function PlayerContractDrawer({ career, playerId, actor, locked, onOffer, onListing, onOption }: {
  career: CalendarCareer; playerId: string; actor: CalendarActor; locked: boolean; onOffer: ContractOffer;
  onListing: (id: string, listing: 'sale' | 'loan' | null) => void; onOption: (id: string) => void;
}) {
  const id = useId();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  if ((career.origin.rulesVersion !== 'market-contracts-1' && career.origin.rulesVersion !== 'manager-career-1' && career.origin.rulesVersion !== 'staff-injuries-1' && career.origin.rulesVersion !== 'global-competitions-1' && career.origin.rulesVersion !== 'ux-stadium-setpieces-1') || !career.market) return null;
  const state = marketState(career);
  const contract = state.contracts[playerId];
  if (!contract || state.retiredIds.includes(playerId)) return <p className="muted">Contrato indisponível.</p>;
  const player = marketPlayer(career, playerId);
  const authorized = career.humanManagers.some(manager => manager.id === actor.managerId && manager.clubId === actor.clubId);
  const owner = authorized && contract.ownerClubId === actor.clubId;
  const loan = state.loans[playerId];
  const satisfaction = state.satisfaction[playerId];
  const clubName = (clubId: string | null | undefined) => clubId == null ? 'Sem clube' : career.origin.clubs.find(club => club.id === clubId)?.name ?? clubId;
  const pending = state.pendingTransfers.some(deal => deal.playerId === playerId);
  const ownNegotiations = authorized ? marketNegotiations(career, actor).filter(n => n.playerId === playerId) : [];
  const renewing = ownNegotiations.some(n => n.buyerClubId === actor.clubId && n.stage !== 'signed' && n.stage !== 'rejected');
  const canRenew = owner && !contract.loanClubId && !pending && !renewing && !!satisfaction && renewalAllowed(satisfaction);
  const canOption = authorized && loan?.loanClubId === actor.clubId && loan.buyOptionFee !== undefined && career.currentDate <= loan.endDate && !pending;
  function action(callback: () => void, message: string) {
    if (locked || !authorized) return;
    setError(''); setNotice('');
    try { callback(); setNotice(message); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.'); }
  }
  return <aside className="market-player-sheet" aria-labelledby={`${id}-title`}>
    <details open>
      <summary id={`${id}-title`}>Contrato de {player.name}<PlayerStar level={career.living?.stars[playerId]?.level} /></summary>
      <dl className="club-facts">
        <div><dt>Clube proprietário</dt><dd>{clubName(contract.ownerClubId)}</dd></div>
        {loan && <>
          <div><dt>Clube tomador</dt><dd>{clubName(loan.loanClubId)}</dd></div>
          <div><dt>Fim do empréstimo</dt><dd>{loan.endDate}</dd></div>
          <div><dt>Parcela salarial do tomador</dt><dd>{loan.wageSharePct}%</dd></div>
          <div><dt>Papel no empréstimo</dt><dd>{contractRoleLabels[loan.promisedRole]}</dd></div>
          <div><dt>Opção de compra</dt><dd>{loan.buyOptionFee === undefined ? 'Sem opção' : contractMoney.format(loan.buyOptionFee)}</dd></div>
        </>}
        <div><dt>Salário mensal contratual</dt><dd>{contractMoney.format(contract.salaryMonthly)}</dd></div>
        <div><dt>Vigência</dt><dd>{contract.ownerClubId === null ? 'Sem vínculo' : `${contract.startSeason} até 31/12/${contract.endSeason}`}</dd></div>
        <div><dt>Papel no contrato</dt><dd>{contractRoleLabels[contract.promisedRole]}</dd></div>
        <div><dt>Satisfação</dt><dd>{satisfaction ? satisfactionLabels[satisfaction.stage] : 'Indisponível'}</dd></div>
        <div><dt>Luvas pagas</dt><dd>{contractMoney.format(contract.signingBonusPaid)}</dd></div>
        <div><dt>Multa rescisória</dt><dd>{contract.releaseClause === undefined ? 'Sem multa definida' : contractMoney.format(contract.releaseClause)}</dd></div>
        <div><dt>Venda futura</dt><dd>{contract.sellOnClause ? `${contract.sellOnClause.pct}% para ${clubName(contract.sellOnClause.beneficiaryClubId)}` : 'Sem participação'}</dd></div>
      </dl>
      {loan && <p className="table-help">O vínculo pertence a {clubName(loan.ownerClubId)}; {clubName(loan.loanClubId)} recebe o atleta por empréstimo.</p>}
      {owner && !contract.loanClubId && <>
        <fieldset disabled={locked || pending}>
          <legend>Disponibilidade de {player.name}</legend>
          <button type="button" aria-pressed={state.listings[playerId] === 'sale'} onClick={() => action(() => onListing(playerId, 'sale'), 'Atleta listado para venda.')}>Listar para venda</button>
          <button type="button" aria-pressed={state.listings[playerId] === 'loan'} onClick={() => action(() => onListing(playerId, 'loan'), 'Atleta listado para empréstimo.')}>Listar para empréstimo</button>
          <button type="button" disabled={!state.listings[playerId]} onClick={() => action(() => onListing(playerId, null), 'Atleta retirado da lista.')}>Retirar da lista</button>
        </fieldset>
        {canRenew ? <ContractTermsForm key={`${actor.managerId}:${actor.clubId}:${playerId}:renew:${contract.endSeason}:${contract.salaryMonthly}`}
          career={career} initialTerms={{ ...initialContractTerms(career, playerId), fee: 0 }} initialKind="renew" allowedKinds={['renew']}
          locked={locked} label={`Renovar contrato de ${player.name}`} submitLabel="Propor renovação"
          onSubmit={(kind, terms) => onOffer(playerId, kind, terms)} />
          : <p className="table-help">{pending ? 'Há um acordo de chegada pendente para este atleta.' : renewing ? 'Acompanhe a proposta já enviada em Negociações Pendentes.' : 'A insatisfação atual impede a renovação.'}</p>}
      </>}
      {canOption && <fieldset disabled={locked}>
        <legend>Opção contratual de {player.name}</legend>
        <p>Compra por {contractMoney.format(loan!.buyOptionFee!)}. A chegada respeita a janela de transferências e mantém os termos permanentes acordados.</p>
        {loan?.purchaseTerms && <dl className="club-facts">
          <div><dt>Salário mensal após compra</dt><dd>{contractMoney.format(loan.purchaseTerms.salaryMonthly)}</dd></div>
          <div><dt>Luvas após compra</dt><dd>{contractMoney.format(loan.purchaseTerms.signingBonus)}</dd></div>
          <div><dt>Duração após compra</dt><dd>{loan.purchaseTerms.seasons} temporada(s)</dd></div>
          <div><dt>Papel após compra</dt><dd>{contractRoleLabels[loan.purchaseTerms.promisedRole]}</dd></div>
          <div><dt>Multa após compra</dt><dd>{loan.purchaseTerms.releaseClause === undefined ? 'Não definida' : contractMoney.format(loan.purchaseTerms.releaseClause)}</dd></div>
          <div><dt>Venda futura após compra</dt><dd>{loan.purchaseTerms.sellOnPct ?? 0}%</dd></div>
        </dl>}
        <button type="button" onClick={() => action(() => onOption(playerId), 'Opção de compra exercida. Acompanhe a chegada no calendário.')}>Exercer opção de compra de {player.name}</button>
      </fieldset>}
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </details>
  </aside>;
}
