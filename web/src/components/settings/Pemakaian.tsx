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
          <th>Pemakaian</th>
        </tr>
      </thead>
      <tbody>
        {(['daily', 'weekly', 'monthly'] as const).map((p) => {
          const limit = data.limits[p] ?? 0;
          const spent = data.spent[p] ?? 0;
          const pct = limit ? (spent / limit) * 100 : null;
          return (
            <tr key={p}>
              <td>{PERIOD_LABEL[p]}</td>
              <td>{usd(spent)}</td>
              <td>
                {pct == null ? (
                  <span className="usage-ok">tanpa batas</span>
                ) : (
                  <span className="usage-meter-cell">
                    <span
                      className={`usage-meter${pct >= 100 ? ' over' : ''}`}
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                      aria-label={`${PERIOD_LABEL[p]}: ${usd(spent)} dari batas ${usd(limit)}`}
                    >
                      <span
                        className={`usage-meter-fill${pct >= 100 ? ' over' : pct >= 80 ? ' warn' : ''}`}
                        style={{ inlineSize: `${Math.min(pct, 100)}%` }}
                      />
                    </span>
                    <span>
                      {usd(spent)} / {usd(limit)} · {pct >= 100 ? 'habis' : `${pct.toFixed(0)}%`}
                    </span>
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
