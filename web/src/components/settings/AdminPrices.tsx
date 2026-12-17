import { useEffect, useState } from 'react';
import { Pencil, Trash2, TriangleAlert } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import { useLang } from '../../contexts/LanguageContext';
import { usd } from './shared';
import '../usage.css';

export function PriceEditor() {
  const { t } = useLang();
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
  // Dialog konfirmasi hapus harga (pengganti confirm() native).
  const [hapusTarget, setHapusTarget] = useState<string | null>(null);

  async function sinkron() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const r = await fetch('/api/admin/prices/sync', { method: 'POST' });
      const d = (await r.json()) as {
        synced?: { model: string; inputPerMillion: number; outputPerMillion: number }[];
        unmatched?: string[];
        removed?: number;
        reasoningSynced?: number;
        error?: string;
      };
      if (!r.ok) setSyncMsg(d.error ?? t('err.sync'));
      else {
        window.dispatchEvent(new Event('owlchat:models-changed'));
        setSyncMsg(
          t('price.synced', { n: d.synced?.length ?? 0 }) +
            (d.removed ? t('price.syncRemoved', { n: d.removed }) : '') +
            (d.reasoningSynced ? t('price.syncReasoning', { n: d.reasoningSynced }) : '') +
            t('price.syncUnmatched', { n: d.unmatched?.length ?? 0 })
        );
      }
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
    await fetch(`/api/admin/prices/${encodeURIComponent(modelName)}`, { method: 'DELETE' });
    setHapusTarget(null);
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
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('price.thModel')}</th>
              <th>{t('price.thInput')}</th>
              <th>{t('price.thOutput')}</th>
              <th>{t('admin.thActions')}</th>
            </tr>
          </thead>
          <tbody>
            {prices.map((p) => (
              <tr key={p.model} className={p.model === model.trim() ? 'usage-row-editing' : undefined}>
                <td>{p.model}</td>
                <td>{usd(p.input_per_million)}</td>
                <td>{usd(p.output_per_million)}</td>
                <td className="usage-actions">
                  <button className="usage-icon-btn" aria-label={t('price.editAria', { name: p.model })} title={t('edit')} onClick={() => edit(p)}>
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="usage-danger usage-icon-btn"
                    aria-label={t('price.deleteAria', { name: p.model })}
                    title={t('delete')}
                    onClick={() => setHapusTarget(p.model)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
            {prices.length === 0 && (
              <tr>
                <td colSpan={4} className="usage-empty">
                  {t('price.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <form className="usage-form" onSubmit={save}>
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={t('price.phModel')} />
        <input
          value={inputP}
          onChange={(e) => setInputP(e.target.value)}
          placeholder={t('price.phInput')}
          type="number"
          step="any"
        />
        <input
          value={outputP}
          onChange={(e) => setOutputP(e.target.value)}
          placeholder={t('price.phOutput')}
          type="number"
          step="any"
        />
        <button disabled={!model || !inputP || !outputP}>{editing ? t('price.update') : t('save')}</button>
        <button type="button" disabled={syncing} onClick={() => void sinkron()}>
          {syncing ? t('price.syncing') : t('price.sync')}
        </button>
      </form>
      {syncMsg && <p className="usage-sync-msg">{syncMsg}</p>}
      {hapusTarget && (
        <ConfirmDialog
          title={t('confirm.deletePrice', { model: hapusTarget })}
          description={t('confirm.deletePriceDesc')}
          onConfirm={() => void hapus(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
      {unpriced.length > 0 && (
        <div className="usage-unpriced">
          <p className="usage-unpriced-title">
            <TriangleAlert className="icon" size={14} aria-hidden="true" /> {t('price.unpricedTitle')}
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
                  {t('price.setPrice')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
