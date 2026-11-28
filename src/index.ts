import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const app = new Hono();

// API namespace (diisi mulai Fase 1).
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

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`owlchat listening on http://localhost:${info.port}`);
});
