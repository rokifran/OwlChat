import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import '../usage.css';

export function PriceEditor() {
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
