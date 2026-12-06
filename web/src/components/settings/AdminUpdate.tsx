import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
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

export function AdminUpdate() {
  const { t } = useLang();
  const [ver, setVer] = useState<Ver | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'updating' | 'done' | 'failed'>('idle');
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
    pollAbort.current = false;
    const start = Date.now();
    // Poll /api/health: server sempat down saat container diswap, lalu
    // hidup lagi dengan versi baru.
    while (!pollAbort.current && Date.now() - start < POLL_MAX_MS) {
      await new Promise((res) => setTimeout(res, POLL_MS));
      if (pollAbort.current) return;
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
  }
  return (
    <div className="usage-page">
      <h2 className="usage-title">
        <RefreshCw className="icon" size={18} aria-hidden="true" /> {t('set.update')}
      </h2>
      {error && <p className="usage-error">{error}</p>}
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
      <p className="usage-dialog-hint">{t('set.updateNote')}</p>
      <div className="usage-actions" style={{ marginTop: 'var(--space-3)' }}>
        <button
          type="button"
          disabled={!canUpdate || phase === 'updating'}
          onClick={() => void requestUpdate()}
        >
          {phase === 'updating'
            ? t('set.updateBusy')
            : canUpdate
              ? t('set.updateNow')
              : ver?.latest
                ? t('set.updateUpToDate')
                : t('set.updateNoLatest')}
        </button>
        {phase === 'updating' && (
          <button
            type="button"
            onClick={() => {
              pollAbort.current = true;
              setPhase('idle');
            }}
          >
            {t('close')}
          </button>
        )}
      </div>
      {phase === 'done' && (
        <p className="usage-ok">
          {t('set.updateDone', { v: ver?.local ?? '' })} ✓
        </p>
      )}
      {phase === 'failed' && (
        <p className="usage-over">{t('set.updateFailed')}</p>
      )}
    </div>
  );
}
