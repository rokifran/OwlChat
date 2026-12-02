import { useEffect, useRef, useState } from 'react';
import { Crown, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type Theme } from '../contexts/ThemeContext';
import type { Spent } from './settings/shared';

const usd2 = (v: number) => `$${v.toFixed(2)}`;

const THEMES: { value: Theme; label: string; icon: React.ReactNode }[] = [
  { value: 'system', label: 'Sistem', icon: <Monitor size={14} aria-hidden="true" /> },
  { value: 'light', label: 'Terang', icon: <Sun size={14} aria-hidden="true" /> },
  { value: 'dark', label: 'Gelap', icon: <Moon size={14} aria-hidden="true" /> },
];

// Popover ringkasan user (T11): klik username di bawah-kiri sidebar —
// pemakaian harian, biaya bulan ini, status memori, tema, pintu Pengaturan.
// Tanpa harus masuk halaman settings. Esc/klik-luar menutup.
export default function UserPopover({
  onSettings,
  onClose,
}: {
  onSettings: () => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [theme, setTheme] = useTheme();
  const [usage, setUsage] = useState<Spent | null>(null);
  const [memori, setMemori] = useState<boolean | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/usage')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUsage(d as Spent))
      .catch(() => setUsage(null));
    fetch('/api/usage/memori')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setMemori((d as { enabled?: boolean } | null)?.enabled ?? null))
      .catch(() => setMemori(null));
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // setTimeout 0: klik pemicu (di luar root) jangan langsung menutup popover
    // yang baru saja dibuka oleh klik yang sama.
    const id = window.setTimeout(() => document.addEventListener('mousedown', onDoc), 0);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const dailyLimit = usage?.limits?.daily;
  const dailySpent = usage?.spent?.daily ?? 0;
  const pct = dailyLimit ? Math.min(100, (dailySpent / dailyLimit) * 100) : null;
  // Warna batang ikut status — selalu ada label teks persentase (bukan warna saja).
  const barColor = pct == null ? 'var(--accent)' : pct >= 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warning)' : 'var(--accent)';

  return (
    <div className="user-pop" role="dialog" aria-label={`Ringkasan ${user?.username ?? 'user'}`} ref={rootRef}>
      <div className="user-pop-head">
        <span className="user-pop-name">{user?.username}</span>
        {user?.isAdmin && (
          <span className="user-pop-role" title="Admin">
            <Crown className="icon" size={12} aria-hidden="true" /> admin
          </span>
        )}
      </div>

      <div className="user-pop-usage">
        <div className="user-pop-usage-top">
          <span>Pemakaian hari ini</span>
          <span className="user-pop-pct">{pct == null ? 'tanpa batas' : `${Math.floor(pct)}%`}</span>
        </div>
        {pct != null && (
          <div
            className="user-pop-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(pct)}
            aria-label="Pemakaian harian"
          >
            <span className="user-pop-bar-fill" style={{ inlineSize: `${pct}%`, background: barColor }} />
          </div>
        )}
        <div className="user-pop-usage-sub">
          {dailyLimit ? `${usd2(dailySpent)} dari ${usd2(dailyLimit)}` : `${usd2(dailySpent)} hari ini`}
          {usage?.spent?.monthly != null && ` · ${usd2(usage.spent.monthly)} bulan ini`}
        </div>
      </div>

      <div className="user-pop-row">
        <span>Memori</span>
        <span className="user-pop-dot-row">
          {memori != null && (
            <span className={`usage-pill ${memori ? 'on' : 'off'}`}>{memori ? 'aktif' : 'mati'}</span>
          )}
          {memori == null && <span className="user-pop-muted">—</span>}
        </span>
      </div>

      <div className="user-pop-row user-pop-row-theme">
        <span>Tema</span>
        <div className="user-pop-themes" role="radiogroup" aria-label="Tema">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={theme === t.value}
              className={`user-pop-theme${theme === t.value ? ' active' : ''}`}
              onClick={() => setTheme(t.value)}
              title={t.label}
            >
              {t.icon}
              <span className="user-pop-theme-label">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <button className="user-pop-settings" onClick={onSettings}>
        <Settings className="icon" size={15} aria-hidden="true" /> Pengaturan…
      </button>
    </div>
  );
}
