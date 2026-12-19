import { ATTRIBUTE_LABELS, ATTRIBUTE_NAMES, calculatePositionalOverall, getPlayerAttributes, playerOverall } from '../../domain/attributes';
import type { DetailedCareer } from '../../domain/detailedTypes';
import type { Player } from '../../domain/types';
import RetroTable from '../layout/RetroTable';

export default function IndividualAttributes({ player, detailed }: { player: Player; detailed: DetailedCareer }) {
  const state = detailed.attributeDevelopment?.players[player.id];
  if (detailed.simulationModel !== 'attributes-1' || !state) return null;
  const attributes = getPlayerAttributes(player);
  const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
  const signed = (value: number) => value > 0 ? `+${format.format(value)}` : format.format(value);
  return <section className="ux-individual-attributes" aria-label={`Atributos de ${player.name}`}>
    <p className="ux-attribute-summary">Overall derivado: <strong>{playerOverall(player)}</strong> · Última rodada {signed(state.overallDelta)}</p>
    <dl>{(['GOL', 'ZAG', 'LAT', 'VOL', 'MEI', 'PON', 'ATA'] as const).map(position => <div key={position}><dt>{position}</dt><dd>{calculatePositionalOverall(attributes, position)}</dd></div>)}</dl>
    <RetroTable caption={`18 atributos individuais de ${player.name} e variação da última rodada`} rows={[...ATTRIBUTE_NAMES]} rowKey={name => name} columns={[
      { key: 'attribute', label: 'Atributo', value: name => ATTRIBUTE_LABELS[name] },
      { key: 'value', label: 'Valor', numeric: true, value: name => attributes[name], render: name => format.format(attributes[name]) },
      { key: 'delta', label: 'Variação', numeric: true, value: name => state.lastDelta[name] ?? 0, render: name => signed(state.lastDelta[name] ?? 0) },
    ]} />
  </section>;
}
