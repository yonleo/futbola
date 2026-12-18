import { useState } from 'react';
import type { CalendarCareer } from '../domain/calendarTypes';
import { STAFF_ATTRIBUTES, STAFF_ROLES, staffFor, staffOffer, staffWages, type StaffMember, type StaffRole, type StaffTerms } from '../domain/staff';
import RetroPanel from '../components/layout/RetroPanel';

interface Props {
  calendar: CalendarCareer;
  locked: boolean;
  onHire: (staffId: string, terms: StaffTerms) => void;
  onRenew: (staffId: string, terms: StaffTerms) => void;
  onDismiss: (staffId: string) => void;
}

const roles: Record<StaffRole, string> = {
  assistant_manager: 'Auxiliar técnico', head_of_youth_scouting: 'Chefe de observação da base',
  head_doctor: 'Médico-chefe', fitness_coach: 'Preparador físico',
};
const attributes: Record<string, string> = {
  leituraTatica: 'Leitura tática', gestaoElenco: 'Gestão do elenco', treinoTatico: 'Treino tático',
  avaliacaoPotencial: 'Avaliação de potencial', avaliacaoAtual: 'Avaliação atual', redeRecrutamento: 'Rede de recrutamento',
  prevencao: 'Prevenção', recuperacao: 'Recuperação', diagnostico: 'Diagnóstico',
  condicionamento: 'Condicionamento', recuperacaoFisica: 'Recuperação física', controleCarga: 'Controle de carga',
};
const money = (amount: number) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const actions = { hire: 'Contratar', renew: 'Renovar', dismiss: 'Dispensar' };
type Pending = { calendar: CalendarCareer; staffId: string; action: keyof typeof actions; terms: StaffTerms };

function Terms({ terms, offer = false }: { terms: StaffTerms; offer?: boolean }) {
  return <dl className="club-facts staff-terms">
    <div><dt>Salário mensal</dt><dd>{money(terms.salaryMonthly)}</dd></div>
    <div><dt>Contrato até a temporada</dt><dd>{terms.contractEndSeason}</dd></div>
    <div><dt>Multa rescisória</dt><dd>{money(terms.terminationFee)}</dd></div>
    {offer && <div><dt>Luvas pagas na assinatura</dt><dd>{money(terms.signingBonus)}</dd></div>}
  </dl>;
}

function Member({ member }: { member: StaffMember }) {
  return <>
    <h3>{member.name}</h3>
    <p className="muted">{member.age} anos · {member.nationality}</p>
    <div className="staff-attributes">
      {STAFF_ATTRIBUTES[member.role].map(key => <label className="staff-attribute" key={key}>
        <span>{attributes[key] ?? key}</span><strong>{member.attributes[key]} / 99</strong>
        <progress max={99} value={member.attributes[key]} aria-label={`${attributes[key] ?? key} de ${member.name}`} />
      </label>)}
    </div>
  </>;
}

export default function StaffScreen({ calendar, locked, onHire, onRenew, onDismiss }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const manager = calendar.humanManagers[0];
  if (!calendar.staff) return <RetroPanel title="Comissão técnica"><p className="muted">Esta carreira não utiliza gestão de comissão técnica.</p></RetroPanel>;
  if (!manager || manager.clubId === null) return <RetroPanel title="Comissão técnica"><p className="muted">Assuma um clube para consultar e gerir sua comissão técnica.</p></RetroPanel>;
  const clubId = manager.clubId;
  const actor = { managerId: manager.id, clubId };
  const confirmation = pending?.calendar === calendar && !locked ? pending : null;
  const selectedMember = confirmation ? calendar.staff.members[confirmation.staffId] : undefined;
  const begin = (member: StaffMember, action: Pending['action']) => {
    if (locked) return;
    const terms = action === 'dismiss'
      ? { salaryMonthly: member.salaryMonthly, contractEndSeason: member.contractEndSeason, terminationFee: member.terminationFee, signingBonus: 0 }
      : staffOffer(calendar, actor, member.id);
    setPending({ calendar, staffId: member.id, action, terms });
  };
  const confirm = () => {
    if (!confirmation || locked) return;
    setPending(null);
    if (confirmation.action === 'hire') onHire(confirmation.staffId, confirmation.terms);
    else if (confirmation.action === 'renew') onRenew(confirmation.staffId, confirmation.terms);
    else onDismiss(confirmation.staffId);
  };

  return <div className="staff-screen">
    <RetroPanel title="Comissão técnica" aside={<span className="muted">Folha mensal: {money(staffWages(calendar, clubId))}</span>}>
      <p className="muted">Quatro funções, três atributos por profissional. As ofertas são calculadas para seu clube; a contratação exige uma vaga no cargo.</p>
      {locked && <p role="status">Gestão bloqueada durante o avanço do calendário e partidas ao vivo, inclusive em pausa.</p>}
      {confirmation && selectedMember && <section className="staff-confirmation" role="region" aria-label="Confirmar alteração na comissão" aria-live="polite">
        <h3>{actions[confirmation.action]} {selectedMember.name}?</h3>
        <p>{roles[selectedMember.role]}</p>
        <Terms terms={confirmation.terms} offer={confirmation.action !== 'dismiss'} />
        {confirmation.action === 'dismiss'
          ? <p>A dispensa deixa o cargo vago e debita agora {money(confirmation.terms.terminationFee)} de multa rescisória.</p>
          : <p>A assinatura debita agora {money(confirmation.terms.signingBonus)} em luvas e compromete a folha mensal com o salário acima.</p>}
        <div className="match-actions">
          <button type="button" className="primary" disabled={locked} onClick={confirm}>Confirmar {confirmation.action === 'hire' ? 'contratação' : confirmation.action === 'renew' ? 'renovação' : 'dispensa'}</button>
          <button type="button" disabled={locked} onClick={() => setPending(null)}>Cancelar</button>
        </div>
      </section>}
    </RetroPanel>
    <div className="staff-role-grid">
      {STAFF_ROLES.map(role => {
        const member = staffFor(calendar, clubId, role);
        const candidates = calendar.staff!.pool.map(id => calendar.staff!.members[id]).filter((candidate): candidate is StaffMember => !!candidate && candidate.role === role && candidate.clubId === null);
        return <RetroPanel key={role} title={roles[role]}>
          {member ? <>
            <Member member={member} />
            <Terms terms={{ salaryMonthly: member.salaryMonthly, contractEndSeason: member.contractEndSeason, terminationFee: member.terminationFee, signingBonus: 0 }} />
            <div className="match-actions">
              <button type="button" disabled={locked || staffOffer(calendar, actor, member.id).contractEndSeason <= member.contractEndSeason} onClick={() => begin(member, 'renew')}>Renovar contrato</button>
              <button type="button" disabled={locked} onClick={() => begin(member, 'dismiss')}>Dispensar profissional</button>
            </div>
          </> : <p role="status" className="staff-vacancy">Cargo vago. Escolha um profissional disponível abaixo.</p>}
          <details className="staff-candidates" open={!member}>
            <summary>Profissionais disponíveis ({candidates.length})</summary>
            {member && <p className="muted">Dispense o ocupante antes de contratar um substituto. A multa será cobrada.</p>}
            {candidates.length ? candidates.map(candidate => <section key={candidate.id} className="staff-candidate" aria-label={`Oferta para ${candidate.name}`}>
              <Member member={candidate} />
              <Terms terms={staffOffer(calendar, actor, candidate.id)} offer />
              <button type="button" disabled={locked || !!member} onClick={() => begin(candidate, 'hire')}>Contratar {candidate.name}</button>
            </section>) : <p className="muted">Nenhum profissional disponível para este cargo.</p>}
          </details>
        </RetroPanel>;
      })}
    </div>
  </div>;
}
