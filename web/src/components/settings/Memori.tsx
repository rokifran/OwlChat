import { useEffect, useState } from 'react';
import '../usage.css';

export function MemoriToggle() {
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
  if (enabled === null) return <p className="usage-empty">Memuat…</p>;
  return (
    <div className="usage-mcp">
      <ul>
        <li>
          <span className="usage-skill-name">
            Simpan &amp; recall memori
            <small>Biar asisten mengingat fakta tentangmu lintas percakapan.</small>
          </span>
          <label className="usage-switch">
            <input type="checkbox" role="switch" checked={enabled} onChange={() => void toggle()} />
            <span>{enabled ? 'aktif' : 'mati'}</span>
          </label>
        </li>
      </ul>
    </div>
  );
}
