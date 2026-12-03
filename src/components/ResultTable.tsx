import type { DataTable } from '../content/types';

export function ResultTable({ table, label, compact }: { table: DataTable; label?: string; compact?: boolean }) {
  const name = label ?? table.name;
  return (
    <div className={`rt${compact ? ' rt--compact' : ''}`}>
      {name && <div className="rt-name">{name}</div>}
      <div className="rt-scroll">
        <table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((v, j) => (
                  <td key={j} className={typeof v === 'number' ? 'num' : v === null ? 'null' : ''}>
                    {v === null ? 'NULL' : String(v)}
                  </td>
                ))}
              </tr>
            ))}
            {table.rows.length === 0 && (
              <tr>
                <td colSpan={table.columns.length} className="null">
                  (no rows)
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
