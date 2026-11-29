import { useEffect, useState } from 'react';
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

export function UsageView() {
  return (
    <div className="usage-page">
      <h2 className="usage-title">Pemakaianku</h2>
      <MyUsage />
      <h3 className="usage-subtitle">Ganti password</h3>
      <PasswordForm />
      <h3 className="usage-subtitle">Alat tambahan (MCP)</h3>
      <UserMcpToggles />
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
  const [servers, setServers] = useState<{ id: number; name: string; enabled: number }[]>([]);
  async function load() {
    const r = await fetch('/api/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: typeof servers };
      setServers(d.servers);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function toggle(id: number) {
    await fetch(`/api/mcp/${id}/toggle`, { method: 'POST' });
    void load();
  }

  if (servers.length === 0) {
    return <p className="usage-empty">Belum ada alat tambahan dari admin.</p>;
  }
  return (
    <ul className="usage-mcp">
      {servers.map((s) => (
        <li key={s.id}>
          <span>{s.name}</span>
          <label className="usage-switch">
            <input type="checkbox" checked={s.enabled === 1} onChange={() => void toggle(s.id)} />
            <span>{s.enabled ? 'aktif' : 'mati'}</span>
          </label>
        </li>
      ))}
    </ul>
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

  // Escape menutup dialog batas.
  useEffect(() => {
    if (!limitUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLimitUser(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [limitUser]);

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
                <span className={u.isActive ? 'usage-ok' : 'usage-over'}>
                  {u.isActive ? 'aktif' : 'bekukan'}
                </span>
              </td>
              <td className="usage-actions">
                {!u.isAdmin && (
                  <button onClick={() => void toggle(u)}>{u.isActive ? 'Bekukan' : 'Aktifkan'}</button>
                )}
                <button onClick={() => openLimit(u)}>Set batas</button>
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
      <h3 className="usage-subtitle">MCP server eksternal</h3>
      <McpAdmin />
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
    </div>
  );
}

interface McpServer {
  id: number;
  name: string;
  command: string;
  enabled_count: number;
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

function McpAdmin() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');

  async function load() {
    const r = await fetch('/api/admin/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: McpServer[] };
      setServers(d.servers);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await fetch('/api/admin/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, command }),
    });
    setName('');
    setCommand('');
    void load();
  }

  async function remove(id: number) {
    if (!confirm('Hapus MCP server ini?')) return;
    await fetch(`/api/admin/mcp/${id}`, { method: 'DELETE' });
    void load();
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Perintah (stdio)</th>
            <th>User aktif</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {servers.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td className="usage-mono">{s.command}</td>
              <td>{s.enabled_count}</td>
              <td className="usage-actions">
                <button onClick={() => void remove(s.id)}>Hapus</button>
              </td>
            </tr>
          ))}
          {servers.length === 0 && (
            <tr>
              <td colSpan={4} className="usage-empty">
                Belum ada MCP eksternal.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <form className="usage-form" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="nama (mis. diagram)" />
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder='perintah, mis. uvx openflowkit==1.0.0'
        />
        <button disabled={!name || !command}>Daftarkan</button>
      </form>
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
