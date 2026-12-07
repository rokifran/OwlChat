import { useEffect, useState } from 'react';
import { FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ApiProvider } from './shared';
import ConfirmDialog from '../ConfirmDialog';
import PasswordInput from '../PasswordInput';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

export function ProviderAdmin() {
  const { t } = useLang();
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
    if (!r.ok) setError(d.error ?? t('err.addProvider'));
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
    setTest((t2) => ({ ...t2, [p.id]: t('testing') }));
    const r = await fetch(`/api/admin/providers/${p.id}/test`, { method: 'POST' });
    const d = (await r.json()) as { ok?: boolean; models?: number; error?: string };
    setTest((t2) => ({
      ...t2,
      [p.id]: d.ok ? t('prov.testOk', { n: d.models ?? 0 }) : t('testFail', { err: d.error ?? t('prov.testFailUnknown') }),
    }));
  }

  return (
    <>
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('prov.thName')}</th>
              <th>{t('prov.thEndpoint')}</th>
              <th>{t('prov.thStatus')}</th>
              <th>{t('prov.thActions')}</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id}>
                <td className="usage-mono">{p.name}/</td>
                <td className="usage-mono">
                  {p.baseUrl} {p.hasKey ? '' : t('prov.noKey')}
                </td>
                <td>
                  <span className={p.isActive ? 'usage-ok' : 'usage-over'}>
                    {p.isActive ? t('active') : t('inactive')}
                  </span>
                  {test[p.id] && <span className="usage-test">{test[p.id]}</span>}
                </td>
                <td className="usage-actions">
                  {/* Uji = FlaskConical; Aktifkan/Matikan = switch (duplikat kolom Status). */}
                  <button className="usage-icon-btn" aria-label={t('prov.testAria', { name: p.name })} title={t('test')} onClick={() => void uji(p)}>
                    <FlaskConical size={14} aria-hidden="true" />
                  </button>
                  <button className="usage-icon-btn" aria-label={t('prov.editAria', { name: p.name })} title={t('edit')} onClick={() => edit(p)}>
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <label className="usage-switch" title={p.isActive ? t('prov.off') : t('prov.on')}>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={p.isActive}
                      aria-label={t('admin.switchAria', {
                        action: p.isActive ? t('prov.off') : t('prov.on'),
                        name: p.name,
                      })}
                      onChange={() => void toggle(p)}
                    />
                  </label>
                  <button
                    className="usage-danger usage-icon-btn"
                    aria-label={t('prov.deleteAria', { name: p.name })}
                    title={t('delete')}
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
                  {t('prov.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <form className="usage-form" onSubmit={add}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('prov.phName')}
        />
        <input
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder={t('prov.phEndpoint')}
        />
        <PasswordInput
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={t('prov.phKey')}
        />
        <button
          disabled={!name || !baseUrl}
          className="usage-icon-btn"
          aria-label={t('prov.addAria')}
          title={t('prov.add')}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      {hapusTarget && (
        <ConfirmDialog
          title={t('confirm.deleteProvider', { name: hapusTarget.name })}
          description={t('confirm.deleteProviderDesc')}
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
              <h4 id="edit-provider-title">{t('prov.editTitle', { name: editTarget.name })}</h4>
            </header>
            <div className="usage-dialog-grid">
              <label>
                {t('prov.thEndpoint')}
                <input value={editUrl} onChange={(e) => setEditUrl(e.target.value)} />
              </label>
              <label>
                {t('prov.newKey')}
                <PasswordInput
                  value={editKey}
                  onChange={(e) => setEditKey(e.target.value)}
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="usage-dialog-actions">
              <button type="button" className="confirm-cancel" onClick={() => setEditTarget(null)}>
                {t('cancel')}
              </button>
              <button type="submit">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
