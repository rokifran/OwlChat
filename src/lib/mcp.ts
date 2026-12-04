// Klien MCP untuk server bawaan (python/tools_server.py) — shared instance
// dengan lazy start. Isolasi file tetap dijamin: Node hanya meneruskan path
// milik user session yang sedang request.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import path from 'node:path';
import fs from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { searchEnv } from './searchConfig.js';

export const PYTHON_BIN = process.env.PYTHON_BIN ?? (fs.existsSync(path.resolve(process.cwd(), '.venv/bin/python')) ? '.venv/bin/python' : 'python3');
const SERVER_SCRIPT = path.resolve(process.cwd(), 'python/tools_server.py');

interface McpToolDef {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

let client: Client | null = null;
let transport: StdioClientTransport | null = null;
let child: ChildProcess | null = null;
let starting: Promise<Client> | null = null;
let toolCache: McpToolDef[] | null = null;

async function start(): Promise<Client> {
  transport = new StdioClientTransport({
    command: PYTHON_BIN,
    args: [SERVER_SCRIPT],
    stderr: 'inherit',
    // Warisi env proses Node + config search dari DB (SEARXNG_URL, key provider
    // search) — SDK default menyaring env.
    env: { ...process.env, ...searchEnv() } as Record<string, string>,
  });
  client = new Client({ name: 'owlchat', version: '1.0.0' });
  child = (transport as unknown as { _process?: ChildProcess })._process ?? null;
  await client.connect(transport);
  return client;
}

export async function getMcpClient(): Promise<Client> {
  if (client) return client;
  if (!starting) {
    starting = start().catch((err) => {
      starting = null;
      client = null;
      transport = null;
      throw err;
    });
  }
  return starting;
}

export async function listMcpTools(): Promise<McpToolDef[]> {
  if (toolCache) return toolCache;
  const c = await getMcpClient();
  const res = await c.listTools();
  toolCache = res.tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema as Record<string, unknown>,
  }));
  return toolCache;
}

export async function callMcpTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const c = await getMcpClient();
  const res = await c.callTool({ name, arguments: args }, undefined, { timeout: 300_000 }); // 300 s: jalankan_kode 120 s, LibreOffice 180 s, plus antrean semaphore
  const parts = (res.content as { type: string; text?: string }[] | undefined) ?? [];
  return parts
    .filter((p) => p.type === 'text' && p.text !== undefined)
    .map((p) => p.text)
    .join('\n')
    .slice(0, 30_000);
}

export async function stopMcp(): Promise<void> {
  if (client) {
    try {
      await client.close();
    } catch {
      // abaikan
    }
  }
  if (child && child.exitCode === null) child.kill();
  client = null;
  transport = null;
  child = null;
  toolCache = null;
  starting = null;
}
