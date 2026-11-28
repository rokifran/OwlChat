import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useChat, EFFORTS, type Effort } from '../contexts/ChatContext';
import './effortSelect.css';

// Icon SVG inline (stroke, currentColor) — gaya flat Lucide, tanpa dependensi.
function EffortIcon({ value, size = 15 }: { value: Effort; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (value) {
    case 'low': // petir — cepat
      return (
        <svg {...common}>
          <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      );
    case 'medium': // gauge — seimbang
      return (
        <svg {...common}>
          <path d="m12 14 4-4" />
          <path d="M3.34 19a10 10 0 1 1 17.32 0" />
        </svg>
      );
    case 'high': // percikan — mendalam
      return (
        <svg {...common}>
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
          <path d="M5 3v4" />
          <path d="M19 17v4" />
          <path d="M3 5h4" />
          <path d="M17 19h4" />
        </svg>
      );
  }
}

// Dropdown pilihan effort — menggantikan <select> native agar icon SVG
// (flat, bukan emoji) bisa ditampilkan. Pola sama dengan menu unduhan
// di PreviewPanel.
export default function EffortSelect() {
  const { effort, setEffort } = useChat();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Tutup saat klik di luar.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const current = EFFORTS.find((e) => e.value === effort) ?? EFFORTS[1]!;
  return (
    <div className="effort" ref={rootRef}>
      <button
        type="button"
        className="effort-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Effort reasoning"
        title="Seberapa dalam model berpikir (reasoning effort)"
        onClick={() => setOpen((o) => !o)}
      >
        <EffortIcon value={current.value} />
        <span>{current.label}</span>
        <span className="effort-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="effort-menu" role="menu">
          {EFFORTS.map((e) => (
            <button
              key={e.value}
              role="menuitem"
              className={e.value === effort ? 'effort-item active' : 'effort-item'}
              onClick={() => {
                setEffort(e.value);
                setOpen(false);
              }}
            >
              <EffortIcon value={e.value} size={16} />
              <span>{e.label}</span>
              {e.value === effort && <Check className="effort-check" size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
