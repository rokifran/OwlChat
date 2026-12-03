import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Star } from 'lucide-react';
import { useChat } from '../contexts/ChatContext';
import { useLang } from '../contexts/LanguageContext';
import './modelSelect.css';

// Pemilih model dengan pencarian + favorit per user. Favorit selalu
// tampil paling atas (urutan favorit disimpan di server, bukan browser).
export default function ModelSelect() {
  const { models, favorites, toggleFavorite, model, setModel } = useChat();
  const { t } = useLang();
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQ('');
        // Fokus kembali ke pemicu (v2: popover Esc → fokus pemicu).
        rootRef.current?.querySelector<HTMLButtonElement>('.model-trigger')?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Navigasi panah di daftar listbox (v2).
  const onListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.model-item')];
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? items[idx + 1] : items[idx - 1];
    next?.focus();
  };

  const close = () => {
    setOpen(false);
    setQ('');
    rootRef.current?.querySelector<HTMLButtonElement>('.model-trigger')?.focus();
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const base = needle ? models.filter((m) => m.toLowerCase().includes(needle)) : models;
    // Favorit dulu, lalu sisanya — urutan dalam masing-masing kelompok dipertahankan.
    return [...base.filter((m) => favorites.includes(m)), ...base.filter((m) => !favorites.includes(m))];
  }, [models, favorites, q]);

  return (
    <div className="model" ref={rootRef}>
      <button
        type="button"
        className="chat-model model-trigger"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('model.aria')}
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
              placeholder={t('model.search')}
              aria-label={t('model.searchAria')}
            />
          </div>
          <div className="model-list" role="listbox" onKeyDown={onListKeyDown}>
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
                <span className="model-item-actions">
                  <button
                    type="button"
                    className={`model-star${favorites.includes(m) ? ' fav' : ''}`}
                    aria-label={favorites.includes(m) ? t('model.favRemove') : t('model.favAdd')}
                    title={favorites.includes(m) ? t('model.favRemove') : t('model.favAdd')}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(m);
                    }}
                  >
                    <Star size={14} aria-hidden="true" />
                  </button>
                  <span className="model-check-slot">
                    {m === model && <Check className="model-check" size={14} aria-hidden="true" />}
                  </span>
                </span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="model-empty">{t('model.noMatch')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
