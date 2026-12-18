import { useState } from 'react';
import type { RefObject } from 'react';
import { clubStrength } from '../domain/game';
import type { Club, Competition } from '../domain/types';
import type { PackageManifest } from '../domain/dataset';
import { ClubName } from '../components/ClubName';
import RetroPanel from '../components/layout/RetroPanel';

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export default function ClubPickerScreen({ clubs, competitions = [], busy, onStart, headingRef, catalog, loading = false, dataError = '', loadedIds = [], onSelectPackages, onRetry }: {
  clubs: Club[]; competitions?: Competition[]; busy: boolean; onStart: (id: string) => void; headingRef: RefObject<HTMLHeadingElement | null>;
  catalog?: PackageManifest | null; loading?: boolean; dataError?: string; loadedIds?: string[];
  onSelectPackages?: (ids: string[]) => void; onRetry?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedClubId, setSelectedClubId] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [country, setCountry] = useState('');
  const [division, setDivision] = useState('');
  const entries = catalog?.packages ?? [];
  const ids = picked ?? (loadedIds.length ? loadedIds : entries.filter(e => e.country === 'BRA' || e.id === 'bra').map(e => e.id));
  const chosen = entries.filter(e => ids.includes(e.id));
  const pending = ids.length !== loadedIds.length || ids.some(id => !loadedIds.includes(id));
  const countries = [...new Set(clubs.map(c => c.country))].sort();
  const divisions = competitions.filter(c => (!country || c.country === country || c.clubIds.some(id => clubs.find(club => club.id === id)?.country === country)) && (c.format ?? 'league') === 'league');
  const filteredClubs = clubs.filter(club => normalize(club.name).includes(normalize(search.trim())) && (!country || club.country === country) && (!division || competitions.find(c => c.id === division)?.clubIds.includes(club.id)));
  const preset = (kind: 'bra' | 'south' | 'big5' | 'all') => setPicked(entries.filter(e => kind === 'all' || (kind === 'bra' ? e.country === 'BRA' || e.id === 'bra' : e.region === 'CONMEBOL' || (kind === 'big5' && ['ENG', 'ESP', 'ITA', 'GER', 'FRA'].includes(e.country ?? e.namespace.toUpperCase())))).map(e => e.id));
  return <section className="club-picker" aria-labelledby="main-heading">
    <h1 id="main-heading" ref={headingRef} tabIndex={-1}>Escolha seu clube</h1>
    {entries.length > 1 && <RetroPanel title="Ligas / Países Ativos">
      <p className="muted">Carregue somente as ligas que participarão da carreira. Seu save continua independente dos pacotes instalados.</p>
      <div className="package-presets" role="group" aria-label="Seleções rápidas de ligas">
        {entries.some(e => e.country === 'BRA' || e.id === 'bra') && <button type="button" disabled={busy || loading} onClick={() => preset('bra')}>Só Brasil</button>}
        {entries.some(e => e.region === 'CONMEBOL') && <button type="button" disabled={busy || loading} onClick={() => preset('south')}>América do Sul</button>}
        {entries.some(e => ['ENG', 'ESP', 'ITA', 'GER', 'FRA'].includes(e.country ?? e.namespace.toUpperCase())) && <button type="button" disabled={busy || loading} onClick={() => preset('big5')}>América do Sul + Big 5 Europa</button>}
        <button type="button" disabled={busy || loading} onClick={() => preset('all')}>Mundo Completo</button>
      </div>
      <fieldset className="package-options" disabled={busy || loading}><legend>Países disponíveis</legend>
        {entries.map(entry => <label key={entry.id}><input type="checkbox" checked={ids.includes(entry.id)} onChange={event => setPicked(event.target.checked ? [...ids, entry.id] : ids.filter(id => id !== entry.id))} />
          <span>{entry.name}<small>{entry.region ?? entry.country ?? entry.namespace}{entry.clubCount !== undefined ? ` · ${entry.clubCount} clubes` : ''}</small></span></label>)}
      </fieldset>
      <p className="muted" aria-live="polite">{chosen.length} países selecionados{chosen.every(e => e.clubCount !== undefined) ? ` · ${chosen.reduce((n, e) => n + (e.clubCount ?? 0), 0).toLocaleString('pt-BR')} clubes` : ''}{chosen.every(e => e.playerCount !== undefined) ? ` · ${chosen.reduce((n, e) => n + (e.playerCount ?? 0), 0).toLocaleString('pt-BR')} jogadores` : ''}</p>
      <button type="button" className="primary" disabled={busy || loading || !ids.length} onClick={() => { setSelectedClubId(''); setCountry(''); setDivision(''); onSelectPackages?.(ids); }}>Carregar seleção</button>
      {pending && clubs.length > 0 && <p className="muted">A seleção foi alterada. Carregue-a antes de iniciar uma nova carreira.</p>}
    </RetroPanel>}
    {loading && <p role="status">Carregando e validando os bancos de dados…</p>}
    {dataError && <section aria-label="Banco de dados indisponível"><p role="alert">{dataError}</p><p>Confira o índice dados/manifest.json e os pacotes JSON da pasta public/dados. Nenhuma carreira foi alterada.</p><button type="button" disabled={loading} onClick={onRetry}>Tentar novamente</button></section>}
    {clubs.length > 0 && <RetroPanel title="Nova carreira">
      <p className="intro-note">{clubs.length} clubes nos pacotes carregados. A seleção de divisões pode seguir nível da fonte, não composição oficial.</p><p className="muted">Modo solo: calendário diário, atributos individuais, gestão e partidas detalhadas ao vivo.</p>
      <div className="package-club-filters">
        {entries.length > 1 && <><label>País<select value={country} disabled={busy || loading} onChange={e => { setCountry(e.target.value); setDivision(''); }}><option value="">Todos os países</option>{countries.map(code => <option key={code} value={code}>{entries.find(e => e.country === code)?.name ?? code}</option>)}</select></label>
          <label>Divisão<select value={division} disabled={busy || loading} onChange={e => setDivision(e.target.value)}><option value="">Todas as divisões</option>{divisions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></>}
        <label htmlFor="club-search">Pesquisar clube</label><input id="club-search" type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" disabled={busy || loading} />
      </div>
      <fieldset className="club-grid" disabled={busy || loading}>
        <legend className="sr-only">Clube para a nova carreira</legend>
        {filteredClubs.map(club => <label className={`club-option${selectedClubId === club.id ? ' selected' : ''}`} key={club.id}>
          <input type="radio" name="club" value={club.id} checked={selectedClubId === club.id} onChange={() => setSelectedClubId(club.id)} /><ClubName club={club} />
          <span className="club-strength" title="Força gerada para a simulação de teste, não uma avaliação real do clube."><span>Força simulada</span><strong>{number.format(clubStrength(club))}</strong></span>
        </label>)}
      </fieldset>
      {!filteredClubs.length && <p role="status">Nenhum clube encontrado. Tente outro nome.</p>}
      <div className="start-actions"><button type="button" className="primary" disabled={!clubs.some(c => c.id === selectedClubId) || busy || loading || !!dataError || (entries.length > 1 && pending)} onClick={() => { if (!busy && selectedClubId) onStart(selectedClubId); }}>Iniciar carreira</button><span className="muted">Salve em arquivo antes de sair.</span></div>
    </RetroPanel>}
  </section>;
}
