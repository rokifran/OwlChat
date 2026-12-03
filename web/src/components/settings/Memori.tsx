import { useEffect, useState } from 'react';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

export function MemoriToggle() {
  const { t } = useLang();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    fetch('/api/usage/memori')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEnabled((d as { enabled?: boolean } | null)?.enabled ?? true));
  }, []);
  async function toggle() {
    const r = await fetch('/api/usage/memori/toggle', { method: 'POST' });
    if (r.ok) {
      const d = (await r.json()) as { enabled: boolean };
      setEnabled(d.enabled);
    }
  }
  if (enabled === null) return <p className="usage-empty">{t('loading')}</p>;
  return (
    <div className="usage-mcp">
      <ul>
        <li>
          <span className="usage-skill-name">
            {t('mem.title')}
            <small>{t('mem.desc')}</small>
          </span>
          <label className="usage-switch">
            <input type="checkbox" role="switch" checked={enabled} onChange={() => void toggle()} />
            <span>{enabled ? t('on') : t('off')}</span>
          </label>
        </li>
      </ul>
    </div>
  );
}
