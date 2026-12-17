// Test unit: parsing capability reasoning, urutan effort, priority cache/override.
// Jalankan: pnpm test
process.env.DATA_DIR = '/tmp/owlchat-reasoning-test';
const {
  normalizeEfforts,
  parseProviderModelReasoning,
  sanitizeOverrideInput,
  modelsDevProviderId,
  storeCatalogReasoning,
  setReasoningOverride,
  deleteReasoningOverride,
  resolveReasoning,
} = await import('./reasoning.js');
const db = (await import('./db.js')).default;
import { test } from 'node:test';
import assert from 'node:assert/strict';

db.exec(`
  CREATE TABLE IF NOT EXISTS model_reasoning (
    model TEXT NOT NULL,
    source TEXT NOT NULL,
    supported INTEGER NOT NULL,
    efforts TEXT NOT NULL DEFAULT '[]',
    default_effort TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (model, source)
  );
  CREATE TABLE IF NOT EXISTS model_reasoning_overrides (
    model TEXT PRIMARY KEY,
    supported INTEGER NOT NULL,
    efforts TEXT NOT NULL DEFAULT '[]',
    default_effort TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
db.prepare('DELETE FROM model_reasoning').run();
db.prepare('DELETE FROM model_reasoning_overrides').run();

test('normalizeEfforts: urutan standar lalu level kustom', () => {
  assert.deepEqual(
    normalizeEfforts(['max', 'low', 'none', 'custom-b', 'medium', 'custom-a', 'low']),
    ['none', 'low', 'medium', 'max', 'custom-a', 'custom-b']
  );
});

test('parseProviderModelReasoning: bentuk native OpenCode/models.dev', () => {
  const cap = parseProviderModelReasoning({
    id: 'deepseek-v4.1-flash',
    capabilities: { reasoning: { supported: true, effort: ['high', 'low', 'max'] } },
  });
  assert.deepEqual(cap, {
    supported: true,
    efforts: ['low', 'high', 'max'],
    defaultEffort: null,
  });
});

test('parseProviderModelReasoning: eksplisit false berbeda dari tanpa metadata', () => {
  assert.deepEqual(
    parseProviderModelReasoning({ capabilities: { reasoning: { supported: false } } }),
    { supported: false, efforts: [], defaultEffort: null }
  );
  assert.equal(parseProviderModelReasoning({ id: 'model-tanpa-metadata' }), undefined);
});

test('parseProviderModelReasoning: bentuk OpenRouter supported_efforts', () => {
  const cap = parseProviderModelReasoning({
    id: 'openai/gpt-6.3-astra',
    reasoning: {
      supported_efforts: ['max', 'medium', 'low'],
      default_effort: 'medium',
      mandatory: false,
    },
  });
  assert.deepEqual(cap, {
    supported: true,
    efforts: ['low', 'medium', 'max'],
    defaultEffort: 'medium',
  });
});

test('modelsDevProviderId: nama provider dan host OpenCode/CommandCode', () => {
  assert.equal(
    modelsDevProviderId({ name: 'commandcode', baseUrl: 'https://api.commandcode.ai/provider/v1' }),
    'commandcode'
  );
  assert.equal(
    modelsDevProviderId({ name: 'ocgo', baseUrl: 'https://opencode.ai/inference/go/openai/v1' }),
    'opencode-go'
  );
  assert.equal(
    modelsDevProviderId({ name: 'custom', baseUrl: 'https://llm.example.com/v1' }),
    'custom'
  );
});

test('resolveReasoning: override > provider > models.dev > openrouter', () => {
  const model = 'commandcode/deepseek/deepseek-v4.1-flash';
  storeCatalogReasoning(
    model,
    { supported: true, efforts: ['low', 'high'], defaultEffort: null },
    'openrouter'
  );
  assert.equal(resolveReasoning(model)?.source, 'openrouter');

  storeCatalogReasoning(
    model,
    { supported: true, efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
    'models.dev'
  );
  assert.equal(resolveReasoning(model)?.source, 'models.dev');

  storeCatalogReasoning(
    model,
    { supported: true, efforts: ['low', 'high', 'max'], defaultEffort: null },
    'provider'
  );
  assert.equal(resolveReasoning(model)?.source, 'provider');

  setReasoningOverride(model, { supported: true, efforts: ['high', 'max'], defaultEffort: 'max' });
  assert.deepEqual(resolveReasoning(model), {
    supported: true,
    efforts: ['high', 'max'],
    defaultEffort: 'max',
    source: 'override',
  });

  deleteReasoningOverride(model);
  assert.equal(resolveReasoning(model)?.source, 'provider');
});

test('sanitizeOverrideInput: validasi efforts dan defaultEffort', () => {
  const ok = sanitizeOverrideInput({
    supported: true,
    efforts: ['MAX', 'low', 'max'],
    defaultEffort: 'max',
  });
  assert.deepEqual(ok, {
    ok: true,
    cap: { supported: true, efforts: ['low', 'max'], defaultEffort: 'max' },
  });

  const badDefault = sanitizeOverrideInput({
    supported: true,
    efforts: ['low', 'high'],
    defaultEffort: 'medium',
  });
  assert.equal(badDefault.ok, false);

  const badToken = sanitizeOverrideInput({
    supported: true,
    efforts: ['low; rm -rf /'],
  });
  assert.equal(badToken.ok, false);
});
