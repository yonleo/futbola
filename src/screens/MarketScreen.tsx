import { useState } from 'react';
import type { Career, Club, Player, Position } from '../domain/types';
import { POSITIONS } from '../domain/types';
import { ClubName } from '../components/ClubName';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

type MarketPlayer = { player: Player; club: Club };
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

export default function MarketScreen({ career }: { career: Career }) {
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position | ''>('');
  const [clubId, setClubId] = useState('');
  const query = normalize(search.trim());
  const allPlayers: MarketPlayer[] = career.clubs.flatMap(club => club.players.map(player => ({ club, player })));
  const rows = allPlayers.filter(({ player, club }) => (!position || player.position === position)
    && (!clubId || club.id === clubId)
    && (!query || normalize(player.name).includes(query)));
  const clubs = [...career.clubs].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return <RetroPanel title="Mercado" className="market-screen">
    <p className="muted">Consulta aos jogadores da liga. Negociações ainda não implementadas.</p>
    <div className="market-filters">
      <div className="filter-field"><label htmlFor="market-search">Pesquisar jogador</label>
        <input id="market-search" type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" />
      </div>
      <div className="filter-field"><label htmlFor="market-position">Posição</label>
        <select id="market-position" value={position} onChange={event => setPosition(event.target.value as Position | '')}>
          <option value="">Todas as posições</option>
          {(Object.keys(POSITIONS) as Position[]).map(value => <option value={value} key={value}>{POSITIONS[value]}</option>)}
        </select>
      </div>
      <div className="filter-field"><label htmlFor="market-club">Clube</label>
        <select id="market-club" value={clubId} onChange={event => setClubId(event.target.value)}>
          <option value="">Todos os clubes</option>
          {clubs.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
        </select>
      </div>
    </div>
    <p className="filter-count" role="status">{rows.length} de {allPlayers.length} jogadores</p>
    <RetroTable<MarketPlayer>
      caption="Jogadores da liga. Força simulada gerada para teste; potencial informado pela fonte."
      className="market-table"
      rows={rows}
      rowKey={row => row.player.id}
      defaultSort={{ key: 'name', direction: 'asc' }}
      columns={[
        { key: 'name', label: 'Nome', value: row => row.player.name },
        { key: 'club', label: 'Clube', value: row => row.club.name, render: row => <ClubName club={row.club} /> },
        { key: 'position', label: 'Posição', value: row => POSITIONS[row.player.position] },
        { key: 'age', label: 'Idade', numeric: true, value: row => row.player.age },
        { key: 'overall', label: 'Força simulada', numeric: true, value: row => row.player.overall, render: row => <span title="Atributo gerado para a simulação deste MVP; não representa uma avaliação real.">{number.format(row.player.overall)}</span> },
        { key: 'potential', label: 'Potencial (fonte)', numeric: true, value: row => row.player.potential, render: row => <span title="Potencial informado no banco Brasfoot Next 2027; não é a força atual do jogador.">{number.format(row.player.potential)}</span> },
      ]}
    />
    {!rows.length && <p className="muted">Nenhum jogador encontrado. Altere a pesquisa ou os filtros.</p>}
    <p className="table-help">Força e atributos gerados para teste, não uma avaliação real. Potencial da fonte não equivale à força atual.</p>
  </RetroPanel>;
}
