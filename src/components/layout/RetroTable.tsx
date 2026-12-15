import { useMemo, useState, type ReactNode } from 'react';
export interface RetroColumn<T> { key: string; label: string; numeric?: boolean; value: (row: T) => string | number; render?: (row: T) => ReactNode }
export default function RetroTable<T>({ caption, columns, rows, rowKey, rowClass, className = '', defaultSort }: {
  caption: string; columns: RetroColumn<T>[]; rows: T[]; rowKey: (row: T) => string; rowClass?: (row: T) => string; className?: string;
  defaultSort?: { key: string; direction: 'asc' | 'desc' };
}) {
  const [sort, setSort] = useState(defaultSort);
  const sorted = useMemo(() => {
    const column = columns.find(item => item.key === sort?.key);
    if (!column || !sort) return rows;
    return rows.map((row, index) => ({ row, index })).sort((a, b) => {
      const x = column.value(a.row), y = column.value(b.row);
      const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
      return (sort.direction === 'asc' ? order : -order) || a.index - b.index;
    }).map(item => item.row);
  }, [columns, rows, sort]);
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}>
    <table className={`retro-table ${className}`}><caption className="sr-only">{caption}</caption>
      <thead><tr>{columns.map(column => <th scope="col" key={column.key} className={column.numeric ? 'numeric' : undefined} aria-sort={sort?.key === column.key ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
        <button type="button" className="sort-button" onClick={() => setSort(current => ({ key: column.key, direction: current?.key === column.key && current.direction === 'asc' ? 'desc' : 'asc' }))}>
          {column.label}<span className="sort-mark" aria-hidden="true">{sort?.key === column.key ? sort.direction === 'asc' ? '▴' : '▾' : '↕'}</span>
        </button>
      </th>)}</tr></thead>
      <tbody>{sorted.map(row => <tr key={rowKey(row)} className={rowClass?.(row)}>{columns.map(column => <td key={column.key} className={column.numeric ? 'numeric' : undefined}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr>)}</tbody>
    </table>
    {!rows.length && <p className="empty-message">Nenhum registro encontrado.</p>}
  </div>;
}
