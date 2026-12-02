import { useEffect, useRef, useState } from 'react';
import { Check, Zap, Gauge, Sparkles } from 'lucide-react';
import { useChat, EFFORTS, type Effort } from '../contexts/ChatContext';
import './effortSelect.css';

// Icon effort dari lucide — satu sistem icon dengan seluruh aplikasi.
function EffortIcon({ value, size = 15 }: { value: Effort; size?: number }) {
  switch (value) {
    case 'low':
      return <Zap size={size} aria-hidden="true" />;
    case 'medium':
      return <Gauge size={size} aria-hidden="true" />;
    case 'high':
      return <Sparkles size={size} aria-hidden="true" />;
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
        <span className="effort-full">{current.label}</span>
        <span className="effort-short">{current.short}</span>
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
