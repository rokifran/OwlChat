// Upload & unduh file milik user. Simpan di data/files/<user_id>/.
import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import db from '../lib/db.js';
import { requireAuth } from './middleware.js';
import { PYTHON_BIN } from '../lib/mcp.js';

const files = new Hono();
files.use('*', requireAuth);

const MAX_SIZE = 25 * 1024 * 1024; // 25 MB
// Terima semua format file; blokir hanya eksekutabel/script yang berbahaya.
const BLOCKED_EXT = new Set([
  '.exe', '.msi', '.bat', '.cmd', '.com', '.scr', '.ps1', '.vbs', '.vbe',
  '.jse', '.wsf', '.wsh', '.hta', '.cpl', '.dll', '.apk',
]);

function fileDir(userId: number): string {
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const dir = path.join(base, 'files', String(userId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

files.get('/', (c) => {
  const rows = db
    .prepare('SELECT id, name, mime, size, created_at FROM files WHERE user_id = ? ORDER BY id DESC')
    .all(c.get('user').id);
  return c.json({ files: rows });
});

files.post('/upload', async (c) => {
  const user = c.get('user');
  const body = await c.req.parseBody();
  const file = body['file'];
  if (!(file instanceof File)) return c.json({ error: 'Field "file" wajib' }, 400);
  if (file.size > MAX_SIZE) return c.json({ error: 'File lebih dari 25 MB' }, 413);
  const ext = path.extname(file.name).toLowerCase();
  if (BLOCKED_EXT.has(ext)) {
    return c.json({ error: `Format berbahaya tidak diizinkan (${ext}).` }, 415);
  }
  const dir = fileDir(user.id);
  void dir;
  // Nama aman: id + ekstensi asli; nama asli disimpan di DB.
  const mime = file.type || 'application/octet-stream';
  const result = db
    .prepare('INSERT INTO files (user_id, name, mime, size, path) VALUES (?, ?, ?, ?, ?)')
    .run(user.id, file.name, mime, file.size, '');
  const id = Number(result.lastInsertRowid);
  const rel = path.join(String(user.id), `${id}${ext}`);
  const abs = path.join(process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'), 'files', rel);
  fs.writeFileSync(abs, Buffer.from(await file.arrayBuffer()));
  db.prepare('UPDATE files SET path = ? WHERE id = ?').run(rel, id);
  return c.json(
    { file: { id, name: file.name, mime, size: file.size, createdAt: new Date().toISOString() } },
    201
  );
});

files.get('/:id/download', (c) => {
  const user = c.get('user');
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(Number(c.req.param('id')), user.id) as
    | { id: number; name: string; mime: string; path: string }
    | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  const abs = path.join(
    process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
    'files',
    row.path
  );
  if (!fs.existsSync(abs)) return c.json({ error: 'Tidak ditemukan' }, 404);
  return c.body(fs.readFileSync(abs), 200, {
    'Content-Type': row.mime,
    'Content-Disposition': `attachment; filename="${row.name.replace(/"/g, '')}"`,
  });
});

files.get('/:id/content', (c) => {
  const user = c.get('user');
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(Number(c.req.param('id')), user.id) as
    | { id: number; name: string; mime: string; path: string }
    | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  const abs = path.join(
    process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
    'files',
    row.path
  );
  if (!fs.existsSync(abs)) return c.json({ error: 'Tidak ditemukan' }, 404);
  return c.body(fs.readFileSync(abs), 200, {
    'Content-Type': row.mime,
    'Content-Disposition': `inline; filename="${row.name.replace(/"/g, '')}"`,
  });
});

// Daftar file terpilih → path absolut untuk MCP (dipakai agent loop).
files.post('/resolve', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ ids?: number[] }>().catch(() => null);
  if (!body?.ids?.length) return c.json({ error: 'ids wajib' }, 400);
  const rows = [];
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  for (const id of body.ids) {
    const row = db
      .prepare('SELECT id, path, name, mime FROM files WHERE id = ? AND user_id = ?')
      .get(id, user.id) as { id: number; path: string; name: string; mime: string } | undefined;
    if (!row) continue; // milik orang lain atau tidak ada → skip (bukan error)
    rows.push({ ...row, absPath: path.join(base, 'files', row.path) });
  }
  return c.json({ files: rows });
});

// Konversi file: docx→pdf / pdf→docx. Hasil terdaftar sebagai file milik user.
files.post('/:id/convert', async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const to = c.req.query('to') === 'docx' ? 'docx' : 'pdf';
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(id, user.id) as { id: number; name: string; path: string } | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const src = path.join(base, 'files', row.path);
  const srcExt = path.extname(row.name).toLowerCase();
  if (to === 'pdf' && srcExt !== '.docx') {
    return c.json({ error: 'Konversi ke PDF hanya untuk file .docx' }, 415);
  }
  if (to === 'docx' && srcExt !== '.pdf') {
    return c.json({ error: 'Konversi ke DOCX hanya untuk file .pdf' }, 415);
  }

  const userDir = path.join(base, 'files', String(user.id));
  const dstName = `${path.basename(row.name, srcExt)}.${to}`;
  const dst = path.join(userDir, dstName);

  const pythonBin = PYTHON_BIN;
  const cli = path.resolve(process.cwd(), 'python', 'convert_cli.py');
  const r = await new Promise<{ code: number; stdout: string }>((resolve) => {
    const child = spawn(pythonBin, [cli, src, dst, to], { cwd: process.cwd() });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: 124, stdout: '{"error":"konversi timeout (180s)"}' });
    }, 180_000);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stdout += d));
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout });
    });
  });

  if (r.code !== 0 || !fs.existsSync(dst)) {
    let detail = r.stdout.slice(0, 300);
    try {
      detail = (JSON.parse(r.stdout.split('\n').filter(Boolean).pop() ?? '{}') as { error?: string }).error ?? detail;
    } catch {
      // biarkan stdout mentah
    }
    return c.json({ error: `Konversi gagal: ${detail}` }, 500);
  }

  const MIME: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  const result = db
    .prepare('INSERT INTO files (user_id, name, mime, size, path) VALUES (?, ?, ?, ?, ?)')
    .run(
      user.id,
      dstName,
      MIME[`.${to}`],
      fs.statSync(dst).size,
      path.relative(path.join(base, 'files'), dst)
    );
  return c.json(
    {
      file: {
        id: Number(result.lastInsertRowid),
        name: dstName,
        mime: MIME[`.${to}`],
        size: fs.statSync(dst).size,
        createdAt: new Date().toISOString(),
      },
    },
    201
  );
});

export default files;
