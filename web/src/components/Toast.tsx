import { useEffect } from 'react';

// Toast dengan aksi opsional (Urungkan hapus chat — T10 #6). Pola
// design-system: role="status", timer otomatis menutup (duration ms).
export default function Toast({
  message,
  actionLabel,
  onAction,
  duration = 5000,
  onDone,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDone, duration);
    return () => clearTimeout(timer);
  }, [duration, onDone]);

  return (
    <div className="chat-toast" role="status">
      <span>{message}</span>
      {actionLabel && (
        <button type="button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
