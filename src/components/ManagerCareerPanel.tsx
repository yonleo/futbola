import type { CalendarCareer } from '../domain/calendarTypes';
import { managerCareerView, type ManagerPassage } from '../domain/managerCareer';
import { PLAY_STYLES, TACTICAL_MENTALITIES, type PlayStyle } from '../domain/tactics';
import RetroPanel from './layout/RetroPanel';

const dateLabel = (date: string) => date.split('-').reverse().join('/');
const money = (amount: number) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const exitLabels = { resigned: 'Pedido de demissão', dismissed: 'Demissão pela diretoria', expired: 'Fim de contrato', 'accepted-job': 'Novo emprego' };
const applicationLabels = { pending: 'Aguardando resposta', accepted: 'Selecionada para proposta', rejected: 'Recusada', closed: 'Encerrada' };
const offerLabels = { pending: 'Aguardando sua decisão', accepted: 'Aceita', rejected: 'Recusada', expired: 'Expirada', closed: 'Encerrada' };

interface Props {
  calendar: CalendarCareer;
  locked: boolean;
  onResign: () => void;
  onApply: (vacancyId: string) => void;
  onRespond: (offerId: string, accept: boolean) => void;
  onAcknowledge: (noticeId: string) => void;
}

export default function ManagerCareerPanel({ calendar, locked, onResign, onApply, onRespond, onAcknowledge }: Props) {
  const managerId = calendar.humanManagers[0]?.id;
  if (!calendar.professional || !managerId) return null;
  const view = managerCareerView(calendar, managerId);
  const { manager, profile, career, totals, currentPassage, vacancies, applications, offers, notices, ultimatum, specialties } = view;
  const clubName = (id: string) => calendar.origin.clubs.find(club => club.id === id)?.name ?? id;
  const competitionName = (id: string, year: number) => calendar.seasonState?.history.find(entry => entry.year === year)?.competitions.find(item => item.competitionId === id)?.name
    ?? calendar.origin.competitions.find(item => item.id === id)?.name ?? id;
  const pendingNotices = notices.filter(notice => !notice.acknowledged);
  const pendingOffers = offers.filter(offer => offer.status === 'pending');
  const previousOffers = offers.filter(offer => offer.status !== 'pending');
  const sampleStyles = Object.entries(totals.styleMinutes).filter((entry): entry is [PlayStyle, number] => typeof entry[1] === 'number' && entry[1] > 0).sort((a, b) => b[1] - a[1]);
  const financialAudit = (passage: ManagerPassage) => <section aria-label={`Auditoria financeira de ${clubName(passage.clubId)}`}>
    <h4>Auditoria financeira da passagem</h4>
    <dl className="club-facts">
      <div><dt>Caixa na chegada, sem crédito de desempenho</dt><dd>{money(passage.cashBaseline)}</dd></div>
      <div><dt>Movimento líquido durante a passagem</dt><dd>{money(passage.finances.net)}</dd></div>
      <div><dt>Receitas automáticas desconsideradas no mérito</dt><dd>{money(passage.finances.automaticIncome)}</dd></div>
      <div><dt>Movimentos de acordos herdados, sem novo mérito</dt><dd>{money(passage.finances.inheritedDeals)}</dd></div>
      <div><dt>Meses de folha observados</dt><dd>{passage.finances.months}</dd></div>
      <div><dt>Folha dentro do limite na avaliação</dt><dd>{passage.finances.withinWageLimit ? 'Sim' : 'Não'}</dd></div>
      <div><dt>Caixa não negativo na avaliação</dt><dd>{passage.finances.healthyCash ? 'Sim' : 'Não'}</dd></div>
      <div><dt>Índice financeiro provisório</dt><dd>{number(passage.finances.index)} / 100</dd></div>
    </dl>
    <p className="muted">A avaliação considera somente lançamentos durante o vínculo. Caixa inicial, receitas automáticas e termos herdados não são conquistas do novo treinador.</p>
  </section>;

  return <div id="manager-career-panel" tabIndex={-1} aria-label="Perfil e carreira do treinador" style={{ color: 'var(--text)' }}>
    <RetroPanel title="Carreira do treinador" aside={manager.clubId !== null ? <button type="button" onClick={onResign} disabled={locked}>Pedir demissão</button> : undefined}>
      <h3>{profile.name}</h3>
      <p>{manager.clubId !== null ? `Treinador de ${clubName(manager.clubId)}` : 'Sem clube · disponível para propostas de trabalho'}</p>
      <dl className="club-facts">
        <div><dt>Idade e nacionalidade</dt><dd>{profile.age} anos · {profile.nationality}</dd></div>
        <div><dt>Reputação do treinador</dt><dd>{number(profile.reputation)} / 100</dd></div>
        <div><dt>Conhecimento tático</dt><dd>{number(profile.tacticalSkill)} / 99</dd></div>
        <div><dt>Preferências táticas</dt><dd>{profile.preferredFormation} · {PLAY_STYLES[profile.preferredStyle]} · {TACTICAL_MENTALITIES[profile.preferredMentality]}</dd></div>
        <div><dt>{manager.clubId === null ? 'Último salário contratual' : 'Salário mensal do treinador'}</dt><dd>{money(profile.salaryMonthly)}</dd></div>
        {manager.clubId !== null && <div><dt>Contrato até a temporada</dt><dd>{profile.contractEndSeason}</dd></div>}
      </dl>
      <p aria-label="Resultados da carreira">{totals.matches} jogos · {totals.wins} vitórias · {totals.draws} empates · {totals.losses} derrotas. Gols: {totals.goalsFor} a favor e {totals.goalsAgainst} contra.</p>
      {ultimatum && <p role="status">Ultimato da diretoria: {ultimatum.matches} de 3 partidas do clube disputadas desde o aviso. Recupere a aprovação para manter o cargo.</p>}
      {manager.clubId === null && <p className="muted">Seu histórico continua nesta carreira. Consulte as vagas e avance o calendário para receber respostas; elenco, negociações de atletas e finanças de clubes exigem um novo vínculo.</p>}
      <details>
        <summary>Experiência e especialidades observadas</summary>
        <p>Especialidades reconhecidas: {[...specialties.styles.map(style => PLAY_STYLES[style]), ...(specialties.youthDevelopment ? ['Desenvolvimento de jovens'] : []), ...(specialties.financialManagement ? ['Gestão financeira'] : [])].join(', ') || 'ainda sem amostra suficiente'}.</p>
        {sampleStyles.length ? <ul>{sampleStyles.map(([style, minutes]) => <li key={style}>{PLAY_STYLES[style]}: {number(minutes)} minutos de jogo comandados.</li>)}</ul> : <p>Ainda não há partidas comandadas para avaliar experiência de estilo.</p>}
        <p>Uso de jovens até 21 anos: {number(totals.youngMinutes)} de {number(totals.minutes)} minutos de atletas{totals.minutes > 0 ? ` (${number(totals.youngMinutes / totals.minutes * 100)}%)` : ''}.</p>
        <p>Gestão financeira: {career.passages.filter(passage => passage.finances.months > 0).length} passagens com meses de folha observados. Consulte a auditoria de cada vínculo.</p>
        <p className="muted">Dados informativos da experiência real; preferências não concedem bônus automáticos nem garantem contratação.</p>
      </details>
      <details>
        <summary>Histórico de clubes ({career.passages.length})</summary>
        {career.passages.length ? [...career.passages].reverse().map(passage => <section key={passage.id} aria-label={`Passagem por ${clubName(passage.clubId)}`}>
          <h3>{clubName(passage.clubId)}</h3>
          <p>{dateLabel(passage.startDate)} a {passage.endDate ? dateLabel(passage.endDate) : 'atualmente'} · {passage.exitReason ? exitLabels[passage.exitReason] : 'Vínculo em andamento'}</p>
          <p>{passage.totals.matches} jogos · {passage.totals.wins} vitórias · {passage.totals.draws} empates · {passage.totals.losses} derrotas · {passage.titles.length} títulos.</p>
          {financialAudit(passage)}
        </section>) : <p>Nenhuma passagem registrada.</p>}
      </details>
      <details>
        <summary>Títulos da carreira ({career.titles.length})</summary>
        {career.titles.length ? <ul>{career.titles.map(title => <li key={title.id}>{title.year} · {competitionName(title.competitionId, title.year)} · {clubName(title.clubId)} · prestígio {number(title.prestige)}</li>)}</ul> : <p>Nenhum título conquistado.</p>}
      </details>
      {currentPassage && <details><summary>Auditoria financeira do vínculo atual</summary>{financialAudit(currentPassage)}</details>}
    </RetroPanel>
    <RetroPanel title="Avisos profissionais">
      {pendingNotices.length ? <ul>{pendingNotices.map(notice => <li key={notice.id}>
        <p><time dateTime={notice.date}>{dateLabel(notice.date)}</time>{notice.clubId ? ` · ${clubName(notice.clubId)}` : ''} · {notice.label}</p>
        <button type="button" disabled={locked} onClick={() => onAcknowledge(notice.id)}>Reconhecer aviso</button>
      </li>)}</ul> : <p className="muted">Nenhum aviso profissional aguardando reconhecimento.</p>}
      {notices.some(notice => notice.acknowledged) && <details><summary>Avisos reconhecidos</summary><ul>{notices.filter(notice => notice.acknowledged).slice().reverse().map(notice => <li key={notice.id}>{dateLabel(notice.date)} · {notice.label}</li>)}</ul></details>}
    </RetroPanel>
    <RetroPanel title="Propostas de trabalho">
      {pendingOffers.length ? <ul>{pendingOffers.map(offer => <li key={offer.id}>
        <h3>{clubName(offer.clubId)}</h3>
        <p>{offer.source === 'invitation' ? 'Convite do clube' : 'Proposta após candidatura'} · {money(offer.salaryMonthly)} por mês · contrato até {offer.contractEndSeason}.</p>
        <p>Resposta até <time dateTime={offer.expiresDate}>{dateLabel(offer.expiresDate)}</time>.</p>
        {manager.clubId !== null && <p className="muted">Peça demissão antes de aceitar outro clube.</p>}
        <div className="match-actions"><button type="button" className="primary" disabled={locked || manager.clubId !== null || offer.expiresDate < calendar.currentDate} onClick={() => onRespond(offer.id, true)}>Aceitar proposta</button><button type="button" disabled={locked || offer.expiresDate < calendar.currentDate} onClick={() => onRespond(offer.id, false)}>Recusar proposta</button></div>
      </li>)}</ul> : <p className="muted">Nenhuma proposta de trabalho pendente. Candidate-se a uma vaga ou acompanhe novos convites no calendário.</p>}
      {previousOffers.length > 0 && <details><summary>Propostas anteriores</summary><ul>{previousOffers.slice().reverse().map(offer => <li key={offer.id}>{clubName(offer.clubId)} · {dateLabel(offer.date)} · {offerLabels[offer.status]}</li>)}</ul></details>}
    </RetroPanel>
    <RetroPanel title="Vagas de treinador">
      {vacancies.length ? <ul>{vacancies.map(vacancy => {
        const application = applications.find(item => item.vacancyId === vacancy.id);
        const offer = pendingOffers.find(item => item.vacancyId === vacancy.id);
        return <li key={vacancy.id}>
          <h3>{clubName(vacancy.clubId)}</h3>
          <p>Aberta em {dateLabel(vacancy.openedDate)} · prazo {dateLabel(vacancy.expiresDate)} · treinador interino no comando.</p>
          {application && <p>Candidatura: {applicationLabels[application.status]}{application.status === 'pending' ? ` · resposta prevista para ${dateLabel(application.responseDate)}` : ''}.{application.reason ? ` ${application.reason}` : ''}</p>}
          {offer && <p>Proposta recebida. Aceite ou recuse em Propostas de trabalho.</p>}
          <button type="button" disabled={locked || !!application || !!offer || vacancy.expiresDate <= calendar.currentDate} onClick={() => onApply(vacancy.id)}>Candidatar-se</button>
        </li>;
      })}</ul> : <p className="muted">Nenhuma vaga aberta no momento. Avance o calendário para acompanhar mudanças nos clubes.</p>}
      {applications.length > 0 && <details><summary>Minhas candidaturas ({applications.length})</summary><ul>{applications.slice().reverse().map(application => {
        const vacancy = calendar.professional!.vacancies.find(item => item.id === application.vacancyId);
        return <li key={application.id}>{vacancy ? clubName(vacancy.clubId) : 'Vaga encerrada'} · {dateLabel(application.date)} · {applicationLabels[application.status]}{application.status === 'pending' ? ` · resposta prevista para ${dateLabel(application.responseDate)}` : ''}{application.reason ? ` · ${application.reason}` : ''}</li>;
      })}</ul></details>}
    </RetroPanel>
  </div>;
}
