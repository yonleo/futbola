import { useState } from 'react';
import type { RefObject } from 'react';
import { clubStrength } from '../domain/game';
import type { Club } from '../domain/types';
import { ClubName } from '../components/ClubName';
import RetroPanel from '../components/layout/RetroPanel';

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export default function ClubPickerScreen({ clubs, busy, onStart, headingRef }: {
  clubs: Club[]; busy: boolean; onStart: (id: string) => void; headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [search, setSearch] = useState('');
  const [selectedClubId, setSelectedClubId] = useState('');
  const filteredClubs = clubs.filter(club => normalize(club.name).includes(normalize(search.trim())));
  return <section className="club-picker" aria-labelledby="main-heading">
    <h1 id="main-heading" ref={headingRef} tabIndex={-1}>Escolha seu clube</h1>
    <RetroPanel title="Nova carreira">
      <p className="intro-note">{clubs.length} clubes nos pacotes carregados. A base padrão é uma liga de teste, não a Série A oficial.</p><p className="muted">Modo solo: calendário diário, atributos individuais, gestão e partidas detalhadas ao vivo.</p>
      <label htmlFor="club-search">Pesquisar clube</label>
      <input id="club-search" type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" disabled={busy} />
      <fieldset className="club-grid" disabled={busy}>
        <legend className="sr-only">Clube para a nova carreira</legend>
        {filteredClubs.map(club => <label className={`club-option${selectedClubId === club.id ? ' selected' : ''}`} key={club.id}>
          <input type="radio" name="club" value={club.id} checked={selectedClubId === club.id} onChange={() => setSelectedClubId(club.id)} />
          <ClubName club={club} />
          <span className="club-strength" title="Força gerada para a simulação de teste, não uma avaliação real do clube."><span>Força simulada</span><strong>{number.format(clubStrength(club))}</strong></span>
        </label>)}
      </fieldset>
      {!filteredClubs.length && <p role="status">Nenhum clube encontrado. Tente outro nome.</p>}
      <div className="start-actions">
        <button type="button" className="primary" disabled={!selectedClubId || busy} onClick={() => { if (!busy && selectedClubId) onStart(selectedClubId); }}>Iniciar carreira</button>
        <span className="muted">Salve em arquivo antes de sair.</span>
      </div>
    </RetroPanel>
  </section>;
}
