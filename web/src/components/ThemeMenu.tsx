import { useEffect, useRef, useState } from 'react';
import { Check, SunMoon } from 'lucide-react';
import { useTheme, type Theme } from '../contexts/ThemeContext';

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Sistem' },
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
];

// Pemilih tema 3-pilihan (v2: Sistem/Terang/Gelap). Popover mini:
// Esc menutup + fokus kembali ke pemicu, klik luar menutup.
export default function ThemeMenu() {
  const [theme, setTheme] = useTheme();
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
        aria-label="Pilih tema"
        title="Pilih tema"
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
              <span>{o.label}</span>
              {theme === o.value && <Check className="icon" size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
