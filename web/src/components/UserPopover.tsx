import { useEffect, useRef, useState } from 'react';
import { Crown, Languages, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLang } from '../contexts/LanguageContext';
import { useTheme, type Theme } from '../contexts/ThemeContext';
import type { Spent } from './settings/shared';

const usd2 = (v: number) => `$${v.toFixed(2)}`;

const THEMES: { value: Theme; key: 'theme.system' | 'theme.light' | 'theme.dark'; icon: React.ReactNode }[] = [
  { value: 'system', key: 'theme.system', icon: <Monitor size={14} aria-hidden="true" /> },
  { value: 'light', key: 'theme.light', icon: <Sun size={14} aria-hidden="true" /> },
  { value: 'dark', key: 'theme.dark', icon: <Moon size={14} aria-hidden="true" /> },
];

const LANGS: { value: 'id' | 'en'; key: 'lang.id' | 'lang.en' }[] = [
  { value: 'id', key: 'lang.id' },
  { value: 'en', key: 'lang.en' },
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
  const { user, setLanguage } = useAuth();
  const { t } = useLang();
  const [theme, setTheme] = useTheme();
  const [usage, setUsage] = useState<Spent | null>(null);
  const [memori, setMemori] = useState<boolean | null>(null);
  const [gagal, setGagal] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Bahasa (T20): dari server bila user sudah pernah memilih, bila belum
  // pakai bahasa browser. Eksplisit, bukan deteksi IP.
  const lang: 'id' | 'en' =
    user?.language ??
    (navigator.language.startsWith('en') ? 'en' : 'id');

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
    <div className="user-pop" role="dialog" aria-label={t('up.aria', { name: user?.username ?? 'user' })} ref={rootRef}>
      <div className="user-pop-head">
        <span className="user-pop-name">{user?.username}</span>
        {user?.isAdmin && (
          <span className="user-pop-role" title={t('up.admin')}>
            <Crown className="icon" size={12} aria-hidden="true" /> admin
          </span>
        )}
      </div>

      <div className="user-pop-usage">
        <div className="user-pop-usage-top">
          <span>{t('up.today')}</span>
          <span className="user-pop-pct">{pct == null ? t('up.noLimit') : `${Math.floor(pct)}%`}</span>
        </div>
        {pct != null && (
          <div
            className="user-pop-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(pct)}
            aria-label={t('up.dailyAria')}
          >
            <span className="user-pop-bar-fill" style={{ inlineSize: `${pct}%`, background: barColor }} />
          </div>
        )}
        <div className="user-pop-usage-sub">
          {dailyLimit ? t('up.of', { a: usd2(dailySpent), b: usd2(dailyLimit) }) : `${usd2(dailySpent)} ${t('up.todayShort')}`}
          {usage?.spent?.monthly != null && ` · ${usd2(usage.spent.monthly)} ${t('up.monthShort')}`}
        </div>
      </div>

      <div className="user-pop-row">
        <span>{t('up.memory')}</span>
        <span className="user-pop-dot-row">
          {memori != null && (
            <span className={`usage-pill ${memori ? 'on' : 'off'}`}>{memori ? t('on') : t('off')}</span>
          )}
          {memori == null && <span className="user-pop-muted">—</span>}
        </span>
      </div>

      <div className="user-pop-row user-pop-row-theme">
        <span>{t('up.theme')}</span>
        <div className="user-pop-themes" role="radiogroup" aria-label={t('up.theme')}>
          {THEMES.map((th) => (
            <button
              key={th.value}
              type="button"
              role="radio"
              aria-checked={theme === th.value}
              className={`user-pop-theme${theme === th.value ? ' active' : ''}`}
              onClick={() => setTheme(th.value)}
              title={t(th.key)}
            >
              {th.icon}
              <span className="user-pop-theme-label">{t(th.key)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="user-pop-row user-pop-row-theme">
        <span>
          <Languages className="icon" size={14} aria-hidden="true" /> {t('up.language')}
        </span>
        <div className="user-pop-themes" role="radiogroup" aria-label={t('up.language')}>
          {LANGS.map((l) => (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={lang === l.value}
              className={`user-pop-theme${lang === l.value ? ' active' : ''}`}
              onClick={() => {
                const prev = lang;
                setLanguage(l.value);
                fetch('/api/me/language', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ language: l.value }),
                }).then((r) => {
                  if (!r.ok) {
                    setLanguage(prev); // revert bila gagal simpan
                    setGagal(true);
                  }
                }).catch(() => {
                  setLanguage(prev);
                  setGagal(true);
                });
              }}
              title={t(l.key)}
            >
              <span className="user-pop-theme-label">{t(l.key)}</span>
            </button>
          ))}
        </div>
      </div>
      {gagal && <span className="user-pop-muted">{t('up.saveFail')}</span>}

      <button className="user-pop-settings" onClick={onSettings}>
        <Settings className="icon" size={15} aria-hidden="true" /> {t('up.settings')}
      </button>
    </div>
  );
}
