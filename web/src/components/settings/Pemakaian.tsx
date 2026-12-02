import { useEffect, useState } from 'react';
import { PERIOD_LABEL, usd, type Spent } from './shared';
import '../usage.css';

export function MyUsage() {
  const [data, setData] = useState<Spent | null>(null);
  useEffect(() => {
    fetch('/api/usage')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d));
  }, []);
  if (!data) return <p className="usage-empty">Memuat…</p>;
  return (
    <table className="usage-table">
      <thead>
        <tr>
          <th>Periode</th>
          <th>Estimasi biaya</th>
          <th>Batas</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {(['daily', 'weekly', 'monthly'] as const).map((p) => {
          const limit = data.limits[p];
          const spent = data.spent[p] ?? 0;
          const pct = limit ? (spent / limit) * 100 : null;
          return (
            <tr key={p}>
              <td>{PERIOD_LABEL[p]}</td>
              <td>{usd(spent)}</td>
              <td>{limit ? usd(limit) : '—'}</td>
              <td>
                {pct == null ? (
                  <span className="usage-ok">tanpa batas</span>
                ) : pct >= 100 ? (
                  <span className="usage-over">habis ({pct.toFixed(0)}%)</span>
                ) : pct >= 80 ? (
                  <span className="usage-warn">{pct.toFixed(0)}%</span>
                ) : (
                  <span className="usage-ok">{pct.toFixed(0)}%</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
