import { useEffect, useState } from 'react';
import { Trash2, TriangleAlert } from 'lucide-react';
import ConfirmDialog from '../ConfirmDialog';
import { useLang } from '../../contexts/LanguageContext';
import type { Skill } from './shared';
import '../usage.css';

export function SkillsAdmin() {
  const { t } = useLang();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [name, setName] = useState('');
  const [markdown, setMarkdown] = useState('');
  // Batas server (src/api/skills.ts: MAX_CONTENT) — tombol mati saat lewat.
  const MAX_CONTENT = 120_000;
  const MAX_UPLOAD_MB = 10; // .md/.zip (src/api/skills.ts: MAX_UPLOAD)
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
    if (!r.ok) setMsg({ ok: false, text: d.error ?? t('err.install') });
    else {
      setMarkdown('');
      setName('');
      setMsg({ ok: true, text: t('skill.installed', { name: d.skill?.name ?? '' }) });
      void load();
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setMsg(null);
    // Tolak di klien biar tidak mengunggah 20 MB hanya untuk ditolak server.
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setMsg({ ok: false, text: t('skill.tooBig', { mb: MAX_UPLOAD_MB }) });
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    const r = await fetch('/api/admin/skills/upload', { method: 'POST', body: fd });
    const d = (await r.json()) as { error?: string; skill?: { name: string }; skippedFiles?: number };
    if (!r.ok) setMsg({ ok: false, text: d.error ?? t('err.install') });
    else {
      setMsg({
        ok: true,
        text:
          t('skill.installed', { name: d.skill?.name ?? '' }) +
          (d.skippedFiles ? t('skill.skipped', { n: d.skippedFiles }) : ''),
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
    if (!r.ok) setMsg({ ok: false, text: d.error ?? t('err.repo') });
    else {
      setRepoInput('');
      setRepoSkill('');
      setMsg({
        ok: true,
        text:
          t('skill.repoInstalled', { name: d.skill?.name ?? '', n: d.files ?? 0 }) +
          (d.hasScripts ? t('skill.scriptsWarn') : ''),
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
      <div className="usage-table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>{t('skill.thName')}</th>
              <th>{t('skill.thDesc')}</th>
              <th>{t('skill.thFile')}</th>
              <th>{t('skill.thUsers')}</th>
              <th>{t('skill.thStatus')}</th>
              <th>{t('skill.thActions')}</th>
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
                        title={t('skill.scriptTitle')}
                      >
                        <TriangleAlert className="icon" size={11} aria-hidden="true" /> {t('skill.script')}
                      </span>
                    )}
                  </span>
                </td>
                <td>{s.enabled_count}</td>
                <td>
                  <span className={`usage-pill ${s.enabled === 1 ? 'on' : 'off'}`}>
                    {s.enabled === 1 ? t('on') : t('off')}
                  </span>
                </td>
                <td className="usage-actions">
                  {/* Aktifkan/Matikan = switch; label status pill di kolom Status tetap. */}
                  <label className="usage-switch" title={s.enabled === 1 ? t('skill.off') : t('skill.on')}>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={s.enabled === 1}
                      aria-label={t('skill.switchAria', {
                        action: s.enabled === 1 ? t('skill.off') : t('skill.on'),
                        name: s.name,
                      })}
                      onChange={() => void toggle(s)}
                    />
                  </label>
                  <button
                    className="usage-danger usage-icon-btn"
                    aria-label={t('skill.deleteAria', { name: s.name })}
                    title={t('delete')}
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
                  {t('skill.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="usage-skill-forms">
      <form className="usage-skill-form" onSubmit={installRepo}>
        <label>
          {t('skill.repoLabel')} <span className="usage-skill-hint">{t('skill.repoHint')}</span>
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="npx skills add https://github.com/obra/superpowers --skill brainstorming"
          />
        </label>
        <label>
          {t('skill.nameLabel')} <span className="usage-skill-hint">{t('skill.nameOpt1')}</span>
          <input
            type="text"
            value={repoSkill}
            onChange={(e) => setRepoSkill(e.target.value)}
            placeholder="brainstorming"
          />
        </label>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!repoInput.trim()}>
            {t('skill.repoBtn')}
          </button>
          <span className="usage-skill-hint">
            {t('skill.repoHint2')}
          </span>
        </div>
      </form>
      <form className="usage-skill-form" onSubmit={add}>
        <label>
          {t('skill.nameLabel')} <span className="usage-skill-hint">{t('skill.nameOpt2')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. guru-fisika"
          />
        </label>
        <label>
          {t('skill.mdLabel')}
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            placeholder={'---\nname: skill-ku\ndescription: apa yang dilakukan skill ini\n---\n\nInstruksi skill di sini…'}
            rows={7}
          />
        </label>
        <div className={`usage-skill-counter${overLimit ? ' over' : ''}`} aria-live="polite">
          {t('skill.counter', { n: markdown.length.toLocaleString('id-ID') })}
        </div>
        <div className="usage-skill-actions">
          <button type="submit" disabled={!markdown.trim() || overLimit}>
            {t('skill.install')}
          </button>
          <label className="usage-skill-upload">
            {t('skill.upload')}
            <input
              type="file"
              accept=".md,.zip"
              onChange={(e) => void upload(e)}
              title={t('skill.uploadTitle')}
            />
          </label>
          {msg && (
            <span className={`usage-skill-msg ${msg.ok ? 'ok' : 'err'}`} role="status">
              {msg.text}
            </span>
          )}
        </div>
        <p className="usage-skill-hint">
          {t('skill.limits', { mb: MAX_UPLOAD_MB, files: 200 })}
        </p>
      </form>
      </div>
      {hapusTarget && (
        <ConfirmDialog
          title={t('confirm.deleteSkill', { name: hapusTarget.name })}
          onConfirm={() => void remove(hapusTarget)}
          onCancel={() => setHapusTarget(null)}
        />
      )}
    </>
  );
}
