import { useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import { lalu, type CredentialField, type McpConn, type McpServer } from './shared';
import '../usage.css';

export function McpAdmin() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [conns, setConns] = useState<McpConn[]>([]);
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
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
    setCreds([]);
    setEditing(null);
  }

  function startEdit(s: McpServer) {
    setEditing(s.id);
    setName(s.name);
    setCommand(s.command);
    try {
      setCreds(JSON.parse(s.credentials_json || '[]') as CredentialField[]);
    } catch {
      setCreds([]);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const url = editing ? `/api/admin/mcp/${editing}` : '/api/admin/mcp';
    const r = await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, command, credentials: creds }),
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
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Perintah (stdio)</th>
            <th>Kredensial</th>
            <th>User aktif</th>
            <th>Aksi</th>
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
                <td className="usage-mono">{s.command}</td>
                <td>{n > 0 ? `${n} field` : '-'}</td>
                <td>{s.enabled_count}</td>
                <td className="usage-actions">
                  <button className="usage-icon-btn" aria-label={`Edit ${s.name}`} title="Edit" onClick={() => startEdit(s)}>
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="usage-danger usage-icon-btn"
                    aria-label={`Hapus ${s.name}`}
                    title="Hapus"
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
                Belum ada MCP eksternal.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <form className="usage-form" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="nama (mis. github)" />
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder='perintah, mis. npx -y @modelcontextprotocol/server-github'
        />
        <button disabled={!name || !command}>{editing ? 'Simpan' : 'Daftarkan'}</button>
        {editing && (
          <button type="button" onClick={resetForm}>
            Batal
          </button>
        )}
      </form>
      <h4 className="usage-subtitle">Koneksi MCP aktif</h4>
      <table className="usage-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Server</th>
            <th>Status</th>
            <th>Tool</th>
            <th>Terakhir dipakai</th>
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
                    gagal
                  </span>
                ) : (
                  <span className="usage-ok">tersambung</span>
                )}
              </td>
              <td>{k.error ? '—' : k.tools}</td>
              <td>{k.error ? '—' : lalu(k.lastUsed)}</td>
            </tr>
          ))}
          {conns.length === 0 && (
            <tr>
              <td colSpan={5} className="usage-empty">
                Tidak ada koneksi aktif — MCP baru dispawn saat dipakai di chat.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="usage-cred-editor">
        <div className="usage-cred-editor-head">
          <strong>Kredensial untuk user</strong>
          <span className="usage-cred-editor-hint">
            KEY ENV dikirim ke proses MCP; label yang dilihat user. Centang
            &ldquo;wajib&rdquo; agar user tidak bisa mengaktifkan MCP sebelum mengisinya.
          </span>
        </div>
        {creds.map((c, i) => (
          <div key={i} className="usage-cred-editor-row">
            <input
              value={c.key}
              onChange={(e) => setCred(i, { key: e.target.value })}
              placeholder="KEY ENV, mis. GITHUB_PERSONAL_ACCESS_TOKEN"
              aria-label={`KEY ENV kredensial ${i + 1}`}
              spellCheck={false}
              autoComplete="off"
            />
            <input
              value={c.label}
              onChange={(e) => setCred(i, { label: e.target.value })}
              placeholder="Label, mis. GitHub Token"
              aria-label={`Label tampilan kredensial ${i + 1}`}
            />
            <label className="usage-cred-editor-req usage-switch" title="User harus mengisi sebelum bisa mengaktifkan MCP">
              <input
                type="checkbox"
                role="switch"
                checked={c.required}
                onChange={(e) => setCred(i, { required: e.target.checked })}
              />
              <span>{c.required ? 'wajib' : 'opsional'}</span>
            </label>
            <button
              type="button"
              className="usage-cred-editor-del usage-icon-btn"
              onClick={() => setCreds((cs) => cs.filter((_, j) => j !== i))}
              aria-label={`Hapus kredensial ${c.label || c.key || i + 1}`}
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
          + Tambah kredensial
        </button>
      </div>
      {hapusTarget && (
        <ConfirmDialog
          title={`Hapus MCP server "${hapusTarget.name}"?`}
          onConfirm={() => void remove(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
    </>
  );
}
