// Entrega sem dependências de instalação; compartilha domínio/save com a aplicação React.
import data from './data/brazil-mvp.json';
import type { Career, Dataset } from './domain/types';
import { POSITIONS, MENTALITIES, SLOTS } from './domain/types';
import { advanceRound, autoLineup, clubStrength, createCareer, standings } from './domain/game';
import { decodeSave, encodeSave } from './domain/save';
const dataset = data as Dataset;
let career: Career | null = null, view = 'Elenco', dirty = false, message = '', error = '', selected = '', matchRound = 1;
const root = document.getElementById('root')!;
const escape = (v: unknown) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
function button(text: string, action: string, extra = '') { return `<button type="button" data-action="${action}" ${extra}>${text}</button>`; }
function render() {
  const c = career, club = c?.clubs.find(t => t.id === c.managedClubId), total = c ? Math.max(...c.fixtures.map(f => f.round)) : 38;
  const finished = !!c && c.round > total;
  root.innerHTML = `<header><strong>Brasfoot Local</strong><span>${c ? finished ? 'Temporada encerrada' : `Rodada ${c.round} de ${total}` : '2027'}</span><div class="actions">${c ? button('Salvar', 'save') : ''}${button('Carregar', 'load')}${c ? button('Nova carreira', 'new') : ''}</div></header>
  <main><div class="note">MVP · atributos gerados para teste${dirty ? ' · Progresso não exportado' : ''}</div><p role="status" class="status">${escape(message)}</p>${error ? `<p role="alert" class="error">${escape(error)}</p>` : ''}${!c ? picker() : `<h1>${escape(club!.name)}</h1>${finished ? `<section class="next"><strong>Campeão: ${escape(standings(c)[0].name)}</strong>${button('Exportar temporada', 'save')}</section>` : nextGame()}<nav>${['Elenco', 'Tabela', 'Jogos'].map(t => button(t, 'view', `data-view="${t}" aria-current="${view === t ? 'page' : 'false'}"`)).join('')}</nav>${view === 'Elenco' ? squad() : view === 'Tabela' ? table() : games()}`}
  <footer>Brasfoot Next 2027 · <a href="https://github.com/Brasfoot-Next/database" target="_blank" rel="noreferrer">Fonte dos dados</a> · CC BY-SA 4.0 · Marcas dos respectivos titulares</footer></main>`;
}
function picker() {
  return `<h1>Escolha seu clube</h1><p class="note">20 clubes por nível da fonte. Não representa a Série A real.</p><label for="search">Pesquisar clube</label><input id="search" type="search" placeholder="Nome do clube"><div class="clubs">${dataset.clubs.map(t => `<label class="club" data-name="${escape(t.name.toLocaleLowerCase('pt-BR'))}"><input type="radio" name="club" value="${escape(t.id)}" ${selected === t.id ? 'checked' : ''}><img alt="" width="26" height="26" src="${t.crest || ''}"><span>${escape(t.name)}</span><strong title="Força gerada para teste">${clubStrength(t)}</strong></label>`).join('')}</div>${button('Iniciar carreira', 'start', `class="primary" ${!selected ? 'disabled' : ''}`)}`;
}
function nextGame() {
  const f = career!.fixtures.find(f => f.round === career!.round && [f.homeId, f.awayId].includes(career!.managedClubId));
  return `<section class="next"><div>${f ? `<small>Próximo jogo</small><p>${escape(name(f.homeId))} <b>×</b> ${escape(name(f.awayId))}</p>` : `<p>Seu clube folga na rodada ${career!.round}.</p>`}</div>${button('Jogar rodada', 'play', 'class="primary"')}</section>`;
}
function name(id: string) { return career!.clubs.find(t => t.id === id)!.name; }
function squad() {
  const c = career!, club = c.clubs.find(t => t.id === c.managedClubId)!;
  const options = SLOTS.map((p, i) => `<label class="lineup"><span>${i + 1}. ${POSITIONS[p]}</span><select data-slot="${i}" aria-label="Titular ${i + 1}, ${POSITIONS[p]}">${[...club.players].filter(x => (x.position === 'GK') === (p === 'GK')).sort((a, b) => Number(b.position === p) - Number(a.position === p) || b.overall - a.overall).map(x => `<option value="${escape(x.id)}" ${c.lineup[i] === x.id ? 'selected' : ''} ${c.lineup.includes(x.id) && c.lineup[i] !== x.id ? 'disabled' : ''}>${escape(x.name)} · ${POSITIONS[x.position]} · ${x.overall}</option>`).join('')}</select></label>`).join('');
  return `<div class="columns"><section><h2>Escalação <small>4-3-3</small></h2>${options}${button('Autoescalar', 'auto')}<label class="tactic">Tática<select id="mentality">${Object.entries(MENTALITIES).map(([v, n]) => `<option value="${v}" ${v === c.mentality ? 'selected' : ''}>${n}</option>`).join('')}</select></label></section><section><h2>Elenco</h2><div class="scroll"><table><thead><tr><th>Nome</th><th>Posição</th><th>Idade</th><th title="Gerada para teste">Força</th><th title="Potencial da fonte, não força atual">Potencial</th></tr></thead><tbody>${[...club.players].sort((a, b) => SLOTS.indexOf(a.position) - SLOTS.indexOf(b.position) || b.overall - a.overall).map(p => `<tr><th>${escape(p.name)}${c.lineup.includes(p.id) ? '<span class="tag">T</span>' : ''}</th><td>${POSITIONS[p.position]}</td><td>${p.age}</td><td>${p.overall}</td><td>${p.potential}</td></tr>`).join('')}</tbody></table></div></section></div>`;
}
function table() {
  return `<h2>Tabela</h2><div class="scroll"><table><thead><tr>${['#', 'Clube', 'P', 'J', 'V', 'E', 'D', 'GP', 'GC', 'SG'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${standings(career!).map((t, i) => `<tr class="${t.clubId === career!.managedClubId ? 'own' : ''}"><td>${i + 1}</td><th>${escape(t.name)}</th>${[t.points, t.played, t.wins, t.draws, t.losses, t.goalsFor, t.goalsAgainst, t.goalsFor - t.goalsAgainst].map(n => `<td>${n}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function games() {
  const c = career!, rounds = [...new Set(c.fixtures.map(f => f.round))];
  return `<h2>Jogos</h2><label>Rodada <select id="round">${rounds.map(r => `<option ${r === matchRound ? 'selected' : ''}>${r}</option>`).join('')}</select></label><div class="scroll"><table><thead><tr><th>Mandante</th><th>Placar</th><th>Visitante</th></tr></thead><tbody>${c.fixtures.filter(f => f.round === matchRound).map(f => `<tr class="${[f.homeId, f.awayId].includes(c.managedClubId) ? 'own' : ''}"><th>${escape(name(f.homeId))}</th><td>${f.result ? `${f.result.homeGoals} × ${f.result.awayGoals}` : '×'}</td><th>${escape(name(f.awayId))}</th></tr>`).join('')}</tbody></table></div>`;
}
root.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]'); if (!el) return;
  try {
    error = ''; message = '';
    switch (el.dataset.action) {
      case 'start': career = createCareer(dataset, selected, crypto.getRandomValues(new Uint32Array(1))[0]); dirty = true; break;
      case 'play': {
        const r = career!.round; career = advanceRound(career!); dirty = true; matchRound = r;
        const f = career.fixtures.find(f => f.round === r && [f.homeId, f.awayId].includes(career!.managedClubId));
        message = f ? `${name(f.homeId)} ${f.result!.homeGoals} × ${f.result!.awayGoals} ${name(f.awayId)}` : `Rodada ${r} concluída. Seu clube folgou.`; view = 'Jogos'; break;
      }
      case 'auto': career = { ...career!, lineup: autoLineup(career!.clubs.find(t => t.id === career!.managedClubId)!) }; dirty = true; break;
      case 'view': view = el.dataset.view!; break;
      case 'new': if (confirm('Sair da carreira? Exporte seu progresso antes de sair.')) { career = null; selected = ''; dirty = false; view = 'Elenco'; } break;
      case 'save': {
        const url = URL.createObjectURL(new Blob([encodeSave(career!)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = `brasfoot-rodada-${career!.round - 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); dirty = false; message = 'Arquivo gerado. Confira o download.'; break;
      }
      case 'load': loadFile(); return;
    }
  } catch (reason) { error = reason instanceof Error ? reason.message : String(reason); }
  render();
});
root.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'search') { const q = el.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); root.querySelectorAll<HTMLElement>('.club').forEach(x => x.hidden = !x.dataset.name!.normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)); }
});
root.addEventListener('change', e => {
  const el = e.target as HTMLInputElement;
  if (el.name === 'club') { selected = el.value; root.querySelector<HTMLButtonElement>('[data-action="start"]')!.disabled = false; }
  else if (el.dataset.slot !== undefined) { career = { ...career!, lineup: career!.lineup.map((id, i) => i === Number(el.dataset.slot) ? el.value : id) }; dirty = true; render(); }
  else if (el.id === 'mentality') { career = { ...career!, mentality: el.value as Career['mentality'] }; dirty = true; render(); }
  else if (el.id === 'round') { matchRound = Number(el.value); render(); }
});
function loadFile() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json';
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('Limite: 8 MB.');
      const next = decodeSave(await file.text());
      if (career && !confirm('Substituir a carreira atual?')) return;
      career = next; dirty = false; matchRound = Math.max(1, next.round - 1); message = 'Carreira carregada.'; error = '';
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    render();
  }; input.click();
}
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
render();
