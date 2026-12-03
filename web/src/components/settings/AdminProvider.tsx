import { useEffect, useState } from 'react';
import { FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ApiProvider } from './shared';
import ConfirmDialog from '../ConfirmDialog';
import PasswordInput from '../PasswordInput';
import '../usage.css';

export function ProviderAdmin() {
  const [providers, setProviders] = useState<ApiProvider[]>([]);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Status uji koneksi per provider id.
  const [test, setTest] = useState<Record<number, string>>({});
  // Dialog konfirmasi hapus + dialog edit (pengganti confirm()/prompt() native).
  const [hapusTarget, setHapusTarget] = useState<ApiProvider | null>(null);
  const [editTarget, setEditTarget] = useState<ApiProvider | null>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editKey, setEditKey] = useState('');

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
    await fetch(`/api/admin/providers/${p.id}`, { method: 'DELETE' });
    setHapusTarget(null);
    void load();
  }

  function edit(p: ApiProvider) {
    setEditTarget(p);
    setEditUrl(p.baseUrl);
    setEditKey('');
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    await fetch(`/api/admin/providers/${editTarget.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: editUrl, apiKey: editKey }),
    });
    setEditTarget(null);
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
                {/* Uji = FlaskConical; Aktifkan/Matikan = switch (duplikat kolom Status). */}
                <button className="usage-icon-btn" aria-label={`Uji koneksi ${p.name}`} title="Uji" onClick={() => void uji(p)}>
                  <FlaskConical size={14} aria-hidden="true" />
                </button>
                <button className="usage-icon-btn" aria-label={`Edit ${p.name}`} title="Edit" onClick={() => edit(p)}>
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <label className="usage-switch" title={p.isActive ? 'Matikan' : 'Aktifkan'}>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={p.isActive}
                    aria-label={`${p.isActive ? 'Matikan' : 'Aktifkan'} ${p.name}`}
                    onChange={() => void toggle(p)}
                  />
                </label>
                <button
                  className="usage-danger usage-icon-btn"
                  aria-label={`Hapus ${p.name}`}
                  title="Hapus"
                  onClick={() => setHapusTarget(p)}
                >
                  <Trash2 size={14} aria-hidden="true" />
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
        <PasswordInput
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="api key (opsional)"
        />
        <button
          disabled={!name || !baseUrl}
          className="usage-icon-btn"
          aria-label="Tambah provider"
          title="Tambah"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      {hapusTarget && (
        <ConfirmDialog
          title={`Hapus provider "${hapusTarget.name}"?`}
          description="Modelnya hilang dari daftar dan semua harga model provider ini ikut terhapus."
          onConfirm={() => void hapus(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
      {editTarget && (
        <div
          className="usage-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditTarget(null);
          }}
        >
          <form className="usage-dialog" onSubmit={saveEdit} aria-labelledby="edit-provider-title">
            <header className="usage-dialog-head">
              <h4 id="edit-provider-title">Edit {editTarget.name}</h4>
            </header>
            <div className="usage-dialog-grid">
              <label>
                Endpoint
                <input value={editUrl} onChange={(e) => setEditUrl(e.target.value)} />
              </label>
              <label>
                API key baru (kosongkan = tidak mengubah)
                <PasswordInput
                  value={editKey}
                  onChange={(e) => setEditKey(e.target.value)}
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="usage-dialog-actions">
              <button type="button" className="confirm-cancel" onClick={() => setEditTarget(null)}>
                Batal
              </button>
              <button type="submit">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
