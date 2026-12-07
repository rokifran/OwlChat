import { useEffect, useState } from 'react';
import { usd, type Spent } from './shared';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

// Key kamus per periode — dipetakan eksplisit supaya tetap type-safe.
const PERIOD_KEY = { daily: 'usage.daily', weekly: 'usage.weekly', monthly: 'usage.monthly' } as const;

export function MyUsage() {
  const { t } = useLang();
  const [data, setData] = useState<Spent | null>(null);
  useEffect(() => {
    fetch('/api/usage')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d));
  }, []);
  if (!data) return <p className="usage-empty">{t('loading')}</p>;
  return (
    <div className="usage-table-wrap">
      <table className="usage-table">
        <thead>
          <tr>
            <th>{t('usage.period')}</th>
            <th>{t('usage.cost')}</th>
            <th>{t('usage.usage')}</th>
          </tr>
        </thead>
        <tbody>
          {(['daily', 'weekly', 'monthly'] as const).map((p) => {
            const limit = data.limits[p] ?? 0;
            const spent = data.spent[p] ?? 0;
            const pct = limit ? (spent / limit) * 100 : null;
            const period = t(PERIOD_KEY[p]);
            return (
              <tr key={p}>
                <td>{period}</td>
                <td>{usd(spent)}</td>
                <td>
                  {pct == null ? (
                    <span className="usage-ok">{t('up.noLimit')}</span>
                  ) : (
                    <span className="usage-meter-cell">
                      <span
                        className={`usage-meter${pct >= 100 ? ' over' : ''}`}
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(pct)}
                        aria-label={t('usage.meterAria', {
                          period,
                          spent: usd(spent),
                          limit: usd(limit),
                        })}
                      >
                        <span
                          className={`usage-meter-fill${pct >= 100 ? ' over' : pct >= 80 ? ' warn' : ''}`}
                          style={{ inlineSize: `${Math.min(pct, 100)}%` }}
                        />
                      </span>
                      <span>
                        {usd(spent)} / {usd(limit)} · {pct >= 100 ? t('usage.exhausted') : `${pct.toFixed(0)}%`}
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
