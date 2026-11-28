// /api/models — daftar model dari 9Router, plus /api/usage (pemakaianku).
import { Hono } from 'hono';
import { config } from '../lib/config.js';
import { requireAuth } from './middleware.js';
import { spentFor, limitsFor, checkQuota } from '../lib/quota.js';

export const models = new Hono();
models.use('*', requireAuth);

models.get('/', async (c) => {
  try {
    const r = await fetch(`${config.routerBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.routerApiKey}` },
    });
    if (!r.ok) return c.json({ models: [config.defaultModel] });
    const data = (await r.json()) as { data?: { id: string }[] };
    const ids = (data.data ?? []).map((m) => m.id);
    // Default model diurutkan paling atas.
    const rest = ids.filter((i) => i !== config.defaultModel).sort();
    return c.json({ models: ids.includes(config.defaultModel) ? [config.defaultModel, ...rest] : rest });
  } catch {
    return c.json({ models: [config.defaultModel] });
  }
});

export const usage = new Hono();
usage.use('*', requireAuth);

usage.get('/', (c) => {
  const userId = c.get('user').id;
  const check = checkQuota(userId);
  return c.json({
    spent: spentFor(userId),
    limits: limitsFor(userId),
    warnings: check.warnings,
    blocked: check.blocked,
  });
});
