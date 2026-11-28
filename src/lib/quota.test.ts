// Test unit: jakartaDate/jakartaWeekStart/jakartaMonth, computeCost, boundary kuota.
// Jalankan: pnpm test
process.env.DATA_DIR = '/tmp/opencode/owlchat-test-data';
const { jakartaDate, jakartaWeekStart, jakartaMonth, computeCost, recordUsage, spentFor, checkQuota } =
  await import('./quota.js');
const db = (await import('./db.js')).default;
const { hashPassword } = await import('./auth.js');
import { test } from 'node:test';
import assert from 'node:assert/strict';

db.exec(`CREATE TABLE IF NOT EXISTS model_prices (
  model TEXT PRIMARY KEY, input_per_million REAL NOT NULL, output_per_million REAL NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS usage_daily (
  user_id INTEGER NOT NULL, day TEXT NOT NULL, model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day, model));
CREATE TABLE IF NOT EXISTS quota_limits (
  user_id INTEGER NOT NULL, period TEXT NOT NULL, limit_usd REAL NOT NULL,
  PRIMARY KEY (user_id, period));
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
db.prepare('DELETE FROM users').run();
db.prepare('DELETE FROM usage_daily').run();
db.prepare('DELETE FROM quota_limits').run();
db.prepare('DELETE FROM model_prices').run();
db.prepare("INSERT INTO model_prices (model, input_per_million, output_per_million) VALUES ('glm-test', 2, 8)").run();

test('jakartaDate: UTC 2026-11-28T17:30Z masih 29 Nov di Jakarta', () => {
  const d = new Date('2026-11-28T17:30:00Z');
  assert.equal(jakartaDate(d), '2026-11-29');
  assert.equal(jakartaMonth(d), '2026-11');
});

test('jakartaWeekStart: Senin sebagai awal minggu', () => {
  // 2026-11-28 adalah Sabtu → minggu mulai Senin 2026-11-23
  assert.equal(jakartaWeekStart(new Date('2026-11-28T10:00:00Z')), '2026-11-23');
  // Senin 2026-11-30T17:00Z = Selasa 1 Des WIB → minggu mulai Senin 2026-11-30
  assert.equal(jakartaWeekStart(new Date('2026-11-30T17:00:00Z')), '2026-11-30');
});

test('computeCost: token x harga per juta', () => {
  const cost = computeCost('glm-test', { prompt_tokens: 1_000_000, completion_tokens: 500_000 });
  assert.equal(cost, 2 + 4);
});

test('computeCost: model tak dikenal = 0', () => {
  assert.equal(computeCost('model-tidak-ada', { prompt_tokens: 1000, completion_tokens: 1000 }), 0);
});

test('boundary kuota: 79% aman, 80% warning, 100% ditolak', () => {
  db.prepare(
    "INSERT INTO users (username, password_hash, is_admin) VALUES ('u', ?, 0)"
  ).run(hashPassword('x'));
  const uid = (db.prepare("SELECT id FROM users WHERE username = 'u'").get() as { id: number }).id;
  // Batas 1 USD.
  db.prepare("INSERT INTO quota_limits (user_id, period, limit_usd) VALUES (?, 'daily', 1)").run(uid);

  // Model harga sangat kecil: 1 juta token = 0.1 USD.
  db.prepare("INSERT OR REPLACE INTO model_prices (model, input_per_million, output_per_million) VALUES ('cheap', 0.1, 0)").run();
  const q2 = (frac: number) => {
    db.prepare('DELETE FROM usage_daily WHERE user_id = ?').run(uid);
    // 1 juta token @0.1 = 0.1 USD; batas 1 USD → frac*10% dari batas.
    recordUsage(uid, 'cheap', { prompt_tokens: Math.round(1_000_000 * frac * 10), completion_tokens: 0 });
    return checkQuota(uid);
  };

  assert.equal(q2(0.79).ok, true, '79% masih boleh');
  assert.deepEqual(q2(0.79).warnings, [], '79% tanpa warning');
  assert.equal(q2(0.80).ok, true, '80% masih boleh');
  assert.equal(q2(0.80).warnings.length, 1, '80% muncul warning');
  assert.equal(q2(0.80).warnings[0]!.pct, 80);
  assert.equal(q2(1.0).ok, false, '100% ditolak');
  assert.deepEqual(q2(1.0).blocked, ['daily']);
});

test('spentFor: agregat harian tercatat', () => {
  db.prepare('DELETE FROM usage_daily').run();
  recordUsage(999, 'glm-test', { prompt_tokens: 1_000_000, completion_tokens: 0 });
  assert.equal(spentFor(999).daily, 2);
  assert.equal(spentFor(998).daily, 0);
});
