// API MCP eksternal: admin CRUD (+ deklarasi credential), user toggle & isi credential.
// Credential di-deklarasikan admin sebagai daftar field (key env, label, wajib);
// nilainya diisi per user dan disimpan di user_mcp.env_json, tidak pernah
// dikirim balik ke browser setelah disimpan.
// Dua varian command: perintah stdio, atau URL http(s):// = remote MCP
// (transport Streamable HTTP/SSE di mcpRunner; headers_json = header statis,
// credential user di-substitusi ke header {KEY} / dikirim verbatim).
import { Hono } from 'hono';
import db from '../lib/db.js';
import { requireAdmin, requireAuth } from './middleware.js';
import { dropClient, listConnections, listConnectionErrors } from '../lib/mcpRunner.js';

export interface CredentialField {
  key: string;
  label: string;
  required: boolean;
}

export function isRemoteCommand(command: string): boolean {
  return /^https?:\/\//i.test(command.trim());
}

// Header statis admin untuk remote MCP: object {Nama: value}, value string
// tidak kosong. Dikirim apa adanya ke server remote — hanya admin yang
// bisa melihat/mengubahnya lewat endpoint ini.
function validateHeaders(input: unknown): Record<string, string> | string {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) {
    return 'headers harus object {Nama: value}';
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const key = k.trim();
    if (!key) return 'headers: nama header tidak boleh kosong';
    if (typeof v !== 'string' || !v.trim()) {
      return `headers[${key}]: value harus string tidak kosong`;
    }
    out[key] = v.trim();
  }
  return out;
}

export function parseCredentials(raw: string): CredentialField[] {
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (f): f is CredentialField =>
          typeof f === 'object' &&
          f !== null &&
          typeof (f as CredentialField).key === 'string' &&
          (f as CredentialField).key.trim() !== ''
      )
      .map((f) => ({
        key: f.key.trim(),
        label: typeof f.label === 'string' && f.label.trim() ? f.label.trim() : f.key.trim(),
        required: Boolean(f.required),
      }));
  } catch {
    return [];
  }
}

function validateCredentials(input: unknown): CredentialField[] | string {
  if (!Array.isArray(input)) return 'credentials harus array';
  const seen = new Set<string>();
  const out: CredentialField[] = [];
  for (const f of input) {
    const c = f as Partial<CredentialField>;
    if (typeof c?.key !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(c.key.trim())) {
      return 'setiap credential butuh key env yang valid (mis. GITHUB_TOKEN)';
    }
    const key = c.key.trim();
    if (seen.has(key)) return `key duplikat: ${key}`;
    seen.add(key);
    out.push({
      key,
      label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : key,
      required: Boolean(c.required),
    });
  }
  return out;
}

export const adminMcp = new Hono();
adminMcp.use('*', requireAuth);
adminMcp.use('*', requireAdmin);

adminMcp.get('/', (c) => {
  const rows = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM user_mcp u WHERE u.mcp_server_id = m.id AND u.enabled = 1) AS enabled_count
       FROM mcp_servers m ORDER BY m.id`
    )
    .all() as (Record<string, unknown> & { command: string })[];
  // Flag varian untuk UI (badge Remote/Stdio); headers_json ikut karena
  // endpoint ini admin-only dan form edit perlu menampilkan header statis.
  return c.json({
    servers: rows.map((r) => ({ ...r, remote: isRemoteCommand(r.command) })),
  });
});

adminMcp.post('/', async (c) => {
  const body = await c.req
    .json<{
      name?: string;
      command?: string;
      env?: Record<string, string>;
      credentials?: unknown;
      headers?: unknown;
    }>()
    .catch(() => null);
  if (!body?.name?.trim() || !body?.command?.trim()) {
    return c.json({ error: 'name dan command wajib' }, 400);
  }
  if (isRemoteCommand(body.command) && !new URL(body.command).hostname) {
    return c.json({ error: 'URL remote tidak valid' }, 400);
  }
  const creds = validateCredentials(body.credentials ?? []);
  if (typeof creds === 'string') return c.json({ error: creds }, 400);
  const headers = validateHeaders(body.headers);
  if (typeof headers === 'string') return c.json({ error: headers }, 400);
  try {
    const r = db
      .prepare(
        'INSERT INTO mcp_servers (name, command, env_json, credentials_json, headers_json) VALUES (?, ?, ?, ?, ?)'
      )
      .run(
        body.name.trim(),
        body.command.trim(),
        JSON.stringify(body.env ?? {}),
        JSON.stringify(creds),
        JSON.stringify(headers)
      );
    return c.json({ server: { id: Number(r.lastInsertRowid), name: body.name.trim() } }, 201);
  } catch {
    return c.json({ error: 'Nama sudah dipakai' }, 409);
  }
});

adminMcp.put('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const exists = db.prepare('SELECT id FROM mcp_servers WHERE id = ?').get(id);
  if (!exists) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req
    .json<{
      name?: string;
      command?: string;
      env?: Record<string, string>;
      credentials?: unknown;
      headers?: unknown;
    }>()
    .catch(() => null);
  if (!body?.name?.trim() || !body?.command?.trim()) {
    return c.json({ error: 'name dan command wajib' }, 400);
  }
  if (isRemoteCommand(body.command) && !new URL(body.command).hostname) {
    return c.json({ error: 'URL remote tidak valid' }, 400);
  }
  const creds = validateCredentials(body.credentials ?? []);
  if (typeof creds === 'string') return c.json({ error: creds }, 400);
  // Form edit UI tidak mengirim env/headers — pertahankan yang sudah ada
  // kalau body tidak menyertakannya.
  const prev = db
    .prepare('SELECT env_json, headers_json FROM mcp_servers WHERE id = ?')
    .get(id) as { env_json: string; headers_json?: string };
  const env = body.env ?? (JSON.parse(prev.env_json || '{}') as Record<string, string>);
  const headers = validateHeaders(body.headers ?? JSON.parse(prev.headers_json || '{}'));
  if (typeof headers === 'string') return c.json({ error: headers }, 400);
  try {
    db.prepare(
      'UPDATE mcp_servers SET name = ?, command = ?, env_json = ?, credentials_json = ?, headers_json = ? WHERE id = ?'
    ).run(
      body.name.trim(),
      body.command.trim(),
      JSON.stringify(env),
      JSON.stringify(creds),
      JSON.stringify(headers),
      id
    );
    // Buang credential user yang tidak lagi dideklarasikan; command/headers
    // bisa berubah → klien lama dibuang supaya koneksi berikutnya memakai
    // konfigurasi baru (dropClient dengan userId -1 menghapus semua user).
    dropClient(id, -1);
    const valid = new Set(creds.map((f) => f.key));
    const rows = db
      .prepare('SELECT user_id, env_json FROM user_mcp WHERE mcp_server_id = ?')
      .all(id) as { user_id: number; env_json: string }[];
    for (const row of rows) {
      const env = JSON.parse(row.env_json || '{}') as Record<string, string>;
      const kept = Object.fromEntries(Object.entries(env).filter(([k]) => valid.has(k)));
      if (Object.keys(kept).length !== Object.keys(env).length) {
        db.prepare('UPDATE user_mcp SET env_json = ? WHERE user_id = ? AND mcp_server_id = ?').run(
          JSON.stringify(kept),
          row.user_id,
          id
        );
      }
    }
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'Nama sudah dipakai' }, 409);
  }
});

adminMcp.delete('/:id', (c) => {
  db.prepare('DELETE FROM user_mcp WHERE mcp_server_id = ?').run(Number(c.req.param('id')));
  db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(Number(c.req.param('id')));
  return c.json({ ok: true });
});

// Koneksi MCP yang sedang hidup + error spawn yang belum pulih — untuk dashboard.
adminMcp.get('/connections', (c) => {
  const users = db.prepare('SELECT id, username FROM users').all() as { id: number; username: string }[];
  const servers = db.prepare('SELECT id, name FROM mcp_servers').all() as { id: number; name: string }[];
  const uName = new Map(users.map((u) => [u.id, u.username]));
  const sName = new Map(servers.map((s) => [s.id, s.name]));
  const label = (userId: number, serverId: number) => ({
    username: uName.get(userId) ?? `user ${userId}`,
    serverName: sName.get(serverId) ?? `mcp ${serverId}`,
  });
  return c.json({
    connections: listConnections().map((k) => ({
      ...k,
      ...label(k.userId, k.serverId),
      error: null as string | null,
    })),
    errors: listConnectionErrors().map((e) => ({ ...e, ...label(e.userId, e.serverId) })),
  });
});

// ---- User side ----
export const userMcp = new Hono();
userMcp.use('*', requireAuth);

userMcp.get('/', (c) => {
  const userId = c.get('user').id;
  const rows = db
    .prepare(
      `SELECT m.id, m.name, m.credentials_json, COALESCE(u.enabled, 0) AS enabled, COALESCE(u.env_json, '{}') AS user_env
       FROM mcp_servers m
       LEFT JOIN user_mcp u ON u.mcp_server_id = m.id AND u.user_id = ?
       ORDER BY m.id`
    )
    .all(userId) as { id: number; name: string; credentials_json: string; enabled: number; user_env: string }[];
  const conns = new Map(
    listConnections()
      .filter((k) => k.userId === userId)
      .map((k) => [k.serverId, k])
  );
  const errs = new Map(
    listConnectionErrors()
      .filter((e) => e.userId === userId)
      .map((e) => [e.serverId, e.error])
  );
  const servers = rows.map((m) => {
    const creds = parseCredentials(m.credentials_json);
    const filled = JSON.parse(m.user_env || '{}') as Record<string, string>;
    return {
      id: m.id,
      name: m.name,
      enabled: m.enabled,
      credentials: creds.map((f) => ({
        key: f.key,
        label: f.label,
        required: f.required,
        terisi: Boolean(filled[f.key]),
      })),
      lengkap: creds.every((f) => !f.required || filled[f.key]),
      tersambung: conns.has(m.id),
      gagal: conns.has(m.id) ? null : errs.get(m.id) ?? null,
    };
  });
  return c.json({ servers });
});

userMcp.put('/:id/credentials', async (c) => {
  const userId = c.get('user').id;
  const id = Number(c.req.param('id'));
  const server = db.prepare('SELECT credentials_json FROM mcp_servers WHERE id = ?').get(id) as
    | { credentials_json: string }
    | undefined;
  if (!server) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req.json<{ values?: Record<string, string> }>().catch(() => null);
  if (!body || typeof body.values !== 'object' || body.values === null) {
    return c.json({ error: 'values wajib' }, 400);
  }
  // Hanya key yang dideklarasikan admin yang boleh disimpan; string kosong = hapus.
  const allowed = new Set(parseCredentials(server.credentials_json).map((f) => f.key));
  const cur = db
    .prepare('SELECT env_json FROM user_mcp WHERE user_id = ? AND mcp_server_id = ?')
    .get(userId, id) as { env_json: string } | undefined;
  const env = JSON.parse(cur?.env_json || '{}') as Record<string, string>;
  for (const [k, v] of Object.entries(body.values)) {
    if (!allowed.has(k)) continue;
    const val = String(v ?? '').trim();
    if (val === '') delete env[k];
    else env[k] = val;
  }
  db.prepare(
    `INSERT INTO user_mcp (user_id, mcp_server_id, enabled, env_json) VALUES (?, ?, 0, ?)
     ON CONFLICT(user_id, mcp_server_id) DO UPDATE SET env_json = excluded.env_json`
  ).run(userId, id, JSON.stringify(env));
  // Proses MCP lama masih pegang env lama — matikan supaya spawn berikutnya
  // memakai credential baru.
  dropClient(id, userId);
  return c.json({ ok: true });
});

userMcp.post('/:id/toggle', async (c) => {
  const userId = c.get('user').id;
  const id = Number(c.req.param('id'));
  const exists = db.prepare('SELECT id FROM mcp_servers WHERE id = ?').get(id);
  if (!exists) return c.json({ error: 'Tidak ditemukan' }, 404);
  const cur = db
    .prepare('SELECT enabled, env_json FROM user_mcp WHERE user_id = ? AND mcp_server_id = ?')
    .get(userId, id) as { enabled: number; env_json: string } | undefined;
  const turningOn = !cur?.enabled;
  if (turningOn) {
    // Wajib lengkap credential sebelum bisa diaktifkan.
    const creds = parseCredentials(
      (db.prepare('SELECT credentials_json FROM mcp_servers WHERE id = ?').get(id) as { credentials_json: string })
        .credentials_json
    );
    const env = JSON.parse(cur?.env_json || '{}') as Record<string, string>;
    const missing = creds.filter((f) => f.required && !env[f.key]);
    if (missing.length > 0) {
      return c.json(
        { error: `Kredensial belum lengkap: ${missing.map((f) => f.label).join(', ')}` },
        400
      );
    }
  }
  const next = cur ? (cur.enabled ? 0 : 1) : 1;
  db.prepare(
    `INSERT INTO user_mcp (user_id, mcp_server_id, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, mcp_server_id) DO UPDATE SET enabled = excluded.enabled`
  ).run(userId, id, next);
  return c.json({ enabled: next === 1 });
});
