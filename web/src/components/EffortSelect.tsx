import { useEffect, useRef, useState } from 'react';
import { Brain, Check, CircleOff, Flame, Gauge, Sparkles, Zap } from 'lucide-react';
import { useChat } from '../contexts/ChatContext';
import { useLang } from '../contexts/LanguageContext';
import './effortSelect.css';

const KNOWN_LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
type KnownLevel = (typeof KNOWN_LEVELS)[number];
const isKnownLevel = (v: string): v is KnownLevel =>
  (KNOWN_LEVELS as readonly string[]).includes(v);

// Icon effort dari lucide — satu sistem icon dengan seluruh aplikasi.
function EffortIcon({ value, size = 15 }: { value: string; size?: number }) {
  switch (value) {
    case 'none':
      return <CircleOff size={size} aria-hidden="true" />;
    case 'minimal':
    case 'low':
      return <Zap size={size} aria-hidden="true" />;
    case 'medium':
      return <Gauge size={size} aria-hidden="true" />;
    case 'high':
      return <Sparkles size={size} aria-hidden="true" />;
    case 'xhigh':
    case 'max':
      return <Flame size={size} aria-hidden="true" />;
    default:
      return <Brain size={size} aria-hidden="true" />;
  }
}

// Dropdown pilihan effort — menggantikan <select> native agar icon SVG
// (flat, bukan emoji) bisa ditampilkan. Pola sama dengan menu unduhan
// di PreviewPanel.
export default function EffortSelect() {
  const { efforts, effort, setEffort } = useChat();
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const labelOf = (v: string): string => (isKnownLevel(v) ? t(`eff.${v}`) : v);
  const shortOf = (v: string): string => (isKnownLevel(v) ? t(`eff.${v}Short`) : v);

  // Opsi berubah (ganti model / reload capability) → tutup menu lama.
  useEffect(() => {
    setOpen(false);
  }, [efforts]);

  // Tutup saat klik di luar.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>('.effort-btn')?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Model tanpa reasoning / hanya satu level tidak butuh dropdown.
  if (efforts.length < 2 || !effort) return null;
  const current = effort;
  return (
    <div className="effort" ref={rootRef}>
      <button
        type="button"
        className="effort-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('eff.aria')}
        title={t('eff.title')}
        onClick={() => setOpen((o) => !o)}
      >
        <EffortIcon value={current} />
        <span className="effort-full">{labelOf(current)}</span>
        <span className="effort-short">{shortOf(current)}</span>
        <span className="effort-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="effort-menu" role="menu">
          {efforts.map((value) => (
            <button
              key={value}
              role="menuitem"
              className={value === effort ? 'effort-item active' : 'effort-item'}
              onClick={() => {
                setEffort(value);
                setOpen(false);
              }}
            >
              <EffortIcon value={value} size={16} />
              <span>{labelOf(value)}</span>
              {value === effort && <Check className="effort-check" size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
