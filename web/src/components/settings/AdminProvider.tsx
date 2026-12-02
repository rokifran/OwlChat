import { useEffect, useState } from 'react';
import type { ApiProvider } from './shared';
import '../usage.css';

export function ProviderAdmin() {
  const [providers, setProviders] = useState<ApiProvider[]>([]);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Status uji koneksi per provider id.
  const [test, setTest] = useState<Record<number, string>>({});

  async function load() {
    const r = await fetch('/api/admin/providers');
    if (r.ok) {
      const d = (await r.json()) as { providers: ApiProvider[] };
      setProviders(d.providers);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = await fetch('/api/admin/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, baseUrl, apiKey }),
    });
    const d = (await r.json()) as { error?: string };
    if (!r.ok) setError(d.error ?? 'Gagal menambahkan provider');
    else {
      setName('');
      setBaseUrl('');
      setApiKey('');
      void load();
    }
  }

  async function toggle(p: ApiProvider) {
    await fetch(`/api/admin/providers/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    void load();
  }

  async function hapus(p: ApiProvider) {
    if (!confirm(`Hapus provider "${p.name}"? Modelnya hilang dari daftar dan semua harga model provider ini ikut terhapus.`)) return;
    await fetch(`/api/admin/providers/${p.id}`, { method: 'DELETE' });
    void load();
  }

  async function edit(p: ApiProvider) {
    const baseUrl = prompt(`Endpoint ${p.name}:`, p.baseUrl);
    if (baseUrl === null) return;
    const apiKey = prompt(`API key ${p.name} (kosongkan = tidak mengubah):`, '');
    if (apiKey === null) return;
    await fetch(`/api/admin/providers/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl, apiKey }),
    });
    void load();
  }

  async function uji(p: ApiProvider) {
    setTest((t) => ({ ...t, [p.id]: 'menguji…' }));
    const r = await fetch(`/api/admin/providers/${p.id}/test`, { method: 'POST' });
    const d = (await r.json()) as { ok?: boolean; models?: number; error?: string };
    setTest((t) => ({
      ...t,
      [p.id]: d.ok ? `ok — ${d.models} model` : `gagal: ${d.error ?? 'tak diketahui'}`,
    }));
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Endpoint</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {providers.map((p) => (
            <tr key={p.id}>
              <td className="usage-mono">{p.name}/</td>
              <td className="usage-mono">
                {p.baseUrl} {p.hasKey ? '' : '(tanpa key)'}
              </td>
              <td>
                <span className={p.isActive ? 'usage-ok' : 'usage-over'}>
                  {p.isActive ? 'aktif' : 'nonaktif'}
                </span>
                {test[p.id] && <span className="usage-test">{test[p.id]}</span>}
              </td>
              <td className="usage-actions">
                <button onClick={() => void uji(p)}>Uji</button>
                <button onClick={() => void edit(p)}>Edit</button>
                <button onClick={() => void toggle(p)}>{p.isActive ? 'Matikan' : 'Aktifkan'}</button>
                <button className="usage-danger" onClick={() => void hapus(p)}>
                  Hapus
                </button>
              </td>
            </tr>
          ))}
          {providers.length === 0 && (
            <tr>
              <td colSpan={4} className="usage-empty">
                Belum ada provider tambahan — default dari env tetap dipakai.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <form className="usage-form" onSubmit={add}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="nama (mis. openai)"
        />
        <input
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="endpoint, mis. https://api.openai.com/v1"
        />
        <input
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="api key (opsional)"
          type="password"
        />
        <button disabled={!name || !baseUrl}>Tambah</button>
      </form>
      {error && <p className="usage-error">{error}</p>}
    </>
  );
}
