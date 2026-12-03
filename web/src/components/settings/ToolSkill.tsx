import { useEffect, useState } from 'react';
import PasswordInput from '../PasswordInput';
import { useLang } from '../../contexts/LanguageContext';
import type { UserMcpServer } from './shared';
import '../usage.css';

export function UserMcpToggles() {
  const { t } = useLang();
  const [servers, setServers] = useState<UserMcpServer[]>([]);
  const [openForm, setOpenForm] = useState<number | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  async function load() {
    const r = await fetch('/api/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: UserMcpServer[] };
      setServers(d.servers);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  function openCredForm(s: UserMcpServer) {
    if (openForm === s.id) {
      setOpenForm(null);
      setError('');
      return;
    }
    setOpenForm(s.id);
    setError('');
    setValues({});
  }

  async function saveCreds(s: UserMcpServer) {
    const r = await fetch(`/api/mcp/${s.id}/credentials`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    });
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      setError(d.error ?? t('saveFailed'));
      return;
    }
    setOpenForm(null);
    setValues({});
    void load();
  }

  async function toggle(s: UserMcpServer) {
    setError('');
    const r = await fetch(`/api/mcp/${s.id}/toggle`, { method: 'POST' });
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      setError(d.error ?? t('fail'));
      setOpenForm(s.id); // buka form credential biar user langsung bisa isi
    }
    void load();
  }

  if (servers.length === 0) {
    return <p className="usage-empty">{t('tool.noMcp')}</p>;
  }
  return (
    <div>
      {error && <p className="usage-empty">{error}</p>}
      <ul className="usage-mcp">
        {servers.map((s) => (
          <li key={s.id}>
            <span>
              {s.name}
              {s.credentials.length > 0 && (
                <small>
                  {s.lengkap ? t('tool.credOk') : t('tool.credIncomplete')}
                </small>
              )}
            </span>
            {s.credentials.length > 0 && (
              <span
                className={`usage-pill ${s.tersambung ? 'on' : 'off'}`}
                title={s.gagal ?? undefined}
              >
                {s.tersambung ? t('connected') : s.gagal ? t('failed') : t('notConnected')}
              </span>
            )}
            {s.credentials.length > 0 && (
              <button onClick={() => openCredForm(s)} className={s.lengkap ? '' : 'usage-cred-needed'}>
                {t('tool.credBtn')}
              </button>
            )}
            <label className="usage-switch">
              <input
                type="checkbox"
                role="switch"
                checked={s.enabled === 1}
                disabled={s.enabled !== 1 && !s.lengkap}
                onChange={() => void toggle(s)}
              />
              <span>{s.enabled ? t('on') : t('off')}</span>
            </label>
          </li>
        ))}
      </ul>
      {openForm !== null &&
        servers
          .filter((s) => s.id === openForm)
          .map((s) => (
            <div key={s.id} className="usage-cred-form" role="group" aria-label={t('tool.credAria', { name: s.name })}>
              <div className="usage-cred-form-head">
                <strong>{t('tool.credHead', { name: s.name })}</strong>
                <span className={`usage-pill ${s.lengkap ? 'on' : 'off'}`}>
                  {s.lengkap ? t('tool.complete') : t('tool.incomplete')}
                </span>
              </div>
              <p className="usage-cred-form-hint">
                {t('tool.credHint')}
              </p>
              {s.credentials.map((f) => (
                <label key={f.key} className="usage-cred-field">
                  <span className="usage-cred-field-label">
                    <span className="usage-cred-field-name">
                      {f.label}
                      {f.required ? (
                        <em className="usage-cred-field-req" title={t('tool.required')}>*</em>
                      ) : (
                        <span className="usage-cred-field-opt">{t('tool.optional')}</span>
                      )}
                    </span>
                    <code className="usage-mono">{f.key}</code>
                    {f.terisi && <span className="usage-cred-filled">{t('tool.filled')}</span>}
                  </span>
                  <PasswordInput
                    autoComplete="off"
                    spellCheck={false}
                    aria-required={f.required}
                    placeholder={f.terisi ? t('tool.pasteBlank') : t('tool.pasteHere')}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                </label>
              ))}
              <div className="usage-cred-form-actions">
                <button className="usage-cred-save" onClick={() => void saveCreds(s)}>
                  {t('save')}
                </button>
                <button
                  className="usage-cred-cancel"
                  onClick={() => {
                    setOpenForm(null);
                    setError('');
                    setValues({});
                  }}
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          ))}
    </div>
  );
}

export function UserSkillToggles() {
  const { t } = useLang();
  const [skills, setSkills] = useState<
    { id: number; name: string; description: string; enabled: number }[]
  >([]);
  async function load() {
    const r = await fetch('/api/skills');
    if (r.ok) {
      const d = (await r.json()) as { skills: typeof skills };
      setSkills(d.skills);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function toggle(id: number) {
    await fetch(`/api/skills/${id}/toggle`, { method: 'POST' });
    void load();
  }

  if (skills.length === 0) {
    return <p className="usage-empty">{t('tool.noSkill')}</p>;
  }
  return (
    <ul className="usage-mcp">
      {skills.map((s) => (
        <li key={s.id}>
          <span className="usage-skill-name" title={s.description}>
            {s.name}
            {s.description && <small>{s.description}</small>}
          </span>
          <label className="usage-switch">
            <input type="checkbox" role="switch" checked={s.enabled === 1} onChange={() => void toggle(s.id)} />
            <span>{s.enabled ? t('on') : t('off')}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
