import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import db from '../lib/db.js';
import { hashPassword, verifyPassword, issueToken, checkRate } from '../lib/auth.js';
import { requireAuth, getAuthUser } from './middleware.js';

const auth = new Hono();

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  is_admin: number;
  is_active: number;
  language: string;
}

const TOKEN_COOKIE = 'owlchat_token';

function setTokenCookie(c: Parameters<typeof setCookie>[0], token: string): void {
  setCookie(c, TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 24 * 60 * 60,
  });
}

auth.post('/login', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!checkRate(ip)) {
    return c.json({ error: 'Terlalu banyak percobaan. Coba lagi sebentar.' }, 429);
  }
  const body = await c.req.json<{ username?: string; password?: string }>().catch(() => null);
  if (!body?.username || !body?.password) {
    return c.json({ error: 'Username dan password wajib diisi' }, 400);
  }
  const user = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(body.username) as UserRow | undefined;
  if (!user || !verifyPassword(body.password, user.password_hash)) {
    return c.json({ error: 'Username atau password salah' }, 401);
  }
  if (!user.is_active) {
    return c.json({ error: 'Akun dinonaktifkan. Hubungi admin.' }, 403);
  }
  const { token } = issueToken(user.username, user.id);
  setTokenCookie(c, token);
  return c.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      isAdmin: user.is_admin === 1,
      language: user.language === 'en' ? 'en' : 'id',
    },
  });
});

auth.post('/logout', (c) => {
  setCookie(c, TOKEN_COOKIE, '', { path: '/', maxAge: 0 });
  return c.json({ ok: true });
});

auth.get('/me', requireAuth, (c) => {
  const u = getAuthUser(c)!;
  // isAdmin tidak ada di token JWT — ambil dari DB (getAuthUser selalu false).
  const row = db.prepare('SELECT is_admin, language FROM users WHERE id = ?').get(u.id) as
    | { is_admin: number; language: string }
    | undefined;
  return c.json({
    user: {
      id: u.id,
      username: u.username,
      isAdmin: row?.is_admin === 1,
      language: row?.language === 'en' ? 'en' : 'id',
    },
  });
});

// register hanya untuk admin (buat akun) — dipindah ke /api/admin di Fase 2.
auth.post('/register', requireAuth, (c) => {
  const u = getAuthUser(c)!;
  if (!u.isAdmin) return c.json({ error: 'Tidak ditemukan' }, 404);
  return c.json({ error: 'Gunakan /api/admin/users' }, 400);
});

auth.post('/password', async (c) => {
  const u = getAuthUser(c);
  if (!u) return c.json({ error: 'Tidak terautentikasi' }, 401);
  const body = await c.req
    .json<{ passwordLama?: string; passwordBaru?: string }>()
    .catch(() => null);
  if (!body?.passwordLama || !body?.passwordBaru || body.passwordBaru.length < 6) {
    return c.json({ error: 'Password baru minimal 6 karakter' }, 400);
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as
    | { password_hash: string }
    | undefined;
  if (!row || !verifyPassword(body.passwordLama, row.password_hash)) {
    return c.json({ error: 'Password lama salah' }, 403);
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(body.passwordBaru),
    u.id
  );
  return c.json({ ok: true });
});

export default auth;
