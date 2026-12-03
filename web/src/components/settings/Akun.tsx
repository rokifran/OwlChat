import { useState } from 'react';
import PasswordInput from '../PasswordInput';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

export function PasswordForm() {
  const { t } = useLang();
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passwordLama: lama, passwordBaru: baru }),
    });
    const d = (await r.json()) as { ok?: boolean; error?: string };
    setMsg(d.ok ? t('acc.done') : (d.error ?? t('fail')));
    if (d.ok) {
      setLama('');
      setBaru('');
    }
  }

  return (
    <form className="usage-form" onSubmit={submit}>
      <PasswordInput
        value={lama}
        onChange={(e) => setLama(e.target.value)}
        placeholder={t('acc.old')}
        autoComplete="current-password"
      />
      <PasswordInput
        value={baru}
        onChange={(e) => setBaru(e.target.value)}
        placeholder={t('acc.new')}
        autoComplete="new-password"
      />
      <button disabled={!lama || baru.length < 6}>{t('acc.submit')}</button>
      {msg && <span className="usage-empty">{msg}</span>}
    </form>
  );
}
