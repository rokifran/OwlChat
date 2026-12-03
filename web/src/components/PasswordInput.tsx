import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './usage.css';

// Input kredensial + tombol tampilkan/sembunyikan (T18). Type password↔text native;
// tombol ikon wajib aria-label + aria-pressed (pola "Tombol ikon" design-system-v2).
export default function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-wrap">
      <input {...props} type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Sembunyikan nilai' : 'Tampilkan nilai'}
        aria-pressed={show}
        tabIndex={-1}
      >
        {show ? (
          <EyeOff size={16} aria-hidden="true" />
        ) : (
          <Eye size={16} aria-hidden="true" />
        )}
      </button>
    </span>
  );
}
