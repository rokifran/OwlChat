import { useEffect, useMemo, useState } from 'react';
import { Shield, Crown, TriangleAlert } from 'lucide-react';
import './usage.css';

export interface Spent {
  spent: Record<string, number>;
  limits: Record<string, number>;
  byModel?: { model: string; prompt_tokens: number; completion_tokens: number; cost_usd: number }[];
}

const PERIOD_LABEL: Record<string, string> = {
  daily: 'Hari ini',
  weekly: 'Minggu ini',
  monthly: 'Bulan ini',
};

const usd = (v: number) => `$${v.toFixed(4)}`;

const lalu = (ms: number) => {
  if (!ms) return '—';
  const m = Math.floor((Date.now() - ms) / 60_000);
  return m < 1 ? 'baru saja' : `${m} mnt lalu`;
};

export function UsageView() {
  return (
    <div className="usage-page">
      <h2 className="usage-title">Pemakaianku</h2>
      <MyUsage />
      <h3 className="usage-subtitle">Memori jangka panjang</h3>
      <MemoriToggle />
      <h3 className="usage-subtitle">Ganti password</h3>
      <PasswordForm />
      <h3 className="usage-subtitle">Alat tambahan (MCP)</h3>
      <UserMcpToggles />
      <h3 className="usage-subtitle">Skill</h3>
      <UserSkillToggles />
    </div>
  );
}

function PasswordForm() {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passwordLama: lama, passwordBaru: baru }),
    });
    const d = (await r.json()) as { ok?: boolean; error?: string };
    setMsg(d.ok ? 'Password diganti.' : (d.error ?? 'Gagal'));
    if (d.ok) {
      setLama('');
      setBaru('');
    }
  }

  return (
    <form className="usage-form" onSubmit={submit}>
      <input
        type="password"
        value={lama}
        onChange={(e) => setLama(e.target.value)}
        placeholder="password lama"
        autoComplete="current-password"
      />
      <input
        type="password"
        value={baru}
        onChange={(e) => setBaru(e.target.value)}
        placeholder="password baru (min 6)"
        autoComplete="new-password"
      />
      <button disabled={!lama || baru.length < 6}>Ganti</button>
      {msg && <span className="usage-empty">{msg}</span>}
    </form>
  );
}

function UserMcpToggles() {
  const [servers, setServers] = useState<UserMcpServer[]>([]);
  const [openForm, setOpenForm] = useState<number | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  async function load() {
    const r = await fetch('/api/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: UserMcpServer[] };
      setServers(d.servers);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  function openCredForm(s: UserMcpServer) {
    if (openForm === s.id) {
      setOpenForm(null);
      setError('');
      return;
    }
    setOpenForm(s.id);
    setError('');
    setValues({});
  }

  async function saveCreds(s: UserMcpServer) {
    const r = await fetch(`/api/mcp/${s.id}/credentials`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    });
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      setError(d.error ?? 'Gagal menyimpan');
      return;
    }
    setOpenForm(null);
    setValues({});
    void load();
  }

  async function toggle(s: UserMcpServer) {
    setError('');
    const r = await fetch(`/api/mcp/${s.id}/toggle`, { method: 'POST' });
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      setError(d.error ?? 'Gagal');
      setOpenForm(s.id); // buka form credential biar user langsung bisa isi
    }
    void load();
  }

  if (servers.length === 0) {
    return <p className="usage-empty">Belum ada alat tambahan dari admin.</p>;
  }
  return (
    <div>
      {error && <p className="usage-empty">{error}</p>}
      <ul className="usage-mcp">
        {servers.map((s) => (
          <li key={s.id}>
            <span>
              {s.name}
              {s.credentials.length > 0 && (
                <small>
                  {s.lengkap ? '✓ kredensial terisi' : 'kredensial belum lengkap'}
                </small>
              )}
            </span>
            {s.credentials.length > 0 && (
              <span
                className={`usage-pill ${s.tersambung ? 'on' : 'off'}`}
                title={s.gagal ?? undefined}
              >
                {s.tersambung ? 'tersambung' : s.gagal ? 'gagal' : 'belum tersambung'}
              </span>
            )}
            {s.credentials.length > 0 && (
              <button onClick={() => openCredForm(s)} className={s.lengkap ? '' : 'usage-cred-needed'}>
                Kredensial
              </button>
            )}
            <label className="usage-switch">
              <input
                type="checkbox"
                checked={s.enabled === 1}
                disabled={s.enabled !== 1 && !s.lengkap}
                onChange={() => void toggle(s)}
              />
              <span>{s.enabled ? 'aktif' : 'mati'}</span>
            </label>
          </li>
        ))}
      </ul>
      {openForm !== null &&
        servers
          .filter((s) => s.id === openForm)
          .map((s) => (
            <div key={s.id} className="usage-cred-form" role="group" aria-label={`Kredensial ${s.name}`}>
              <div className="usage-cred-form-head">
                <strong>Kredensial {s.name}</strong>
                <span className={`usage-pill ${s.lengkap ? 'on' : 'off'}`}>
                  {s.lengkap ? 'lengkap' : 'belum lengkap'}
                </span>
              </div>
              <p className="usage-cred-form-hint">
                Nilai tersimpan di server untuk akunmu dan tidak ditampilkan lagi setelah disimpan.
              </p>
              {s.credentials.map((f) => (
                <label key={f.key} className="usage-cred-field">
                  <span className="usage-cred-field-label">
                    <span className="usage-cred-field-name">
                      {f.label}
                      {f.required ? (
                        <em className="usage-cred-field-req" title="Wajib diisi">*</em>
                      ) : (
                        <span className="usage-cred-field-opt">(opsional)</span>
                      )}
                    </span>
                    <code className="usage-mono">{f.key}</code>
                    {f.terisi && <span className="usage-cred-filled">✓ terisi</span>}
                  </span>
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    aria-required={f.required}
                    placeholder={f.terisi ? '••••••••  (kosongkan bila tidak diubah)' : 'Tempel nilai di sini'}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                </label>
              ))}
              <div className="usage-cred-form-actions">
                <button className="usage-cred-save" onClick={() => void saveCreds(s)}>
                  Simpan
                </button>
                <button
                  className="usage-cred-cancel"
                  onClick={() => {
                    setOpenForm(null);
                    setError('');
                    setValues({});
                  }}
                >
                  Batal
                </button>
              </div>
            </div>
          ))}
    </div>
  );
}

function UserSkillToggles() {
  const [skills, setSkills] = useState<
    { id: number; name: string; description: string; enabled: number }[]
  >([]);
  async function load() {
    const r = await fetch('/api/skills');
    if (r.ok) {
      const d = (await r.json()) as { skills: typeof skills };
      setSkills(d.skills);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function toggle(id: number) {
    await fetch(`/api/skills/${id}/toggle`, { method: 'POST' });
    void load();
  }

  if (skills.length === 0) {
    return <p className="usage-empty">Belum ada skill dari admin.</p>;
  }
  return (
    <ul className="usage-mcp">
      {skills.map((s) => (
        <li key={s.id}>
          <span className="usage-skill-name" title={s.description}>
            {s.name}
            {s.description && <small>{s.description}</small>}
          </span>
          <label className="usage-switch">
            <input type="checkbox" checked={s.enabled === 1} onChange={() => void toggle(s.id)} />
            <span>{s.enabled ? 'aktif' : 'mati'}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function MemoriToggle() {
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
            <input type="checkbox" checked={enabled} onChange={() => void toggle()} />
            <span>{enabled ? 'aktif' : 'mati'}</span>
          </label>
        </li>
      </ul>
    </div>
  );
}

function MyUsage() {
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

// Dashboard admin 👑 — daftar user + batas + statistik + harga model.
export function AdminView() {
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
    if (!r.ok) setError(d.error ?? 'Gagal membuat user');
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

  async function hapus(user: { id: number; username: string }) {
    if (!confirm(`Hapus akun "${user.username}" beserta semua chat & filenya? Tidak bisa dibatalkan.`)) return;
    const r = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' });
    if (!r.ok) {
      const d = (await r.json()) as { error?: string };
      setError(d.error ?? 'Gagal menghapus user');
      return;
    }
    setError(null);
    void load();
  }

  return (
    <div className="usage-page">
      <h2 className="usage-title">
        <Shield className="icon" size={18} aria-hidden="true" /> Dashboard Admin
      </h2>
      <form className="usage-form" onSubmit={createUser}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="username" />
        <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="password" />
        <button disabled={!name || !pass}>Buat akun</button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      <table className="usage-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Total biaya</th>
            <th>Batas (H/M/B)</th>
            <th>Model</th>
            <th>Status</th>
            <th>Aksi</th>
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
                {u.allowedModels ? `${u.allowedModels.length} model` : 'semua'}
              </td>
              <td>
                <span className={u.isActive ? 'usage-ok' : 'usage-over'}>
                  {u.isActive ? 'aktif' : 'bekukan'}
                </span>
              </td>
              <td className="usage-actions">
                {!u.isAdmin && (
                  <button onClick={() => void toggle(u)}>{u.isActive ? 'Bekukan' : 'Aktifkan'}</button>
                )}
                <button onClick={() => openLimit(u)}>Set batas</button>
                <button onClick={() => void openModels(u)}>Set model</button>
                {!u.isAdmin && (
                  <button className="usage-danger" onClick={() => void hapus(u)}>
                    Hapus
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="usage-subtitle">Provider API</h3>
      <ProviderAdmin />
      <h3 className="usage-subtitle">Mesin pencari web</h3>
      <SearchAdmin />
      <h3 className="usage-subtitle">MCP server eksternal</h3>
      <McpAdmin />
      <h3 className="usage-subtitle">Skill</h3>
      <SkillsAdmin />
      <h3 className="usage-subtitle">Tabel harga model (USD per juta token)</h3>
      <PriceEditor />
      {limitUser && (
        <div
          className="usage-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLimitUser(null);
          }}
        >
          <form className="usage-dialog" onSubmit={saveLimit}>
            <header className="usage-dialog-head">
              <h4>Batas biaya — {limitUser.username}</h4>
              <button type="button" className="usage-dialog-close" aria-label="Tutup" onClick={() => setLimitUser(null)}>
                ×
              </button>
            </header>
            <div className="usage-dialog-grid">
              <label>
                Harian (USD)
                <input
                  inputMode="decimal"
                  autoFocus
                  value={dailyV}
                  onChange={(e) => setDailyV(e.target.value)}
                  placeholder="tanpa batas"
                />
              </label>
              <label>
                Mingguan (USD)
                <input
                  inputMode="decimal"
                  value={weeklyV}
                  onChange={(e) => setWeeklyV(e.target.value)}
                  placeholder="tanpa batas"
                />
              </label>
              <label>
                Bulanan (USD)
                <input
                  inputMode="decimal"
                  value={monthlyV}
                  onChange={(e) => setMonthlyV(e.target.value)}
                  placeholder="tanpa batas"
                />
              </label>
            </div>
            <p className="usage-dialog-hint">
              Kosongkan untuk menghapus batas periode itu. ≥80% → peringatan, ≥100% → diblokir.
            </p>
            <div className="usage-dialog-actions">
              <button type="button" onClick={() => setLimitUser(null)}>
                Batal
              </button>
              <button type="submit">Simpan</button>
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
              <h4>Model yang diizinkan — {modelUser.username}</h4>
              <button type="button" className="usage-dialog-close" aria-label="Tutup" onClick={() => setModelUser(null)}>
                ×
              </button>
            </header>
            <input
              type="search"
              className="usage-model-search"
              placeholder="Cari model…"
              aria-label="Cari model"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="usage-model-list" role="group" aria-label="Daftar model">
              {modelList === null && <p className="usage-model-empty">Memuat daftar model…</p>}
              {modelList?.length === 0 && (
                <p className="usage-model-empty">Tidak ada model tersedia (provider belum diset).</p>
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
                  <p className="usage-model-empty">Tidak ada model cocok dengan “{query}”.</p>
                )}
            </div>
            <p className="usage-dialog-hint">
              {sel.size > 0 ? `${sel.size} model dipilih. ` : ''}
              Tanpa centang → semua model diizinkan. Model di luar daftar disembunyikan dari user dan ditolak di server.
            </p>
            <div className="usage-dialog-actions">
              <button type="button" onClick={() => setModelUser(null)}>
                Batal
              </button>
              <button type="submit">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface CredentialField {
  key: string;
  label: string;
  required: boolean;
}

interface McpServer {
  id: number;
  name: string;
  command: string;
  credentials_json: string;
  enabled_count: number;
}

interface McpConn {
  userId: number;
  username: string;
  serverId: number;
  serverName: string;
  tools: number;
  lastUsed: number;
  pid: number | null;
  error: string | null;
}

interface UserMcpServer {
  id: number;
  name: string;
  enabled: number;
  credentials: (CredentialField & { terisi: boolean })[];
  lengkap: boolean;
  tersambung: boolean;
  gagal: string | null;
}

interface ApiProvider {
  id: number;
  name: string;
  baseUrl: string;
  hasKey: boolean;
  isActive: boolean;
}

function ProviderAdmin() {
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

const SEARCH_PROVIDERS: { value: string; label: string }[] = [
  { value: 'ddg', label: 'DuckDuckGo (gratis, bawaan)' },
  { value: 'searxng', label: 'SearXNG (self-host)' },
  { value: 'brave', label: 'Brave Search (key)' },
  { value: 'exa', label: 'Exa (key)' },
  { value: 'tavily', label: 'Tavily (key)' },
];

interface SearchConfigData {
  provider: string;
  searxngUrl: string;
  hasBrave: boolean;
  hasExa: boolean;
  hasTavily: boolean;
}

function SearchAdmin() {
  const [cfg, setCfg] = useState<SearchConfigData | null>(null);
  const [searxngUrl, setSearxngUrl] = useState('');
  const [braveKey, setBraveKey] = useState('');
  const [exaKey, setExaKey] = useState('');
  const [tavilyKey, setTavilyKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);

  async function load() {
    const r = await fetch('/api/admin/search');
    if (r.ok) {
      const d = (await r.json()) as SearchConfigData;
      setCfg(d);
      setSearxngUrl(d.searxngUrl);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function simpan(provider: string) {
    setError(null);
    const r = await fetch('/api/admin/search', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider,
        searxngUrl,
        braveApiKey: braveKey,
        exaApiKey: exaKey,
        tavilyApiKey: tavilyKey,
      }),
    });
    const d = (await r.json()) as { error?: string };
    if (!r.ok) setError(d.error ?? 'Gagal menyimpan');
    else {
      setBraveKey('');
      setExaKey('');
      setTavilyKey('');
      void load();
    }
  }

  async function uji() {
    setTest('menguji…');
    const r = await fetch('/api/admin/search/test', { method: 'POST' });
    const d = (await r.json()) as { ok?: boolean; error?: string };
    setTest(d.ok ? 'ok — pencarian berjalan' : `gagal: ${d.error ?? 'tak diketahui'}`);
  }

  if (!cfg) return <p className="usage-empty">Memuat…</p>;
  return (
    <>
      <form
        className="usage-form"
        onSubmit={(e) => {
          e.preventDefault();
          void simpan(cfg.provider);
        }}
      >
        <select
          value={cfg.provider}
          onChange={(e) => {
            setCfg({ ...cfg, provider: e.target.value });
            void simpan(e.target.value);
          }}
        >
          {SEARCH_PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        {cfg.provider === 'searxng' && (
          <input
            value={searxngUrl}
            onChange={(e) => setSearxngUrl(e.target.value)}
            placeholder="URL SearXNG, mis. https://searx.example.com"
          />
        )}
        {cfg.provider === 'brave' && (
          <input
            value={braveKey}
            onChange={(e) => setBraveKey(e.target.value)}
            placeholder={cfg.hasBrave ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'BRAVE_API_KEY'}
            type="password"
          />
        )}
        {cfg.provider === 'exa' && (
          <input
            value={exaKey}
            onChange={(e) => setExaKey(e.target.value)}
            placeholder={cfg.hasExa ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'EXA_API_KEY'}
            type="password"
          />
        )}
        {cfg.provider === 'tavily' && (
          <input
            value={tavilyKey}
            onChange={(e) => setTavilyKey(e.target.value)}
            placeholder={cfg.hasTavily ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'TAVILY_API_KEY'}
            type="password"
          />
        )}
        <button type="submit">Simpan</button>
        <button type="button" onClick={() => void uji()}>
          Uji
        </button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      {test && <p className="usage-test">{test}</p>}
    </>
  );
}

function McpAdmin() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [conns, setConns] = useState<McpConn[]>([]);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [creds, setCreds] = useState<CredentialField[]>([]);
  const [editing, setEditing] = useState<number | null>(null);

  async function load() {
    const r = await fetch('/api/admin/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: McpServer[] };
      setServers(d.servers);
    }
    const cr = await fetch('/api/admin/mcp/connections');
    if (cr.ok) {
      const d = (await cr.json()) as { connections: McpConn[]; errors: (Omit<McpConn, 'tools' | 'lastUsed' | 'pid'> & { error: string })[] };
      setConns([
        ...d.connections,
        ...d.errors.map((e) => ({ ...e, tools: 0, lastUsed: 0, pid: null })),
      ]);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  function resetForm() {
    setName('');
    setCommand('');
    setCreds([]);
    setEditing(null);
  }

  function startEdit(s: McpServer) {
    setEditing(s.id);
    setName(s.name);
    setCommand(s.command);
    try {
      setCreds(JSON.parse(s.credentials_json || '[]') as CredentialField[]);
    } catch {
      setCreds([]);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const url = editing ? `/api/admin/mcp/${editing}` : '/api/admin/mcp';
    const r = await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, command, credentials: creds }),
    });
    if (r.ok) resetForm();
    void load();
  }

  async function remove(id: number) {
    if (!confirm('Hapus MCP server ini?')) return;
    await fetch(`/api/admin/mcp/${id}`, { method: 'DELETE' });
    if (editing === id) resetForm();
    void load();
  }

  function setCred(i: number, patch: Partial<CredentialField>) {
    setCreds((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Perintah (stdio)</th>
            <th>Kredensial</th>
            <th>User aktif</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {servers.map((s) => {
            const n = (() => {
              try {
                return (JSON.parse(s.credentials_json || '[]') as CredentialField[]).length;
              } catch {
                return 0;
              }
            })();
            return (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td className="usage-mono">{s.command}</td>
                <td>{n > 0 ? `${n} field` : '-'}</td>
                <td>{s.enabled_count}</td>
                <td className="usage-actions">
                  <button onClick={() => startEdit(s)}>Edit</button>
                  <button onClick={() => void remove(s.id)}>Hapus</button>
                </td>
              </tr>
            );
          })}
          {servers.length === 0 && (
            <tr>
              <td colSpan={5} className="usage-empty">
                Belum ada MCP eksternal.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <form className="usage-form" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="nama (mis. github)" />
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder='perintah, mis. npx -y @modelcontextprotocol/server-github'
        />
        <button disabled={!name || !command}>{editing ? 'Simpan' : 'Daftarkan'}</button>
        {editing && (
          <button type="button" onClick={resetForm}>
            Batal
          </button>
        )}
      </form>
      <h4 className="usage-subtitle">Koneksi MCP aktif</h4>
      <table className="usage-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Server</th>
            <th>Status</th>
            <th>Tool</th>
            <th>Terakhir dipakai</th>
          </tr>
        </thead>
        <tbody>
          {conns.map((k) => (
            <tr key={`${k.userId}:${k.serverId}`}>
              <td>{k.username}</td>
              <td>{k.serverName}</td>
              <td>
                {k.error ? (
                  <span className="usage-over" title={k.error}>
                    gagal
                  </span>
                ) : (
                  <span className="usage-ok">tersambung</span>
                )}
              </td>
              <td>{k.error ? '—' : k.tools}</td>
              <td>{k.error ? '—' : lalu(k.lastUsed)}</td>
            </tr>
          ))}
          {conns.length === 0 && (
            <tr>
              <td colSpan={5} className="usage-empty">
                Tidak ada koneksi aktif — MCP baru dispawn saat dipakai di chat.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="usage-cred-editor">
        <div className="usage-cred-editor-head">
          <strong>Kredensial untuk user</strong>
          <span className="usage-cred-editor-hint">
            KEY ENV dikirim ke proses MCP; label yang dilihat user. Centang
            &ldquo;wajib&rdquo; agar user tidak bisa mengaktifkan MCP sebelum mengisinya.
          </span>
        </div>
        {creds.map((c, i) => (
          <div key={i} className="usage-cred-editor-row">
            <input
              value={c.key}
              onChange={(e) => setCred(i, { key: e.target.value })}
              placeholder="KEY ENV, mis. GITHUB_PERSONAL_ACCESS_TOKEN"
              aria-label={`KEY ENV kredensial ${i + 1}`}
              spellCheck={false}
              autoComplete="off"
            />
            <input
              value={c.label}
              onChange={(e) => setCred(i, { label: e.target.value })}
              placeholder="Label, mis. GitHub Token"
              aria-label={`Label tampilan kredensial ${i + 1}`}
            />
            <label className="usage-cred-editor-req" title="User harus mengisi sebelum bisa mengaktifkan MCP">
              <input
                type="checkbox"
                checked={c.required}
                onChange={(e) => setCred(i, { required: e.target.checked })}
              />
              wajib
            </label>
            <button
              type="button"
              className="usage-cred-editor-del"
              onClick={() => setCreds((cs) => cs.filter((_, j) => j !== i))}
              aria-label={`Hapus kredensial ${c.label || c.key || i + 1}`}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="usage-cred-editor-add"
          onClick={() => setCreds((cs) => [...cs, { key: '', label: '', required: true }])}
        >
          + Tambah kredensial
        </button>
      </div>
    </>
  );
}

interface Skill {
  id: number;
  name: string;
  description: string;
  enabled: number;
  enabled_count: number;
  files: number;
  hasScripts: number | boolean;
}

function SkillsAdmin() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [name, setName] = useState('');
  const [markdown, setMarkdown] = useState('');
  // Batas server (src/api/skills.ts: MAX_CONTENT) — tombol mati saat lewat.
  const MAX_CONTENT = 64_000;
  const overLimit = markdown.length > MAX_CONTENT;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Install dari GitHub: perintah npx skills add … atau URL repo + nama skill.
  const [repoInput, setRepoInput] = useState('');
  const [repoSkill, setRepoSkill] = useState('');

  async function load() {
    const r = await fetch('/api/admin/skills');
    if (r.ok) {
      const d = (await r.json()) as { skills: Skill[] };
      setSkills(d.skills);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/admin/skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown, name: name || undefined }),
    });
    const d = (await r.json()) as { error?: string; skill?: { name: string } };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal memasang skill' });
    else {
      setMarkdown('');
      setName('');
      setMsg({ ok: true, text: `Skill "${d.skill?.name}" terpasang.` });
      void load();
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setMsg(null);
    const fd = new FormData();
    fd.append('file', file);
    const r = await fetch('/api/admin/skills/upload', { method: 'POST', body: fd });
    const d = (await r.json()) as { error?: string; skill?: { name: string }; skippedFiles?: number };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal memasang skill' });
    else {
      setMsg({
        ok: true,
        text:
          `Skill "${d.skill?.name}" terpasang.` +
          (d.skippedFiles ? ` (${d.skippedFiles} file lain di .zip diabaikan)` : ''),
      });
      void load();
    }
  }

  async function installRepo(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/admin/skills/repo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: repoInput,
        skill: repoSkill || undefined,
      }),
    });
    const d = (await r.json()) as {
      error?: string;
      skill?: { name: string };
      files?: number;
      hasScripts?: boolean;
    };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal install dari GitHub' });
    else {
      setRepoInput('');
      setRepoSkill('');
      setMsg({
        ok: true,
        text:
          `Skill "${d.skill?.name}" terinstall (${d.files} file).` +
          (d.hasScripts ? ' PERHATIAN: ada script — tidak dieksekusi, hanya bisa dibaca model.' : ''),
      });
      void load();
    }
  }

  async function toggle(s: Skill) {
    await fetch(`/api/admin/skills/${s.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: s.enabled !== 1 }),
    });
    void load();
  }

  async function remove(id: number) {
    if (!confirm('Hapus skill ini?')) return;
    await fetch(`/api/admin/skills/${id}`, { method: 'DELETE' });
    void load();
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Deskripsi</th>
            <th>File</th>
            <th>User aktif</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {skills.map((s) => (
            <tr key={s.id} className="usage-skill-row">
              <td className="usage-mono">{s.name}</td>
              <td className="usage-skill-desc" title={s.description}>
                <span className="usage-clamp">{s.description || '—'}</span>
              </td>
              <td>
                <span className="usage-skill-files">
                  {s.files} file
                  {s.hasScripts && (
                    <span
                      className="usage-pill warn"
                      title="Ada script di skill ini — disimpan & bisa dibaca model, tidak dieksekusi"
                    >
                      <TriangleAlert className="icon" size={11} aria-hidden="true" /> script
                    </span>
                  )}
                </span>
              </td>
              <td>{s.enabled_count}</td>
              <td>
                <span className={`usage-pill ${s.enabled === 1 ? 'on' : 'off'}`}>
                  {s.enabled === 1 ? 'aktif' : 'mati'}
                </span>
              </td>
              <td className="usage-actions">
                <button onClick={() => void toggle(s)}>{s.enabled === 1 ? 'Matikan' : 'Aktifkan'}</button>
                <button className="usage-danger" onClick={() => void remove(s.id)}>
                  Hapus
                </button>
              </td>
            </tr>
          ))}
          {skills.length === 0 && (
            <tr>
              <td colSpan={6} className="usage-empty">
                Belum ada skill terpasang.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="usage-skill-forms">
      <form className="usage-skill-form" onSubmit={installRepo}>
        <label>
          Install dari GitHub <span className="usage-skill-hint">(paste perintah <span className="usage-mono">npx skills add …</span> atau URL repo)</span>
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="npx skills add https://github.com/obra/superpowers --skill brainstorming"
          />
        </label>
        <label>
          Nama skill <span className="usage-skill-hint">(opsional — dari --skill atau URL)</span>
          <input
            type="text"
            value={repoSkill}
            onChange={(e) => setRepoSkill(e.target.value)}
            placeholder="brainstorming"
          />
        </label>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!repoInput.trim()}>
            Install dari GitHub
          </button>
          <span className="usage-skill-hint">
            Folder skill diunduh utuh (multi-file). Script hanya disimpan, tidak dieksekusi.
          </span>
        </div>
      </form>
      <form className="usage-skill-form" onSubmit={add}>
        <label>
          Nama skill <span className="usage-skill-hint">(opsional — otomatis dari frontmatter name:)</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. guru-fisika"
          />
        </label>
        <label>
          Markdown skill
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            placeholder={'---\nname: skill-ku\ndescription: apa yang dilakukan skill ini\n---\n\nInstruksi skill di sini…'}
            rows={7}
          />
        </label>
        <div className={`usage-skill-counter${overLimit ? ' over' : ''}`} aria-live="polite">
          {markdown.length.toLocaleString('id-ID')} / 64.000 karakter
        </div>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!markdown.trim() || overLimit}>
            Pasang skill
          </button>
          <label className="usage-skill-upload">
            Upload .md / .zip…
            <input
              type="file"
              accept=".md,.zip"
              onChange={(e) => void upload(e)}
              title="Upload file .md atau .zip berisi SKILL.md"
            />
          </label>
          {msg && (
            <span className={`usage-skill-msg ${msg.ok ? 'ok' : 'err'}`} role="status">
              {msg.text}
            </span>
          )}
        </div>
      </form>
      </div>
    </>
  );
}

function PriceEditor() {
  const [prices, setPrices] = useState<
    { model: string; input_per_million: number; output_per_million: number }[]
  >([]);
  // Model terpakai tapi belum ada harga — dihitung $0.
  const [unpriced, setUnpriced] = useState<{ model: string; requests: number }[]>([]);
  const [model, setModel] = useState('');
  const [inputP, setInputP] = useState('');
  const [outputP, setOutputP] = useState('');
  // Nama model yang sedang diedit (sudah ada di tabel) — mengubah label tombol.
  const editing = prices.some((p) => p.model === model.trim());
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function sinkron() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const r = await fetch('/api/admin/prices/sync', { method: 'POST' });
      const d = (await r.json()) as {
        synced?: { model: string; inputPerMillion: number; outputPerMillion: number }[];
        unmatched?: string[];
        removed?: number;
        error?: string;
      };
      if (!r.ok) setSyncMsg(d.error ?? 'Sinkronisasi gagal');
      else
        setSyncMsg(
          `${d.synced?.length ?? 0} harga diperbarui dari OpenRouter` +
            (d.removed ? `, ${d.removed} harga yatim dihapus` : '') +
            `; ${d.unmatched?.length ?? 0} model tidak dikenali (combo/alias router — dihitung $0).`
        );
    } finally {
      setSyncing(false);
      void load();
    }
  }

  async function load() {
    const r = await fetch('/api/admin/prices');
    if (r.ok) {
      const d = (await r.json()) as {
        prices: typeof prices;
        unpriced?: typeof unpriced;
      };
      setPrices(d.prices);
      setUnpriced(d.unpriced ?? []);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await fetch(`/api/admin/prices/${encodeURIComponent(model.trim())}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputPerMillion: Number(inputP),
        outputPerMillion: Number(outputP),
      }),
    });
    setModel('');
    setInputP('');
    setOutputP('');
    void load();
  }

  function edit(p: { model: string; input_per_million: number; output_per_million: number }) {
    setModel(p.model);
    setInputP(String(p.input_per_million));
    setOutputP(String(p.output_per_million));
  }

  async function hapus(modelName: string) {
    if (!confirm(`Hapus harga ${modelName}? Pemakaian berikutnya dihitung $0.`)) return;
    await fetch(`/api/admin/prices/${encodeURIComponent(modelName)}`, { method: 'DELETE' });
    // Kalau yang dihapus sedang diedit, bersihkan form.
    if (model.trim() === modelName) {
      setModel('');
      setInputP('');
      setOutputP('');
    }
    void load();
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Input /jt</th>
            <th>Output /jt</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {prices.map((p) => (
            <tr key={p.model} className={p.model === model.trim() ? 'usage-row-editing' : undefined}>
              <td>{p.model}</td>
              <td>${p.input_per_million}</td>
              <td>${p.output_per_million}</td>
              <td className="usage-actions">
                <button onClick={() => edit(p)}>Edit</button>
                <button className="usage-danger" onClick={() => void hapus(p.model)}>
                  Hapus
                </button>
              </td>
            </tr>
          ))}
          {prices.length === 0 && (
            <tr>
              <td colSpan={4} className="usage-empty">
                Belum ada harga — tambahkan di bawah.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <form className="usage-form" onSubmit={save}>
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="nama model" />
        <input
          value={inputP}
          onChange={(e) => setInputP(e.target.value)}
          placeholder="input USD/jt"
          type="number"
          step="any"
        />
        <input
          value={outputP}
          onChange={(e) => setOutputP(e.target.value)}
          placeholder="output USD/jt"
          type="number"
          step="any"
        />
        <button disabled={!model || !inputP || !outputP}>{editing ? 'Perbarui' : 'Simpan'}</button>
        <button type="button" disabled={syncing} onClick={() => void sinkron()}>
          {syncing ? 'Menyinkronkan…' : 'Sinkronkan otomatis'}
        </button>
      </form>
      {syncMsg && <p className="usage-sync-msg">{syncMsg}</p>}
      {unpriced.length > 0 && (
        <div className="usage-unpriced">
          <p className="usage-unpriced-title">
            <TriangleAlert className="icon" size={14} aria-hidden="true" /> Model terpakai tapi belum ada
            harga — biayanya dihitung $0:
          </p>
          <ul>
            {unpriced.map((u) => (
              <li key={u.model}>
                <code>{u.model}</code>
                <span className="usage-unpriced-req">{u.requests} req</span>
                <button
                  type="button"
                  onClick={() => {
                    setModel(u.model);
                    setInputP('');
                    setOutputP('');
                  }}
                >
                  Set harga
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
