import { useEffect, useState } from 'react';
import { Trash2, TriangleAlert } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import type { Skill } from './shared';
import '../usage.css';

export function SkillsAdmin() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [name, setName] = useState('');
  const [markdown, setMarkdown] = useState('');
  // Batas server (src/api/skills.ts: MAX_CONTENT) — tombol mati saat lewat.
  const MAX_CONTENT = 64_000;
  const overLimit = markdown.length > MAX_CONTENT;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Install dari GitHub: perintah npx skills add … atau URL repo + nama skill.
  const [repoInput, setRepoInput] = useState('');
  const [repoSkill, setRepoSkill] = useState('');
  // Dialog konfirmasi hapus (pengganti confirm() native).
  const [hapusTarget, setHapusTarget] = useState<Skill | null>(null);

  async function load() {
    const r = await fetch('/api/admin/skills');
    if (r.ok) {
      const d = (await r.json()) as { skills: Skill[] };
      setSkills(d.skills);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/admin/skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown, name: name || undefined }),
    });
    const d = (await r.json()) as { error?: string; skill?: { name: string } };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal memasang skill' });
    else {
      setMarkdown('');
      setName('');
      setMsg({ ok: true, text: `Skill "${d.skill?.name}" terpasang.` });
      void load();
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setMsg(null);
    const fd = new FormData();
    fd.append('file', file);
    const r = await fetch('/api/admin/skills/upload', { method: 'POST', body: fd });
    const d = (await r.json()) as { error?: string; skill?: { name: string }; skippedFiles?: number };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal memasang skill' });
    else {
      setMsg({
        ok: true,
        text:
          `Skill "${d.skill?.name}" terpasang.` +
          (d.skippedFiles ? ` (${d.skippedFiles} file lain di .zip diabaikan)` : ''),
      });
      void load();
    }
  }

  async function installRepo(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await fetch('/api/admin/skills/repo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: repoInput,
        skill: repoSkill || undefined,
      }),
    });
    const d = (await r.json()) as {
      error?: string;
      skill?: { name: string };
      files?: number;
      hasScripts?: boolean;
    };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Gagal install dari GitHub' });
    else {
      setRepoInput('');
      setRepoSkill('');
      setMsg({
        ok: true,
        text:
          `Skill "${d.skill?.name}" terinstall (${d.files} file).` +
          (d.hasScripts ? ' PERHATIAN: ada script — tidak dieksekusi, hanya bisa dibaca model.' : ''),
      });
      void load();
    }
  }

  async function toggle(s: Skill) {
    await fetch(`/api/admin/skills/${s.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: s.enabled !== 1 }),
    });
    void load();
  }

  async function remove(s: Skill) {
    await fetch(`/api/admin/skills/${s.id}`, { method: 'DELETE' });
    setHapusTarget(null);
    void load();
  }

  return (
    <>
      <table className="usage-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Deskripsi</th>
            <th>File</th>
            <th>User aktif</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {skills.map((s) => (
            <tr key={s.id} className="usage-skill-row">
              <td className="usage-mono">{s.name}</td>
              <td className="usage-skill-desc" title={s.description}>
                <span className="usage-clamp">{s.description || '—'}</span>
              </td>
              <td>
                <span className="usage-skill-files">
                  {s.files} file
                  {s.hasScripts && (
                    <span
                      className="usage-pill warn"
                      title="Ada script di skill ini — disimpan & bisa dibaca model, tidak dieksekusi"
                    >
                      <TriangleAlert className="icon" size={11} aria-hidden="true" /> script
                    </span>
                  )}
                </span>
              </td>
              <td>{s.enabled_count}</td>
              <td>
                <span className={`usage-pill ${s.enabled === 1 ? 'on' : 'off'}`}>
                  {s.enabled === 1 ? 'aktif' : 'mati'}
                </span>
              </td>
              <td className="usage-actions">
                {/* Aktifkan/Matikan = switch; label status pill di kolom Status tetap. */}
                <label className="usage-switch" title={s.enabled === 1 ? 'Matikan' : 'Aktifkan'}>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={s.enabled === 1}
                    aria-label={`${s.enabled === 1 ? 'Matikan' : 'Aktifkan'} skill ${s.name}`}
                    onChange={() => void toggle(s)}
                  />
                </label>
                <button
                  className="usage-danger usage-icon-btn"
                  aria-label={`Hapus skill ${s.name}`}
                  title="Hapus"
                  onClick={() => setHapusTarget(s)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
          {skills.length === 0 && (
            <tr>
              <td colSpan={6} className="usage-empty">
                Belum ada skill terpasang.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="usage-skill-forms">
      <form className="usage-skill-form" onSubmit={installRepo}>
        <label>
          Install dari GitHub <span className="usage-skill-hint">(paste perintah <span className="usage-mono">npx skills add …</span> atau URL repo)</span>
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="npx skills add https://github.com/obra/superpowers --skill brainstorming"
          />
        </label>
        <label>
          Nama skill <span className="usage-skill-hint">(opsional — dari --skill atau URL)</span>
          <input
            type="text"
            value={repoSkill}
            onChange={(e) => setRepoSkill(e.target.value)}
            placeholder="brainstorming"
          />
        </label>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!repoInput.trim()}>
            Install dari GitHub
          </button>
          <span className="usage-skill-hint">
            Folder skill diunduh utuh (multi-file). Script hanya disimpan, tidak dieksekusi.
          </span>
        </div>
      </form>
      <form className="usage-skill-form" onSubmit={add}>
        <label>
          Nama skill <span className="usage-skill-hint">(opsional — otomatis dari frontmatter name:)</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. guru-fisika"
          />
        </label>
        <label>
          Markdown skill
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            placeholder={'---\nname: skill-ku\ndescription: apa yang dilakukan skill ini\n---\n\nInstruksi skill di sini…'}
            rows={7}
          />
        </label>
        <div className={`usage-skill-counter${overLimit ? ' over' : ''}`} aria-live="polite">
          {markdown.length.toLocaleString('id-ID')} / 64.000 karakter
        </div>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!markdown.trim() || overLimit}>
            Pasang skill
          </button>
          <label className="usage-skill-upload">
            Upload .md / .zip…
            <input
              type="file"
              accept=".md,.zip"
              onChange={(e) => void upload(e)}
              title="Upload file .md atau .zip berisi SKILL.md"
            />
          </label>
          {msg && (
            <span className={`usage-skill-msg ${msg.ok ? 'ok' : 'err'}`} role="status">
              {msg.text}
            </span>
          )}
        </div>
      </form>
      </div>
      {hapusTarget && (
        <ConfirmDialog
          title={`Hapus skill "${hapusTarget.name}"?`}
          onConfirm={() => void remove(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
    </>
  );
}
