import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
// config harus dievaluasi sebelum db: config memuat .env (termasuk DATA_DIR),
// sedangkan db membaca DATA_DIR saat modul dimuat.
import { config } from './lib/config.js';
import db, { migrate } from './lib/db.js';
import { migrateProviderKeys } from './lib/providers.js';
import { hashPassword } from './lib/auth.js';
import auth from './api/auth.js';
import me from './api/me.js';
import chats from './api/chats.js';
import chatStream from './api/chat.js';
import admin from './api/admin.js';
import filesApi from './api/files.js';
import { adminMcp, userMcp } from './api/mcpServers.js';
import { adminSkills, userSkills, syncSkillDirs } from './api/skills.js';
import { models, usage } from './api/models.js';
import { providers } from './api/providers.js';
import { searchConfigApi } from './api/search.js';
import { syncPrices } from './lib/priceSync.js';

migrate();
// Skill lama (sebelum multi-file) dapat folder SKILL.md di disk agar tool
// baca_skill bisa memuat isinya.
syncSkillDirs();

// Enkripsikan API key provider yang masih plaintext (sekali saat start).
migrateProviderKeys();

// Auto-sync harga model saat start (fire-and-forget): isi harga untuk model
// yang belum ada di tabel model_prices dari OpenRouter. Harga yang sudah
// ada (mis. diset manual) tidak ditimpa — timpa penuh lewat tombol admin.
void syncPrices(false)
  .then((r) => {
    if (r.synced.length > 0 || r.reasoningSynced > 0) {
      console.log(
        `[price-sync] ${r.synced.length} harga model terisi dari OpenRouter; ${r.reasoningSynced} model punya capability reasoning`
      );
    }
  })
  .catch((err) => console.error('[price-sync] dilewati:', (err as Error).message));

// Jangan biarkan error async (mis. klien memutus stream SSE) mematikan server.
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err));

// Seed admin dari env (hanya jika belum ada).
{
  const admin = db.prepare('SELECT id FROM users WHERE is_admin = 1').get() as
    | { id: number }
    | undefined;
  if (!admin && config.adminPassword) {
    db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, 1)').run(
      config.adminUsername,
      hashPassword(config.adminPassword)
    );
    console.log(`admin seed dibuat: ${config.adminUsername}`);
  }
}

const app = new Hono();

app.use('*', async (c, next) => {
  c.set('db', db);
  await next();
});

// Provider default berasal dari env (kompatibilitas mundur) — implisit,
// tidak di tabel. Provider tambahan dikelola admin lewat /api/admin/providers.

app.route('/api/auth', auth);
app.route('/api/me', me);
app.route('/api/chats', chats);
app.route('/api/chat', chatStream);
app.route('/api/admin', admin);
app.route('/api/files', filesApi);
app.route('/api/admin/mcp', adminMcp);
app.route('/api/mcp', userMcp);
app.route('/api/admin/skills', adminSkills);
app.route('/api/skills', userSkills);
app.route('/api/models', models);
app.route('/api/usage', usage);
app.route('/api/admin/providers', providers);
app.route('/api/admin/search', searchConfigApi);

app.get('/api/health', (c) => c.json({ ok: true }));

// Statik: hasil build Vite di dist/.
const distDir = path.resolve(process.cwd(), 'dist');
app.use('*', serveStatic({ root: './dist' }));

// SPA fallback ke index.html untuk rute non-API.
app.get('*', (c) => {
  const indexFile = path.join(distDir, 'index.html');
  if (existsSync(indexFile)) {
    return c.html(readFileSync(indexFile, 'utf8'));
  }
  return c.text('dist/ belum ada — jalankan pnpm build:web', 500);
});

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`owlchat listening on http://localhost:${info.port}`);
});
