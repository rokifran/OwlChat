import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

interface Ver {
  local: string;
  latest: string | null;
}

// Compare SemVer numeric (string sort salah untuk v1.10.0 vs v1.9.0).
function cmpVer(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  // Index ?? 0 menjaga akses di luar panjang array (tak terjadi untuk
  // SemVer penuh, tapi guard murah).

  const n = (arr: number[], i: number) => arr[i] ?? 0;
  return (
    n(pa, 0) - n(pb, 0) || n(pa, 1) - n(pb, 1) || n(pa, 2) - n(pb, 2)
  );
}
// Polling health saat container diswap: maksimum ~10 menit (build lama).
const POLL_MS = 2_000;
const POLL_MAX_MS = 10 * 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Phase = 'idle' | 'updating' | 'done' | 'failed';

export function AdminUpdate() {
  const { t } = useLang();
  const [ver, setVer] = useState<Ver | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const pollAbort = useRef(false);

  async function loadVersion() {
    const r = await fetch('/api/admin/version');
    if (r.ok) {
      setVer((await r.json()) as Ver);
      setError(null);
    } else {
      setError(`${t('set.updateNoLatest')} (${r.status})`);
    }
  }

  useEffect(() => {
    void loadVersion();
    return () => {
      pollAbort.current = true;
    };
  }, []);

  // canUpdate: latest ketahuan DAN lokal lebih tua (lokal > latest tak
  // mungkin, tapi guard murah).
  const canUpdate =
    !!ver && !!ver.latest && cmpVer(ver.local, ver.latest) < 0;

  async function requestUpdate() {
    if (!ver?.latest) return;
    const target = ver.latest;
    const r = await fetch('/api/admin/update', { method: 'POST' });
    if (!r.ok) {
      setError(`${t('set.updateFailed')} (${r.status})`);
      return;
    }
    setError(null);
    setPhase('updating');
    setElapsed(0);
    pollAbort.current = false;
    const start = Date.now();
    // Poll /api/health: server sempat down saat container diswap, lalu
    // hidup lagi dengan versi baru. Timeout = gagal (dulu diam — tombol
    // stuck tanpa pesan).
    while (!pollAbort.current && Date.now() - start < POLL_MAX_MS) {
      await sleep(POLL_MS);
      if (pollAbort.current) return;
      setElapsed(Date.now() - start);
      try {
        const h = await fetch('/api/health');
        if (!h.ok) continue;
        // Health ok — container sudah hidup lagi. Cek versi sekarang.
        const v = await fetch('/api/admin/version');
        if (!v.ok) continue;
        const d = (await v.json()) as Ver;
        setVer(d);
        if (cmpVer(d.local, target) >= 0) {
          setPhase('done');
          return;
        }
      } catch {
        // health gagal — container tengah diswap, lanjut polling.
      }
    }
    // Timeout 10 menit tanpa versi baru — TANDAI gagal (dulu: diam).
    if (!pollAbort.current) setPhase('failed');
  }

  function stopPolling() {
    // Batal memantau dari UI — update di host tetap jalan; versi aktual
    // bisa dicek saat halaman dibuka lagi.
    pollAbort.current = true;
    setPhase('idle');
  }

  const busy = phase === 'updating';
  const banner =
    phase === 'done' ? (
      <p className="usage-banner usage-banner--ok" role="status">
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>{t('set.updateDone', { v: ver?.local ?? '' })}</span>
      </p>
    ) : phase === 'failed' ? (
      <p className="usage-banner usage-banner--err" role="alert">
        <AlertCircle size={16} aria-hidden="true" />
        <span>{t('set.updateFailed')}</span>
      </p>
    ) : busy ? (
      <p className="usage-banner usage-banner--busy" role="status">
        <Loader2 size={16} aria-hidden="true" className="usage-spin" />
        <span>
          {t('set.updateBusy')}{' '}
          {/* Durasi berjalan: "42 dtk" / "3 mnt 12 dtk" — jujur tanpa
              progress bar palsu (durasi build host tak terprediksi). */}
          {elapsed < 60_000
            ? `${Math.round(elapsed / 1000)} dtk`
            : `${Math.floor(elapsed / 60_000)} mnt ${Math.round((elapsed % 60_000) / 1000)} dtk`}
        </span>
      </p>
    ) : null;

  return (
    <div className="usage-page">
      <h2 className="usage-title">
        <RefreshCw className="icon" size={18} aria-hidden="true" /> {t('set.update')}
      </h2>
      {error && <p className="usage-error">{error}</p>}
      <div className="usage-table-wrap">
        <table className="usage-table" style={{ marginTop: 'var(--space-3)' }}>
          <tbody>
            <tr>
              <th scope="row">{t('set.updateLocal')}</th>
              <td>{ver?.local ?? '…'}</td>
            </tr>
            <tr>
              <th scope="row">{t('set.updateLatest')}</th>
              <td>{ver?.latest ?? t('set.updateNoLatest')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="usage-dialog-hint">{t('set.updateNote')}</p>
      {banner}
      <div className="usage-actions" style={{ marginTop: 'var(--space-3)' }}>
        {busy ? (
          <button type="button" onClick={stopPolling}>
            {t('set.updateStopPoll')}
          </button>
        ) : phase === 'failed' ? (
          <button
            type="button"
            onClick={() => {
              setPhase('idle');
              void requestUpdate();
            }}
          >
            {t('set.updateRetry')}
          </button>
        ) : (
          <button
            type="button"
            disabled={!canUpdate}
            onClick={() => void requestUpdate()}
          >
            {canUpdate
              ? t('set.updateNow')
              : ver?.latest
                ? t('set.updateUpToDate')
                : t('set.updateNoLatest')}
          </button>
        )}
      </div>
    </div>
  );
}
