import { useEffect, useRef, useState } from 'react';
import { Check, SunMoon } from 'lucide-react';
import { useTheme, type Theme } from '../contexts/ThemeContext';
import { useLang } from '../contexts/LanguageContext';

const OPTIONS: { value: Theme; key: 'theme.system' | 'theme.light' | 'theme.dark' }[] = [
  { value: 'system', key: 'theme.system' },
  { value: 'light', key: 'theme.light' },
  { value: 'dark', key: 'theme.dark' },
];

// Pemilih tema 3-pilihan (v2: Sistem/Terang/Gelap). Popover mini:
// Esc menutup + fokus kembali ke pemicu, klik luar menutup.
export default function ThemeMenu() {
  const [theme, setTheme] = useTheme();
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="theme-menu" ref={rootRef}>
      <button
        type="button"
        className="theme-btn"
        ref={btnRef}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('theme.pick')}
        title={t('theme.pick')}
      >
        <SunMoon className="icon" size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="theme-pop" role="menu">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={theme === o.value}
              className={`theme-pop-item${theme === o.value ? ' active' : ''}`}
              onClick={() => {
                setTheme(o.value);
                setOpen(false);
                btnRef.current?.focus();
              }}
            >
              <span>{t(o.key)}</span>
              {theme === o.value && <Check className="icon" size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
