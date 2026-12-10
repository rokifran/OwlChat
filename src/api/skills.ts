// Skill: paket instruksi ala Claude Skills. Admin pasang (paste markdown /
// upload .md atau .zip berisi SKILL.md / unduh dari repo GitHub), semua user
// bisa pakai — toggle per user. Skill multi-file tersimpan di
// DATA_DIR/skills/<slug>/; model memuat isinya on-demand lewat tool
// `baca_skill`, dan menjalankan skrip bawaannya lewat `jalankan_skill`
// (keduanya di python/tools/skills.py). Tidak ada eksekusi saat install.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import db from '../lib/db.js';
import { requireAdmin, requireAuth } from './middleware.js';
import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';

export const adminSkills = new Hono();
adminSkills.use('*', requireAuth);
adminSkills.use('*', requireAdmin);

// Batas ukuran. SKILL.md tidak lagi disuntik utuh ke system prompt
// (progressive disclosure), tapi tetap dibatasi agar wajar. Samakan dengan
// MAX_FILE_CHARS di python/tools/skills.py supaya file yang lolos install
// selalu bisa dibaca utuh oleh baca_skill.
const MAX_CONTENT = 120_000;
const MAX_UPLOAD_MB = 10; // file .md/.zip langsung
const MAX_UPLOAD = MAX_UPLOAD_MB * 1024 * 1024;
const MAX_REPO_MB = 60; // zipball repo (bisa besar)
const MAX_REPO_DOWNLOAD = MAX_REPO_MB * 1024 * 1024;
// Skill nyata bisa gemuk: anthropics/skills "canvas-design" = 5,3 MB / 83 file
// (font .ttf), "claude-api" = 117 file. Batas di bawah harus memuat keduanya.
const MAX_SKILL_FILES = 200;
const MAX_SKILL_MB = 10; // total isi folder skill
const MAX_SKILL_SIZE = MAX_SKILL_MB * 1024 * 1024;

// Batas badan request SEBELUM di-buffer: parseBody/JSON membaca seluruh body ke
// memori, jadi file.size baru dicek setelah semuanya masuk. bodyLimit menutup
// itu. Multipart punya framing overhead; JSON bisa 4 byte per karakter.
const MAX_UPLOAD_BODY = MAX_UPLOAD + 64 * 1024;
const MAX_JSON_BODY = MAX_CONTENT * 4 + 8 * 1024;

interface SkillRow {
  id: number;
  name: string;
  description: string;
  content: string;
  enabled: number;
  created_at: string;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function skillsRoot(): string {
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  return path.join(base, 'skills');
}

function skillDir(name: string): string {
  return path.join(skillsRoot(), name);
}

// Tulis SKILL.md ke folder skill (idempoten) — untuk skill lama yang dibuat
// sebelum ada dukungan multi-file.
function ensureSkillFile(name: string, content: string): void {
  const dir = skillDir(name);
  const target = path.join(dir, 'SKILL.md');
  if (fs.existsSync(target)) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, content);
}

// Sinkronkan semua skill di DB ke disk (dipanggil sekali saat start).
export function syncSkillDirs(): void {
  const rows = db.prepare('SELECT name, content FROM skills').all() as SkillRow[];
  for (const r of rows) {
    try {
      ensureSkillFile(r.name, r.content);
    } catch (err) {
      console.error(`skill ${r.name}: gagal sinkron folder:`, (err as Error).message);
    }
  }
}

export interface ParsedSkill {
  name: string;
  description: string;
  content: string;
}

interface SkillFiles {
  files: number;
  hasScripts: boolean;
}

interface SkillFile {
  rel: string;
  data: Buffer;
}

// Parse markdown skill: frontmatter YAML minimal (name, description) opsional.
// Tanpa frontmatter → nama dari fallback (nama file / input admin).
export function parseSkillMd(
  raw: string,
  fallbackName?: string
): ParsedSkill | { error: string } {
  let content = raw.replace(/\r\n/g, '\n');
  let name = '';
  let description = '';
  const fm = content.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm?.[1]) {
    const lines = fm[1].split('\n');
    for (let i = 0; i < lines.length; i++) {
      const kv = lines[i]!.match(/^(\w+)\s*:\s*(.*)$/);
      if (!kv?.[1] || kv[2] === undefined) continue;
      const key = kv[1];
      let val = kv[2].trim();
      // Block scalar YAML (`|` literal, `>` folded, plus `-`/`+`/indent
      // indikator): isinya baris menjorok di bawah kunci. Gaya ini umum untuk
      // deskripsi panjang di skill marketplace.
      const block = val.match(/^([|>])[+-]?\d?$/);
      if (block) {
        const body: string[] = [];
        let j = i + 1;
        for (; j < lines.length; j++) {
          const line = lines[j]!;
          if (line.trim() && !/^\s/.test(line)) break;
          body.push(line);
        }
        i = j - 1;
        while (body.length && !body[body.length - 1]!.trim()) body.pop();
        const indents = body.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length);
        const indent = indents.length ? Math.min(...indents) : 0;
        const text = body.map((l) => l.slice(indent));
        val = block[1] === '|' ? text.join('\n') : text.join(' ').replace(/ +/g, ' ');
      } else {
        val = val.replace(/^["']|["']$/g, '');
      }
      if (key === 'name') name = val;
      if (key === 'description') description = val;
    }
    content = content.slice(fm[0].length);
  }
  const slug = slugify(name || fallbackName || '');
  if (!slug) return { error: 'Nama skill tidak ada — isi frontmatter `name:` atau nama di form' };
  content = content.trim();
  if (content.length > MAX_CONTENT) {
    return { error: `Isi skill terlalu besar (maks ${MAX_CONTENT} karakter)` };
  }
  return { name: slug, description: description.replace(/\s+/g, ' ').trim().slice(0, 500), content };
}

function insertSkill(parsed: ParsedSkill) {
  const r = db
    .prepare('INSERT INTO skills (name, description, content) VALUES (?, ?, ?)')
    .run(parsed.name, parsed.description, parsed.content);
  return { id: Number(r.lastInsertRowid), name: parsed.name };
}

// Tulis file skill ke DATA_DIR/skills/<destName>. Aman: tolak path dengan
// '..', batasi jumlah & ukuran.
function writeSkillFiles(
  destName: string,
  files: SkillFile[]
): SkillFiles | { error: string } {
  if (files.length === 0) return { error: 'Tidak ada file di folder skill' };
  if (files.length > MAX_SKILL_FILES) {
    return { error: `Terlalu banyak file (maks ${MAX_SKILL_FILES})` };
  }
  let total = 0;
  const dest = skillDir(destName);
  for (const { rel, data } of files) {
    if (rel.includes('..') || path.isAbsolute(rel)) {
      return { error: `Path tidak aman di skill: ${rel}` };
    }
    total += data.length;
    if (total > MAX_SKILL_SIZE) {
      return { error: `Total isi skill terlalu besar (maks ${MAX_SKILL_MB} MB)` };
    }
  }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const { rel, data } of files) {
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  return {
    files: files.length,
    hasScripts: files.some((c) => /\.(sh|py|js|ts|rb|pl)$/.test(c.rel)),
  };
}

// Ekstrak semua file di bawah `prefix` dari zip ke disk skill.
async function extractSkillFolder(
  zip: JSZip,
  prefix: string,
  destName: string
): Promise<SkillFiles | { error: string }> {
  const entries = Object.keys(zip.files).filter(
    (n) => n.startsWith(prefix) && n !== prefix && !zip.files[n]?.dir
  );
  // Tolak zip bomb SEBELUM dekompresi: ukuran isi menurut central directory
  // harus muat. Pengecekan aktual tetap ada di writeSkillFiles.
  let declared = 0;
  for (const n of entries) {
    const size = zipEntrySize(zip, n);
    if (size === undefined) continue;
    declared += size;
    if (declared > MAX_SKILL_SIZE) {
      return { error: `Total isi skill terlalu besar (maks ${MAX_SKILL_MB} MB)` };
    }
  }
  const contents: SkillFile[] = [];
  for (const n of entries) {
    const entry = zip.files[n];
    if (!entry) continue;
    contents.push({ rel: n.slice(prefix.length), data: await entry.async('nodebuffer') });
  }
  return writeSkillFiles(destName, contents);
}

// Header GitHub API. Token opsional (GITHUB_TOKEN) menaikkan rate limit
// 60/jam → 5000/jam; tanpa token instalasi tetap jalan.
function githubHeaders(): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) h.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

interface TreeEntry {
  path: string;
  type: string;
  size?: number;
}

interface RepoTree {
  entries: TreeEntry[];
  truncated: boolean;
}

// Cache tree per repo@branch. Satu repo biasanya berisi puluhan skill, dan
// tanpa cache setiap install menghabiskan satu jatah API (60/jam tanpa token).
// Gagal ambil tree TIDAK di-cache supaya bisa dicoba lagi.
const TREE_TTL_MS = 10 * 60_000;
const treeCache = new Map<string, { at: number; tree: RepoTree }>();

// Error di sini berarti API GitHub bermasalah (bukan folder tidak ada) —
// jalur zipball masih mungkin menolong untuk repo kecil.
class GitHubApiError extends Error {}

async function repoTree(repo: string, branch: string): Promise<RepoTree> {
  const key = `${repo}@${branch}`;
  const hit = treeCache.get(key);
  if (hit && Date.now() - hit.at < TREE_TTL_MS) return hit.tree;

  const res = await fetch(
    `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers: githubHeaders() }
  ).catch(() => null);
  if (!res) throw new GitHubApiError('jaringan ke api.github.com gagal');
  if (!res.ok) {
    // 403/429 = rate limit. Tanpa pesan ini pengguna melihat "repo tidak
    // ditemukan", padahal repo-nya sehat.
    const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0);
    const kapan = reset ? new Date(reset * 1000).toISOString().slice(11, 16) + ' UTC' : '?';
    throw new GitHubApiError(
      res.status === 403 || res.status === 429
        ? `Batas API GitHub habis (${res.headers.get('x-ratelimit-limit') ?? 60}/jam). ` +
          `Coba lagi setelah ${kapan}, atau set GITHUB_TOKEN untuk 5000/jam.`
        : `api.github.com menolak (HTTP ${res.status})`
    );
  }
  const payload = (await res.json()) as { tree?: TreeEntry[]; truncated?: boolean };
  const tree: RepoTree = { entries: payload.tree ?? [], truncated: !!payload.truncated };
  treeCache.set(key, { at: Date.now(), tree });
  return tree;
}

// Unduh HANYA folder skill lewat Git Trees API + raw file, bukan zipball
// seluruh repo. Monorepo (nexu-io/open-design: 205 MB, 2191 folder skill) jadi
// bisa dipasang tanpa menembus batas ukuran repo.
async function fetchSkillViaTree(
  repo: string,
  branch: string,
  subpath: string,
  skill: string
): Promise<{ files: SkillFile[] } | { error: string; api?: boolean }> {
  let tree: RepoTree;
  try {
    tree = await repoTree(repo, branch);
  } catch (err) {
    // api=true → pemanggil boleh coba zipball; murni masalah kuota/jaringan.
    if (err instanceof GitHubApiError) return { error: err.message, api: true };
    throw err;
  }
  const entries = tree.entries;
  if (entries.length === 0) return { error: 'Struktur repo kosong', api: true };

  // Kandidat folder SKILL.md: subpath eksplisit, lokasi umum marketplace, lalu
  // folder mana pun yang namanya = nama skill.
  const roots = entries
    .filter((e) => e.type === 'blob' && e.path.endsWith('/SKILL.md'))
    .map((e) => e.path.slice(0, -'/SKILL.md'.length));
  if (roots.length === 0) return { error: 'Tidak ada SKILL.md di repo ini' };
  const candidates: string[] = [];
  if (subpath) candidates.push(subpath.replace(/\/+$/, ''));
  candidates.push(`skills/${skill}`, `.claude/skills/${skill}`);
  const byName = roots.find((r) => r.split('/').pop() === skill);
  if (byName) candidates.push(byName);
  const root = candidates.find((p) => roots.includes(p));
  if (!root) {
    const contoh = roots
      .slice(0, 8)
      .map((r) => r.split('/').pop())
      .join(', ');
    return {
      error: tree.truncated
        ? `Folder skill "${skill}" tidak ketemu (struktur repo terpotong GitHub — pakai URL /tree/<branch>/<folder>)`
        : `Folder skill "${skill}" tidak ditemukan di repo. Contoh yang ada: ${contoh}`,
    };
  }

  const inFolder = entries.filter((e) => e.type === 'blob' && e.path.startsWith(root + '/'));
  if (inFolder.length > MAX_SKILL_FILES) {
    return { error: `Terlalu banyak file (maks ${MAX_SKILL_FILES})` };
  }
  if (inFolder.reduce((n, e) => n + (e.size ?? 0), 0) > MAX_SKILL_SIZE) {
    return { error: `Total isi skill terlalu besar (maks ${MAX_SKILL_MB} MB)` };
  }

  // File diunduh paralel (6 sekaligus) dari raw.githubusercontent.com — satu
  // request per file, tidak memotong kuota API.
  const files: SkillFile[] = [];
  let total = 0;
  const queue = [...inFolder];
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      const rel = e.path.slice(root.length + 1);
      const url = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(
        branch
      )}/${e.path.split('/').map(encodeURIComponent).join('/')}`;
      const r = await fetch(url).catch(() => null);
      if (!r || !r.ok) throw new Error(`${rel}: HTTP ${r?.status ?? 'jaringan gagal'}`);
      const data = Buffer.from(await r.arrayBuffer());
      total += data.length;
      if (total > MAX_SKILL_SIZE) throw new Error(`isi skill melebihi ${MAX_SKILL_MB} MB`);
      files.push({ rel, data });
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  } catch (err) {
    return { error: `Gagal mengunduh file skill — ${(err as Error).message}` };
  }
  return { files };
}

// Cari folder skill di dalam zip: direktori terdangkal yang memuat SKILL.md.
function findSkillRoot(zip: JSZip, skillName?: string): string | null {
  const candidates = Object.keys(zip.files)
    .filter((n) => !zip.files[n]?.dir && n.endsWith('/SKILL.md'))
    .map((n) => n.slice(0, -'SKILL.md'.length))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length);
  const first = candidates[0];
  if (!first) return null;
  if (skillName) {
    const match = candidates.find((c) => c.endsWith(`/${skillName}/`));
    if (match) return match;
  }
  return first;
}

// Ukuran isi file menurut central directory zip (JSZip memverifikasinya saat
// dekompresi). Dipakai untuk menolak zip bomb sebelum data didekompresi.
function zipEntrySize(zip: JSZip, name: string): number | undefined {
  const entry = zip.files[name] as unknown as
    | { _data?: { uncompressedSize?: number } }
    | undefined;
  return entry?._data?.uncompressedSize;
}

// Baca body HTTP dengan batas keras: content-length dicek dulu, lalu tiap chunk
// dihitung — respons chunked (tanpa content-length) tetap terpotong.
async function readBodyCapped(res: Response, max: number): Promise<Buffer | null> {
  if (Number(res.headers.get('content-length') ?? 0) > max) return null;
  if (!res.body) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength;
    if (total > max) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

function statDir(name: string): { files: number; hasScripts: boolean } {
  const dir = skillDir(name);
  if (!fs.existsSync(dir)) return { files: 0, hasScripts: false };
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : [p];
    });
  const files = walk(dir);
  return {
    files: files.length,
    hasScripts: files.some((f) => /\.(sh|py|js|ts|rb|pl)$/.test(f)),
  };
}

adminSkills.get('/', (c) => {
  const rows = db
    .prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM user_skills u WHERE u.skill_id = s.id AND u.enabled = 1) AS enabled_count
       FROM skills s ORDER BY s.id`
    )
    .all() as (SkillRow & { enabled_count: number })[];
  return c.json({
    skills: rows.map((s) => {
      const { files, hasScripts } = statDir(s.name);
      return { ...s, files, hasScripts, content: undefined };
    }),
  });
});

// Pasang dari markdown yang di-paste (JSON): kirim `markdown` utuh, atau
// field terpisah { name, description, content }.
adminSkills.post(
  '/',
  bodyLimit({
    maxSize: MAX_JSON_BODY,
    onError: (c) => c.json({ error: `Isi skill terlalu besar (maks ${MAX_CONTENT} karakter)` }, 413),
  }),
  async (c) => {
    const body = await c.req
      .json<{ markdown?: string; name?: string; description?: string; content?: string }>()
      .catch(() => null);
    if (!body) return c.json({ error: 'Body tidak valid' }, 400);
    let parsed: { name: string; description: string; content: string } | { error: string };
    if (body.markdown !== undefined) {
      parsed = parseSkillMd(body.markdown, body.name);
    } else if (body.content) {
      parsed = parseSkillMd(`---\nname: ${body.name ?? ''}\ndescription: ${body.description ?? ''}\n---\n${body.content}`);
    } else {
      return c.json({ error: 'markdown atau content wajib' }, 400);
    }
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    try {
      const skill = insertSkill(parsed);
      ensureSkillFile(parsed.name, parsed.content);
      return c.json({ skill, files: 1, hasScripts: false }, 201);
    } catch {
      return c.json({ error: 'Nama skill sudah dipakai' }, 409);
    }
  }
);

// Upload .md (diparse langsung) atau .zip (seluruh isi folder skill disimpan).
adminSkills.post(
  '/upload',
  bodyLimit({
    maxSize: MAX_UPLOAD_BODY,
    onError: (c) => c.json({ error: `File terlalu besar (maks ${MAX_UPLOAD_MB} MB)` }, 413),
  }),
  async (c) => {
    const form = await c.req.parseBody().catch(() => null);
    const file = form?.file;
    if (!(file instanceof File) || file.size === 0) {
      return c.json({ error: 'File .md atau .zip wajib diunggah' }, 400);
    }
    if (file.size > MAX_UPLOAD) {
      return c.json({ error: `File terlalu besar (maks ${MAX_UPLOAD_MB} MB)` }, 413);
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const baseName = file.name.replace(/\.(md|zip)$/i, '');

    let parsed: { name: string; description: string; content: string } | { error: string };
    let files = 1;
    let hasScripts = false;
    if (/\.zip$/i.test(file.name)) {
      let zip: JSZip;
      try {
        zip = await JSZip.loadAsync(buf);
      } catch {
        return c.json({ error: 'Zip tidak bisa dibaca' }, 400);
      }
      const root = findSkillRoot(zip);
      if (!root) return c.json({ error: 'Tidak ada SKILL.md di dalam .zip' }, 400);
      const entry = zip.files[root + 'SKILL.md'];
      if (!entry) return c.json({ error: 'Tidak ada SKILL.md di dalam .zip' }, 400);
      if ((zipEntrySize(zip, root + 'SKILL.md') ?? 0) > MAX_SKILL_SIZE) {
        return c.json({ error: `SKILL.md terlalu besar (maks ${MAX_SKILL_MB} MB)` }, 400);
      }
      const raw = await entry.async('string');
      parsed = parseSkillMd(raw, baseName);
      if ('error' in parsed) return c.json({ error: parsed.error }, 400);
      const extracted = await extractSkillFolder(zip, root, parsed.name);
      if ('error' in extracted) return c.json({ error: extracted.error }, 400);
      ({ files, hasScripts } = extracted);
    } else {
      parsed = parseSkillMd(buf.toString('utf8'), baseName);
      if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    }

    try {
      const skill = insertSkill(parsed);
      ensureSkillFile(parsed.name, parsed.content);
      return c.json({ skill, files, hasScripts }, 201);
    } catch {
      return c.json({ error: 'Nama skill sudah dipakai' }, 409);
    }
  }
);

// Parse perintah install marketplace, mis.:
//   npx skills add https://github.com/obra/superpowers --skill brainstorming
// atau URL repo langsung, mis. https://github.com/obra/superpowers/tree/main/skills/brainstorming
export function parseInstallInput(
  input: string
): { repo: string; branch: string; subpath: string; skill: string } | { error: string } {
  const urlMatch = input.match(/https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?=[/?#\s]|$)/);
  if (!urlMatch) return { error: 'URL repo GitHub tidak ditemukan di input' };
  const [, owner, repoRaw] = urlMatch;
  const repo = `${owner}/${repoRaw}`;

  const skillFlag = input.match(/--skill[=\s]+(\S+)/);
  const treeMatch = input.match(/github\.com\/[^/]+\/[^/]+\/tree\/([^/]+)\/?(.*)$/);
  // branch kosong = pakai default branch (dicari lewat API GitHub saat unduh)
  const branch = treeMatch?.[1] ?? '';
  const subpath = (treeMatch?.[2] ?? '').replace(/\/+$/, '');
  let skill = skillFlag?.[1] ?? '';
  if (!skill) {
    // dari subpath terakhir (…/skills/brainstorming → brainstorming)
    skill = subpath.split('/').pop() ?? '';
  }
  const slug = slugify(skill || repoRaw || '');
  if (!slug) return { error: 'Nama skill tidak bisa ditentukan — isi --skill atau URL tree' };
  return { repo, branch, subpath, skill: slug };
}

// Install dari repo GitHub: unduh zipball (TANPA menjalankan npx), ekstrak
// folder skill yang dicari di lokasi umum: <subpath>/, skills/<skill>/,
// .claude/skills/<skill>/, atau root repo.
adminSkills.post('/repo', async (c) => {
  const body = await c.req.json<{ command?: string; repo?: string; skill?: string }>().catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);

  let target: { repo: string; branch: string; subpath: string; skill: string } | { error: string };
  if (body.command) {
    target = parseInstallInput(body.command);
  } else if (body.repo) {
    const url = body.repo.includes('github.com') ? body.repo : `https://github.com/${body.repo}`;
    target = parseInstallInput(`${url}${body.skill ? ` --skill ${body.skill}` : ''}`);
  } else {
    return c.json({ error: 'repo atau command wajib' }, 400);
  }
  if ('error' in target) return c.json({ error: target.error }, 400);
  const { repo, subpath, skill } = target;
  let { branch } = target;

  // Branch tidak eksplisit → ref `HEAD` (didukung Trees API, raw, dan
  // codeload). Tanpa panggilan `GET /repos/{repo}` berarti satu request API
  // lebih sedikit per install.
  if (!branch) branch = 'HEAD';

  const viaTree = await fetchSkillViaTree(repo, branch, subpath, skill);
  let parsed: ParsedSkill | { error: string };
  let extracted: SkillFiles | { error: string };
  if ('files' in viaTree) {
    const md = viaTree.files.find((f) => f.rel === 'SKILL.md');
    if (!md) return c.json({ error: 'SKILL.md tidak ikut terunduh' }, 502);
    parsed = parseSkillMd(md.data.toString('utf8'), skill);
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    extracted = writeSkillFiles(parsed.name, viaTree.files);
  } else if (!viaTree.api) {
    // Folder memang tidak ada / isi terlalu besar → zipball tidak akan menolong.
    return c.json({ error: viaTree.error }, 404);
  } else {
    // API GitHub ditolak (rate limit/offline) → fallback zipball repo kecil.
    // codeload menerima `zip/HEAD` dan `zip/<branch>`, bukan `refs/heads/...`.
    const ref = branch === 'HEAD' ? 'HEAD' : `refs/heads/${branch}`;
    const res = await fetch(`https://codeload.github.com/${repo}/zip/${ref}`).catch(() => null);
    if (!res || !res.ok) {
      return c.json(
        {
          error: `${viaTree.error} — unduhan cadangan juga gagal (HTTP ${res?.status ?? 'jaringan'})`,
        },
        res?.status === 404 ? 404 : 502
      );
    }
    const buf = await readBodyCapped(res, MAX_REPO_DOWNLOAD);
    if (!buf) {
      return c.json(
        {
          error: `${viaTree.error} — repo ini juga melebihi ${MAX_REPO_MB} MB, jadi unduhan cadangan tidak dipakai.`,
        },
        413
      );
    }
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buf);
    } catch {
      return c.json({ error: 'Arsip repo tidak bisa dibaca' }, 502);
    }
    // Kandidat folder: subpath eksplisit, lalu lokasi umum, lalu nama folder.
    const allRoots = Object.keys(zip.files)
      .filter((n) => !zip.files[n]?.dir && n.endsWith('/SKILL.md'))
      .map((n) => n.slice(0, -'SKILL.md'.length));
    const topSeg = allRoots[0]?.split('/')[0];
    const topLevel = topSeg ? topSeg + '/' : '';
    const candidates: string[] = [];
    if (subpath) candidates.push(`${topLevel}${subpath.replace(/\/+$/, '')}/`);
    candidates.push(`${topLevel}skills/${skill}/`, `${topLevel}.claude/skills/${skill}/`);
    const byName = allRoots.find((r) => r.endsWith(`/${skill}/`));
    if (byName) candidates.push(byName);
    const root = candidates.find((p) => zip.files[p + 'SKILL.md']);
    if (!root) {
      return c.json({ error: `Folder skill "${skill}" (dengan SKILL.md) tidak ditemukan di repo` }, 404);
    }
    const rootEntry = zip.files[root + 'SKILL.md'];
    if (!rootEntry || (zipEntrySize(zip, root + 'SKILL.md') ?? 0) > MAX_SKILL_SIZE) {
      return c.json({ error: `SKILL.md terlalu besar (maks ${MAX_SKILL_MB} MB)` }, 400);
    }
    parsed = parseSkillMd(await rootEntry.async('string'), skill);
    if ('error' in parsed) return c.json({ error: parsed.error }, 400);
    extracted = await extractSkillFolder(zip, root, parsed.name);
  }
  if ('error' in extracted) return c.json({ error: extracted.error }, 400);

  try {
    const inserted = insertSkill(parsed);
    return c.json({ skill: inserted, ...extracted }, 201);
  } catch {
    return c.json({ error: 'Nama skill sudah dipakai — hapus dulu yang lama' }, 409);
  }
});

// Master switch: skill mati = hilang dari semua user.
adminSkills.patch('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!db.prepare('SELECT id FROM skills WHERE id = ?').get(id)) {
    return c.json({ error: 'Tidak ditemukan' }, 404);
  }
  const body = await c.req.json<{ enabled?: boolean }>().catch(() => null);
  if (typeof body?.enabled !== 'boolean') return c.json({ error: 'enabled wajib boolean' }, 400);
  db.prepare('UPDATE skills SET enabled = ? WHERE id = ?').run(body.enabled ? 1 : 0, id);
  return c.json({ ok: true });
});

adminSkills.delete('/:id', (c) => {
  const row = db
    .prepare('SELECT name FROM skills WHERE id = ?')
    .get(Number(c.req.param('id'))) as { name: string } | undefined;
  if (row) {
    fs.rmSync(skillDir(row.name), { recursive: true, force: true });
    db.prepare('DELETE FROM skills WHERE id = ?').run(Number(c.req.param('id')));
  }
  return c.json({ ok: true });
});

// ---- User side ----
export const userSkills = new Hono();
userSkills.use('*', requireAuth);

userSkills.get('/', (c) => {
  const userId = c.get('user').id;
  const rows = db
    .prepare(
      `SELECT s.id, s.name, s.description, COALESCE(u.enabled, 1) AS enabled
       FROM skills s
       LEFT JOIN user_skills u ON u.skill_id = s.id AND u.user_id = ?
       WHERE s.enabled = 1
       ORDER BY s.id`
    )
    .all(userId);
  return c.json({ skills: rows });
});

userSkills.post('/:id/toggle', (c) => {
  const userId = c.get('user').id;
  const id = Number(c.req.param('id'));
  const exists = db.prepare('SELECT id FROM skills WHERE id = ?').get(id);
  if (!exists) return c.json({ error: 'Tidak ditemukan' }, 404);
  const cur = db
    .prepare('SELECT enabled FROM user_skills WHERE user_id = ? AND skill_id = ?')
    .get(userId, id) as { enabled: number } | undefined;
  // Default skill = aktif (opt-out), beda dengan MCP yang default mati.
  const next = cur ? (cur.enabled ? 0 : 1) : 0;
  db.prepare(
    `INSERT INTO user_skills (user_id, skill_id, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, skill_id) DO UPDATE SET enabled = excluded.enabled`
  ).run(userId, id, next);
  return c.json({ enabled: next === 1 });
});
