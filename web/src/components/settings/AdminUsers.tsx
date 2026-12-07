import { useEffect, useMemo, useState } from 'react';
import { Crown, Gauge, ListChecks, Shield, Trash2, X } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import { useLang } from '../../contexts/LanguageContext';
import { usd } from './shared';
import '../usage.css';

export function AdminUsers() {
  const { t } = useLang();
  const [users, setUsers] = useState<
    {
      id: number;
      username: string;
      isAdmin: boolean;
      isActive: boolean;
      spentTotalUsd: number;
      limits: Record<string, number>;
      allowedModels: string[] | null;
    }[]
  >([]);
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Dialog set batas — user yang sedang diedit + nilai 3 periode (string kosong = tanpa batas).
  const [limitUser, setLimitUser] = useState<{ id: number; username: string } | null>(null);
  const [dailyV, setDailyV] = useState('');
  const [weeklyV, setWeeklyV] = useState('');
  const [monthlyV, setMonthlyV] = useState('');
  // Dialog allowlist model — user yang sedang diedit + set id model tercentang.
  const [modelUser, setModelUser] = useState<{ id: number; username: string } | null>(null);
  const [modelList, setModelList] = useState<string[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Dialog konfirmasi hapus user (pengganti confirm() native).
  const [hapusTarget, setHapusTarget] = useState<{ id: number; username: string } | null>(null);
  // Pencarian model di dialog allowlist (case-insensitive).
  const [query, setQuery] = useState('');

  // Escape menutup dialog batas & allowlist model.
  useEffect(() => {
    if (!limitUser && !modelUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLimitUser(null);
        setModelUser(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [limitUser, modelUser]);

  // Bersihkan pencarian saat dialog ditutup.
  useEffect(() => {
    if (!modelUser) setQuery('');
  }, [modelUser]);

  // Model tercentang selalu paling atas, lalu sisanya sesuai urutan asli —
  // pola sama dengan favorit di ModelSelect.
  const filteredModels = useMemo(() => {
    if (!modelList) return null;
    const needle = query.trim().toLowerCase();
    const base = needle ? modelList.filter((m) => m.toLowerCase().includes(needle)) : modelList;
    return [...base.filter((m) => sel.has(m)), ...base.filter((m) => !sel.has(m))];
  }, [modelList, query, sel]);

  async function load() {
    const r = await fetch('/api/admin/users');
    if (r.ok) {
      const d = (await r.json()) as { users: typeof users };
      setUsers(d.users);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: pass }),
    });
    const d = (await r.json()) as { error?: string };
    if (!r.ok) setError(d.error ?? t('err.createUser'));
    else {
      setName('');
      setPass('');
      void load();
    }
  }

  async function toggle(user: { id: number; isActive: boolean }) {
    await fetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !user.isActive }),
    });
    void load();
  }

  function openLimit(user: { id: number; username: string; limits: Record<string, number> }) {
    setLimitUser(user);
    setDailyV(user.limits.daily ? String(user.limits.daily) : '');
    setWeeklyV(user.limits.weekly ? String(user.limits.weekly) : '');
    setMonthlyV(user.limits.monthly ? String(user.limits.monthly) : '');
  }

  async function saveLimit(e: React.FormEvent) {
    e.preventDefault();
    if (!limitUser) return;
    // Kosong = hapus batas periode itu (null). Angka <= 0 dianggap kosong.
    const num = (s: string) => {
      const v = Number(s.replace(',', '.'));
      return s.trim() !== '' && Number.isFinite(v) && v > 0 ? v : null;
    };
    await fetch(`/api/admin/users/${limitUser.id}/limits`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ daily: num(dailyV), weekly: num(weeklyV), monthly: num(monthlyV) }),
    });
    setLimitUser(null);
    void load();
  }

  async function openModels(user: { id: number; username: string; allowedModels: string[] | null }) {
    setModelUser(user);
    setSel(new Set(user.allowedModels ?? []));
    // Daftar model diambil dari /api/models (admin juga user, endpoint sama).
    if (!modelList) {
      const r = await fetch('/api/models');
      setModelList(r.ok ? ((await r.json()) as { models: string[] }).models : []);
    }
  }

  async function saveModels(e: React.FormEvent) {
    e.preventDefault();
    if (!modelUser) return;
    // Tanpa centang = hapus allowlist (null → semua model diizinkan).
    await fetch(`/api/admin/users/${modelUser.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowedModels: sel.size > 0 ? [...sel] : null }),
    });
    setModelUser(null);
    void load();
  }

  async function hapus(u: { id: number; username: string }) {
    const r = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    if (!r.ok) {
      const d = (await r.json()) as { error?: string };
      setError(d.error ?? t('err.deleteUser'));
      return;
    }
    setHapusTarget(null);
    setError(null);
    void load();
  }

  return (
    <div className="usage-page">
      <h2 className="usage-title">
        <Shield className="icon" size={18} aria-hidden="true" /> {t('admin.title')}
      </h2>
      <form className="usage-form" onSubmit={createUser}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="username" />
        <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="password" />
        <button disabled={!name || !pass}>{t('admin.createUser')}</button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('admin.thUser')}</th>
              <th>{t('admin.thTotal')}</th>
              <th>{t('admin.thLimits')}</th>
              <th>{t('admin.thModels')}</th>
              <th>{t('admin.thStatus')}</th>
              <th>{t('admin.thActions')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.username}
                  {u.isAdmin && <Crown className="icon" size={13} aria-hidden="true" style={{ marginLeft: 6, verticalAlign: '-2px' }} />}
                </td>
                <td>{usd(u.spentTotalUsd)}</td>
                <td className="usage-limits">
                  {u.limits.daily ? `$${u.limits.daily}` : '–'} / {u.limits.weekly ? `$${u.limits.weekly}` : '–'} /{' '}
                  {u.limits.monthly ? `$${u.limits.monthly}` : '–'}
                </td>
                <td>
                  {u.allowedModels ? `${u.allowedModels.length} model` : t('admin.all')}
                </td>
                <td>
                  <span className={u.isActive ? 'usage-ok' : 'usage-over'}>
                    {u.isActive ? t('active') : t('frozen')}
                  </span>
                </td>
                <td className="usage-actions">
                  {/* Semua ikon (opsi a): switch status, Gauge batas, ListChecks model. */}
                  {!u.isAdmin && (
                    <label className="usage-switch" title={u.isActive ? t('admin.freeze') : t('admin.activate')}>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={u.isActive}
                        aria-label={t('admin.switchAria', {
                          action: u.isActive ? t('admin.freeze') : t('admin.activate'),
                          name: u.username,
                        })}
                        onChange={() => void toggle(u)}
                      />
                    </label>
                  )}
                  <button
                    className="usage-icon-btn"
                    aria-label={t('admin.setLimitAria', { name: u.username })}
                    title={t('admin.setLimit')}
                    onClick={() => openLimit(u)}
                  >
                    <Gauge size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="usage-icon-btn"
                    aria-label={t('admin.setModelsAria', { name: u.username })}
                    title={t('admin.setModels')}
                    onClick={() => void openModels(u)}
                  >
                    <ListChecks size={14} aria-hidden="true" />
                  </button>
                  {!u.isAdmin && (
                    <button
                      className="usage-danger usage-icon-btn"
                      aria-label={t('admin.deleteAccAria', { name: u.username })}
                      title={t('delete')}
                      onClick={() => setHapusTarget(u)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limitUser && (
        <div
          className="usage-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLimitUser(null);
          }}
        >
          <form className="usage-dialog" onSubmit={saveLimit}>
            <header className="usage-dialog-head">
              <h4>{t('admin.limitTitle', { name: limitUser.username })}</h4>
              <button type="button" className="usage-dialog-close" aria-label={t('close')} onClick={() => setLimitUser(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </header>
            <div className="usage-dialog-grid">
              <label>
                {t('admin.daily')}
                <input
                  inputMode="decimal"
                  autoFocus
                  value={dailyV}
                  onChange={(e) => setDailyV(e.target.value)}
                  placeholder={t('admin.noLimitPh')}
                />
              </label>
              <label>
                {t('admin.weekly')}
                <input
                  inputMode="decimal"
                  value={weeklyV}
                  onChange={(e) => setWeeklyV(e.target.value)}
                  placeholder={t('admin.noLimitPh')}
                />
              </label>
              <label>
                {t('admin.monthly')}
                <input
                  inputMode="decimal"
                  value={monthlyV}
                  onChange={(e) => setMonthlyV(e.target.value)}
                  placeholder={t('admin.noLimitPh')}
                />
              </label>
            </div>
            <p className="usage-dialog-hint">
              {t('admin.limitHint')}
            </p>
            <div className="usage-dialog-actions">
              <button type="button" onClick={() => setLimitUser(null)}>
                {t('cancel')}
              </button>
              <button type="submit">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
      {modelUser && (
        <div
          className="usage-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModelUser(null);
          }}
        >
          <form className="usage-dialog" onSubmit={saveModels}>
            <header className="usage-dialog-head">
              <h4>{t('admin.modelsTitle', { name: modelUser.username })}</h4>
              <button type="button" className="usage-dialog-close" aria-label={t('close')} onClick={() => setModelUser(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </header>
            <input
              type="search"
              className="usage-model-search"
              placeholder={t('model.search')}
              aria-label={t('model.searchAria')}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="usage-model-list" role="group" aria-label={t('admin.modelListAria')}>
              {modelList === null && <p className="usage-model-empty">{t('admin.loadingModels')}</p>}
              {modelList?.length === 0 && (
                <p className="usage-model-empty">{t('admin.noModels')}</p>
              )}
              {filteredModels?.map((m) => (
                <label key={m} className={`usage-model-item${sel.has(m) ? ' usage-model-item-on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={sel.has(m)}
                    onChange={() =>
                      setSel((prev) => {
                        const next = new Set(prev);
                        if (next.has(m)) next.delete(m);
                        else next.add(m);
                        return next;
                      })
                    }
                  />
                  {m}
                </label>
              ))}
              {filteredModels !== null &&
                query.trim() !== '' &&
                filteredModels.length === 0 && (
                  <p className="usage-model-empty">
                    {t('admin.noMatchQuery', { query: query.trim() })}
                  </p>
                )}
            </div>
            <p className="usage-dialog-hint">
              {sel.size > 0 ? t('admin.selCount', { n: sel.size }) : ''}
              {t('admin.allowHint')}
            </p>
            <div className="usage-dialog-actions">
              <button type="button" onClick={() => setModelUser(null)}>
                {t('cancel')}
              </button>
              <button type="submit">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
      {hapusTarget && (
        <ConfirmDialog
          title={t('confirm.deleteUser', { name: hapusTarget.username })}
          description={t('confirm.deleteUserDesc')}
          onConfirm={() => void hapus(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}
