import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useChat } from '../contexts/ChatContext';
import './modelSelect.css';

// Pemilih model dengan pencarian — pengganti <select> native agar
// daftar panjang (50+ model) tetap mudah dinavigasi.
export default function ModelSelect() {
  const { models, model, setModel } = useChat();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Tutup saat klik di luar; fokuskan kotak cari saat terbuka.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const close = () => {
    setOpen(false);
    setQ('');
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return models;
    return models.filter((m) => m.toLowerCase().includes(needle));
  }, [models, q]);

  return (
    <div className="model" ref={rootRef}>
      <button
        type="button"
        className="chat-model model-trigger"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Model"
        title={model}
      >
        <span className="model-current">{model}</span>
        <ChevronDown className="model-chevron" size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="model-menu" role="menu">
          <div className="model-search">
            <Search className="icon" size={14} aria-hidden="true" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') close();
                if (e.key === 'Enter' && filtered.length > 0) {
                  setModel(filtered[0]!);
                  close();
                }
              }}
              placeholder="Cari model…"
              aria-label="Cari model"
            />
          </div>
          <div className="model-list" role="listbox">
            {filtered.map((m) => (
              <button
                key={m}
                role="option"
                aria-selected={m === model}
                className={`model-item${m === model ? ' active' : ''}`}
                onClick={() => {
                  setModel(m);
                  close();
                }}
              >
                <span className="model-item-name">{m}</span>
                {m === model && <Check className="model-check" size={14} aria-hidden="true" />}
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="model-empty">Tidak ada model yang cocok.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
