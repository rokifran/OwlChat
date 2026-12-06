// Runner MCP generik: klien per (server, user). Built-in (python) selalu ada;
// MCP eksternal dijalankan saat user mengaktifkannya. Env disuntik per user
// (OWLCHAT_USER_DATA_DIR) untuk isolasi state/kredensial.
// Dua varian: stdio (command = perintah lokal) dan remote (command = URL
// http(s):// — Streamable HTTP, fallback SSE sekali bila server hanya
// mendukung SSE; header dari headers_json + kredensial per user).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport, StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import type { ListToolsResult } from '@modelcontextprotocol/sdk/types.js';
import path from 'node:path';
import fs from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import db from './db.js';

export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  // Server sumber (builtin = python bawaan; angka = id mcp_servers)
  source: string;
}

interface Entry {
  client: Client;
  child: ChildProcess | null;
  tools: McpToolDef[];
  lastUsed: number;
}

const clients = new Map<string, Entry>();
// Kegagalan spawn/koneksi terakhir per key — dihapus saat koneksi sukses lagi.
const lastError = new Map<string, string>();
const IDLE_MS = 5 * 60 * 1000;

function parseCommand(command: string): { cmd: string; args: string[] } {
  const parts = command.split(/\s+/).filter(Boolean);
  return { cmd: parts[0] ?? command, args: parts.slice(1) };
}

function reap(): void {
  const now = Date.now();
  for (const [key, entry] of clients) {
    if (key === 'builtin') continue;
    if (now - entry.lastUsed > IDLE_MS) {
      void entry.client.close().catch(() => {});
      entry.child?.kill();
      clients.delete(key);
    }
  }
}



function parseHeaders(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {}; // headers_json rusak → tanpa header statis, jangan crash koneksi
  }
  if (typeof parsed !== 'object' || parsed === null) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string' && v.trim()) out[k.trim()] = v.trim();
  }
  return out;
}

// Header final server remote: headers_json admin, lalu kredensial user.
// Kredensial yang direferensikan headers_json sebagai `{KEY}` di-substitusi
// (mis. {"Authorization": "Bearer {GITHUB_PAT}"}); sisanya dikirim sebagai
// header sendiri dengan value verbatim.
function buildRemoteHeaders(
  serverHeadersJson: string | undefined,
  userEnvJson: string
): Record<string, string> {
  const headers = parseHeaders(serverHeadersJson);
  let env: Record<string, unknown>;
  try {
    env = JSON.parse(userEnvJson || '{}') as Record<string, unknown>;
  } catch {
    env = {};
  }
  for (const [k, v] of Object.entries(env)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    const token = `{${k}}`;
    let used = false;
    for (const [hk, hv] of Object.entries(headers)) {
      if (hv.includes(token)) {
        headers[hk] = hv.split(token).join(v);
        used = true;
      }
    }
    if (!used) headers[k] = v;
  }
  return headers;
}

function childProcessOf(client: Client): ChildProcess | null {
  const c: unknown = client;
  if (typeof c !== 'object' || c === null || !('_transport' in c)) return null;
  const t: unknown = c._transport;
  if (typeof t !== 'object' || t === null || !('_process' in t)) return null;
  // Field privat SDK (StdioClientTransport._process) tanpa accessor publik;
  // bentuk sudah dicek runtime di atas, p dianggap ChildProcess via pid.
  const p: unknown = t._process;
  if (typeof p !== 'object' || p === null || !('pid' in p)) return null;
  const pid: unknown = p.pid;
  return typeof pid === 'number' ? (p as ChildProcess) : null;
}



async function getEntry(key: string, userId: number): Promise<Entry | null> {
  const existing = clients.get(key);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing;
  }
  if (key === 'builtin') return null; // builtin ditangani modul bawaan

  const serverId = Number(key.split(':')[0] ?? key);
  const row = db
    .prepare('SELECT * FROM mcp_servers WHERE id = ?')
    .get(serverId) as
    | { id: number; command: string; env_json: string; headers_json?: string }
    | undefined;
  if (!row) return null;

  const client = new Client({ name: 'owlchat', version: '1.0.0' });
  let res: ListToolsResult;
  if (/^https?:\/\//i.test(row.command)) {
    // Remote: URL di kolom command; header = headers_json + kredensial user.
    const userEnvRow = db
      .prepare('SELECT env_json FROM user_mcp WHERE user_id = ? AND mcp_server_id = ?')
      .get(userId, serverId) as { env_json?: string } | undefined;
    const headers = buildRemoteHeaders(row.headers_json, userEnvRow?.env_json ?? '{}');
    const url = new URL(row.command);
    try {
      const transport = new StreamableHTTPClientTransport(url, {
        requestInit: { headers },
      });
      await client.connect(transport);
    } catch (err) {
      // Server lama kadang hanya mendukung SSE: fallback sekali bila endpoint
      // bukan Streamable HTTP yang sah — 405 (method not allowed), 404/501
      // (belum ada endpoint), atau error non-HTTP (network). 401/403 = auth
      // ditolak server streamable → jangan fallback, tunjukkan error asli.
      const code = err instanceof StreamableHTTPError ? err.code : undefined;
      const isAuth = code === 401 || code === 403;
      const noStreamable = typeof code === 'number' && [404, 405, 501].includes(code);
      if (isAuth || (typeof code === 'number' && !noStreamable && code >= 400)) {
        lastError.set(key, err instanceof Error ? err.message : String(err));
        void client.close().catch(() => {});
        throw err;
      }
      try {
        // Header SSE lewat requestInit (dipakai _commonHeaders untuk semua
        // request, termasuk stream awal); eventSourceInit di SDK eventsource
        // ini tidak menerima headers.
        const sse = new SSEClientTransport(url, {
          requestInit: { headers },
        });
        await client.connect(sse);
      } catch (err2) {
        lastError.set(key, err2 instanceof Error ? err2.message : String(err2));
        void client.close().catch(() => {});
        throw err2;
      }
    }
    res = await client.listTools();
  } else {
    // Stdio: perintah lokal + env server & kredensial per user.
    const { cmd, args } = parseCommand(row.command);
    const extraEnv = JSON.parse(row.env_json) as Record<string, string>;
    // Credential per user (user_mcp.env_json) menimpa env server.
    const userEnvRow = db
      .prepare('SELECT env_json FROM user_mcp WHERE user_id = ? AND mcp_server_id = ?')
      .get(userId, serverId) as { env_json?: string } | undefined;
    const userEnv = JSON.parse(userEnvRow?.env_json || '{}') as Record<string, string>;
    const transport = new StdioClientTransport({
      command: cmd,
      args,
      // Isolasi per user: folder data user disuntik lewat env.
      env: {
        ...process.env,
        ...extraEnv,
        ...userEnv,
        OWLCHAT_USER_DATA_DIR: userDataDir(userId),
      } as Record<string, string>,
      stderr: 'inherit',
    });
    try {
      await client.connect(transport);
      res = await client.listTools();
    } catch (err) {
      lastError.set(key, err instanceof Error ? err.message : String(err));
      void client.close().catch(() => {});
      throw err;
    }
  }
  lastError.delete(key);
  const entry: Entry = {
    client,
    child: childProcessOf(client),
    tools: res.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as Record<string, unknown>,
      source: key,
    })),
    lastUsed: Date.now(),
  };
  clients.set(key, entry);
  setTimeout(reap, IDLE_MS + 1000).unref?.();
  return entry;
}

// Semua tool yang tersedia untuk user: builtin + MCP eksternal yang diaktifkan.
export async function listUserTools(userId: number): Promise<McpToolDef[]> {
  const { listMcpTools } = await import('./mcp.js');
  const tools: McpToolDef[] = (await listMcpTools()).map((t) => ({ ...t, source: 'builtin' }));
  const rows = db
    .prepare(
      `SELECT m.id FROM mcp_servers m
       JOIN user_mcp u ON u.mcp_server_id = m.id AND u.user_id = ? AND u.enabled = 1`
    )
    .all(userId) as { id: number }[];
  for (const r of rows) {
    try {
      const entry = await getEntry(`${r.id}:${userId}`, userId);
      if (entry) tools.push(...entry.tools);
    } catch (err) {
      console.error(`MCP server ${r.id} gagal:`, err);
    }
  }
  return tools;
}

// Panggil tool; source = `${serverId}:${userId}` untuk MCP eksternal.
export async function callUserTool(
  userId: number,
  source: string,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  if (source === 'builtin') {
    const { callMcpTool } = await import('./mcp.js');
    // Suntik folder user per panggilan (server shared, env per-user tak bisa).
    // Override args model — Node sumber kebenarannya.
    return callMcpTool(name, { ...args, cwd: userFilesDir(userId), data_dir: userDataDir(userId) });
  }
  const entry = await getEntry(source, userId);
  if (!entry) throw new Error(`MCP server ${source} tidak tersedia`);
  const res = await entry.client.callTool({ name, arguments: args });
  entry.lastUsed = Date.now();
  const parts = (res.content as { type: string; text?: string }[] | undefined) ?? [];
  return parts
    .filter((p) => p.type === 'text' && p.text !== undefined)
    .map((p) => p.text)
    .join('\n')
    .slice(0, 30_000);
}

// Status koneksi hidup: proses MCP yang sedang berjalan per (server, user).
export function listConnections(): {
  serverId: number;
  userId: number;
  tools: number;
  lastUsed: number;
  pid: number | null;
}[] {
  return [...clients].map(([key, e]) => {
    const [serverId = 0, userId = 0] = key.split(':').map(Number);
    return {
      serverId,
      userId,
      tools: e.tools.length,
      lastUsed: e.lastUsed,
      pid: e.child?.pid ?? null,
    };
  });
}

// Error spawn/koneksi terakhir yang belum pulih.
export function listConnectionErrors(): { serverId: number; userId: number; error: string }[] {
  return [...lastError].map(([key, error]) => {
    const [serverId = 0, userId = 0] = key.split(':').map(Number);
    return { serverId, userId, error };
  });
}

// Hapus klien ter-cache untuk (server, user) — dipanggil saat user mengganti
// credential supaya proses berikutnya di-spawn dengan env baru.
// userId -1 = semua user server itu (admin mengubah command/headers server).
export function dropClient(serverId: number, userId: number): void {
  if (userId === -1) {
    for (const [key, entry] of clients) {
      if (Number(key.split(':')[0]) !== serverId) continue;
      void entry.client.close().catch(() => {});
      entry.child?.kill();
      clients.delete(key);
    }
    for (const [key] of lastError) {
      if (Number(key.split(':')[0]) === serverId) lastError.delete(key);
    }
    return;
  }
  const key = `${serverId}:${userId}`;
  const entry = clients.get(key);
  if (!entry) return;
  void entry.client.close().catch(() => {});
  entry.child?.kill();
  clients.delete(key);
}

export function stopAllMcp(): void {
  for (const [, entry] of clients) {
    void entry.client.close().catch(() => {});
    entry.child?.kill();
  }
  clients.clear();
}

// Pastikan folder data user ada (untuk env injection MCP berkeadaan).
export function userDataDir(userId: number): string {
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const dir = path.join(base, 'user-data', String(userId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Folder file milik user (upload + hasil tool bawaan) — cwd untuk server bawaan.
export function userFilesDir(userId: number): string {
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const dir = path.join(base, 'files', String(userId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
