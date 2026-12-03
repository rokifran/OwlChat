import { useEffect, useRef } from 'react';
import { useLang } from '../contexts/LanguageContext';
import './usage.css';

// Dialog konfirmasi sekali-pakai — pengganti window.confirm() native (T18).
// Fokus awal di Batal, Esc menutup, Tab terjebak, fokus dikembalikan ke pemicu
// (pola dialog admin/logout yang sudah ada).
export default function ConfirmDialog({
  title,
  description,
  confirmLabel,
  danger = true,
  onConfirm,
  onCancel,
}: {
  title: string;
  description?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useLang();
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    prevFocus.current = document.activeElement as HTMLElement | null;
    const id = requestAnimationFrame(() =>
      dialogRef.current?.querySelector<HTMLButtonElement>('.confirm-cancel')?.focus()
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Tab' && dialogRef.current) {
        const btns = [...dialogRef.current.querySelectorAll<HTMLButtonElement>('button')];
        if (!btns.length) return;
        const first = btns[0]!;
        const last = btns[btns.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(id);
      prevFocus.current?.focus();
    };
    // eslint -- deps sengaja kosong: dialog dipasang sekali per muncul.
  }, []);

  return (
    <div
      className="usage-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="usage-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title" ref={dialogRef}>
        <header className="usage-dialog-head">
          <h4 id="confirm-title">{title}</h4>
        </header>
        {description && <p className="usage-dialog-hint">{description}</p>}
        <div className="usage-dialog-actions">
          <button type="button" className="confirm-cancel" onClick={onCancel}>
            {t('cancel')}
          </button>
          <button type="button" className={danger ? 'usage-danger' : undefined} onClick={onConfirm}>
            {confirmLabel ?? t('delete')}
          </button>
        </div>
      </div>
    </div>
  );
}
