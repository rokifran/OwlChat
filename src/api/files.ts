// Upload & unduh file milik user. Simpan di data/files/<user_id>/.
import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import db from '../lib/db.js';
import { requireAuth } from './middleware.js';

const files = new Hono();
files.use('*', requireAuth);

const MAX_SIZE = 25 * 1024 * 1024; // 25 MB
const ALLOWED_EXT = new Set(['.pdf', '.docx', '.xlsx', '.md', '.txt', '.mmd', '.svg']);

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
  if (!ALLOWED_EXT.has(ext)) {
    return c.json({ error: `Format tidak didukung (${ext}). PDF/DOCX/XLSX/MD/TXT saja.` }, 415);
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

export default files;
