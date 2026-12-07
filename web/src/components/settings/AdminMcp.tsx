import { useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import { useLang } from '../../contexts/LanguageContext';
import type { CredentialField, McpConn, McpServer } from './shared';
import '../usage.css';

export function McpAdmin() {
  const { t } = useLang();
  // "Terakhir dipakai" — label ikut bahasa (menggantikan shared.lalu).
  const ago = (ms: number) => {
    if (!ms) return '—';
    const m = Math.floor((Date.now() - ms) / 60_000);
    return m < 1 ? t('shared.justNow') : t('shared.minAgo', { m });
  };
  const [servers, setServers] = useState<McpServer[]>([]);
  const [conns, setConns] = useState<McpConn[]>([]);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [headers, setHeaders] = useState('');
  const [creds, setCreds] = useState<CredentialField[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  // Dialog konfirmasi hapus (pengganti confirm() native).
  const [hapusTarget, setHapusTarget] = useState<McpServer | null>(null);

  async function load() {
    const r = await fetch('/api/admin/mcp');
    if (r.ok) {
      const d = (await r.json()) as { servers: McpServer[] };
      setServers(d.servers);
    }
    const cr = await fetch('/api/admin/mcp/connections');
    if (cr.ok) {
      const d = (await cr.json()) as { connections: McpConn[]; errors: (Omit<McpConn, 'tools' | 'lastUsed' | 'pid'> & { error: string })[] };
      setConns([
        ...d.connections,
        ...d.errors.map((e) => ({ ...e, tools: 0, lastUsed: 0, pid: null })),
      ]);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  function resetForm() {
    setName('');
    setCommand('');
    setHeaders('');
    setCreds([]);
    setEditing(null);
  }

  function startEdit(s: McpServer) {
    setEditing(s.id);
    setName(s.name);
    setCommand(s.command);
    setHeaders(s.headers_json && s.headers_json !== '{}' ? s.headers_json : '');
    try {
      setCreds(JSON.parse(s.credentials_json || '[]') as CredentialField[]);
    } catch {
      setCreds([]);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const url = editing ? `/api/admin/mcp/${editing}` : '/api/admin/mcp';
    // Header statis hanya dikirim untuk remote (URL); JSON tidak valid →
    // biarkan server yang menolak dengan pesan jelas.
    const isRemote = /^https?:\/\//i.test(command.trim());
    let parsedHeaders: unknown;
    if (isRemote && headers.trim()) {
      try {
        parsedHeaders = JSON.parse(headers);
      } catch {
        parsedHeaders = headers.trim(); // bukan object → server balas 400
      }
    }
    const r = await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        command,
        credentials: creds,
        ...(isRemote ? { headers: parsedHeaders ?? {} } : {}),
      }),
    });
    if (r.ok) resetForm();
    void load();
  }

  async function remove(s: McpServer) {
    await fetch(`/api/admin/mcp/${s.id}`, { method: 'DELETE' });
    if (editing === s.id) resetForm();
    setHapusTarget(null);
    void load();
  }

  function setCred(i: number, patch: Partial<CredentialField>) {
    setCreds((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  return (
    <>
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('mcp.thName')}</th>
              <th>{t('mcp.thCommand')}</th>
              <th>{t('mcp.thCred')}</th>
              <th>{t('mcp.thUsers')}</th>
              <th>{t('mcp.thActions')}</th>
            </tr>
          </thead>
          <tbody>
            {servers.map((s) => {
              const n = (() => {
                try {
                  return (JSON.parse(s.credentials_json || '[]') as CredentialField[]).length;
                } catch {
                  return 0;
                }
              })();
              return (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="usage-mono">
                    {s.command}
                    {s.remote && (
                      <span className="usage-ok" title={t('mcp.remoteTitle')}>
                        {' '}
                        · {t('mcp.remote')}
                      </span>
                    )}
                  </td>
                  <td>{n > 0 ? t('mcp.fields', { n }) : '-'}</td>
                  <td>{s.enabled_count}</td>
                  <td className="usage-actions">
                    <button className="usage-icon-btn" aria-label={t('mcp.editAria', { name: s.name })} title={t('edit')} onClick={() => startEdit(s)}>
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      className="usage-danger usage-icon-btn"
                      aria-label={t('mcp.deleteAria', { name: s.name })}
                      title={t('delete')}
                      onClick={() => setHapusTarget(s)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {servers.length === 0 && (
              <tr>
                <td colSpan={5} className="usage-empty">
                  {t('mcp.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <form className="usage-form" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('mcp.phName')} />
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={t('mcp.phCommand')}
        />
        {/^https?:\/\//i.test(command.trim()) && (
          <input
            value={headers}
            onChange={(e) => setHeaders(e.target.value)}
            placeholder={t('mcp.phHeaders')}
            className="usage-mono"
            spellCheck={false}
            autoComplete="off"
            aria-label={t('mcp.phHeaders')}
          />
        )}
        <button disabled={!name || !command}>{editing ? t('save') : t('mcp.register')}</button>
        {editing && (
          <button type="button" onClick={resetForm}>
            {t('cancel')}
          </button>
        )}
      </form>
      <h4 className="usage-subtitle">{t('mcp.connTitle')}</h4>
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('mcp.thConnUser')}</th>
              <th>{t('mcp.thServer')}</th>
              <th>{t('mcp.thStatus')}</th>
              <th>{t('mcp.thTools')}</th>
              <th>{t('mcp.thLast')}</th>
            </tr>
          </thead>
          <tbody>
            {conns.map((k) => (
              <tr key={`${k.userId}:${k.serverId}`}>
                <td>{k.username}</td>
                <td>{k.serverName}</td>
                <td>
                  {k.error ? (
                    <span className="usage-over" title={k.error}>
                      {t('failed')}
                    </span>
                  ) : (
                    <span className="usage-ok">{t('connected')}</span>
                  )}
                </td>
                <td>{k.error ? '—' : k.tools}</td>
                <td>{k.error ? '—' : ago(k.lastUsed)}</td>
              </tr>
            ))}
            {conns.length === 0 && (
              <tr>
                <td colSpan={5} className="usage-empty">
                  {t('mcp.connEmpty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="usage-cred-editor">
        <div className="usage-cred-editor-head">
          <strong>{t('mcp.credForUser')}</strong>
          <span className="usage-cred-editor-hint">
            {t('mcp.credHint')}
          </span>
        </div>
        {creds.map((c, i) => (
          <div key={i} className="usage-cred-editor-row">
            <input
              value={c.key}
              onChange={(e) => setCred(i, { key: e.target.value })}
              placeholder={t('mcp.phEnv')}
              aria-label={t('mcp.envAria', { n: i + 1 })}
              spellCheck={false}
              autoComplete="off"
            />
            <input
              value={c.label}
              onChange={(e) => setCred(i, { label: e.target.value })}
              placeholder={t('mcp.phLabel')}
              aria-label={t('mcp.labelAria', { n: i + 1 })}
            />
            <label className="usage-cred-editor-req usage-switch" title={t('mcp.reqTitle')}>
              <input
                type="checkbox"
                role="switch"
                checked={c.required}
                onChange={(e) => setCred(i, { required: e.target.checked })}
              />
              <span>{c.required ? t('mcp.req') : t('mcp.opt')}</span>
            </label>
            <button
              type="button"
              className="usage-cred-editor-del usage-icon-btn"
              onClick={() => setCreds((cs) => cs.filter((_, j) => j !== i))}
              aria-label={t('mcp.delCred', { name: c.label || c.key || i + 1 })}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="usage-cred-editor-add"
          onClick={() => setCreds((cs) => [...cs, { key: '', label: '', required: true }])}
        >
          {t('mcp.addCred')}
        </button>
      </div>
      {hapusTarget && (
        <ConfirmDialog
          title={t('confirm.deleteMcp', { name: hapusTarget.name })}
          onConfirm={() => void remove(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
    </>
  );
}
