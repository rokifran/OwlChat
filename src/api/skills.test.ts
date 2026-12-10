// Test unit: parseSkillMd — frontmatter name/description, termasuk block
// scalar YAML (`|` dan `>`) yang dipakai skill marketplace.
// Dynamic import: skills.ts memuat lib/db.ts saat import, dan db.ts membaca
// DATA_DIR saat itu — pola sama dengan quota.test.ts.
process.env.DATA_DIR ||= '/tmp/owlchat-skills-test';
const { parseSkillMd } = await import('./skills.js');
import { test } from 'node:test';
import assert from 'node:assert/strict';

const parse = (raw: string, fallback?: string) => {
  const r = parseSkillMd(raw, fallback);
  assert.ok(!('error' in r), r && 'error' in r ? r.error : '');
  return r as { name: string; description: string; content: string };
};

test('deskripsi satu baris dan tanda kutip', () => {
  const r = parse('---\nname: foo\ndescription: "kutip"\n---\nisi');
  assert.equal(r.name, 'foo');
  assert.equal(r.description, 'kutip');
  assert.equal(r.content, 'isi');
});

test('block scalar literal | digabung jadi satu baris deskripsi', () => {
  const r = parse(
    '---\nname: last30days\ndescription: |\n  baris satu\n  baris dua\nallowed-tools: Bash\n---\nisi'
  );
  assert.equal(r.name, 'last30days');
  assert.equal(r.description, 'baris satu baris dua');
  // kunci setelah block scalar tetap terbaca, tidak ikut jadi isi deskripsi
  assert.equal(r.content, 'isi');
});

test('block scalar folded > dengan indikator -, dan indent eksplisit', () => {
  assert.equal(parse('---\ndescription: >-\n  a\n  b\nname: n\n---\nx').description, 'a b');
  assert.equal(parse('---\ndescription: |2\n    inden\nname: n\n---\nx').description, 'inden');
});

test('tanpa frontmatter pakai nama fallback', () => {
  const r = parse('isi saja', 'fallback');
  assert.equal(r.name, 'fallback');
  assert.equal(r.description, '');
  assert.equal(r.content, 'isi saja');
});

test('tanpa nama sama sekali = error', () => {
  assert.ok('error' in parseSkillMd('---\ndescription: x\n---\nisi'));
});
